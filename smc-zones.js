let smcZonePeriod = 'day';
let smcZoneRequest = 0;
const smcMinuteCache = new Map();

function smcTick(price) {
  return price < 10 ? .01 : price < 50 ? .05 : price < 100 ? .1 : price < 500 ? .5 : price < 1000 ? 1 : 5;
}

function smcStamp(time) {
  return new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(time * 1000));
}

function smcClean(bars) {
  return bars.filter(b => [b.open, b.high, b.low, b.close].every(v => Number.isFinite(v) && v > 0) && b.high >= Math.max(b.open, b.close) && b.low <= Math.min(b.open, b.close)).map(b => ({ ...b, volume: Number.isFinite(b.volume) ? b.volume : 0 }));
}

function smcWeekly(daily) {
  const output = [];
  for (const bar of daily) {
    const date = new Date(`${bar.date}T04:00:00Z`);
    if (!Number.isFinite(date.getTime())) continue;
    const monday = new Date(date);
    monday.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
    const key = monday.toISOString().slice(0, 10);
    const last = output.at(-1);
    if (last?.key === key) {
      last.high = Math.max(last.high, bar.high);
      last.low = Math.min(last.low, bar.low);
      last.close = bar.close;
      last.volume += bar.volume;
      last.date = bar.date;
    } else output.push({ ...bar, key });
  }
  return output;
}

function smcMinutes(bars, period) {
  if (period === 5) return bars;
  const output = [];
  for (const bar of bars) {
    const local = new Date(bar.time * 1000 + 8 * 3600000);
    const day = local.toISOString().slice(0, 10);
    const minute = local.getUTCHours() * 60 + local.getUTCMinutes() - 540;
    const key = `${day}:${Math.floor(minute / period)}`;
    const last = output.at(-1);
    if (last?.key === key) {
      last.high = Math.max(last.high, bar.high);
      last.low = Math.min(last.low, bar.low);
      last.close = bar.close;
      last.volume += bar.volume;
    } else output.push({ ...bar, key });
  }
  return output;
}

function smcAtr(bars) {
  return bars.map((bar, i) => {
    if (i < 14) return null;
    let sum = 0;
    for (let j = i - 14; j < i; j++) {
      const prior = j ? bars[j - 1].close : bars[j].close;
      sum += Math.max(bars[j].high - bars[j].low, Math.abs(bars[j].high - prior), Math.abs(bars[j].low - prior));
    }
    return sum / 14;
  });
}

function smcSwings(bars, radius) {
  const highs = [], lows = [];
  for (let i = radius; i < bars.length - radius; i++) {
    let high = true, low = true;
    for (let j = i - radius; j <= i + radius; j++) {
      if (j === i) continue;
      if (bars[j].high >= bars[i].high) high = false;
      if (bars[j].low <= bars[i].low) low = false;
    }
    if (high) highs.push({ index: i, confirmed: i + radius, price: bars[i].high });
    if (low) lows.push({ index: i, confirmed: i + radius, price: bars[i].low });
  }
  return { highs, lows };
}

