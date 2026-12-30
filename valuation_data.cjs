// Official TWSE / TPEx closing valuation ratios, saved for the protected site.
const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const sources = {
  listed: 'https://openapi.twse.com.tw/v1/exchangeReport/BWIBBU_ALL',
  listedDaily: 'https://www.twse.com.tw/rwd/zh/afterTrading/BWIBBU_d',
  otc: 'https://www.tpex.org.tw/openapi/v1/tpex_mainboard_peratio_analysis',
};
const number = value => {
  const n = Number(String(value ?? '').replaceAll(',', '').trim());
  return Number.isFinite(n) && n > 0 ? n : null;
};
const date = value => {
  const raw = String(value ?? '').replace(/\D/g, '');
  if (raw.length !== 7 && raw.length !== 8) return null;
  const year = raw.length === 7 ? Number(raw.slice(0, 3)) + 1911 : Number(raw.slice(0, 4));
  const iso = `${year}-${raw.slice(-4, -2)}-${raw.slice(-2)}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : null;
};
async function fetchJson(url) {
  const response = await fetch(url, {signal: AbortSignal.timeout(30000), headers: {'User-Agent': 'AshiuPatternScreener/1.0'}});
  if (!response.ok) throw Error(`${url}: HTTP ${response.status}`);
  return response.json();
}
async function main() {
  const target = path.join(root, 'valuation-seed.json');
  const previous = fs.existsSync(target) ? JSON.parse(fs.readFileSync(target, 'utf8')) : {};
  const stocks = {...previous.stocks};
  const taiwanDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()).replace(/\D/g,'');
  const [listedResult,otcResult,dailyResult] = await Promise.allSettled([fetchJson(sources.listed),fetchJson(sources.otc),fetchJson(`${sources.listedDaily}?date=${taiwanDay}&selectType=ALL&response=json`)]);
  let listed=listedResult.status==='fulfilled'?listedResult.value:null;
  const daily=dailyResult.status==='fulfilled'?dailyResult.value:null;
  if(daily?.stat==='OK'&&Array.isArray(daily.data)&&daily.data.length>900&&Array.isArray(daily.fields)&&(!Array.isArray(listed)||date(daily.date)>=date(listed[0]?.Date))){
    const fields=daily.fields;
    listed=daily.data.map(values=>{const row=Object.fromEntries(fields.map((field,index)=>[field,values[index]]));return {Date:daily.date,Code:row['證券代號'],Name:row['證券名稱'],PEratio:row['本益比'],PBratio:row['股價淨值比']};});
  }
  const otc=otcResult.status==='fulfilled'?otcResult.value:null;
  let changed=0;
  for(const [market,rows,min] of [['上市',listed,900],['上櫃',otc,700]]){
    if(!Array.isArray(rows)||rows.length<min){console.warn(`${market} 官方估值暫缺，保留既有資料日`);continue;}
    const normalized={};
    for(const row of rows){
      const code=String(market==='上市'?row.Code:row.SecuritiesCompanyCode??'').trim(),day=date(row.Date);
      if(!/^\d{4}$/.test(code)||!day)continue;
      normalized[code]={market,date:day,pe:number(market==='上市'?row.PEratio:row.PriceEarningRatio),pb:number(market==='上市'?row.PBratio:row.PriceBookRatio)};
    }
    if(Object.keys(normalized).length<min){console.warn(`${market} 官方估值筆數不足`);continue;}
    for(const [code,row] of Object.entries(normalized)){
      if(stocks[code]?.date>row.date)continue;
      stocks[code]=row;changed++;
    }
  }
  if(Object.keys(stocks).length<1600)throw Error('Official valuation feed has too few valid stocks');
  if(!changed){console.warn('No newer official valuation reports; retained previous snapshot');return;}
  const temporary=target+'.tmp';
  fs.writeFileSync(temporary,JSON.stringify({updated_at:new Date().toISOString(),sources,stocks}));
  fs.renameSync(temporary,target);
  console.log(`Saved ${changed} refreshed official valuation records; retained ${Object.keys(stocks).length} total`);
}
main().catch(error=>{console.error(error);process.exitCode=1;});
