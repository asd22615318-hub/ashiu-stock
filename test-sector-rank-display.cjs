const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
// Synthetic records only; no sample data is published to the site.
const groups=JSON.parse(fs.readFileSync('app.js','utf8').match(/const STOCK_GROUPS=(.*?);/)[1]);
const dates=['2026-12-21','2026-12-22','2026-12-23','2026-12-24','2026-12-25','2026-12-28'];
const records=['8021','5498','3167'].map((code,index)=>({code,name:code,bars:dates.map((date,i)=>({date,close:100+i+index,volume:1000}))}));
const analyses=[{code:'8021',rank:23,score:12,t:{date:dates.at(-1)}},{code:'5498',rank:1,score:15,t:{date:dates.at(-1)}},{code:'3167',rank:2,score:14,t:{date:dates.at(-2)}}];
const panels=new Map(),node=()=>({addEventListener(){},after(p){panels.set('#'+p.id,p);}});
const root={hidden:false,innerHTML:'',querySelector(s){return s==='.sector-heading'||s==='#sector-stock-search'?node():panels.get(s)},querySelectorAll(){return []}};
const ctx={STOCK_GROUPS:groups,records,analyses,mode:'live',window:{},renderSectors(){},$:()=>root,fmt:(v,n=2)=>v.toFixed(n),esc:s=>String(s),document:{createElement:()=>({innerHTML:'',querySelector:()=>node()})},Date};
vm.createContext(ctx);vm.runInContext(fs.readFileSync('sector-capital.js','utf8'),ctx);ctx.renderSectors();
for(const id of ['#sector-hot-strength','#sector-weekly-strength']){
 const html=panels.get(id).innerHTML;
 for(const [code,rank] of [['8021','#23'],['5498','#1'],['3167','—']]){
   const button=html.match(new RegExp('data-hot-stock="'+code+'"[^>]*>([\\s\\S]*?)</button>'))?.[1];
   assert.ok(button,id+' '+code);
   assert.ok(/<span class="sector-stock-statline">[\s\S]*?%<\/span><span class="sector-ma-rank/.test(button),'Rank must immediately follow return');
   assert.ok(button.includes('均線排名 '+rank),id+' '+code+' '+rank);
 }
}
assert.ok(panels.get('#sector-hot-strength').innerHTML.includes('均線 12 / 15'));
assert.ok(root.innerHTML.includes('.sector-stock-statline{display:inline-flex'));
console.log('Sector daily and weekly lists show current market-wide MA rank next to return; stale rank not shown.');
