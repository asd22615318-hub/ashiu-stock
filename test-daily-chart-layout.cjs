const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('detail-chart.js','utf8');
// Test fixtures only; no generated market data is published.
const bars=Array.from({length:130},(_,i)=>({date:new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10),open:100+i*.1,high:102+i*.1,low:98+i*.1,close:101+i*.1,volume:1000+i}));
const fmt=(x,n=2)=>Number(x).toFixed(n),ma=(a,i,n)=>i+1<n?null:a.slice(i+1-n,i+1).reduce((sum,v)=>sum+v.close,0)/n;
function fakeChart(){
 const readout={innerHTML:''},crosshair={setAttribute(){}},handlers={},hit={addEventListener:(event,fn)=>handlers[event]=fn};
 let plot,svg;
 const host={_html:'',get innerHTML(){return this._html},set innerHTML(html){
  this._html=html;
  const dim=html.match(/<svg[^>]+style="width:(\d+)px;height:(\d+)px"/);
  if(!dim)return;
  const events={};svg={style:{width:dim[1]+'px',height:dim[2]+'px'},setAttribute(){},getBoundingClientRect(){return {left:-plot.scrollLeft,width:parseFloat(this.style.width),height:parseFloat(this.style.height)}}};
  plot={get scrollWidth(){return parseFloat(svg.style.width)},clientWidth:320,scrollLeft:0,events,querySelector:()=>svg,getBoundingClientRect:()=>({left:0}),addEventListener:(event,fn)=>events[event]=fn};
 },querySelector(selector){return ({'.daily-plot':plot,'.fibonacci-plot':plot,'.smc-zone-plot':plot,'.daily-readout':readout,'#daily-crosshair':crosshair,'#daily-hit-area':hit})[selector]}};
 return {host,readout,handlers,get plot(){return plot},get size(){return host.innerHTML.match(/<svg[^>]+style="width:(\d+)px;height:(\d+)px"/).slice(1).map(Number)}};
}
const event=(coords)=>({touches:coords.map(([clientX,clientY])=>({clientX,clientY})),cancelable:true,preventDefault(){this.prevented=true}});
function gesture(chart,start,move){
 const p=chart.plot,e1=event(start),e2=event(move);
 p.events.touchstart(e1);p.events.touchmove(e2);assert.equal(e1.prevented,true);assert.equal(e2.prevented,true);p.events.touchend(event([]));
}
function verifyPinch(chart){
 const [w,h]=chart.size;
 const p=chart.plot,single=event([[100,100]]);p.events.touchstart(single);p.events.touchmove(single);assert.equal(single.prevented,undefined);
 gesture(chart,[[60,100],[160,100]],[[35,100],[185,100]]);
 assert.deepEqual(chart.size,[Math.round(w*1.5),h]);
 gesture(chart,[[100,60],[100,160]],[[100,35],[100,185]]);
 assert.deepEqual(chart.size,[Math.round(w*1.5),Math.round(h*1.5)]);
 gesture(chart,[[35,100],[185,100]],[[60,100],[160,100]]);
 assert.deepEqual(chart.size,[w,Math.round(h*1.5)]);
 assert.ok(!chart.host.innerHTML.includes('data-daily-zoom'));
}
for(const mobile of [true,false]){
 const chart=fakeChart();
 const ctx={document:{getElementById:()=>chart.host},window:{matchMedia:()=>({matches:mobile})},ma,fmt,esc:String};
 vm.runInNewContext(source,ctx);ctx.renderDailyChart({code:'TEST',name:'Fixture',bars});
 assert.deepEqual(chart.size,[1200,mobile?380:500]);
 assert.ok(!chart.host.innerHTML.includes('daily-chart-note'));
 assert.ok(chart.host.innerHTML.endsWith('</svg></div>'));
 for(const key of ['MA120','成交量','daily-defense-values','daily-legend','daily-volume-zone-note','daily-readout','daily-hit-area'])assert.ok(chart.host.innerHTML.includes(key),key);
 assert.equal(chart.plot.scrollLeft,880);assert.ok(chart.readout.innerHTML.includes(bars.at(-1).date));assert.ok(chart.handlers.click&&chart.handlers.pointermove);
 verifyPinch(chart);
}
const fib=fakeChart(),app=fs.readFileSync('app.js','utf8'),fibSrc=app.slice(app.indexOf('function fibonacciRetracement('),app.indexOf('function showDetail('));
const fc={document:{},window:{},$:()=>fib.host,fmt,esc:String};
vm.runInNewContext(source+'\n'+fibSrc,fc);fc.renderFibonacci({bars});assert.ok(fib.host.innerHTML.includes('斐波價格回撤圖'));verifyPinch(fib);
const smc=fakeChart(),wrapper={innerHTML:'',querySelector:()=>smc.host};
const sc={window:{},document:{getElementById:()=>wrapper},fmt,esc:String,Intl,Date,Map,Set};
vm.runInNewContext(source+'\n'+fs.readFileSync('smc-zones.js','utf8'),sc);sc.smcRender({bars});assert.ok(smc.host.innerHTML.includes('K 棒及支撐壓力區間'));verifyPinch(smc);
console.log('Daily, Fibonacci and SMC chart rendering; independent pinch width/height, zoom out, single-finger native scroll, no buttons, chart data retained.');
