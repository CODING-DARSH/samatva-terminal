import {test} from 'node:test';
import assert from 'node:assert/strict';
import {forwardStatus} from './hosted-assets/review-quality.js';
import {stats,choose,filters} from './research-pf.mjs';
const sample=Array.from({length:60},(_,i)=>({date:'2026-04-'+String(1+Math.floor(i/3)).padStart(2,'0'),exit:'2026-05-01',phase:i%5,status:'filled',rules:['test'],gross:i%3===0?-1:4}));
test('future and same-day exits are invisible',()=>{
 assert.equal(choose(sample,'2026-05-01',5).rule,'PASS');
 assert.equal(choose(sample,'2026-05-02',5).rule,'test');
});
test('no evidence has no PF and concentrated samples fail',()=>{
 assert.equal(stats([]).pf,null);
 assert.equal(choose(sample.map(r=>({...r,date:'2026-04-01'})),'2026-06-01',5).rule,'PASS');
 assert.equal(choose(sample.map(r=>({...r,gross:1.2})),'2026-06-01',5).rule,'PASS');
});
test('costs and missing prices can invalidate a profitable history',()=>{
 const weak=sample.map(r=>({...r,gross:r.gross>0?1.8:-1}));
 assert(stats(weak).pf>1);
 assert.equal(choose(weak,'2026-06-01',5).rule,'PASS');
 assert.equal(choose(sample.map((r,i)=>i<10?{...r,status:'unresolved'}:r),'2026-06-01',5).rule,'PASS');
});
test('breadth follows bearish direction',()=>{
 assert(filters({side:-1,regime:'below',breadth:-8,liquid:true}).includes('broadTrend'));
});
test('history alone cannot show forward support',()=>{
 const r={n:35,profitFactor:2,missing:0,recentN:12,recentPass:true,meanNetPct:.3};
 assert.equal(forwardStatus(r),'Evidence insufficient');
 assert.equal(forwardStatus({...r,supported:true}),'Forward criteria met');
 assert.equal(forwardStatus({...r,supported:true,missing:1}),'Incomplete prices');
 assert.equal(forwardStatus({...r,supported:true,recentPass:false}),'Recent cost test unconfirmed');
 assert.equal(forwardStatus({...r,n:2}),'2 of 30 completed');
});