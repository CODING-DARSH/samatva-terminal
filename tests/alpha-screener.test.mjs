import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {createHmac} from 'node:crypto';
import worker from '../dist/worker.js';

const snapshot=JSON.parse(fs.readFileSync(new URL('../worker-src/cloud/alpha-snapshot.json',import.meta.url),'utf8'));

test('screener snapshot reconciles coverage and both rankings',()=>{
 assert.ok(snapshot.ranked>0&&snapshot.weakQualified>0);
 assert.equal(snapshot.ranked,snapshot.rows.length);
 assert.equal(snapshot.ranked+Object.values(snapshot.excluded).reduce((a,b)=>a+b,0),snapshot.observed);
 assert.equal(new Set(snapshot.rows.map(row=>row.isin)).size,snapshot.ranked);
 let previous=Infinity;
 for(const [i,row] of snapshot.rows.entries()){
  assert.equal(row.rank,i+1);
  assert.ok(row.score<=previous);
  assert.ok(row.medianTradedValue>=1e8);
  previous=row.score;
 }
 const weak=snapshot.rows.filter(row=>row.weakRank!==null).sort((a,b)=>a.weakRank-b.weakRank);
 assert.equal(weak.length,snapshot.weakQualified);
 for(const [i,row] of weak.entries()){
  assert.equal(row.weakRank,i+1);
  assert.ok(row.downDays>=15&&row.downDayExcess>=0&&row.marketExcess21>=0);
  assert.equal(row.status,row.return21>0?'Advancing':'Defensive watch');
 }
});

test('owner preview API is private and serves the generated snapshot',async()=>{
 const env={GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',EQUORA_AUTH_KEY:'cd'.repeat(32),EQUORA_OWNER_EMAIL:'owner@example.com'};
 function cookie(ownerEmail){
  const p=Buffer.from(JSON.stringify({kind:'session',aud:env.GOOGLE_CLIENT_ID,sub:'1',ownerEmail,exp:Math.floor(Date.now()/1000)+120})).toString('base64url');
  return '__Host-equora-session='+p+'.'+createHmac('sha256',Buffer.from(env.EQUORA_AUTH_KEY,'hex')).update(p).digest('base64url');
 }
 const get=auth=>worker.fetch(new Request('https://equora.example/api/v2/alpha-screener',{headers:auth?{cookie:auth}:{}}),env);
 assert.equal((await get()).status,401);
 assert.equal((await get(cookie())).status,403);
 const owner=await get(cookie('owner@example.com'));
 assert.equal(owner.status,200);
 assert.equal(owner.headers.get('cache-control'),'no-store');
 assert.deepEqual(await owner.json(),snapshot);
});