function smcAnalyze(raw, period) {
  const bars = smcClean(raw), radius = period === 'day' || period === 'week' ? 3 : period === '60' ? 4 : 5;
  if (bars.length < Math.max(22, radius * 2 + 6)) return { bars, zones: [], events: [], trend: '資料不足', period, radius, swings: { highs: [], lows: [] }, eq: null };
  const atr = smcAtr(bars), swings = smcSwings(bars, radius), zones = [], events = [];
  let high = null, low = null, trend = '未確認', brokenHigh = -1, brokenLow = -1;
  for (let i = 0; i < bars.length; i++) {
    for (const p of swings.highs.filter(x => x.confirmed === i)) {
      high = p;
      zones.push({ side: 'pressure', type: '結構高點', low: p.price - smcTick(p.price), high: p.price + smcTick(p.price), formed: p.index, created: i });
    }
    for (const p of swings.lows.filter(x => x.confirmed === i)) {
      low = p;
      zones.push({ side: 'support', type: '結構低點', low: p.price - smcTick(p.price), high: p.price + smcTick(p.price), formed: p.index, created: i });
    }
    const bar = bars[i], previous = i ? bars[i - 1] : null, delta = Math.max(smcTick(bar.close), (atr[i] || 0) * .05);
    if (previous && high && high.index > brokenHigh && previous.close <= high.price + delta && bar.close > high.price + delta) {
      const kind = trend === '空頭' ? 'CHoCH' : 'BOS';
      events.push({ kind, direction: '多', index: i, price: high.price });
      const displacement = atr[i] !== null && Math.abs(bar.close - bar.open) >= 1.2 * atr[i];
      if (displacement) {
        for (let j = i - 1; j >= Math.max(0, i - 10); j--) {
          if (bars[j].close < bars[j].open) { zones.push({ side: 'support', type: '多方 OB', low: bars[j].low, high: bars[j].high, formed: j, created: i }); break; }
        }
      }
      brokenHigh = high.index;
      trend = '多頭';
    }
    if (previous && low && low.index > brokenLow && previous.close >= low.price - delta && bar.close < low.price - delta) {
      const kind = trend === '多頭' ? 'CHoCH' : 'BOS';
      events.push({ kind, direction: '空', index: i, price: low.price });
      const displacement = atr[i] !== null && Math.abs(bar.close - bar.open) >= 1.2 * atr[i];
      if (displacement) {
        for (let j = i - 1; j >= Math.max(0, i - 10); j--) {
          if (bars[j].close > bars[j].open) { zones.push({ side: 'pressure', type: '空方 OB', low: bars[j].low, high: bars[j].high, formed: j, created: i }); break; }
        }
      }
      brokenLow = low.index;
      trend = '空頭';
    }
    if (i >= 2 && atr[i] !== null) {
      const upper = bars[i - 2].high, lower = bars[i - 2].low;
      if (bar.low - upper >= .1 * atr[i]) zones.push({ side: 'support', type: '多方 FVG', low: upper, high: bar.low, formed: i, created: i });
      if (lower - bar.high >= .1 * atr[i]) zones.push({ side: 'pressure', type: '空方 FVG', low: bar.high, high: lower, formed: i, created: i });
    }
    if (low && low.confirmed < i && bar.low < low.price - delta && bar.close > low.price) {
      const avg = i >= 20 ? bars.slice(i - 20, i).reduce((sum, b) => sum + b.volume, 0) / 20 : null;
      events.push({ kind: '掃低收回', direction: '多', index: i, price: low.price, volumeConfirmed: avg !== null && bar.volume >= 1.5 * avg });
    }
  }
  for (const z of zones) {
    let tests = 0, inside = false, invalidAt = null;
    for (let i = z.created + 1; i < bars.length; i++) {
      const bar = bars[i];
      if (z.side === 'support' ? bar.close < z.low : bar.close > z.high) { invalidAt = i; break; }
      const touches = bar.low <= z.high && bar.high >= z.low;
      if (touches && !inside) tests++;
      inside = touches;
    }
    z.tests = tests;
    z.invalidAt = invalidAt;
    z.status = invalidAt === null ? '有效' : '失效';
    z.period = period;
    z.formedAt = bars[z.formed]?.date || (bars[z.formed]?.time ? smcStamp(bars[z.formed].time) : '—');
  }
  const eq = high && low && high.price > low.price ? (high.price + low.price) / 2 : null;
  return { bars, zones, events, trend, period, radius, swings, eq };
}

function smcNearest(zones, close, side, count) {
  const active = zones.filter(z => z.status === '有效' && z.side === side && (side === 'support' ? z.low <= close : z.high >= close));
  active.sort((a, b) => {
    const ad = side === 'support' ? Math.max(0, close - a.high) : Math.max(0, a.low - close);
    const bd = side === 'support' ? Math.max(0, close - b.high) : Math.max(0, b.low - close);
    return ad - bd || (a.high - a.low) - (b.high - b.low) || b.created - a.created;
  });
  const result = [];
  for (const z of active) {
    if (result.some(other => Math.max(z.low, other.low) <= Math.min(z.high, other.high) && z.type === other.type)) continue;
    result.push(z);
    if (result.length === count) break;
  }
  return result;
}

