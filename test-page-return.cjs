const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const events={},handler={},documentEvents={};
const button={hidden:true,addEventListener:(k,fn)=>handler[k]=fn};
const detail={addEventListener:(k,fn)=>handler['detail-'+k]=fn};
let closed=0,scroll=null,detailScroll=null,modalOpen=false,queued=null,nextFrame=0;
const dialog={open:false,scrollTop:500,scrollTo(opts){detailScroll=opts;this.scrollTop=opts.top;},close(){this.open=false;closed++}};
const mk=(name,top,bottom,parent=null)=>({
 name,top,bottom,parent,hidden:false,closed:false,
 closest(sel){for(let n=this;n;n=n.parent){if(sel==='[hidden]'&&n.hidden)return n;if(sel==='details:not([open])'&&n.closed)return n;}return null;},
 contains(other){for(let n=other;n;n=n.parent)if(n===this)return true;return false;},
 getBoundingClientRect(){return {top:this.top,bottom:this.bottom,width:320,height:this.bottom-this.top};},
 scrollIntoView(opts){scroll={name:this.name,...opts};}
});
const diagnosis=mk('股票問診',300,1000),heat=mk('熱度圖',1000,1800),ownership=mk('集保',1800,2900),revenue=mk('營收雷達',0,1600),rv2=mk('營收2.0',200,1200,revenue),theme=mk('族群明細',400,900,rv2);
let rows=[diagnosis,heat,ownership];
const window={requestAnimationFrame:fn=>{queued=fn;return ++nextFrame;},addEventListener:(k,fn)=>events[k]=fn,matchMedia:()=>({matches:false})};
const document={getElementById:id=>({'page-return':button,'detail-modal':dialog,'detail-return':detail}[id]||null),querySelector:sel=>sel==='dialog[open]'&&modalOpen?dialog:null,querySelectorAll:()=>rows,addEventListener:(k,fn)=>documentEvents[k]=fn};
vm.runInNewContext(fs.readFileSync('stock-diagnosis.js','utf8'),{window,document});
function update(){events.scroll();const fn=queued;queued=null;fn?.();}
assert.equal(button.hidden,true);
diagnosis.top=-220;diagnosis.bottom=480;heat.top=480;heat.bottom=1280;update();assert.equal(button.hidden,false);handler.click();assert.equal(scroll.name,'股票問診');assert.equal(scroll.behavior,'smooth');
diagnosis.top=-900;diagnosis.bottom=-200;heat.top=-180;heat.bottom=620;ownership.top=630;ownership.bottom=1500;update();handler.click();assert.equal(scroll.name,'熱度圖');
heat.top=-900;heat.bottom=-100;ownership.top=-90;ownership.bottom=900;update();handler.click();assert.equal(scroll.name,'集保');
rows=[diagnosis,heat,ownership,revenue,rv2,theme];diagnosis.hidden=heat.hidden=ownership.hidden=true;
revenue.top=-600;revenue.bottom=1000;rv2.top=-400;rv2.bottom=600;theme.top=-200;theme.bottom=300;update();handler.click();assert.equal(scroll.name,'族群明細');
theme.closed=true;update();handler.click();assert.equal(scroll.name,'營收2.0');
rv2.top=12;rv2.bottom=950;update();assert.equal(button.hidden,true);
rv2.top=-120;update();window.matchMedia=()=>({matches:true});handler.click();assert.equal(scroll.behavior,'instant');assert.equal(scroll.name,'營收2.0');
modalOpen=true;dialog.open=true;update();assert.equal(button.hidden,true);
const oldScroll=scroll;
window.matchMedia=()=>({matches:false});handler['detail-click']();
assert.equal(dialog.scrollTop,0);assert.equal(detailScroll.top,0);assert.equal(detailScroll.behavior,'smooth');
assert.equal(dialog.open,true);assert.equal(closed,0);assert.equal(scroll,oldScroll);
dialog.scrollTop=800;window.matchMedia=()=>({matches:true});handler['detail-click']();
assert.equal(dialog.scrollTop,0);assert.equal(detailScroll.behavior,'instant');assert.equal(dialog.open,true);
dialog.open=false;detailScroll=null;handler['detail-click']();assert.equal(detailScroll,null);
// Each dynamically generated inner page must scroll itself, not the parent page or stock dialog.
for(const id of ['rv2-dialog','revenue-search-dialog','cb-search-dialog']){
 const inner={id,open:true,scrollTop:750,scrollTo(opts){this.scrollTop=opts.top;this.last=opts;}};
 const control={closest:sel=>sel==='dialog'?inner:null};
 const target={closest:sel=>sel==='[data-dialog-return]'?control:null};
 window.matchMedia=()=>({matches:false});
 documentEvents.click({target});
 assert.equal(inner.scrollTop,0);assert.equal(inner.last.behavior,'smooth');assert.equal(inner.open,true);
 assert.equal(scroll,oldScroll);assert.equal(dialog.open,false);
 inner.open=false;inner.last=null;documentEvents.click({target});assert.equal(inner.last,null);
}
modalOpen=false;rows=[];update();assert.equal(button.hidden,true);
const html=fs.readFileSync('index.html','utf8'),css=fs.readFileSync('stock-diagnosis.css','utf8');
assert.ok(html.includes('aria-label="返回目前區塊上方" title="返回目前區塊上方" hidden>返回'));
assert.ok(!html.includes('返回頂端'));
assert.ok(html.includes('aria-label="返回個股內頁上方" title="返回個股內頁上方"'));
assert.ok(html.indexOf('id="page-return"')<html.indexOf('id="detail-modal"'));
assert.ok(css.includes('scroll-margin-top:12px')&&css.includes('safe-area-inset-bottom'));
// The static modal return is the only bottom-right control: the legacy accordion
// script must not inject a second floating return into the same dialog.
const collapse=fs.readFileSync('detail-collapse.js','utf8');
assert.equal((html.match(/id="detail-return"/g)||[]).length,1);
assert.ok(!collapse.includes('detail-floating-back'));
assert.ok(!collapse.includes('stock-list-floating-back'));
assert.ok(!html.includes('id="observation-top"'));
assert.ok(!fs.readFileSync('app.js','utf8').includes('updateObservationTop'));
for(const [path,ids] of [['revenue-radar.js',['rv2-dialog','revenue-search-dialog']],['convertible-radar.js',['cb-search-dialog']]]){
 const src=fs.readFileSync(path,'utf8');
 assert.ok(!src.includes('id="cb-watch-return"'));
 for(const id of ids){
  const start=src.indexOf('<dialog id="'+id+'"'),end=src.indexOf('</dialog>',start);
  assert.ok(start>=0&&end>start,id);
  const inner=src.slice(start,end);
  assert.equal((inner.match(/data-dialog-return/g)||[]).length,1,id);
  assert.equal((inner.match(/class="dialog-close-x"/g)||[]).length,1,id);
  assert.ok(!inner.includes('× 返回'),id);
 }
}
assert.ok(/id="detail-close"[^>]*>×<\/button>/.test(html));
assert.ok(css.includes('.detail-modal #detail-close{box-sizing:border-box;width:44px;min-width:44px'));
assert.ok(css.includes('.detail-modal #detail{padding-bottom:90px}'));

console.log('Section-local return, nested accordion, hidden rows, modal and reduced-motion passed.');
