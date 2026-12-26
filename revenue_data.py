"""Download and normalize the official listed/OTC monthly revenue reports."""
import csv
import io
import json
import math
import urllib.request
import re
from html.parser import HTMLParser
from datetime import datetime, timezone
from pathlib import Path


def month_offset(month, offset):
    year, mon = map(int, month.split("-"))
    y, m = divmod(year * 12 + mon - 1 + offset, 12)
    return f"{y:04d}-{m + 1:02d}"


def retain_history(old, stock):
    """Only store published observations, never infer amounts from percentages."""
    month = stock["month"]
    low = month_offset(month, -59)
    yoy = dict(old.get("yoy_history", {}))
    for key, value in [(old.get("month"), old.get("yoy")), (old.get("previous_month"), old.get("previous_yoy")), (month, stock["yoy"])]:
        if key and isinstance(value, (int, float)) and math.isfinite(value):
            yoy[key] = value
    stock["yoy_history"] = {k: v for k, v in yoy.items() if low <= k <= month}
    amounts = dict(old.get("amount_history", {}))
    for offset, field in [(-12, "prior_year_amount"), (-1, "prior_month_amount"), (0, "amount")]:
        value = stock.get(field)
        if isinstance(value, (int, float)) and math.isfinite(value) and value >= 0:
            amounts[month_offset(month, offset)] = value
    stock["amount_history"] = {k: v for k, v in amounts.items() if low <= k <= month}
    prior = month_offset(month, -1)
    if prior in stock["yoy_history"]:
        stock["previous_month"] = prior
        stock["previous_yoy"] = stock["yoy_history"][prior]


SOURCES = {
    '上市': 'https://mopsfin.twse.com.tw/opendata/t187ap05_L.csv',
    '上櫃': 'https://mopsfin.twse.com.tw/opendata/t187ap05_O.csv',
}


def number(value):
    try:
        result = float(str(value).replace(',', '').strip())
    except (TypeError, ValueError):
        return None
    return round(result, 2) if math.isfinite(result) else None


def fetch_report(market, url):
    with urllib.request.urlopen(url, timeout=45) as response:
        raw = response.read()
    rows = list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))))
    if len(rows) < 300:
        raise ValueError(f'Incomplete {market} revenue report: {len(rows)} rows')
    normalized = {}
    for row in rows:
        code = row.get('公司代號', '').strip()
        roc_month = row.get('資料年月', '').strip()
        if not code.isdigit() or len(roc_month) != 5 or not roc_month.isdigit():
            continue
        month = f'{int(roc_month[:3]) + 1911}-{roc_month[3:]}'
        yoy = number(row.get('營業收入-去年同月增減(%)'))
        mom = number(row.get('營業收入-上月比較增減(%)'))
        ytd_yoy = number(row.get('累計營業收入-前期比較增減(%)'))
        if yoy is None:
            continue
        normalized[code] = {
            'name': row.get('公司名稱', '').strip(),
            'market': market,
            'month': month,
            'yoy': yoy,
            'mom': mom,
            'ytd_yoy': ytd_yoy,
            # MOPS official monthly revenue (NTD thousands).
            'amount': number(row.get('營業收入-當月營收')),
            'prior_month_amount': number(row.get('營業收入-上月營收')),
            'prior_year_amount': number(row.get('營業收入-去年當月營收')),
        }
    return normalized


# Official MOPS historical reports. The _0 report includes both domestic
# and foreign companies; source headings identify reporting month and units.
HISTORY_URL = 'https://mopsov.twse.com.tw/nas/t21/{market}/t21sc03_{year}_{month}_0.html'


class RevenueRows(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.rows = []
        self.row = None
        self.cell = None
        self.text = []

    def handle_starttag(self, tag, attrs):
        if tag == 'tr':
            self.row = []
        elif tag == 'td' and self.row is not None:
            self.cell = []

    def handle_data(self, data):
        self.text.append(data)
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag):
        if tag == 'td' and self.cell is not None and self.row is not None:
            self.row.append(''.join(self.cell).strip())
            self.cell = None
        elif tag == 'tr' and self.row is not None:
            self.rows.append(self.row)
            self.row = self.cell = None


