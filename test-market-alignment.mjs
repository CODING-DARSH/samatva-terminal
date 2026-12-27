import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {readOI,readIndex,combine,factors} from './worker-src/lib/market-alignment.mjs';
import {guard} from './worker-src/private-entry.mjs';
import {renewedSessionCookie} from './worker-src/lib/google-auth.mjs';
import {randomBytes} from 'node:crypto';
const date='2026-12-11';
const read=f=>fs.readFileSync(f,'utf8');
const oi=read('.wrangler/participant/'+date+'.csv');
const idx=read('.wrangler/replay/idx_11122026.csv');
const ui=await import('data:text/javascript;base64,'+Buffer.from(read('hosted-assets/market-context.js').replace("import * as D from '/data.js';","const D={};")).toString('base64'));
test('reject mismatched report dates and missing contracts',()=>{
 assert.throws(()=>readOI(oi,'2026-12-10'));
 assert.throws(()=>readOI(oi.replace('FII,','XXX,'),date));
 assert.throws(()=>readIndex(idx,'2026-12-10'));
 assert.equal(readIndex(idx,date).vix,14.85);
 assert.equal(combine({date},{date}),null);
 assert.equal(factors(null,{}),null);
});
test('no signals on unavailable or positive benchmark, exclude BSE and incomplete reviews',()=>{
 const r={series:'EQ',exchange:'NSE',week:-3,state:'Research queue'},m={small:-2};
 assert(ui.pullback(m,r));assert(!ui.pullback(m,{...r,exchange:'BSE'}));
 assert(!ui.pullback(null,r));assert(!ui.pullback({small:1},r));
 assert(ui.leader(m,{side:'bullish',swing:true,week:1}));
 assert(!ui.leader(m,{side:'bullish',swing:false,week:1}));
 assert(!ui.leader(null,{side:'bullish',swing:true,week:1}));
});
test('private live route verifies both dates and reuses public data',async()=>{
 const clock=Date.now;
 Date.now=()=>Date.parse('2026-12-13T10:00:00Z');
 const env={GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',EQUORA_AUTH_KEY:randomBytes(32).toString('hex')};
 const cookie=renewedSessionCookie({sub:'fixture',aud:env.GOOGLE_CLIENT_ID,exp:0,kind:'session',name:'Test'},env).split(';')[0];
 const get=headers=>guard(new Request('https://fixture.invalid/api/v2/market-alignment?date='+date,{headers}),env,{});
 assert.equal((await get({})).status,401);
 assert.equal((await get({cookie,'X-Samatva-Account':'other'})).status,409);
 const original=global.fetch;
 let calls=0;
 try{
  Date.now=()=>Date.parse('2026-12-13T10:00:00Z');
  global.fetch=async url=>{
   calls++;
   const d=url.includes('11122026')?'11':'04';
   return new Response(read(url.includes('participant')?'.wrangler/participant/2026-12-'+d+'.csv':'.wrangler/replay/idx_'+d+'122026.csv'));
  };
  const {market}=await (await get({cookie})).json();
  assert.equal(market.start,'2026-12-04');
  assert.equal(market.flow.toFixed(2),'2.90');
  assert.equal(market.small.toFixed(2),'0.45');
  await get({cookie});
  assert.equal(calls,4);
 }finally{global.fetch=original;Date.now=clock}
});