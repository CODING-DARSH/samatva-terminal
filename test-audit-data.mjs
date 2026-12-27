import test from 'node:test';
import assert from 'node:assert/strict';
import {quoteTime,verifiedQuote,validBreadth,sectorExtremes,dailyCloses} from './hosted-assets/desk-quality.js';
import {isBrowserOnly,hasPrivateFields} from './worker-src/lib/sync-keys.mjs';
const now=Date.parse('2026-12-14T06:00Z');
const q={symbol:'ABC',timestamp:'2026-12-14T05:59Z',price:230};
test('watchlist preserves the last reliable price and tags it cached',()=>{
 for(const invalid of [{price:0},{price:Infinity},{symbol:'XYZ'},{timestamp:'2026-12-14T05:55Z'},{timestamp:'2026-12-14T07:00Z'},{timestamp:null}]){
  const result=verifiedQuote({ok:true,data:{...q,...invalid}},'ABC',q,now);
  assert.equal(result.stale,true);assert.equal(result.price,230);assert.equal(result.timestamp,q.timestamp);
 }
 assert.equal(verifiedQuote({ok:false,data:q},'ABC',null,now),null);
 assert.equal(verifiedQuote({ok:true,data:q},'ABC',null,now),q);
 assert.equal(quoteTime({price:100,sessionDate:'2026-12-14'},now),null);
 assert.ok(quoteTime({price:100,sessionDate:'2026-12-11'},now));
});
test('breadth reconciliation and small sector sets',()=>{
 assert.equal(validBreadth({total:5,up:3,down:1,flat:0}),false);
 assert.equal(validBreadth({total:5,up:3,down:1,flat:1}),true);
 assert.deepEqual(sectorExtremes(['B','C','A'].map((name,move)=>({name,move}))).map(x=>x.name),['A','C','B']);
});
test('daily data drops incomplete and future bars, rejects conflicting closes',()=>{
 const a={t:now-86400000,c:1},b={t:now,c:2};
 assert.deepEqual(dailyCloses([b,a,a,{...b,t:now+100},{...b,c:3,partial:true}],now),[a,b]);
 assert.throws(()=>dailyCloses([b,{...b,c:4}],now),/Conflicting/);
});
test('sync boundary excludes device history and nested secrets',()=>{
 assert.ok(isBrowserOnly('samatva:emerging:pins:v1'));
 assert.ok(isBrowserOnly('samatva:conviction:position:v1:ABC'));
 assert.ok(hasPrivateFields(JSON.stringify({nested:{access_token:'sample'}})));
 assert.equal(isBrowserOnly('samatva:watchlist'),false);
});
import intraday from './worker-src/lib/intraday.cjs';
test('short session close includes 15:15 to 15:30 and requires the closing row',()=>{
 const t=Date.parse('2026-12-11T13:15:00+05:30'),close=t+135*60000;
 const rows=[1,2,3].map((c,i)=>({t:t+i*3600000,o:c,h:c,l:c,c,v:10}));
 for(const includePartialBase of [false,true]){
   const run=(r,size)=>intraday.sessionBars(r,size,60,5,close,{shortClose:true,includePartialBase}).bars;
   assert.equal(run(rows,60).length,3);
   assert.deepEqual(run(rows,240),[{t,o:1,h:3,l:1,c:3,v:30}]);
   assert.deepEqual(run(rows.slice(0,2),240),[]);
 }
});

import {validFlows} from './hosted-assets/desk-quality.js';
test('institutional cash totals are finite and from a single exchange date',()=>{
 const cash={available:true,asOf:'11-Dec-2026',fii:{date:'2026-12-11',netValue:70},dii:{date:'11-Dec-2026',netValue:-20},combinedNet:50};
 assert.ok(validFlows(cash,now));
 assert.ok(!validFlows({...cash,combinedNet:49},now));
 assert.ok(!validFlows({...cash,fii:{...cash.fii,date:'10-Dec-2026'}},now));
 assert.ok(!validFlows({...cash,asOf:'31-Nov-2026'},now));
});