def parse_history(raw, market, month):
    year, mon = map(int, month.split('-'))
    parser = RevenueRows()
    # Older MOPS HTML is Big5; some responses are UTF-8.
    for encoding in ('utf-8-sig', 'cp950'):
        try:
            html = raw.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:
        html = raw.decode('cp950', errors='replace')
    parser.feed(html)
    title = re.sub(r'\s+', '', ''.join(parser.text))
    if f'{market}公司{year-1911}年{mon}月份' not in title or '千元' not in title:
        raise ValueError(f'Unexpected historical report: {market} {month}')
    result = {}
    for cells in parser.rows:
        if len(cells) not in (10, 11) or not re.fullmatch(r'\d{4,6}', cells[0]):
            continue
        current, prior, prior_year = map(number, cells[2:5])
        yoy = number(cells[6])
        if current is None or current < 0:
            continue
        if cells[0] in result:
            raise ValueError(f'Duplicate historical revenue code: {cells[0]}')
        result[cells[0]] = (current, prior, prior_year, yoy)
    if len(result) < 300:
        raise ValueError(f'Incomplete historical report: {market} {month} ({len(result)})')
    return result


def backfill_history(stocks, latest, previous):
    """Bound network load; retry failed months without blocking fresh CSV."""
    completed = set(previous.get('history_completed', []))
    # First: next month's base, and the two preceding months needed for
    # actual rolling three-month YoY. Then gradually fill up to five years.
    offsets = [-11, -2, -1] + [n for n in range(-3, -60, -1) if n != -11]
    for market, path in [('上市', 'sii'), ('上櫃', 'otc')]:
        pending = [month_offset(latest, offset) for offset in offsets
                   if f'{market}:{month_offset(latest, offset)}' not in completed]
        for month in pending[:3]:
            year, mon = map(int, month.split('-'))
            url = HISTORY_URL.format(market=path, year=year-1911, month=mon)
            try:
                req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
                with urllib.request.urlopen(req, timeout=15) as response:
                    rows = parse_history(response.read(), market, month)
                for code, (current, prior, prior_year, yoy) in rows.items():
                    stock = stocks.get(code)
                    if not stock or stock['market'] != market:
                        continue
                    amounts = stock['amount_history']
                    for offset, value in [(0, current), (-1, prior), (-12, prior_year)]:
                        key = month_offset(month, offset)
                        if key >= month_offset(latest, -59) and value is not None and value >= 0:
                            amounts.setdefault(key, value)
                    if yoy is not None:
                        stock['yoy_history'].setdefault(month, yoy)
                    prior_key = month_offset(latest, -1)
                    if prior_key in stock['yoy_history']:
                        stock['previous_month'] = prior_key
                        stock['previous_yoy'] = stock['yoy_history'][prior_key]
                completed.add(f'{market}:{month}')
            except (OSError, ValueError) as exc:
                print(f'Historical revenue pending {market} {month}: {exc}')
    return sorted(key for key in completed if key.split(':')[1] >= month_offset(latest, -59))


def update(root: Path, public: Path, offline=False):
    seed = root / 'revenue-seed.json'
    if offline:
        data = json.loads(seed.read_text(encoding='utf-8'))
    else:
        stocks = {}
        for market, url in SOURCES.items():
            stocks.update(fetch_report(market, url))
        if len(stocks) < 1000:
            raise ValueError(f'Incomplete combined revenue report: {len(stocks)} stocks')
        months = sorted({stock['month'] for stock in stocks.values()})
        latest = months[-1]
        stocks = {code: stock for code, stock in stocks.items() if stock['month'] == latest}
        if len(stocks) < 1000:
            raise ValueError(f'Incomplete latest month: {latest} ({len(stocks)} stocks)')
        previous = json.loads(seed.read_text(encoding='utf-8')) if seed.exists() else {}
        if previous.get('month', '') > latest:
            raise ValueError('Revenue report older than existing snapshot')
        archive = dict(previous.get('history_archive', {}))
        archive.update(previous.get('stocks', {}))
        for code, stock in stocks.items():
            retain_history(archive.pop(code, {}), stock)
        # A month may be partially published; keep the last observations for
        # companies absent from this snapshot so later reports recover them.
        archive = {code: old for code, old in archive.items()
                   if old.get('month', '') >= month_offset(latest, -12)}
        completed = backfill_history(stocks, latest, previous)
        data = {
            'month': latest,
            'updated_at': datetime.now(timezone.utc).isoformat(timespec='seconds'),
            'sources': list(SOURCES.values()),
            'stocks': stocks,
            'history_archive': archive,
            'amount_unit': 'TWD_thousands',
            'historical_source': HISTORY_URL,
            'history_completed': completed,
        }
        seed.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    output = public / 'revenue-data.json'
    output.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    return data


if __name__ == '__main__':
    base = Path(__file__).resolve().parent
    result = update(base, base / 'dist')
    print(json.dumps({'month': result['month'], 'stocks': len(result['stocks'])}))


