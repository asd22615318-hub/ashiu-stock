const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
// Synthetic records only; no sample data is published to the site.
const groups=JSON.parse(fs.readFileSync('app.js','utf8').match(/const STOCK_GROUPS=(.*?);/)[1]);
const dates=['2026-12-21','2026-12-22','2026-12-23','2026-12-24','2026-12-25','2026-12-28'];
const records=['8021','5498','3167'].map((code,index)=>({code,name:code,bars:dates.map((date,i)=>({date,close:100+i+index,volume:1000}))}));
const analyses=[{code:'8021',rank:1,score:12,t:{date:dates.at(-1)}},{code:'5498',rank:23,score:15,t:{date:dates.at(-1)}},{code:'3167',rank:2,score:14,t:{date:dates.at(-2)}}];
const panels=new Map(),node=()=>({addEventListener(){},after(p){panels.set('#'+p.id,p);}});
const root={hidden:false,innerHTML:'',querySelector(s){return s==='.sector-heading'||s==='#sector-stock-search'?node():panels.get(s)},querySelectorAll(){return []}};
const ctx={STOCK_GROUPS:groups,records,analyses,mode:'live',window:{},renderSectors(){},$:()=>root,fmt:(v,n=2)=>v.toFixed(n),esc:s=>String(s),document:{createElement:()=>({innerHTML:'',querySelector:()=>node()})},Date};
vm.createContext(ctx);vm.runInContext(fs.readFileSync('sector-capital.js','utf8'),ctx);ctx.renderSectors();
for(const id of ['#sector-hot-strength','#sector-weekly-strength']){
 const html=panels.get(id).innerHTML;
 for(const [code,score] of [['8021','12/15'],['5498','15/15'],['3167','—']]){
   const button=html.match(new RegExp('data-hot-stock="'+code+'"[^>]*>([\\s\\S]*?)</button>'))?.[1];
   assert.ok(button,id+' '+code);
   assert.ok(/<span class="sector-stock-statline">[\s\S]*?%<\/span><span class="sector-ma-rank/.test(button),'Score must immediately follow return');
   assert.ok(button.includes('均線 '+score),id+' '+code+' '+score);
 }
}
for(const id of ['#sector-hot-strength','#sector-weekly-strength']){const html=panels.get(id).innerHTML;assert.ok(html.indexOf('data-hot-stock="5498"')<html.indexOf('data-hot-stock="8021"'),'15 points must precede 12 even when market rank is reversed');assert.ok(!html.includes('均線排名 #'));}
assert.ok(panels.get('#sector-hot-strength').innerHTML.includes('均線 12/15'));
assert.ok(root.innerHTML.includes('.sector-stock-statline{display:inline-flex'));
console.log('Sector daily and weekly lists show original 15-point score next to return; stale score not shown and rank ignored.');
const snapshot=JSON.parse(fs.readFileSync('revenue-seed.json','utf8')).stocks;
const canonical=ctx.window.getHotSectorGroups();
const approved={"航運":["2612","2617","5608","2641"],"記憶體":["8277","8088"],"銅箔基板 CCL":["6672"],"AI 伺服器":["2356","3706"],"重電":["1514"],"軍工":["5314"],"工具機":["4576","8234"],"機器人／自動化":["6438"],"特用化學":["1773","1711","4768"],"CoWoS":["7734","6438","2464","3711"],"連接器":["3023","3501","6115","6133","4943","3217","3322","3492","3511","3710","5457","6126","6158","6185","6279","6290","6418","6913","8147"],"工業電腦":["2397","2405","3022","3416","6928","7710","3088","3479","3577","3594","6245","6570","6680","6922","8050","8076"]};
for (const [group,codes] of Object.entries(approved)) {
 assert.ok(canonical.has(group),group);
 for(const code of codes) {
  assert.ok(canonical.get(group).has(code),group+' '+code+' missing');
  assert.ok(snapshot[code]?.name,code+' missing in official revenue snapshot');
 }
}
assert.equal(canonical.size,45);
console.log('Expanded thematic members are deduplicated by the canonical sets and verified against the official revenue snapshot.');
