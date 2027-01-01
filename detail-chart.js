// A two-finger gesture previews independent X/Y zoom without replacing its touch target.
function detailChartPinchScale(current,start,scale,min,max){
 const delta=current-start, adjusted=Math.abs(delta)<6?0:delta;
 return Math.max(min,Math.min(max,scale*(1+adjusted/Math.max(start,40))));
}
function attachDetailChartPinch(plot,zoom,redraw){
 if(!plot)return;
 const svg=plot.querySelector('svg');if(!svg)return;
 let gesture=null;
 const measure=touches=>{const a=touches[0],b=touches[1];return {dx:Math.abs(a.clientX-b.clientX),dy:Math.abs(a.clientY-b.clientY),cx:(a.clientX+b.clientX)/2};};
 const start=e=>{
  if(e.touches.length!==2||gesture)return;
  const m=measure(e.touches),rect=svg.getBoundingClientRect();
  if(!rect.width||!rect.height)return;
  if(e.cancelable)e.preventDefault();
  gesture={...m,w:rect.width,h:rect.height,anchor:(m.cx-rect.left)/rect.width,next:null};
 };
 const move=e=>{
  if(!gesture||e.touches.length!==2)return;
  if(e.cancelable)e.preventDefault();
  const m=measure(e.touches),g=gesture;
  const width=detailChartPinchScale(m.dx,g.dx,zoom.width,.6,2.5),height=detailChartPinchScale(m.dy,g.dy,zoom.height,.65,2.25);
  const w=Math.round(g.w*width/zoom.width),h=Math.round(g.h*height/zoom.height);
  svg.style.width=w+'px';svg.style.height=h+'px';
  // Preview only: final redraw recomputes candle geometry and keeps text unscaled.
  svg.setAttribute('preserveAspectRatio','none');
  const max=Math.max(0,plot.scrollWidth-plot.clientWidth);
  plot.scrollLeft=Math.min(max,Math.max(0,g.anchor*w-(m.cx-plot.getBoundingClientRect().left)));
  g.next={width,height,scrollRatio:max?plot.scrollLeft/max:1};
 };
 const finish=e=>{
  if(!gesture||e.touches?.length>=2)return;
  const next=gesture.next;gesture=null;
  if(next)redraw(next);
 };
 plot.addEventListener('touchstart',start,{passive:false});
 plot.addEventListener('touchmove',move,{passive:false});
 plot.addEventListener('touchend',finish);
 plot.addEventListener('touchcancel',finish);
}
const dailyChartDays=120;
function defenseValues(a){
 const i=a.length-1,t=a[i],low=end=>end>=3?Math.min(...a.slice(end-3,end).map(b=>b.low)):null;
 return [{name:'三日低',key:'low',today:low(i),next:low(i+1)},{name:'五日線 MA5',key:'five',today:i>=5?ma(a,i-1,5):null,next:ma(a,i,5)},{name:'月線 MA20',key:'month',today:i>=20?ma(a,i-1,20):null,next:ma(a,i,20)}];
}
function renderDefenseChart(s){renderDailyChart(s,defenseValues(s.bars));}
function cumulativeVolumeZone(b,count=24){
 const floor=Math.min(...b.map(v=>v.low)),ceiling=Math.max(...b.map(v=>v.high));
 if(!Number.isFinite(floor)||ceiling<=floor)return null;
 const size=(ceiling-floor)/count,volumes=Array(count).fill(0);
 for(const bar of b){if(!Number.isFinite(bar.volume)||bar.volume<=0)continue;if(bar.high===bar.low){volumes[Math.min(count-1,Math.max(0,Math.floor((bar.close-floor)/size)))]+=bar.volume;continue;}for(let k=0;k<count;k++){const overlap=Math.max(0,Math.min(bar.high,floor+(k+1)*size)-Math.max(bar.low,floor+k*size));volumes[k]+=bar.volume*overlap/(bar.high-bar.low);}}
 const peak=Math.max(...volumes);if(peak<=0)return null;const k=volumes.indexOf(peak);return {low:floor+k*size,high:floor+(k+1)*size,volume:peak,mid:floor+(k+.5)*size};
}
function renderDailyChart(s,rows=defenseValues(s.bars),zoom={width:1,height:1,scrollRatio:1}){
 const a=s.bars,start=Math.max(0,a.length-dailyChartDays),b=a.slice(start),mobile=window.matchMedia("(max-width:760px)").matches,w=Math.round(Math.max(650,b.length*10)*zoom.width),h=Math.round((mobile?380:500)*zoom.height),l=16,r=124,top=18,volBottom=h-24,plotHeight=volBottom-top-18,bottom=top+plotHeight*.82,volTop=bottom+18;
 const colors={5:'#c8a343',10:'#ebd084',20:'#589dc3',60:'#a780c4',120:'#e28335'},lineColors={low:'#d83c4a',month:'#5ba9a5',five:'#287fe0'};
 const vals=b.flatMap((v,k)=>[v.high,v.low,ma(a,start+k,5),ma(a,start+k,10),ma(a,start+k,20),ma(a,start+k,60),ma(a,start+k,120)]).concat(rows.map(x=>x.next)).filter(x=>x!==null&&Number.isFinite(x));
 let hi=Math.max(...vals),lo=Math.min(...vals),pad=(hi-lo)*.08||hi*.02;hi+=pad;lo-=pad;
 const y=v=>bottom-(v-lo)/(hi-lo)*(bottom-top),step=(w-l-r)/b.length,x=k=>l+(k+.5)*step;
 const zone=cumulativeVolumeZone(b);let svg=zone?`<rect class="volume-zone" x="${l}" y="${y(zone.high)}" width="${(w-l-r)*.85}" height="${Math.max(3,y(zone.low)-y(zone.high))}" fill="#f4dc94" opacity=".38" stroke="#e7c968" stroke-width="1"><title>累計大量區估算 ${fmt(zone.low)}–${fmt(zone.high)} 元，分攤量 ${fmt(zone.volume,0)} 張</title></rect>`:'';for(let k=0;k<5;k++){const v=lo+(hi-lo)*k/4;svg+=`<path d="M${l} ${y(v)}H${w-r}" stroke="#253343"/><text x="${w-r+8}" y="${y(v)+4}" fill="#9eacbb" font-size="12">${fmt(v,1)}</text>`;}
 const vmax=Math.max(1,...b.map(v=>v.volume));b.forEach((v,k)=>{const color=v.close>v.open?'#e6657d':v.close<v.open?'#69c4a7':'#9eacbb';svg+=`<g><title>${esc(v.date)} 開${fmt(v.open)} 高${fmt(v.high)} 低${fmt(v.low)} 收${fmt(v.close)} 量${fmt(v.volume,0)}張</title><path d="M${x(k)} ${y(v.high)}V${y(v.low)}" stroke="${color}"/><rect x="${x(k)-step*.28}" y="${Math.min(y(v.open),y(v.close))}" width="${Math.max(.8,step*.56)}" height="${Math.max(1,Math.abs(y(v.open)-y(v.close)))}" fill="${color}"/><rect x="${x(k)-step*.28}" y="${volBottom-v.volume/vmax*(volBottom-volTop)}" width="${Math.max(.8,step*.56)}" height="${v.volume/vmax*(volBottom-volTop)}" fill="${color}" opacity=".5"/></g>`;});
 [5,10,20,60,120].forEach(n=>{const points=b.map((v,k)=>{const m=ma(a,start+k,n);return m===null?null:`${x(k)},${y(m)}`;}).filter(Boolean);svg+=`<polyline points="${points.join(' ')}" fill="none" stroke="${colors[n]}" stroke-width="1.6"/>`;});
 const volumePoints=b.map((v,k)=>{const previous=a.slice(Math.max(0,start+k-4),start+k+1);if(previous.length<5)return null;const mean=previous.reduce((sum,bar)=>sum+bar.volume,0)/5;return `${x(k)},${volBottom-mean/vmax*(volBottom-volTop)}`;}).filter(Boolean);svg+=`<polyline points="${volumePoints.join(' ')}" fill="none" stroke="#f0d57b" stroke-width="1.8"/>`;
 const used=[];rows.filter(q=>q.next!==null).forEach(q=>{const yy=y(q.next);let labelY=yy-6;while(used.some(z=>Math.abs(z-labelY)<15))labelY-=15;used.push(labelY);svg+=`<path class="defense-line defense-line-${q.key}" d="M${l} ${yy}H${w-r}" stroke="${lineColors[q.key]}" stroke-width="1.2" stroke-dasharray="${q.key==='low'?'3 3':'8 5'}"/><text x="${l+3}" y="${Math.max(14,labelY)}" fill="${lineColors[q.key]}" font-size="13" paint-order="stroke" stroke="#0d1724" stroke-width="3">${q.key==='month'?'明日守月線':q.name} ${fmt(q.next)}</text>`;});
 [0,Math.floor((b.length-1)/3),Math.floor((b.length-1)*2/3),b.length-1].forEach(k=>{svg+=`<text x="${x(k)}" y="${h-5}" text-anchor="middle" fill="#9eacbb" font-size="11">${esc(b[k].date.slice(5))}</text>`;});
 svg+=`<path id="daily-crosshair" d="M0 ${top}V${volBottom}" stroke="#888" stroke-dasharray="3 4" visibility="hidden"/><rect id="daily-hit-area" x="${l}" y="${top}" width="${w-l-r}" height="${volBottom-top}" fill="transparent"/>`;
 const chart=document.getElementById('chart');chart.innerHTML=`<div class="daily-chart-toolbar"><div class="daily-legend"><span style="color:${colors[5]}">— MA5</span><span style="color:${colors[10]}">— MA10</span><span style="color:${colors[20]}">— MA20</span><span style="color:${colors[60]}">— MA60</span><span style="color:${colors[120]}">— MA120</span><span style="color:#f0d57b">— 量均5日</span></div></div><div class="daily-readout" aria-live="polite"></div><div class="daily-conversion-price">${typeof stockConvertiblePriceHtml==='function'?stockConvertiblePriceHtml(s):''}</div><div class="daily-volume-zone-note">${zone?`▰ 累計大量區（估算） ${fmt(zone.low)}–${fmt(zone.high)} 元 · 分攤量 ${fmt(zone.volume,0)} 張`:"累計大量區：資料不足"}</div><div class="daily-defense-values">${rows.filter(q=>q.next!==null).map(q=>`<span style="color:${lineColors[q.key]}">╌ ${q.name} ${fmt(q.next)}</span>`).join("　")}</div><div class="daily-plot" role="region" aria-label="日線圖，可左右滑動"><svg style="width:${w}px;height:${h}px" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(s.code+' '+s.name)} 最近${b.length}日日線、MA5、MA10、MA20、MA60、MA120、成交量與五日均量線及明日防守線">${svg}</svg></div>`;
 const plot=chart.querySelector('.daily-plot');plot.scrollLeft=Math.max(0,plot.scrollWidth-plot.clientWidth)*zoom.scrollRatio;
 attachDetailChartPinch(plot,zoom,next=>renderDailyChart(s,rows,next));const readout=chart.querySelector('.daily-readout');function show(k){const v=b[k],prev=a[start+k-1],change=prev?(v.close/prev.close-1)*100:null;readout.innerHTML=`${esc(v.date)}　開 ${fmt(v.open)}　高 ${fmt(v.high)}　低 ${fmt(v.low)}　收 <b>${fmt(v.close)}</b>　<span class="${change>=0?'up':'down'}">${change===null?'—':(change>=0?'+':'')+fmt(change)+'%'}</span>　量 ${fmt(v.volume,0)} 張`;const cross=chart.querySelector('#daily-crosshair');cross.setAttribute('transform',`translate(${x(k)},0)`);cross.setAttribute('visibility','visible');}show(b.length-1);
 const hit=chart.querySelector('#daily-hit-area');function inspect(e){const rect=chart.querySelector('svg').getBoundingClientRect(),px=(e.clientX-rect.left)/rect.width*w,k=Math.max(0,Math.min(b.length-1,Math.floor((px-l)/step)));show(k);}hit.addEventListener('pointermove',inspect);hit.addEventListener('click',inspect);hit.addEventListener('pointerleave',()=>show(b.length-1));
}


