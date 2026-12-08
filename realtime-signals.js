/* Fubon loopback feed. Intraday candles never replace the published daily snapshot. */
(() => {
  'use strict';
  const patterns=[['panther','黑豹'],['dance','黑飛舞'],['extremeDance','極限黑飛舞'],['dragon','極限黑龍'],['shadow','神下影'],['nearCross','即將穿惡'],['swordDance','劍飛舞'],['sword','紅劍']];
  const local='http://127.0.0.1:18765', storageKey='ashiu-realtime-watch-v1';
  const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num=v=>Number.isFinite(v)?v.toLocaleString('zh-TW',{maximumFractionDigits:2}):'—';
  const dateOf=ms=>new Date(ms+28800000).toISOString().slice(0,10);
  function clock(ms=Date.now()){
    const d=new Date(ms+28800000),minute=d.getUTCHours()*60+d.getUTCMinutes();
    return {date:dateOf(ms),open:d.getUTCDay()>0&&d.getUTCDay()<6&&minute>=540&&minute<810};
  }
  function prepare(base,quote,now,expectedPrior){
    if(!base||!quote||quote.code!==base.code||quote.date!==dateOf(now))return {error:'等待今日行情'};
    if(!Number.isFinite(quote.time)||now/1000-quote.time>120||quote.time>now/1000+5)return {error:'成交時間已逾2分鐘或不符，暫停判斷'};
    if(![quote.open,quote.high,quote.low,quote.close].every(v=>Number.isFinite(v)&&v>0)||!Number.isFinite(quote.volume)||quote.volume<0||quote.low>Math.min(quote.open,quote.close)||quote.high<Math.max(quote.open,quote.close))return {error:'行情欄位不完整'};
    const history=base.bars.filter(b=>b.date<quote.date);
    if(history.length<21||history.at(-1).date!==expectedPrior||history.slice(-21).some(b=>!Number.isFinite(b.close)||b.close<=0))return {error:'前期日線不足或日期落後'};
    if((Date.parse(quote.date)-Date.parse(expectedPrior))/86400000>4)return {error:'盤後歷史過舊，待更新'};
    return {stock:{...base,bars:[...history,{date:quote.date,open:quote.open,high:quote.high,low:quote.low,close:quote.close,volume:quote.volume}]}};
  }
  window.ashiuRealtimeModel={clock,prepare,patterns};
  const root=document.getElementById('realtime-signals');if(!root)return;
  let watch=[],selected=new Set(patterns.map(p=>p[0])),view='live',enabled=false,busy=false,generation=0,payload=null,lastError='',lastRows=[];
  const memo=new Map(),events=[],previous=new Map();
  try {watch=JSON.parse(localStorage.getItem(storageKey)||'[]').filter(c=>/^\d{4,6}$/.test(c)).slice(0,30);}catch{}
  root.innerHTML=`<details id="realtime-disclosure"><summary class="ownership-disclosure"><h2>盤中／盤後型態訊號</h2><span class="ghost">展開／收合</span></summary><div style="padding:16px;min-width:0"><div style="display:flex;gap:10px;flex-wrap:wrap" role="group" aria-label="訊號時段"><button type="button" data-signal-view="live">盤中候選</button><button type="button" data-signal-view="close">盤後確認</button></div><p>富邦即時行情由這台電腦接收；連線後網頁每秒讀取。電腦及接收程式須持續運行，手機無法讀取這台電腦的本機連線。</p><label style="display:block;font-weight:800">觀察名單（最多30檔，以空白或逗號分隔）<textarea id="realtime-watch" rows="2" style="display:block;box-sizing:border-box;width:100%;font:inherit;padding:10px;margin:8px 0" placeholder="例如：2344 2408">${escape(watch.join(' '))}</textarea></label><div style="display:flex;gap:10px;flex-wrap:wrap"><button id="realtime-start" type="button">連接本機行情</button><button id="realtime-stop" type="button">停止讀取</button><button id="realtime-from-filter" type="button">載入目前篩選前30檔</button><a href="${local}/" target="_blank" rel="noopener" style="color:#8ed8ff">開啟富邦本機登入</a></div><div id="realtime-patterns" style="display:flex;gap:12px;flex-wrap:wrap;margin:16px 0">${patterns.map(([k,n])=>`<label><input type="checkbox" value="${k}" checked> ${n}</label>`).join('')}</div><p id="realtime-status" role="status" style="color:#ffe298;font-weight:800;overflow-wrap:anywhere"></p><p>盤中以今日累積開高低、最新成交價與累計成交量判斷，尚未收盤，訊號可取消。沿用量價與均線門檻及共用成交量條件；近兩日等條件仍以交易日計算，不改成分K均線。盤後區另以已發布日線確認，不使用盤中數字覆蓋。</p><div id="realtime-result"></div><details><summary>連線及逐檔狀態</summary><div id="realtime-health"></div></details><details><summary>本次盤中訊號紀錄（出現／取消）</summary><div id="realtime-events"></div></details></div></details>`;
  const el=id=>root.querySelector('#'+id);
  const stocks=()=>typeof analyses==='undefined'?[]:analyses;
  const timeText=stamp=>Number.isFinite(stamp)?new Date(stamp*1000).toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei',hour12:false}):'—';
  function parameters(){if(typeof params!=='function')throw Error('請先等待盤後行情載入');const p=params();if(typeof validParams==='function'&&!validParams(p))throw Error('請先修正量價與均線門檻');return p;}
  function evaluate(stock,p){
    if(typeof analyze!=='function'||typeof patternVolumePass!=='function')throw Error('型態程式尚未載入');
    const value=analyze(stock,p,false);
    return {stock:value,hits:patternVolumePass(value)?patterns.filter(([k])=>selected.has(k)&&value.signals[k]).map(p=>p[1]):[]};
  }
  function draw(){
    const now=Date.now(),c=clock(now),all=stocks(),index=new Map(all.map(s=>[s.code,s]));
    root.querySelectorAll('[data-signal-view]').forEach(b=>{b.classList.toggle('active',b.dataset.signalView===view);b.setAttribute('aria-pressed',String(b.dataset.signalView===view));});
    const health=[],rows=[];let p;
    try{p=parameters();}catch(e){el('realtime-status').textContent=e.message;return;}
    if(!watch.length){el('realtime-status').textContent='請先輸入觀察名單，或載入目前篩選結果。';el('realtime-result').innerHTML='';return;}
    if(view==='close'){
      const latest=all.map(s=>s.bars.at(-1)?.date||'').sort().at(-1);
      for(const code of watch){const base=index.get(code);if(!base||base.bars.at(-1)?.date!==latest){health.push([code,'盤後日線缺漏或日期落後']);continue;}const result=evaluate(base,p);if(result.hits.length)rows.push({...result,time:latest});}
      el('realtime-status').textContent='盤後確認 · 資料日 '+(latest||'—')+' · '+rows.length+' 檔符合'+(latest<c.date&&c.open?'（今日尚未收盤）':latest<c.date?'（今日盤後資料尚未發布或今日休市）':'');
    }else{
      const fresh=payload&&payload.version===1&&payload.source==='Fubon Neo'&&payload.unit==='lots'&&payload.connected&&Number.isFinite(payload.generated_at)&&Math.abs(now/1000-payload.generated_at)<=10;
      const quotes=new Map((payload?.quotes||[]).map(q=>[q.code,q]));
      const prior=all.flatMap(s=>s.bars.slice(-8).map(b=>b.date)).filter(d=>d<c.date).sort().at(-1);
      for(const code of watch){
        let result,error='',q=quotes.get(code);
        if(!c.open)error='非一般盤交易時段，盤中訊號暫停';
        else if(!enabled||!fresh)error=lastError||payload?.phase||'尚未連接本機行情';
        else {const formed=prepare(index.get(code),q,now,prior);error=formed.error||'';if(formed.stock){const key=JSON.stringify([code,q.time,q.close,q.volume,q.open,q.high,q.low,p,[...selected]]);result=memo.get(key);if(!result){result=evaluate(formed.stock,p);memo.set(key,result);}if(memo.size>300)memo.clear();}}
        health.push([code,error||'行情 '+timeText(q?.time)+' · 累計 '+num(q?.volume)+' 張']);
        const active=new Set(result?.hits||[]),old=previous.get(code)||new Set();
        for(const name of active)if(!old.has(name))events.unshift({code,name,action:'出現',stamp:now/1000});
        for(const name of old)if(!active.has(name))events.unshift({code,name,action:error?'暫停（'+error+'）':'取消',stamp:now/1000});
        previous.set(code,active);
        if(active.size)rows.push({...result,time:timeText(q.time)});
      }
      events.splice(100);
      el('realtime-status').textContent=!c.open?'非一般盤交易時段；請切換盤後確認。':!enabled?'尚未連接本機行情':!fresh?(lastError||payload?.phase||'等待富邦行情'):'富邦盤中候選 · '+rows.length+' 檔符合 · 本機讀取 '+new Date(now).toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei',hour12:false});
    }
    rows.sort((a,b)=>(b.stock.score??-1)-(a.stock.score??-1)||a.stock.code.localeCompare(b.stock.code));lastRows=rows;
    el('realtime-result').innerHTML=rows.length?'<div style="overflow-x:auto"><table class="ownership-table"><thead><tr><th>個股</th><th>型態</th><th>'+(view==='live'?'最新價':'收盤')+'</th><th>成交量（張）</th><th>均線分數</th><th>'+(view==='live'?'成交時間':'資料日')+'</th></tr></thead><tbody>'+rows.map(({stock:s,hits,time})=>'<tr><td><button type="button" data-realtime-code="'+escape(s.code)+'">'+escape(s.code)+' '+escape(s.name)+'</button></td><td style="color:#ffe298;font-weight:800">'+hits.map(escape).join('、')+(view==='live'?'（候選）':'（已確認）')+'</td><td>'+num(s.t.close)+'</td><td>'+num(s.t.volume)+'</td><td>'+(s.score??'待補')+'/15</td><td>'+escape(time)+'</td></tr>').join('')+'</tbody></table></div><p>點個股名稱開啟原有個股詳情（盤後日線）。</p>':'<p>目前沒有可列出的符合訊號；缺漏、延遲、未連線不當作符合。</p>';
    el('realtime-health').innerHTML=health.map(([code,status])=>'<p>'+escape(code)+' · '+escape(status)+'</p>').join('');
    el('realtime-events').innerHTML=events.map(e=>'<p>'+timeText(e.stamp)+' '+escape(e.code)+' '+escape(e.name)+' · '+escape(e.action)+'</p>').join('')||'<p>尚無紀錄；此處僅記錄本次開啟頁面的變化，不是歷史回測。</p>';
    root.querySelectorAll('[data-realtime-code]').forEach(b=>b.onclick=()=>{const stock=index.get(b.dataset.realtimeCode);if(stock&&typeof openStockDetail==='function')openStockDetail(stock,b);});
  }
  async function request(path,options={}){const r=await fetch(local+path,{...options,signal:AbortSignal.timeout(2500),cache:'no-store',credentials:'omit'});if(!r.ok)throw Error('本機行情程式回應失敗');return r.json();}
  async function poll(){
    if(!enabled||busy||document.hidden||view!=='live'||!el('realtime-disclosure').open||root.closest('[hidden]'))return;
    busy=true;const run=generation;
    try{const next=await request('/state');if(run!==generation)return;payload=next;lastError='';}
    catch{if(run!==generation)return;payload=null;lastError='本機接收程式未連線，或瀏覽器尚未允許本機網路存取。';}
    finally{busy=false;if(run===generation)draw();}
  }
  el('realtime-start').onclick=async()=>{
    const codes=[...new Set(el('realtime-watch').value.trim().split(/[\s,，、;；]+/).filter(Boolean))];
    if(!codes.length||codes.length>30||codes.some(c=>!/^\d{4,6}$/.test(c))){el('realtime-status').textContent='請輸入1～30檔有效股票代號';return;}
    const known=new Set(stocks().map(s=>s.code)),missing=codes.filter(c=>!known.has(c));
    if(missing.length){el('realtime-status').textContent='請先確認盤後日線已載入：'+missing.join('、');return;}
    generation++;enabled=false;payload=null;memo.clear();previous.clear();watch=codes;
    try{localStorage.setItem(storageKey,JSON.stringify(watch));}catch{}
    try{await request('/watch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({codes:watch})});enabled=true;lastError='';view='live';await poll();}
    catch{lastError='無法連接本機程式；請先開啟本機登入頁，登入富邦後重試，並允許瀏覽器的本機網路存取。';draw();}
  };
  el('realtime-stop').onclick=()=>{generation++;enabled=false;payload=null;lastError='';draw();};
  el('realtime-from-filter').onclick=()=>{const list=typeof filtered==='undefined'?[]:filtered;el('realtime-watch').value=list.slice(0,30).map(s=>s.code).join(' ');el('realtime-status').textContent='已載入名單，請按「連接本機行情」。';};
  root.querySelectorAll('[data-signal-view]').forEach(b=>b.onclick=()=>{view=b.dataset.signalView;draw();if(view==='live')poll();});
  el('realtime-patterns').onchange=()=>{selected=new Set([...el('realtime-patterns').querySelectorAll('input:checked')].map(i=>i.value));draw();};
  el('realtime-disclosure').addEventListener('toggle',()=>{draw();poll();});
  window.addEventListener('stock-data-ready',draw);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){draw();poll();}});
  setInterval(()=>{if(view==='close'&&el('realtime-disclosure').open)draw();else poll();},1000);
  draw();
})();