function smcFocus(zone, atr) {
  if (!zone) return null;
  const width = zone.high - zone.low;
  const cap = Math.max(smcTick((zone.low + zone.high) / 2), atr > 0 ? atr * .5 : width * .25);
  const band = Math.min(width, cap);
  return zone.side === 'support'
    ? { low: zone.high - band, high: zone.high }
    : { low: zone.low, high: zone.low + band };
}

function smcCore(analyses, close) {
  const support = analyses.flatMap(a => a.zones).filter(z => z.status === '有效' && z.side === 'support' && z.low <= close && z.high >= close * .85);
  let best = null;
  for (let i = 0; i < support.length; i++) for (let j = i + 1; j < support.length; j++) {
    const a = support[i], b = support[j];
    if (a.period === b.period) continue;
    const low = Math.max(a.low, b.low), high = Math.min(a.high, b.high);
    if (low > high) continue;
    const candidate = { low, high, outerLow: Math.min(a.low, b.low), outerHigh: Math.max(a.high, b.high), sources: [a, b] };
    if (!best || Math.abs(close - high) < Math.abs(close - best.high)) best = candidate;
  }
  return best;
}

function smcSvg(analysis, displayed, core, atr, zoom = {width:1,height:1}) {
  const bars = analysis.bars.slice(-72), offset = analysis.bars.length - bars.length;
  if (bars.length < 5) return '';
  const w = Math.round(920*zoom.width), h = Math.round(340*zoom.height), left = 16, right = 124, top = 18, bottom = h-36, plotRight = w - right;
  const close = bars.at(-1).close;
  const visibleZones = displayed.filter(z => z.high >= Math.min(...bars.map(b => b.low)) * .9 && z.low <= Math.max(...bars.map(b => b.high)) * 1.1);
  const prices = bars.flatMap(b => [b.high, b.low]).concat(visibleZones.flatMap(z => [z.low, z.high]));
  if (core) prices.push(core.low, core.high);
  let low = Math.min(...prices), high = Math.max(...prices), pad = (high - low) * .07 || high * .01;
  low -= pad; high += pad;
  const y = v => bottom - (v - low) / (high - low) * (bottom - top), step = (plotRight - left) / bars.length;
  let svg = '';
  for (let i = 0; i < 4; i++) {
    const p = low + (high - low) * i / 3;
    svg += `<path d="M${left} ${y(p)}H${plotRight}" stroke="#253343" stroke-width="1"/><text x="${plotRight + 8}" y="${y(p) + 4}" fill="#9eacbb" font-size="12">${fmt(p)}</text>`;
  }
  for (const z of visibleZones) {
    const x = left + Math.max(0, z.created - offset) * step;
    const color = z.side === 'support' ? '#3baed6' : '#d678b4';
    const focus = smcFocus(z, atr), yy = y(z.high), height = Math.max(3, y(z.low) - yy);
    svg += `<rect x="${x}" y="${yy}" width="${plotRight - x}" height="${height}" fill="${color}" fill-opacity=".045" stroke="${color}" stroke-opacity=".5" stroke-dasharray="4 4" rx="2"><title>${z.type} 完整區 ${fmt(z.low)}–${fmt(z.high)} · ${z.formedAt}</title></rect>`;
    svg += `<rect x="${x}" y="${y(focus.high)}" width="${plotRight - x}" height="${Math.max(3, y(focus.low) - y(focus.high))}" fill="${color}" fill-opacity=".26" stroke="${color}" stroke-opacity=".9" rx="2"><title>觀察帶 ${fmt(focus.low)}–${fmt(focus.high)}</title></rect>`;
    const edge = z.side === 'support' ? z.low : z.high;
    svg += `<text x="${plotRight + 8}" y="${y(focus.high) + 12}" fill="${color}" font-size="11">${z.side === 'support' ? '支' : '壓'} ${fmt(focus.low)}–${fmt(focus.high)}</text>`;
    svg += `<text x="${plotRight + 8}" y="${y(edge) + (z.side === 'support' ? 13 : -4)}" fill="#8e9ca9" font-size="10">失效 ${fmt(edge)}</text>`;
  }
  if (core) svg += `<rect x="${left}" y="${y(core.high)}" width="${plotRight - left}" height="${Math.max(3, y(core.low) - y(core.high))}" fill="#4ed9a3" fill-opacity=".16" stroke="#4ed9a3" stroke-width="1.2" stroke-dasharray="5 4"><title>跨週期核心共振 ${fmt(core.low)}–${fmt(core.high)}</title></rect>`;
  bars.forEach((bar, i) => {
    const x = left + (i + .5) * step, color = bar.close >= bar.open ? '#e6657d' : '#69c4a7';
    svg += `<g><title>${bar.date || smcStamp(bar.time)} 開 ${fmt(bar.open)} 高 ${fmt(bar.high)} 低 ${fmt(bar.low)} 收 ${fmt(bar.close)}</title><path d="M${x} ${y(bar.high)}V${y(bar.low)}" stroke="${color}"/><rect x="${x - step * .27}" y="${Math.min(y(bar.open), y(bar.close))}" width="${Math.max(2, step * .54)}" height="${Math.max(1.5, Math.abs(y(bar.open) - y(bar.close)))}" fill="${color}"/></g>`;
  });
  svg += `<path d="M${left} ${y(close)}H${plotRight}" stroke="#edb969" stroke-width="1.2" stroke-dasharray="3 5"/><text x="${plotRight + 8}" y="${y(close) - 5}" fill="#edb969" font-size="12" font-weight="700">現價 ${fmt(close)}</text>`;
  svg += `<text x="${left}" y="${h - 7}" fill="#9eacbb" font-size="11">${bars[0].date || smcStamp(bars[0].time)}</text><text x="${plotRight}" y="${h - 7}" text-anchor="end" fill="#9eacbb" font-size="11">${bars.at(-1).date || smcStamp(bars.at(-1).time)}</text>`;
  return `<div class="smc-zone-plot"><svg style="width:${w}px;height:${h}px" viewBox="0 0 ${w} ${h}" role="img" aria-label="${analysis.period} K 棒及支撐壓力區間">${svg}</svg></div>`;
}

