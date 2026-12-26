(()=>{
const panel=document.getElementById('sector-heatmap');if(!panel)return;
panel.innerHTML='<div class="ownership-disclosure"><h2>熱度圖</h2><button type="button" class="ghost" id="hm-toggle" aria-expanded="false" aria-controls="hm-content">展開熱度圖 ▾</button></div><div id="hm-content" hidden></div>';
const root=panel.querySelector('#hm-content'),toggle=panel.querySelector('#hm-toggle');
toggle.addEventListener('click',()=>{root.hidden=!root.hidden;toggle.setAttribute('aria-expanded',String(!root.hidden));toggle.textContent=root.hidden?'展開熱度圖 ▾':'收合熱度圖 ▴';if(!root.hidden)render();});
const modes={all:'綜合熱度',early:'起漲熱度',flow:'資金流向',chip:'籌碼集中',change:'漲跌行情'};
const periods={1:'當天',3:'近3天',5:'近1個禮拜',20:'近1個月'};let days=1,tab='all',selected='',rows=[],date='',startDate='',periodStatus='';
const avg=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const clamp=v=>Math.max(0,Math.min(100,v));
const finite=Number.isFinite;
const pct=(a,p)=>a.length?100*a.filter(p).length/a.length:null;
const score=(pairs)=>{const valid=pairs.filter(([v])=>finite(v)),weight=valid.reduce((s,[v,w])=>s+w,0);return weight>=60?valid.reduce((s,[v,w])=>s+clamp(v)*w,0)/weight:null;};
const fmtN=(v,d=1)=>finite(v)?v.toFixed(d):'—';
const signed=v=>finite(v)?(v>0?'+':'')+v.toFixed(2)+'%':'資料不足';
const style=document.createElement('style');style.textContent='#sector-heatmap .hm-map{width:100%;min-width:0!important}#sector-heatmap .hm-tile b,#sector-heatmap .hm-tile span{writing-mode:horizontal-tb;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block;width:100%;text-align:center;word-break:keep-all;overflow-wrap:normal}#sector-heatmap .hm-tile{writing-mode:horizontal-tb;word-break:keep-all;overflow-wrap:normal}#sector-heatmap .hm-scroll{overflow:hidden;max-width:100%;width:100%;min-width:0;box-sizing:border-box}#sector-heatmap .hm-tile b,#sector-heatmap .hm-tile span{max-width:100%;flex-shrink:0}#sector-heatmap .hm-directory{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:6px;margin:10px 0}#sector-heatmap .hm-directory button{padding:8px;border:1px solid #64748b;border-radius:5px;text-align:left;white-space:normal;overflow-wrap:anywhere}#sector-heatmap #hm-content{padding:0 20px 16px;min-width:0}#sector-heatmap #hm-content>p{margin:8px 0} @media(max-width:600px){#sector-heatmap #hm-content{padding:0 12px 12px}}#sector-heatmap .hm-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0}#sector-heatmap #hm-content button{cursor:pointer;color:white}#sector-heatmap .hm-tabs button{background:#253344;border:1px solid #64748b;border-radius:7px;padding:8px}#sector-heatmap .hm-tabs button[aria-pressed=true]{background:#806020}#sector-heatmap .hm-map{position:relative;height:clamp(340px,72vw,680px);background:#101820}#sector-heatmap .hm-tile{position:absolute;box-sizing:border-box;min-width:0;min-height:0;overflow:hidden;border:1px solid #101820;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:1px;text-align:center;font-size:clamp(9px,1.5vw,15px);line-height:1.15;overflow-wrap:anywhere;white-space:normal;gap:1px;text-shadow:0 1px 2px #000}#sector-heatmap .hm-tile[aria-pressed=true]{outline:2px solid gold;outline-offset:-3px}#sector-heatmap .hm-members{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:6px}#sector-heatmap .hm-members button{background:#253344;border:1px solid #64748b;padding:8px;text-align:left}';style.textContent+=' #sector-heatmap,#sector-heatmap #hm-content,#sector-heatmap .hm-map{box-sizing:border-box;min-width:0!important;max-width:100%!important;overflow-x:hidden}#sector-heatmap .hm-map{width:100%!important;overflow:hidden}#sector-heatmap .hm-tile{margin:0!important;min-width:0!important;max-width:100%;min-height:0!important}#sector-heatmap .hm-tabs>*{min-width:0;max-width:100%;white-space:normal}#sector-heatmap .hm-directory,#sector-heatmap .hm-members{grid-template-columns:repeat(auto-fit,minmax(min(145px,100%),1fr))}#sector-heatmap .hm-directory button,#sector-heatmap .hm-members button{min-width:0;max-width:100%;white-space:normal;overflow-wrap:anywhere}';style.textContent+=' #sector-heatmap .hm-selects{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0}#sector-heatmap .hm-selects label{display:flex;flex-direction:column;gap:5px;min-width:0;font-size:13px}#sector-heatmap .hm-selects select{box-sizing:border-box;width:100%;min-width:0;max-width:100%;font:inherit;font-size:14px;padding:9px 6px;border:1px solid #715282;border-radius:8px;background:#2b1c38;color:#f4eaf7}';document.head.append(style);
function calculateDay(day){
 if(mode!=='live'||!records.length||!window.getHotSectorGroups)return [];
 const date=day;
 const am=new Map(analyses.map(s=>[s.code,s])),market=new Map();
 for(const s of records){const i=s.bars.findIndex(b=>b.date===date);if(i<1)continue;const b=s.bars.slice(0,i+1);const t=b.at(-1),p=b.at(-2);if(![t.close,p.close,t.volume].every(finite)||p.close<=0||t.close<=0||t.volume<0)continue;
 const mean=(n,o=0)=>{const a=b.slice(b.length-n-o,b.length-o);return a.length===n&&a.every(x=>finite(x.close)&&x.close>0)?avg(a.map(x=>x.close)):null};
 const m5=mean(5),m10=mean(10),m20=mean(20),m60=mean(60),p5=mean(5,1),p20=mean(20,1);
 const prev=b.slice(-6,-1),pv=prev.length===5&&prev.every(x=>finite(x.volume)&&x.volume>=0)?avg(prev.map(x=>x.volume)):null;
 const priorAmount=prev.length===5&&prev.every(x=>finite(x.volume)&&finite(x.close)&&x.volume>=0&&x.close>0)?avg(prev.map(x=>x.volume*x.close)):null;
 const a=am.get(s.code),ms=a?.t?.date===date?a.score:historicalScore(b);
 const piv=[];for(let i=Math.max(2,b.length-30);i<b.length-2;i++)if([-2,-1,1,2].every(d=>b[i].low<b[i+d].low))piv.push(i);
 const l=piv.at(-2),h=piv.at(-1),hl=l!==undefined&&h-l>=5&&b[h].low>b[l].low&&b.slice(h+1).every(x=>x.low>=b[h].low);
 const snapshot=institutional?.stocks?.[s.code],inst=snapshot?.date===date?snapshot:snapshot?.daily_history?.find(x=>x.date===date),nets=inst?[inst.foreign?.net,inst.trust?.net]:[];
 market.set(s.code,{s,a,change:(t.close/p.close-1)*100,amount:t.close*t.volume,priorAmount,vr:pv>0?t.volume/pv:null,ms,m5,m20,above5:finite(m5)?t.close>m5:null,above20:finite(m20)?t.close>m20:null,early:b.length>=60&&finite(ms)&&window.evaluateFeaturedEarly?window.evaluateFeaturedEarly(b,ms):null,hl:b.length>=30?hl:null,spread:[m5,m10,m20].every(finite)?Math.max(m5,m10,m20)/Math.min(m5,m10,m20)-1<=.05:null,rising:finite(m5)&&finite(p5)?m5>p5:null,reclaim:finite(m20)&&finite(p20)?t.close>m20&&p.close<=p20:null,season:finite(m60)?t.close/m60>=.95&&t.close/m60<=1.03:null,broker:window.sectorBrokerRatio?.(s.code,date),inst:nets.length===2&&nets.every(finite)?nets[0]+nets[1]:null});
 }
 const paired=[...market.values()].filter(x=>finite(x.priorAmount)),total=paired.reduce((s,x)=>s+x.amount,0),prior=paired.reduce((s,x)=>s+x.priorAmount,0);
 return [...window.getHotSectorGroups()].flatMap(([name,codes])=>{
 const m=[...codes].map(c=>market.get(c)).filter(Boolean);if(m.length<3)return [];
 const metric=(key,fn)=>{const a=m.filter(x=>x[key]!==null&&x[key]!==undefined&&(typeof x[key]==='boolean'||finite(x[key])));return a.length>=Math.ceil(m.length*.8)?fn(a):null};
 const ratio=k=>metric(k,a=>pct(a,x=>x[k]===true));
 const vol=metric('vr',a=>avg(a.map(x=>x.vr))),maScore=metric('ms',a=>avg(a.map(x=>x.ms))/15*100);
 const broker=metric('broker',a=>avg(a.map(x=>x.broker))),inst=metric('inst',a=>pct(a,x=>x.inst>0));
 const pairedM=m.filter(x=>finite(x.priorAmount)),flow=pairedM.length>=Math.ceil(m.length*.8)&&total>0&&prior>0?(pairedM.reduce((s,x)=>s+x.amount,0)/total-pairedM.reduce((s,x)=>s+x.priorAmount,0)/prior)*100:null;
 const early=score([[ratio('early'),25],[ratio('hl'),20],[ratio('spread'),15],[ratio('rising'),15],[ratio('reclaim'),10],[metric('vr',a=>pct(a,x=>x.vr>=1&&x.vr<=2)),10],[ratio('season'),5]]);
 const basePairs=[[ratio('above5'),10],[ratio('above20'),15],[maScore,15],[finite(vol)?vol*50:null,15],[finite(flow)?50+flow*50:null,15],[pct(m,x=>x.change>0),5]]; const chipPairs=[[finite(broker)?50+broker*5:null,15],[inst,10]];const pairs=[...basePairs,...chipPairs];const baseWeight=basePairs.filter(([v])=>finite(v)).reduce((s,[v,w])=>s+w,0);const validWeight=pairs.filter(([v])=>finite(v)).reduce((s,[v,w])=>s+w,0);const all=baseWeight>=45?pairs.filter(([v])=>finite(v)).reduce((s,[v,w])=>s+clamp(v)*w,0)/validWeight:null;
 return [{name,m,amount:m.reduce((s,x)=>s+x.amount,0),all,early,flow,chip:broker,validWeight,baseWeight,maReady:finite(maScore),instReady:finite(inst),brokerReady:finite(broker),change:avg(m.map(x=>x.change)),earlyCount:m.filter(x=>x.early===true).length}];
 });
}
// Read-only latest-day heat snapshot for other radars, without changing this view's filters.
let sharedHeat=null;
window.getSectorHeatSnapshot=function(){
 if(mode!=='live'||!records.length||!window.getHotSectorGroups)return {date:null,groups:new Map()};
 const date=records.reduce((latest,s)=>{const d=s.bars.at(-1)?.date;return d&&(!latest||d>latest)?d:latest;},null);
 if(!date)return {date:null,groups:new Map()};
 if(sharedHeat?.date===date&&sharedHeat.records===records&&sharedHeat.analyses===analyses&&sharedHeat.institutional===institutional)return sharedHeat.snapshot;
 const groups=new Map(calculateDay(date).map(r=>[r.name,{name:r.name,all:r.all,early:r.early,coverage:r.m.length,validWeight:r.validWeight}]));
 const snapshot={date,groups};
 sharedHeat={date,records,analyses,institutional,snapshot};
 return snapshot;
};
function historicalScore(b){
 if(b.length<360)return null;const i=b.length-1,t=b[i];if(!b.slice(-360).every(x=>finite(x.close)&&x.close>0))return null;
 const mean=n=>avg(b.slice(-n).map(x=>x.close));
 return [5,10,20,60,120,240].filter(n=>t.close+1e-9>=mean(n)).length+[5,10,20,60,120,360].filter(n=>t.close>Math.max(...b.slice(i-n+1,i-2).map(x=>x.close))).length+[[20,60],[60,120],[120,360]].filter(([x,y])=>mean(x)>mean(y)+1e-9).length;
}
function calculate(){
 date='';startDate='';periodStatus='';
 if(mode!=='live'||!records.length)return [];
 const dates=[...new Set(records.flatMap(s=>s.bars.slice(-21).map(b=>b.date)))].filter(Boolean).sort().slice(-days-1);
 if(dates.length<days+1){periodStatus='交易日歷史不足';return [];}
 const chosen=dates.slice(1);date=chosen.at(-1);startDate=chosen[0];
 const daily=chosen.map(d=>new Map(calculateDay(d).map(r=>[r.name,r])));
 const latest=daily.at(-1);
 return [...latest.values()].map(r=>{
 const series=daily.map(m=>m.get(r.name));
 const mean=k=>{const valid=series.filter(x=>finite(x?.[k]));return valid.length>=Math.ceil(days*.8)?avg(valid.map(x=>x[k])):null;};
 const members=r.m.flatMap(x=>{
 const b=x.s.bars, end=b.find(y=>y.date===date),base=b.find(y=>y.date===dates[0]);
 if(!end||!base||!finite(end.close)||!finite(base.close)||base.close<=0||!chosen.every(d=>b.some(y=>y.date===d)))return [];
 return [{...x,change:(end.close/base.close-1)*100}];
 });
 return {...r,m:members,amount:series.reduce((sum,x)=>sum+(x?.amount??0),0),all:mean('all'),validWeight:mean('validWeight'),validDays:series.filter(x=>finite(x?.all)).length,early:mean('early'),flow:mean('flow'),chip:mean('chip'),change:members.length>=Math.max(3,Math.ceil(r.m.length*.8))?avg(members.map(x=>x.change)):null,earlyCount:members.filter(x=>x.early===true).length};
 });
}
function color(v){if(!finite(v))return '#454b55';if(tab==='all'||tab==='early')return v>=80?'#a91f30':v>=65?'#c13a42':v>=55?'#a65b59':v>=45?'#806519':v>=35?'#397b59':v>=20?'#216644':'#124b32';const z=tab==='all'||tab==='early'?(v-50)/50:tab==='change'?v/4:tab==='flow'?v/.5:v/10;return z>0?'hsl(0 62% '+(30+15*Math.min(1,z))+'%)':z<0?'hsl(145 65% '+(24+13*Math.min(1,-z))+'%)':'#555b65'}
function layout(items,x,y,w,h,out){if(!items.length)return;if(items.length===1){out.push({r:items[0],x,y,w,h});return;}const sum=items.reduce((s,r)=>s+r.weight,0);let n=1,a=items[0].weight;while(n<items.length-1&&a+items[n].weight/2<sum/2){a+=items[n++].weight;}const p=a/sum;if(w>h){layout(items.slice(0,n),x,y,w*p,h,out);layout(items.slice(n),x+w*p,y,w*(1-p),h,out);}else{layout(items.slice(0,n),x,y,w,h*p,out);layout(items.slice(n),x,y+h*p,w,h*(1-p),out);}}
function render(recalc=true){if(root.hidden)return;if(recalc)rows=calculate();const total=rows.reduce((s,r)=>s+r.amount,0),tiles=[];const ranked=[...rows].sort((a,b)=>(b[tab]??-Infinity)-(a[tab]??-Infinity)||b.amount-a.amount);const n=ranked.length;layout(ranked.map((r,i)=>({...r,weight:finite(r[tab])?1+3*(n-i)/Math.max(1,n):0.7})),0,0,100,100,tiles);const r=rows.find(x=>x.name===selected);
root.innerHTML='<p>行情日期 '+esc(startDate===date?(date||'—'):(startDate+' ～ '+date))+' · 紅偏多／綠偏空／黃中性（評分模式）／灰資料不足或其他模式零值</p><div class="hm-selects"><label>日期區間<select data-hm-period>'+Object.entries(periods).map(([k,v])=>'<option value="'+k+'" '+(Number(k)===days?'selected':'')+'>'+v+'</option>').join('')+'</select></label><label>熱度模式<select data-hm-kind>'+Object.entries(modes).map(([k,v])=>'<option value="'+k+'" '+(k===tab?'selected':'')+'>'+v+'</option>').join('')+'</select></label></div>'+(rows.length?'<details open><summary>資料診斷（期末族群有效數／總數）</summary><p>日K：'+rows.length+' 個族群 · 均線：'+rows.filter(x=>x.maReady).length+'/'+rows.length+' · 法人：'+rows.filter(x=>x.instReady).length+'/'+rows.length+' · 分點：'+rows.filter(x=>x.brokerReady).length+'/'+rows.length+'<br>綜合有效權重平均：'+fmtN(avg(rows.map(x=>x.validWeight).filter(finite)),0)+'% · 可評分族群：'+rows.filter(x=>finite(x.all)).length+'/'+rows.length+'</p></details>':'')+(tiles.length?'<p class="ownership-note">完整熱度圖自動配合畫面寬度；點擊方塊可查看族群全名與個股。</p><div class="hm-scroll"><div class="hm-map">'+tiles.map(({r,x,y,w,h})=>'<button class="hm-tile" data-hm-group="'+esc(r.name)+'" aria-pressed="'+(selected===r.name)+'" style="left:'+x+'%;top:'+y+'%;width:'+w+'%;height:'+h+'%;background:'+color(r[tab])+'" title="'+esc(r.name)+' '+fmtN(r[tab])+'"><b>'+esc(r.name)+'</b><span>'+(tab==='all'||tab==='early'?fmtN(r[tab],0)+' 分'+(tab==='all'&&finite(r.validWeight)&&r.validWeight<100?' *':''):signed(r[tab]))+'</span></button>').join('')+'</div></div><details><summary>完整族群名稱與數值（點擊查看個股）</summary><div class="hm-directory">'+[...rows].sort((a,b)=>(b[tab]??-Infinity)-(a[tab]??-Infinity)).map(r=>'<button data-hm-group="'+esc(r.name)+'" style="background:'+color(r[tab])+'">'+esc(r.name)+' · '+(tab==='all'||tab==='early'?fmtN(r[tab],0)+' 分':signed(r[tab]))+'</button>').join('')+'</div></details>':'<p>等待官方盤後行情或歷史資料不足。</p>')+'<p class="ownership-note">期間採1／3／5／20個交易日；漲跌行情為區間累計報酬的成員平均，其他模式為期間有效每日數值平均（至少80%交易日有效）；個股均線及提前起漲標記為期末狀態。方塊依目前模式數值由高至低排序，面積依排名分配（高排名較大，缺資料最小），由左上開始排列；面積不代表成交金額；族群可能重疊。資金流向為成交金額占比相對前5日變化（百分點），非實際淨流入。籌碼採前15大分點集中度平均；綜合另含外資及陸資、投信買超比例。各項至少80%成員有效；綜合量價基礎75分中至少45分權重有效才計分，籌碼25分按實際有效資料納入；起漲有效權重至少60%。按有效權重重新換算，缺項不補零；*表示部分資料評分，與完整分數可能不同；分數權重及量價轉換為未回測初版。</p>'+(r?'<h3 style="scroll-margin-top:90px">'+esc(r.name)+' · '+r.m.length+' 檔 · 提前起漲 '+r.earlyCount+' 檔</h3><div class="hm-members">'+[...r.m].sort((a,b)=>(b.ms??-1)-(a.ms??-1)).map(x=>'<button data-hm-stock="'+esc(x.s.code)+'">'+esc(x.s.name)+' '+esc(x.s.code)+'<br>'+signed(x.change)+' · 均線 '+fmtN(x.ms,0)+'/15'+(x.early?' · 提前起漲':'')+'</button>').join('')+'</div>':'');
}
root.addEventListener('change',e=>{if(e.target.matches('[data-hm-period]')){days=Number(e.target.value);render()}else if(e.target.matches('[data-hm-kind]')){tab=e.target.value;render(false)}});
root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.hmDays){days=Number(b.dataset.hmDays);render()}else if(b.dataset.hmMode){tab=b.dataset.hmMode;render(false)}else if(b.dataset.hmGroup){selected=b.dataset.hmGroup;render(false);root.querySelector('.hm-members')?.previousElementSibling?.scrollIntoView({behavior:'smooth',block:'start'})}else if(b.dataset.hmStock){const a=analyses.find(s=>s.code===b.dataset.hmStock);if(a)openStockDetail(a,b);}});
for(const e of ['stock-data-ready','broker-data-ready','cb-chip-data-ready'])window.addEventListener(e,()=>{sharedHeat=null;render();window.dispatchEvent(new Event('sector-heat-ready'));});render();
})();