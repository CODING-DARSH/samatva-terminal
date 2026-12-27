import assert from 'node:assert/strict';
import {test} from 'node:test';
import {profit,outcome,drawdown,variants,block} from './research-shadow.mjs';
import {settle,nextDates} from './research-forward.mjs';
const s={side:1,atr:2,high:105,low:95,close:100,symbol:'TEST',h:1,variants:['base']};
const bar=(open,high,low,close)=>[close,high,low,100,10,10,'EQ',open,100];
const b=bar(100,104,96,102);
test('long and short direction and trigger expiry',()=>{
 assert.equal(outcome(s,[b],'trigger').status,'unfilled');
 assert.equal(outcome({...s,side:-1},[b],'trigger').status,'unfilled');
 assert.equal(Math.round(outcome({...s,side:-1},[b],'base').gross),-2);
 assert(!variants(s).includes('persistent'));
});
test('adverse stop gaps and same-bar ambiguity',()=>{
 assert.equal(Math.round(outcome(s,[b.slice(0,2).concat([99,...b.slice(3)]),bar(90,92,85,89)],'stop').gross),-10);
 assert.equal(Math.round(outcome(s,[bar(110,115,102,114)],'trigger+stop').gross*110),-300);
 assert.equal(Math.round(outcome({...s,side:-1},[bar(92,100,90,91)],'trigger+stop').gross*92),-300);
});
test('missing and locked sessions are unresolved',()=>{
 for(const x of [undefined,bar(100,100,100,100)])assert.equal(outcome(s,[x],'base').status,'unresolved');
});
test('loss denominator and compounded peak',()=>{
 assert.equal(profit([1,2,-2]),1.5);assert.equal(profit([1]),null);
 assert.equal(drawdown([10,-10,-10]),-19);
 assert.notEqual(block('2026-10-30'),block('2026-11-02'));
});
test('forward dates, corporate actions and leakage',()=>{
 const snapshot={asOf:'2026-12-11',createdAt:'2026-12-13T10:00Z',signals:[s]};
 const [date]=nextDates(snapshot.asOf,1),p=[{date,data:{TEST:b}}];
 assert.equal(date,'2026-12-14');
 assert.equal(settle(snapshot,p,new Set([date+':TEST']))[0].status,'unresolved');
 assert.equal(settle(snapshot,p,new Set())[0].net.toFixed(1),'1.5');
 assert.throws(()=>settle({...snapshot,createdAt:'2026-12-14T05:00Z'},p,new Set()));
 assert.throws(()=>settle(snapshot,[{...p[0],date:'2026-12-15'}],new Set()));
});