function smcRender(stock, minuteBars = null) {
  const el = document.getElementById('smc-zone-content');
  if (!el) return;
  const daily = smcAnalyze(stock.bars, 'day'), weekly = smcAnalyze(smcWeekly(stock.bars), 'week');
  const analyses = [daily, weekly];
  if (minuteBars) for (const n of [5, 15, 30, 60]) analyses.push(smcAnalyze(smcDiagnosisCompleted(minuteBars, n), String(n)));
  const selected = analyses.find(a => a.period === smcZonePeriod);
  if (!selected || selected.bars.length < 22) { el.innerHTML = '<p class="smc-zone-pending">此週期完整 K 棒 '+(selected?.bars.length || 0)+' / 22 根，資料不足，無法確認結構與支撐壓力。</p>'; return; }
  const close = selected.bars.at(-1)?.close;
  if (!Number.isFinite(close)) { el.innerHTML = '<p>目前沒有足夠的 K 棒資料。</p>'; return; }
  const supports = smcNearest(selected.zones, close, 'support', 2), pressures = smcNearest(selected.zones, close, 'pressure', 1);
  const displayed = [...supports, ...pressures];
  const atr = smcAtr(selected.bars).at(-1) || 0;
  const core = smcCore(analyses, close);
  const fmtRange = z => z ? `${fmt(z.low)}–${fmt(z.high)}` : '尚未確認';
  const focusRange = z => fmtRange(smcFocus(z, atr));
  const allZones = analyses.flatMap(a => a.zones).sort((a, b) => (a.status === '有效' ? 0 : 1) - (b.status === '有效' ? 0 : 1) || Math.abs(close - (a.low + a.high) / 2) - Math.abs(close - (b.low + b.high) / 2));
  const rows = allZones.slice(0, 80);
  const sourceRows = rows.map(z => {
    const gap = z.side === 'support' ? (close / z.high - 1) * 100 : (z.low / close - 1) * 100;
    return `<tr><td>${z.period === 'day' ? '日 K' : z.period === 'week' ? '週 K' : z.period + ' 分 K'}</td><td>${z.type}</td><td>${fmtRange(z)}</td><td>${esc(z.formedAt)}</td><td>${z.tests}</td><td class="${z.status === '有效' ? 'valid' : 'invalid'}">${z.status}</td><td>${(gap >= 0 ? '+' : '') + fmt(gap)}%</td></tr>`;
  }).join('');
  const latestEvent = selected.events.at(-1);
  const signal = latestEvent && latestEvent.index >= selected.bars.length - 8 ? `${latestEvent.kind} ${latestEvent.direction}${latestEvent.kind === '掃低收回' && latestEvent.volumeConfirmed ? '（放量）' : ''} · ${selected.bars[latestEvent.index]?.date || smcStamp(selected.bars[latestEvent.index].time)}` : '近期無已確認結構訊號';
  el.innerHTML = `<div class="smc-zone-metrics"><span>結構方向<strong>${selected.trend}</strong></span><span>最近支撐觀察帶<strong>${focusRange(supports[0])}</strong></span><span>最近壓力觀察帶<strong>${focusRange(pressures[0])}</strong></span><span>核心共振（不同週期價格重疊）<strong>${core ? fmt(core.low) + '–' + fmt(core.high) : '尚未形成'}</strong></span></div><div class="smc-zoom-host"></div><p class="smc-zone-signal">${signal}${selected.eq !== null ? ` · EQ ${fmt(selected.eq)} · ${close < selected.eq ? '折價區' : '溢價區'}` : ''}</p><details class="smc-zone-sources"><summary>查看完整結構區與失效紀錄（${rows.length} / ${allZones.length}）</summary><div class="smc-zone-table-wrap"><table><thead><tr><th>週期</th><th>來源</th><th>完整區</th><th>形成時間</th><th>回測</th><th>狀態</th><th>距現價</th></tr></thead><tbody>${sourceRows}</tbody></table></div></details><p class="smc-zone-note">實色窄帶是先觀察的價格；淡色虛線框是完整結構區。支撐看上緣先測、收盤跌破下緣才判失效；壓力看下緣先測、收盤站上上緣才判失效。觀察帶最多取半個 ATR，完整區及失效價保留原始計算。日 K／週 K 用盤後資料，分 K 優先使用近一個月 5 分 K 合成（來源不足時可能縮短）；波段點需右側 K 棒完成才確認。區間是規則估算，非實際委託單或交易建議。</p>`;
  const chartHost=el.querySelector('.smc-zoom-host');
  function draw(zoom={width:1,height:1,scrollRatio:0}){
    chartHost.innerHTML=smcSvg(selected,displayed,core,atr,zoom);
    const plot=chartHost.querySelector('.smc-zone-plot');if(!plot)return;
    plot.scrollLeft=Math.max(0,plot.scrollWidth-plot.clientWidth)*zoom.scrollRatio;
    attachDetailChartPinch(plot,zoom,draw);
  }
  draw();
}

