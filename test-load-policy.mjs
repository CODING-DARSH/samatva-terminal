import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
const moduleURL=src=>'data:text/javascript;base64,'+Buffer.from(src).toString('base64');
const source=name=>fs.readFileSync(new URL('./hosted-assets/'+name,import.meta.url),'utf8');
const client=moduleURL(source('data.js').replace("import{toast}from'/ui.js';","const toast=()=>{};"));
const d=await import(client);
const compute=await import(moduleURL(source('compute-client.js').replace("'/data.js'",JSON.stringify(client))));
const fail=status=>Response.json({error:'fixture'},{status});
test('one retry budget across gateway and network errors, never retry writes or throttling',async t=>{
 // During the session only the primary quotes endpoint runs.
 t.mock.method(Date,'now',()=>Date.UTC(2026,5,15,5));
 let n=0;
 t.mock.method(globalThis,'fetch',async()=>{if(++n===1)return fail(502);throw Error('offline')});
 await assert.rejects(d.api('quotes?symbols=A'),/offline/);assert.equal(n,2);
 for(const [method,status,headers] of [['GET',429,{}],['GET',503,{'Retry-After':'2'}],['POST',503,{}],['GET',401,{}]]){
  let calls=0;
  globalThis.fetch=async()=>{calls++;return Response.json({error:'fixture'},{status,headers})};
  await assert.rejects(d.api('quotes?symbols=A',{method}),e=>e.status===status);assert.equal(calls,1);
 }
});
test('navigation isolates history requests and stale data is never memoized',async t=>{
 let n=0,finish;
 t.mock.method(globalThis,'fetch',async()=>{
  if(++n===1)await new Promise(r=>{finish=r});
  return Response.json({bars:[{c:n}],stale:n===2});
 });
 const old=compute.fetchCachedHistory('A');
 d.resetRequests();
 const [a,b]=await Promise.all([compute.fetchCachedHistory('A'),compute.fetchCachedHistory('A')]);
 assert.equal(a,b);assert.equal(n,2);
 finish();await assert.rejects(old,e=>d.cancelled(e));
 const fresh=await compute.fetchCachedHistory('A');
 assert.equal(n,3);assert.equal(fresh.stale,false);
 assert.equal(await compute.fetchCachedHistory('A'),fresh);assert.equal(n,3);
});

test('after hours, pricing uses the NSE close while charts keep the direct quote route',async t=>{
 t.mock.method(Date,'now',()=>Date.UTC(2026,5,15,15));
 const calls=[];
 t.mock.method(globalThis,'fetch',async url=>{
  calls.push(url);
  return Response.json(url.includes('client-deals?')?{day:'2026-06-15',target:'2026-06-15',rows:{A:[105,100]}}:{mode:'direct'});
 });
 assert.equal((await d.api('quotes?symbols=A')).results.A.data.price,105);
 assert.equal((await d.api('quotes?symbols=A&usage=chart')).mode,'direct');
 assert.deepEqual(calls,['/api/v2/client-deals?kind=close&symbols=A','/api/v2/quotes?symbols=A&usage=chart']);
});
