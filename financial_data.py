"""Official cumulative interim income statements, plus TWSE historical summaries.
All values are published (EPS in TWD, money in TWD thousands); no forecasts.
"""
import datetime as dt
import io
import gzip
import json
import math
import re
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LATEST = {
    '上市': 'https://openapi.twse.com.tw/v1/opendata/t187ap06_L_ci',
    '上櫃': 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap06_O_ci',
}
HISTORY = 'https://www.twse.com.tw/staticFiles/inspection/inspection/05/001/{year}Q{quarter}_C05001.zip'

def number(value):
    if isinstance(value, bool): return None
    s = str(value if value is not None else '').strip().replace(',', '')
    if s.startswith('(') and s.endswith(')'): s = '-' + s[1:-1]
    try:
        n = float(s)
        return n if math.isfinite(n) else None
    except (ValueError, TypeError): return None

def read_url(url):
    req = urllib.request.Request(url, headers={'User-Agent':'Mozilla/5.0 (Ashiu Stock official financial data)'})
    with urllib.request.urlopen(req, timeout=45) as res:
        return res.read()

def normalize_latest(rows, market):
    if not isinstance(rows, list) or len(rows) < (800 if market == '上市' else 600):
        raise ValueError(f'{market}: incomplete latest report')
    result = {}
    for row in rows:
        code = str(row.get('公司代號', row.get('SecuritiesCompanyCode', ''))).strip()
        year = str(row.get('年度', row.get('Year', '')))
        quarter = str(row.get('季別', row.get('Season', '')))
        if not re.fullmatch(r'\d{4}', code) or not year.isdigit() or quarter not in ('1','2','3','4'): continue
        year = int(year) + 1911 if int(year) < 1900 else int(year)
        if not 2000 <= year <= dt.date.today().year + 1: continue
        eps = number(row.get('基本每股盈餘（元）'))
        rev = number(row.get('營業收入'))
        op = number(row.get('營業利益（損失）'))
        net = number(row.get('淨利（淨損）歸屬於母公司業主'))
        # Only use the explicitly attributable profit; do not mix with consolidated total.
        if all(v is None for v in (eps,rev,op,net)): continue
        result[code] = (f'{year}Q{quarter}', [eps,rev,op,net])
    if len(result)<(800 if market=='上市' else 600): raise ValueError(f'{market}: insufficient normalized rows')
    return result

def read_twse_history(raw, year, quarter):
    import xlrd
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        filename = next((n for n in z.namelist() if n.upper().endswith('.XLS')), None)
        if not filename: raise ValueError('missing XLS')
        book = xlrd.open_workbook(file_contents=z.read(filename))
    sheet = book.sheet_by_name(f'{year}Q{quarter}')
    # Verify published headers and units before using fixed columns.
    if sheet.nrows < 850 or sheet.ncols < 15 or '千元' not in ' '.join(map(str,sheet.row_values(0))) or '營業收入' not in str(sheet.cell_value(2,2)) or '營業利益' not in str(sheet.cell_value(2,5)) or '稅後淨利' not in str(sheet.cell_value(2,9)) or '每股盈餘' not in str(sheet.cell_value(2,13)):
        raise ValueError('historical sheet format not recognized')
    if str(year) not in str(sheet.cell_value(5,2)) or str(year-1) not in str(sheet.cell_value(5,3)):
        raise ValueError('historical sheet years not aligned')
    result = {}
    for i in range(6,sheet.nrows):
        row=sheet.row_values(i)
        code=str(row[0]).strip()
        if code.endswith('.0'): code=code[:-2]
        if not re.fullmatch(r'\d{4}',code): continue
        result[code]={
            f'{year}Q{quarter}':[number(row[j]) for j in (13,2,5,9)],
            f'{year-1}Q{quarter}':[number(row[j]) for j in (14,3,6,10)]
        }
    if len(result)<850: raise ValueError('incomplete historical financials')
    return result

def update(root=ROOT, local_dir=None):
    target=root/'financial-seed.json.gz'
    prior=json.loads(gzip.decompress(target.read_bytes())) if target.exists() else {}
    stocks=prior.get('stocks',{})
    reports=prior.get('historical_reports',{})
    observed=prior.get('latest_reports',{})
    updated=[]
    for market,url in LATEST.items():
        try:
            raw=(local_dir/('twse.json' if market=='上市' else 'tpex.json')).read_bytes() if local_dir else read_url(url)
            rows=json.loads(raw); data=normalize_latest(rows,market)
            report_day=str(rows[0].get('出表日期',rows[0].get('Date','')))
            old_report=observed.get(market,{})
            if report_day and old_report.get('date','')>report_day: raise ValueError('older report snapshot')
            for code,(period,values) in data.items():
                old=stocks.get(code)
                if not old or old.get('market')!=market: old={'market':market,'periods':{}}
                old['periods'][period]=values
                stocks[code]=old
            observed[market]={'date':report_day,'period':max(p for p,_ in data.values()),'count':len(data),'url':url}
            updated.append(market)
        except Exception as exc:
            print(f'{market} latest financials unavailable; retaining prior snapshot: {exc}')
    if not updated and not stocks: raise RuntimeError('No verified financial snapshot')
    listed_period=observed.get('上市',{}).get('period')
    if listed_period:
        y,q=map(int,listed_period.split('Q'))
        targets={(y-1,q),(y-1,4)}
        for year,quarter in sorted(targets):
            key=f'{year}Q{quarter}'
            if key in reports: continue
            try:
                url=HISTORY.format(year=year,quarter=quarter)
                raw=(local_dir/f'twseQ{quarter}.zip').read_bytes() if local_dir else read_url(url)
                data=read_twse_history(raw,year,quarter)
                for code,periods in data.items():
                    record=stocks.get(code)
                    # Historical archives cannot establish current listing/category.
                    if not record or record.get('market')!='上市': continue
                    for period,values in periods.items():
                        record['periods'].setdefault(period,values)
                reports[key]={'url':url,'count':len(data)}
            except Exception as exc: print(f'{key} historical financials unavailable: {exc}')
    # Keep at most 12 quarters; dates are keys, not interpolated periods.
    for record in stocks.values():
        record['periods']={k:v for k,v in sorted(record['periods'].items())[-12:]}
    if not stocks: raise RuntimeError('No verified data')
    output={'schema':1,'updated_at':dt.datetime.now(dt.timezone.utc).isoformat(),'columns':['eps','revenue_thousands','operating_profit_thousands','parent_net_profit_thousands'],'latest_reports':observed,'historical_reports':reports,'stocks':stocks}
    tmp=target.with_suffix('.tmp');tmp.write_bytes(gzip.compress(json.dumps(output,ensure_ascii=False,separators=(',',':')).encode('utf-8'),mtime=0));tmp.replace(target)
    print(f'Saved {len(stocks)} verified financial records; updated {updated}; historical reports {list(reports)}')
    return output

if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser();parser.add_argument('--local-dir',type=Path);args=parser.parse_args()
    update(local_dir=args.local_dir)