async function renderSmcZones(stock) {
  const request = ++smcZoneRequest;
  document.querySelectorAll('[data-smc-zone-period]').forEach(button => {
    button.classList.toggle('active', button.dataset.smcZonePeriod === smcZonePeriod);
    button.setAttribute('aria-pressed', String(button.dataset.smcZonePeriod === smcZonePeriod));
    button.onclick = () => { smcZonePeriod = button.dataset.smcZonePeriod; renderSmcZones(stock); };
  });
  if (smcZonePeriod === 'day' || smcZonePeriod === 'week') { smcRender(stock, smcMinuteCache.get(`${stock.code}:${stock.market}`)?.bars); return; }
  const el = document.getElementById('smc-zone-content');
  el.innerHTML = '<p class="smc-zone-pending">正在載入分 K 資料…</p>';
  const key = `${stock.code}:${stock.market}`;
  let data = smcMinuteCache.get(key);
  try {
    if (!data || Date.now() - data.loaded > 120000) data = await smcLoadMinutes(stock);
    if (request === smcZoneRequest) smcRender(stock, data.bars);
  } catch (error) {
    if (request === smcZoneRequest) el.innerHTML = `<p class="smc-zone-pending">${esc(error.message || '分 K 載入失敗')}。日 K 與週 K 仍可查看。</p>`;
  }
}



