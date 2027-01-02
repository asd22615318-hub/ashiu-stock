const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const app=fs.readFileSync('app.js','utf8');
const text=app.slice(app.indexOf('function createSupplementalQueue('),app.indexOf('const supplementalQueue='));
const create=vm.runInNewContext(text+'\ncreateSupplementalQueue');
const tick=()=>new Promise(r=>setImmediate(r));
(async()=>{
 const queue=create(2);const started=[],finished=[],resolvers={};
 const job=name=>()=>new Promise((resolve,reject)=>{started.push(name);resolvers[name]=()=>{finished.push(name);resolve(name);};if(name==='bad')resolvers[name]=()=>reject(Error('expected'));});
 const broker=queue.enqueue(job('broker'),5);
 const revenue=queue.enqueue(job('revenue'),3);
 const ownership=queue.enqueue(job('ownership'),1);
 const institutional=queue.enqueue(job('institutional'),2);
 const bad=queue.enqueue(job('bad'),4).catch(e=>e.message);
 await tick();assert.deepEqual(started,[]);
 queue.release();queue.release();await tick();assert.deepEqual(started,['ownership','institutional']);
 resolvers.ownership();await tick();assert.deepEqual(started,['ownership','institutional','revenue']);
 resolvers.institutional();await tick();assert.equal(started.at(-1),'bad');
 resolvers.bad();await tick();assert.equal(started.at(-1),'broker');
 resolvers.revenue();resolvers.broker();
 const result=await Promise.all([ownership,institutional,revenue,bad,broker]);assert.deepEqual(result,['ownership','institutional','revenue','expected','broker']);
 const after=queue.enqueue(()=>Promise.resolve('after'),1);assert.equal(await after,'after');
 assert.ok(app.includes('loadMarket().finally(')&&app.includes('setTimeout(releaseAuxiliary,20000)'));
 for(const f of ['broker-daily.js','chipburst-radar.js','revenue-radar.js']) {
   const src=fs.readFileSync(f,'utf8');assert.ok(src.includes('window.queueSupplementalData(loadSupplementalReport,')&&src.includes('else loadSupplementalReport()'),f);
 }
 console.log('Market-first gate, priority order, maximum 2 background tasks, failure recovery and late jobs passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
