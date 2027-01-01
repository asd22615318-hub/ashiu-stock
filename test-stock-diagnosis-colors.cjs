const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('stock-diagnosis.js','utf8'),css=fs.readFileSync('stock-diagnosis.css','utf8');
let submit;
const out={innerHTML:'',querySelector:()=>null};
const form={addEventListener:(name,fn)=>submit=fn};
const input={value:'0000'};
const root={querySelector:sel=>({'form':form,'input':input,'.sd-output':out}[sel]||null)};
const bars=Array.from({length:60},()=>({date:'2026-12-30',close:100,low:99,volume:1000}));
const stock={code:'0000',name:'測試',t:bars.at(-1),prev:bars.at(-1),bars,score:12};
const ctx=vm.createContext({window:{addEventListener:()=>{}},document:{getElementById:id=>id==='stock-diagnosis'?root:null},
 esc:String,fmt:(v,d)=>Number(v).toFixed(d),mode:'live',analyses:[stock],ownership:null,institutional:null,institutionalFlow:()=>null,
 valuationSnapshot:{stocks:{'0000':{date:'2026-12-30',pe:20,pb:3}}},valuationAssessment:()=>({status:'ready',level:'合理價',median:19}),TYPES:[]});
vm.runInContext(source,ctx);
submit({preventDefault(){}});
const rendered=out.innerHTML;
const overview=rendered.slice(rendered.indexOf('sd-defense-panel'),rendered.indexOf('<article class="sd-tile"><h3>均線與乖離'));
assert.ok(overview.includes('主要防守（日 K）')&&overview.includes('輔助防守（SMC）'));
assert.ok(overview.includes('sd-defense-row'));
assert.ok(!overview.includes('class="sd-note"'));
for(const kind of ['ma5','ma10','ma20','ma60','low3','pe','pb','median']){
 assert.ok(rendered.includes('class="sd-value sd-value-'+kind+'"'),kind);
 assert.ok(css.includes('.sd-value-'+kind),kind);
}
assert.ok(rendered.includes('sd-valuation-fair">合理價'));
assert.ok(rendered.includes('sd-muted">財報暫未取得'));
ctx.valuationSnapshot={stocks:{'0000':{date:'2026-12-30',pe:0,pb:null}}};ctx.valuationAssessment=()=>null;stock.bars=[];
submit({preventDefault(){}});
assert.ok(!out.innerHTML.includes('class="sd-value sd-value-pe"'));
assert.ok(!out.innerHTML.includes('class="sd-value sd-value-ma5"'));
assert.ok(out.innerHTML.includes('sd-muted">待補'));
console.log('Diagnosis indicator colors, relative valuation colors, muted missing values passed.');