/* Stock diagnosis: confirmed intraday bars and exact cross-timeframe overlap. */
const smcMinutePending = new Map();
async function smcLoadMinutes(stock) {
  const key = `${stock.code}:${stock.market}`, cached = smcMinuteCache.get(key);
  if (cached && Date.now() - cached.loaded < 120000) return cached;
  if (smcMinutePending.has(key)) return smcMinutePending.get(key);
  const pending = (async () => {
    const response = await fetch(`/api/intraday?code=${encodeURIComponent(stock.code)}&market=${encodeURIComponent(stock.market)}&range=1mo`, {credentials:'same-origin',signal:AbortSignal.timeout(20000)});
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || '分 K 載入失敗');
    const bars=smcClean(body.bars || []).filter(b=>Number.isFinite(b.time)).sort((a,b)=>a.time-b.time);
    if(!bars.length)throw new Error('分 K 來源沒有有效資料');
    const data={bars,loaded:Date.now(),source:body.source||'既有分 K 資料源',range:body.range||null};
    smcMinuteCache.set(key,data);
    return data;
  })();
  smcMinutePending.set(key,pending);
  try{return await pending;}finally{smcMinutePending.delete(key);}
}
function smcTaipeiDay(time){
  return new Date((time+8*3600)*1000).toISOString().slice(0,10);
}
function smcDiagnosisCompleted(raw, period, now=Date.now()){
  const groups=new Map();
  const clean=smcClean(raw||[]).filter(b=>Number.isFinite(b.time)&&b.time>0).sort((a,b)=>a.time-b.time);
  for(const b of clean){
    const local=new Date((b.time+8*3600)*1000),minute=local.getUTCHours()*60+local.getUTCMinutes()-540;
    if(minute<0||minute>=270||minute%5!==0||local.getUTCSeconds()!==0)continue;
    const start=Math.floor(minute/period)*period,end=Math.min(start+period,270);
    const key=local.toISOString().slice(0,10)+':'+start;
    if(!groups.has(key))groups.set(key,{bars:new Map(),start,end});
    groups.get(key).bars.set(minute,b);
  }
  const output=[];
  for(const group of groups.values()){
    const {bars,start,end}=group,first=bars.get(start);
    if(!first||first.time*1000+(end-start)*60000>now||bars.size!==(end-start)/5)continue;
    const values=[];for(let m=start;m<end;m+=5){if(bars.has(m))values.push(bars.get(m));}
    if(values.length!==(end-start)/5)continue;
    const b=period===5?values[0]:smcMinutes(values,period)[0];
    output.push({...b,endTime:first.time+(end-start)*60});
  }
  return output.sort((a,b)=>a.time-b.time);
}
// Exact intersection of currently valid zones, with one source per timeframe.
function smcDiagnosisConfluence(models,close,side,limit=3){
  if(!Number.isFinite(close)||close<=0)return [];
  const zones=models.flatMap(a=>a.zones||[]).filter(z=>['5','15','30','60'].includes(String(z.period))&&z.status==='有效'&&z.side===side&&Number.isFinite(z.low)&&Number.isFinite(z.high)&&z.low>0&&z.low<=z.high&&(side==='support'?z.low<=close&&z.high>=close*.85:z.high>=close&&z.low<=close*1.15));
  const endpoints=[...new Set(zones.flatMap(z=>[z.low,z.high]))],matches=new Map();
  for(const point of endpoints){
    const byPeriod=new Map();
    for(const zone of zones){
      if(zone.low>point||zone.high<point)continue;
      const k=String(zone.period),old=byPeriod.get(k);
      if(!old||zone.high-zone.low<old.high-old.low||(zone.high-zone.low===old.high-old.low&&zone.created>old.created))byPeriod.set(k,zone);
    }
    if(byPeriod.size<2)continue;
    const sources=[...byPeriod.values()].sort((a,b)=>Number(b.period)-Number(a.period));
    const low=Math.max(...sources.map(z=>z.low)),high=Math.min(...sources.map(z=>z.high));
    if(low>high)continue;
    const distance=(side==='support'?Math.max(0,close-high):Math.max(0,low-close))/close*100;
    const key=[low,high,...sources.map(z=>z.period)].join(':');
    matches.set(key,{low,high,sources,periods:sources.map(z=>String(z.period)),distance});
  }
  const ordered=[...matches.values()].sort((a,b)=>b.periods.length-a.periods.length||a.distance-b.distance||(a.high-a.low)-(b.high-b.low));
  const result=[];
  for(const z of ordered){
    if(result.some(x=>Math.max(x.low,z.low)<=Math.min(x.high,z.high)))continue;
    result.push(z);if(result.length>=limit)break;
  }
  return result;
}
// Keep confirmed confluence first; fill remaining slots with individual valid zones.
function smcDiagnosisDisplay(intraday,higher,close,side,limit=3){
  if(!Number.isFinite(close)||close<=0||limit<=0)return [];
  const result=smcDiagnosisConfluence(intraday,close,side,limit);
  const overlaps=(a,b)=>Math.max(a.low,b.low)<=Math.min(a.high,b.high);
  const candidates=models=>models.flatMap(m=>m.zones||[]).filter(z=>
    z.status==='有效'&&z.side===side&&Number.isFinite(z.low)&&Number.isFinite(z.high)&&
    z.low>0&&z.low<=z.high&&(side==='support'?z.low<=close:z.high>=close))
    .map(z=>({low:z.low,high:z.high,periods:[String(z.period)],sources:[z],
      distance:(side==='support'?Math.max(0,close-z.high):Math.max(0,z.low-close))/close*100}))
    .sort((a,b)=>a.distance-b.distance||(a.high-a.low)-(b.high-b.low)||
      (b.sources[0].created||0)-(a.sources[0].created||0));
  const minutes=candidates(intraday);
  // Daily/weekly are fallback references, never counted as intraday confluence.
  const singles=minutes.length?minutes:candidates(higher);
  for(const zone of singles){
    if(result.length>=limit)break;
    if(result.some(other=>overlaps(other,zone)))continue;
    result.push(zone);
  }
  return result;
}
function smcDiagnosisModel(stock,raw,now=Date.now()){
  const daily=stock.bars||[],dailyDate=daily.at(-1)?.date||'',dailyClose=daily.at(-1)?.close;
  const completed=smcDiagnosisCompleted(raw,5,now),latest=completed.at(-1);
  const minuteDate=latest?smcTaipeiDay(latest.time):null;
  const stale=!!(minuteDate&&dailyDate&&minuteDate<dailyDate);
  const intraday=latest&&!stale?['60','30','15','5'].map(period=>{
    const bars=period==='5'?completed:smcDiagnosisCompleted(raw,Number(period),now);
    return smcAnalyze(bars,period);
  }):[];
  const close=latest&&!stale?latest.close:dailyClose;
  const higher=[smcAnalyze(daily,'day'),smcAnalyze(smcWeekly(daily),'week')];
  // Defense is a separate end-of-day view. Never select its levels using a later intraday price.
  const asOfDaily=completed.filter(b=>smcTaipeiDay(b.time)<=dailyDate);
  const sameSession=asOfDaily.length&&smcTaipeiDay(asOfDaily.at(-1).time)===dailyDate;
  const dailyIntraday=minuteDate===dailyDate?intraday:sameSession?['60','30','15','5'].map(period=>smcAnalyze(period==='5'?asOfDaily:smcDiagnosisCompleted(asOfDaily,Number(period),now),period)):[];
  const dailyReferenceSupport=smcDiagnosisDisplay(dailyIntraday,higher,dailyClose,'support');
  const analyses=[...higher,...intraday];
  const rows=analyses.map(a=>({period:a.period,count:a.bars.length,trend:a.trend,
    support:smcNearest(a.zones,close,'support',1)[0]||null,
    pressure:smcNearest(a.zones,close,'pressure',1)[0]||null}));
  return {close,dailyDate,dailyReferenceClose:dailyClose,dailyReferenceSupport,minuteDate,minuteStart:completed.length?smcTaipeiDay(completed[0].time):null,minuteEnd:latest?.endTime||null,stale,hasMinutes:!!(latest&&!stale),rows,
    support:smcDiagnosisConfluence(intraday,close,'support'),
    pressure:smcDiagnosisConfluence(intraday,close,'pressure'),
    displaySupport:smcDiagnosisDisplay(intraday,higher,close,'support'),
    displayPressure:smcDiagnosisDisplay(intraday,higher,close,'pressure')};
}
