const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('app.js','utf8'),html=fs.readFileSync('index.html','utf8');
assert.ok(!html.includes('id="ownership-provenance"'),'compact page must stay compact');
assert.ok(!source.includes("$('ownership-provenance')"),'removed explanation must not be dereferenced');
const node=()=>({value:'',hidden:false,textContent:'',innerHTML:'',title:''});
const nodes=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],node()]));
const $=id=>nodes.get(id)||null;
$('ownership-week').value='2026-12-31';
const bars=Array.from({length:5},(_,i)=>({date:'2026-12-'+(27+i),close:100,volume:1000}));
const stock={code:'1234',name:'測試股',market:'上市',bars,t:bars.at(-1),score:10};
const weeks=[{date:'2026-12-24',source:'https://github.com/example',stocks:{'1234':{'400':20,'1000':10}}},{date:'2026-12-31',source:'official',stocks:{'1234':{'400':21,'1000':11}}}];
const ctx=vm.createContext({$,mode:'live',records:[stock],analyses:[stock],ownership:{weeks},ownershipMode:'increase',holding:'400',avg:a=>a.reduce((p,x)=>p+x,0)/a.length,esc:String,fmt:String,regulatoryBadges:()=>'',chipMetrics:()=>'',industryLabel:()=>'',document:{querySelector:()=>({closest:()=>node()}),querySelectorAll:()=>[]}});
const ownershipCode=source.split('\n').find(l=>l.startsWith('function renderOwnership()'));
vm.runInContext(ownershipCode+'\nrenderOwnership();',ctx);
assert.match($('ownership-rows').innerHTML,/測試股/);
assert.match($('ownership-status').textContent,/共 1 名/);
assert.match($('ownership-period').title,/公開歷史留存/);
delete weeks[0].source;delete weeks[1].source;
vm.runInContext('renderOwnership()',ctx);
assert.match($('ownership-period').title,/來源待確認/);
const load=source.slice(source.indexOf('async function loadMarket('),source.indexOf('async function refreshMarket('));
async function test(){
  const state={$,records:[],mode:'demo',marketUpdated:'',marketRequest:null,marketRecoveryAttempts:2,
    getMarketSnapshot:async()=>({data:{stocks:[stock],updated_at:'2026-12-31T18:00:00+08:00'},cached:false}),
    snapshotTradingDate:()=>stock.t.date,render:()=>{},sectors:{hidden:true},console:{error(){}},document:{hidden:false},setTimeout(){}};
  const sandbox=vm.createContext(state);vm.runInContext(load,sandbox);
  await sandbox.loadMarket();assert.equal(sandbox.mode,'live');assert.equal(sandbox.records.length,1);assert.match($('source-note').textContent,/2026-12-31/);assert.equal($('message').textContent,'');
  sandbox.render=()=>{throw Error('optional renderer failed')};await sandbox.loadMarket();assert.match($('message').textContent,/已取得盤後行情，但畫面更新失敗/);assert.equal(sandbox.records.length,1);
  sandbox.getMarketSnapshot=async()=>{throw Error('HTTP 503')};await sandbox.loadMarket();assert.match($('message').textContent,/盤後資料讀取失敗：HTTP 503/);assert.equal(sandbox.records.length,1);
  console.log('Compact ownership rendering, successful market load, separate render and fetch errors, preservation of prior data passed.');
}
test().catch(e=>{console.error(e);process.exitCode=1});
