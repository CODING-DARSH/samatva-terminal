import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewStock } from '../worker-src/conviction/conviction-analyst.mjs';

const stock={symbol:'STOCK',turnoverCr:50,deliveryPct:50,relativeTurnover:2,change:2,shortScore:65,swingScore:5};
const series=direction=>Array.from({length:21},(_,i)=>{
  const p=100+direction*i*0.3;
  return {STOCK:[p,p+1,p-1,p,1]};
});

test('a review can qualify either direction with only one high scoring horizon',()=>{
  const bull=reviewStock(stock,series(1),1);
  assert.equal(bull.side,'bullish');
  assert.equal(bull.short,true);
  assert.equal(bull.swing,false);
  const bear=reviewStock({...stock,change:-2,shortScore:10,swingScore:-64},series(-1),-2);
  assert.equal(bear.side,'bearish');
  assert.equal(bear.swing,true);
});

test('incomplete, volatile, illiquid and unconfirmed setups stay outside the watchlists',()=>{
  const partial=series(1);
  partial[1]={};
  assert.equal(reviewStock(stock,partial,1).side,'incomplete');
  const volatile=series(1).map(()=>({STOCK:[100,110,90,101,1]}));
  assert.equal(reviewStock(stock,volatile,0).side,'pass');
  assert.equal(reviewStock({...stock,turnoverCr:8},series(1),1).side,'pass');
  assert.equal(reviewStock({...stock,relativeTurnover:0.5},series(1),1).side,'pass');
  assert.equal(reviewStock(stock,series(1),10).side,'pass');
});

test('split adjustment preserves the review and unresolved actions suspend it',()=>{
  const adjusted=series(1);
  for(const {STOCK:b} of adjusted.slice(10)) for(let i=0;i<4;i++) b[i]/=2;
  adjusted[10].STOCK[4]=2;
  const r=reviewStock(stock,adjusted,1);
  assert.equal(r.side,'bullish');
  assert.equal(r.month,6);
  adjusted[10].STOCK[4]=null;
  assert.equal(reviewStock(stock,adjusted,1).side,'incomplete');
});
