const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const calls=[];
let mode='ok';
const mockFetch=async url=>{
  const u=new URL(url),range=u.searchParams.get('range');calls.push(range);
  if((mode==='fallback'&&range==='1mo')||mode==='fail')return new Response('',{status:503});
  return Response.json({chart:{result:[{timestamp:[1760000000],indicators:{quote:[{open:[100],high:[101],low:[99],close:[100],volume:[100]}]}}]}});
};
// Execute the actual Worker handler; unrelated imported modules aren't called here.
const source=fs.readFileSync('worker.mjs','utf8').replace(/^import .*;$/gm,'').replace('export default {','globalThis.worker = {');
const context=vm.createContext({TextEncoder,crypto:webcrypto,Request,Response,URL,URLSearchParams,AbortSignal,fetch:mockFetch,console});
vm.runInContext(source,context);
(async()=>{
 const origin='https://example.test',env={SHARED_PASSWORD:'test-only'};
 const login=await context.worker.fetch(new Request(origin+'/__login',{method:'POST',headers:{Origin:origin},body:'password=test-only'}),env);
 assert.equal(login.status,303);
 const cookie=login.headers.get('Set-Cookie').split(';')[0];
 const call=range=>context.worker.fetch(new Request(origin+'/api/intraday?code=3715&market='+encodeURIComponent('上市')+(range?'&range='+range:''),{headers:{Cookie:cookie}}),env);
 const defaultResult=await (await call()).json();assert.equal(defaultResult.range,'5d');assert.equal(calls.join(','),'5d');
 calls.length=0;const longResult=await (await call('1mo')).json();assert.equal(longResult.range,'1mo');assert.equal(calls.join(','),'1mo');
 mode='fallback';calls.length=0;const fallback=await (await call('1mo')).json();assert.equal(fallback.range,'5d');assert.equal(fallback.requestedRange,'1mo');assert.equal(calls.join(','),'1mo,5d');
 calls.length=0;assert.equal((await call('1y')).status,400);assert.equal(calls.length,0);
 mode='fail';assert.equal((await call('1mo')).status,502);
 assert.ok(fs.readFileSync('smc-zones.js','utf8').includes('&range=1mo'));
 console.log('SMC month request, legacy five-day default, authenticated endpoint, range validation and upstream fallback passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
