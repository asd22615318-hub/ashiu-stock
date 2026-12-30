// Asset release 2026-12-02: post-market warrant top-20 rankings.
import { CNN_SOURCE, CNN_ARCHIVE, normalizeFearGreed } from './fear-greed-data.mjs';
import { latestTxQuote } from './tx-quote.mjs';
import { checkClosingQuotes, updateHealth } from './quote-watchdog.mjs';
const encoder = new TextEncoder();
const sessionCookie = '__Host-ashiu_session';
const lifetime = 8 * 60 * 60;
const hex = bytes => Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
async function equal(a, b) {
  const digest = value => crypto.subtle.digest('SHA-256', encoder.encode(value));
  const [left, right] = await Promise.all([digest(a), digest(b)]);
  const l = new Uint8Array(left), r = new Uint8Array(right);
  let difference = 0;
  for (let i = 0; i < l.length; i++) difference |= l[i] ^ r[i];
  return difference === 0;
}
async function sign(value, password) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(value)));
}
function loginPage(headers, failed = false) {
  return new Response(`<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="ashiu-ui-revision" content="20261012-202"><meta name="viewport" content="width=device-width,initial-scale=1"><title>阿修型態研選｜登入</title><style>body{margin:0;background:#10151d;color:#ffe3a0;font-family:system-ui,"Microsoft JhengHei",sans-serif;display:grid;place-items:center;min-height:100vh}main{width:min(360px,80vw);padding:32px;border:1px solid #876a3e;border-radius:24px;background:#202120}h1{font-size:26px}p{color:#b9c5c0;line-height:1.7}label{display:block;margin:24px 0 8px}input,button{box-sizing:border-box;width:100%;font-size:18px;padding:12px;border-radius:10px}input{background:#13241f;color:white;border:1px solid #527268}button{margin-top:20px;background:#50d3bd;border:0;color:#112b25;cursor:pointer}.error{color:#ffb276}</style><main><h1>阿修型態研選</h1><p>請輸入共用密碼以查看選股資訊。</p>${failed?'<p class="error" role="alert">密碼不正確，請再試一次。</p>':''}<form method="post" action="/__login"><label for="password">共用密碼</label><input id="password" name="password" type="password" autocomplete="current-password" required maxlength="256"><button type="submit">登入</button></form></main></html>`, { status: failed ? 401 : 200, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" } });
}
// Authentication precedes every asset request; no public origin proxy is used.
export default {
  async scheduled(event, env) {
    console.log('Daily update backup:', await checkClosingQuotes(event.scheduledTime, env));
  },
  async fetch(request, env) {
    const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' };
    if (!env.SHARED_PASSWORD) return new Response('Password protection is not configured.', { status: 503, headers });
    const url = new URL(request.url);
    if (url.protocol !== 'https:') return new Response('HTTPS required.', { status: 400, headers });
    const now = Math.floor(Date.now() / 1000);
    if (url.pathname === '/__login' && request.method === 'POST') {
      if (request.headers.get('Origin') !== url.origin) return new Response('Invalid origin.', { status: 403, headers });
      const body = await request.text();
      if (body.length > 4096) return new Response('Request too large.', { status: 413, headers });
      const supplied = new URLSearchParams(body).get('password') || '';
      if (!await equal(supplied, env.SHARED_PASSWORD)) return loginPage(headers, true);
      const payload = (now + lifetime) + '.' + hex(crypto.getRandomValues(new Uint8Array(16)));
      const token = payload + '.' + await sign(payload, env.SHARED_PASSWORD);
      return new Response(null, { status: 303, headers: { ...headers, Location: '/', 'Set-Cookie': `${sessionCookie}=${token}; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=${lifetime}` } });
    }
    const token = (request.headers.get('Cookie') || '').split(';').map(s => s.trim()).find(s => s.startsWith(sessionCookie + '='))?.slice(sessionCookie.length + 1) || '';
    const parts = token.split('.');
    const expiry = Number(parts[0]);
    const valid = parts.length === 3 && /^\d+$/.test(parts[0]) && /^[a-f0-9]{32}$/.test(parts[1]) && /^[a-f0-9]{64}$/.test(parts[2]) && expiry > now && expiry <= now + lifetime && await equal(parts[2], await sign(parts[0] + '.' + parts[1], env.SHARED_PASSWORD));
    if (!valid) return url.pathname === '/' && ['GET', 'HEAD'].includes(request.method) ? loginPage(headers) : new Response('Sign in required.', { status: 401, headers });
    if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed.', { status: 405, headers });
    if (url.pathname === '/api/update-health') {
      try {
        const health = await updateHealth(env);
        return Response.json(health, { status: health.healthy ? 200 : 503, headers });
      } catch {
        return Response.json({ healthy: false, authorization: 'unavailable' }, { status: 503, headers });
      }
    }
    if (url.pathname === '/api/tx-quote') {
      const key=new Request(url.origin+'/__internal_tx_quote_v1');
      try {
        const cached=await caches.default.match(key);
        if(cached)return new Response(cached.body,{headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
        const quote=await latestTxQuote();
        await caches.default.put(key,new Response(JSON.stringify(quote),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=30'}}));
        return Response.json(quote,{headers});
      }catch(error){return Response.json({error:error.message||'台指近全報價暫時無法取得'},{status:502,headers});}
    }
    if (url.pathname === '/api/world') {
      const allowed = new Set(['^DJI','^GSPC','^IXIC','^NDX','^SOX','^RUT','^VIX','NVDA','AAPL','MSFT','GOOGL','AMZN','META','TSLA','AVGO','AMD','MU','INTC','QCOM','ASML','ARM','ORCL','SMCI','TSM','UMC','ASX','CHT','^N225','^HSI','000001.SS','^KS11','^FTSE','^GDAXI','^FCHI','TWD=X','JPY=X','^TNX','GC=F','CL=F','BTC-USD']);
      const symbol = url.searchParams.get('symbol') || '';
      if (!allowed.has(symbol)) return Response.json({ error: '不支援的國際商品代號' }, { status: 400, headers });
      let errorMessage = '國際行情讀取失敗';
      for (const host of ['query1.finance.yahoo.com', 'query2.finance.yahoo.com']) {
        try {
          const upstream = await fetch(`https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1y`, {
            headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
            signal: AbortSignal.timeout(8000),
            cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 300, '300-599': -1 } }
          });
          if (!upstream.ok) throw new Error(`行情來源回應 ${upstream.status}`);
          const result = (await upstream.json())?.chart?.result?.[0];
          const quote = result?.indicators?.quote?.[0];
          const bars = (result?.timestamp || []).map((time,i) => ({ time, close: quote?.close?.[i] })).filter(b => Number.isFinite(b.close) && b.close > 0);
          const regular = result?.meta?.currentTradingPeriod?.regular;
          const last = bars.at(-1);
          if (last && regular?.start && regular?.end && Date.now()/1000 < regular.end && last.time >= regular.start && last.time < regular.end) bars.pop();
          if (!bars.length) throw new Error('暫無有效收盤資料');
          return Response.json({ symbol, currency: result.meta?.currency || '', exchangeTimezone: result.meta?.exchangeTimezoneName || '', source: 'Yahoo Finance', bars }, { headers });
        } catch (error) {
          errorMessage = error.message || errorMessage;
        }
      }
      return Response.json({ symbol, error: errorMessage }, { status: 502, headers });
    }
    if (url.pathname === '/api/fear-greed') {
      for (const source of [CNN_SOURCE,CNN_ARCHIVE]) {
        try {
          const upstream=await fetch(source,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(source===CNN_SOURCE?8000:10000),cf:{cacheTtl:1800,cacheEverything:true}});
          if(!upstream.ok)continue;
          const data=normalizeFearGreed(await upstream.json(),source);
          return Response.json(data,{headers:{...headers,'Cache-Control':'private, max-age=1800'}});
        }catch{}
      }
      return Response.json({error:'恐懼貪婪指數來源暫時無法取得'},{status:502,headers});
    }
    if (url.pathname === '/api/margin-maintenance') {
      try {
        const source='https://www.twse.com.tw/rwd/zh/marginTrading/BFIJ3U_TREND?days=120&response=json';
        const upstream=await fetch(source,{headers:{'User-Agent':'Mozilla/5.0',Accept:'application/json'},signal:AbortSignal.timeout(15000),cf:{cacheTtl:1800,cacheEverything:true}});
        if(!upstream.ok)throw new Error('官方維持率資料暫時無法讀取');
        const raw=await upstream.json();
        if(raw.stat!=='OK'||!Array.isArray(raw.data))throw new Error('官方維持率格式已變更');
        const rows=raw.data.filter(r=>/^\d{8}$/.test(r.date)&&Number.isFinite(r.keepRate)&&r.keepRate>0).map(r=>({date:r.date.slice(0,4)+'-'+r.date.slice(4,6)+'-'+r.date.slice(6,8),value:r.keepRate})).sort((a,b)=>a.date.localeCompare(b.date)).slice(-120);
        if(!rows.length)throw new Error('官方維持率資料尚未公布');
        return Response.json({version:1,source,scope:'全市場融資融券合併擔保維持率',rows},{headers:{...headers,'Cache-Control':'private, max-age=1800'}});
      }catch(error){return Response.json({error:error.message||'維持率讀取失敗'},{status:502,headers});}
    }
    if (url.pathname === '/api/futchip') {
      try {
        const upstream = await fetch('https://zhuang.tw/futchip', {
          headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'text/html' },
          signal: AbortSignal.timeout(15000), cf: { cacheTtl: 600, cacheEverything: true }
        });
        if (!upstream.ok) throw new Error('參考來源暫時無法讀取');
        const html = await upstream.text();
        const match = html.match(/var ALL = (\[.*?\]);/s);
        if (!match) throw new Error('來源格式已變更');
        const fields = ['d','i','o','tO','tL','tS','mO','mL','mS','fx','it','dl','fc','fp','pv','po','sf','st','sd','sa','mt','mo'];
        const rows = JSON.parse(match[1]).filter(r => /^\d{4}-\d{2}-\d{2}$/.test(r.d) && Number.isFinite(r.i)).map(r => Object.fromEntries(fields.filter(k => k === 'd' || Number.isFinite(r[k])).map(k => [k,r[k]]))).sort((a,b) => a.d.localeCompare(b.d));
        if (rows.length < 20) throw new Error('來源資料不足');
        return Response.json({ source: 'https://zhuang.tw/futchip', built: html.match(/var BUILT = '([^']+)'/)?.[1] || '', rows }, { headers: { ...headers, 'Cache-Control': 'private, max-age=600' } });
      } catch (error) {
        return Response.json({ error: error.message || '籌碼資料更新失敗' }, { status: 502, headers });
      }
    }
    if (url.pathname === '/api/intraday') {
      const code = url.searchParams.get('code') || '';
      const market = url.searchParams.get('market') || '';
      if (!/^\d{4,6}$/.test(code) || !['上市', '上櫃'].includes(market)) return Response.json({ error: '股票代號或市場無效' }, { status: 400, headers });
      const symbol = code + (market === '上櫃' ? '.TWO' : '.TW');
      const requestedRange = url.searchParams.get('range') || '5d';
      if (!['5d','1mo'].includes(requestedRange)) return Response.json({ error: '不支援的分 K 歷史範圍' }, { status: 400, headers });
      // Only SMC requests a month; keep existing short-range callers unchanged.
      let errorMessage = '分 K 載入失敗';
      for (const range of requestedRange === '1mo' ? ['1mo','5d'] : ['5d']) {
        try {
          const upstream = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=5m&range=${range}&includePrePost=false`, {
            headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(8000),
            cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 120, '300-599': -1 } }
          });
          if (!upstream.ok) throw new Error('分 K 來源暫時無法使用');
          const result = (await upstream.json())?.chart?.result?.[0];
          const quote = result?.indicators?.quote?.[0], times = result?.timestamp || [];
          if (!quote || !times.length) throw new Error('目前沒有分 K 資料');
          const bars = times.map((time, i) => ({ time, open: quote.open?.[i], high: quote.high?.[i], low: quote.low?.[i], close: quote.close?.[i], volume: quote.volume?.[i] })).filter(b => Number.isFinite(b.time) && Number.isFinite(b.open) && Number.isFinite(b.high) && Number.isFinite(b.low) && Number.isFinite(b.close) && Number.isFinite(b.volume) && b.volume >= 0 && b.high >= b.low);
          if (!bars.length) throw new Error('目前沒有有效分 K 資料');
          return Response.json({ symbol, source: 'Yahoo Finance', interval: '5m', range, requestedRange, bars }, { headers: { ...headers, 'Cache-Control': 'private, max-age=120' } });
        } catch (error) { errorMessage = error.message || '分 K 載入失敗'; }
      }
      return Response.json({ error: errorMessage }, { status: 502, headers });
    }
    const asset = await env.ASSETS.fetch(request);
    const response = new Response(asset.body, asset);
    for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
    // Never reuse an HTTP-cached market snapshot after a new official close is published.
    if (url.pathname === '/market-data.json.gz' && asset.ok) response.headers.set('Cache-Control', 'private, no-store, max-age=0');
    return response;
  }
};

















