import test from 'node:test';
import assert from 'node:assert/strict';
import forward from '../worker-src/conviction/forward-evidence.cjs';

test('signals enter after publication, charge costs, and exclude overlapping or incomplete outcomes', () => {
  const dates = Array.from({length: 20}, (_,i) => '2026-01-' + String(i+1).padStart(2,'0'));
  const bars = dates.map(d => ({d,o:100,h:103,l:98,c:102,factor:1}));
  bars[8].c = 99;
  const history = [1,2,9,19].map(i => ({published_at: dates[i]+'T11:00:00Z',scores:[72,45]}));
  const [intraday,short,swing] = forward.evaluatePublishedSignals(history,bars,bars);
  assert.equal(intraday.n,3);
  assert.equal(intraday.winRate,100);
  assert.equal(short.scenarios[1].count,0);
  assert.ok(short.scenarios[0].drawdown > 0);
  assert.equal(short.scenarios[0].winnerShare,100);
  assert.equal(short.n,2);
  assert.equal(short.pending,1);
  assert.equal(short.overlap,1);
  assert.equal(short.winRate,50);
  assert.ok(Math.abs(short.profitFactor-1)<1e-8);
  assert.equal(swing.n,0);
  assert.equal(swing.profitFactor,null);
  assert.equal(short.supported,false);
});

test('exchange-adjusted outcome matches bands, tracks both adverse extremes and reserves missing windows', async()=>{
  const {compareBands}=await import('../worker-src/conviction/score-cohorts.mjs');
  const dates=Array.from({length:12},(_,i)=>'2026-01-'+String(i+1).padStart(2,'0'));
  const bars=dates.map(d=>({d,o:100,h:105,l:90,c:100,factor:1}));
  for(const b of bars.slice(4)) Object.assign(b,{o:50,h:60,l:40,c:51});
  bars[4].factor=2;
  const signal=(i,sign)=>({session_date:dates[i],published_at:dates[i]+'T11:00:00Z',scores:[70*sign,35*sign,20]});
  const expected=compareBands({A:[70,35,20]},7,new Map([['A',{reportedOpen:100}]]),new Map([['A',{close:51}]]),new Map([['A',2]]))[3].mean;
  for(const sign of [1,-1]){
    const signals=[signal(0,sign),signal(1,sign)];
    const [,r]=forward.evaluatePublishedSignals(signals,bars,bars,sign);
    assert.ok(Math.abs(r.meanNetPct-(sign*expected-0.5))<1e-9);
    assert.ok(Math.abs(r.worstAdversePct-20)<1e-9);
    assert.equal(r.alignedN,1);
    const [,missing]=forward.evaluatePublishedSignals(signals,bars.filter(b=>b.d!==dates[1]),bars,sign);
    assert.equal(missing.missing,1);
    assert.equal(missing.overlap,1);
    assert.equal(missing.n,0);
    bars[4].factor=null;
    assert.equal(forward.evaluatePublishedSignals(signals,bars,bars,sign)[1].n,0);
    bars[4].factor=2;
  }
});

test('recent stress rejects decaying performance despite strong headline statistics',()=>{
  const dates=Array.from({length:41},(_,i)=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10));
  const bars=dates.map((d,i)=>({d,o:100,c:i>26?100.6:i%8===0?99:104,h:106,l:98,factor:1}));
  const signals=dates.slice(0,-1).map(d=>({session_date:d,published_at:d+'T11:00:00Z',scores:[75,30,12]}));
  const [r]=forward.evaluatePublishedSignals(signals,bars,bars);
  assert.ok(r.profitFactor>1.5 && r.winRate>65);
  assert.equal(r.recentPass,false);
  assert.equal(r.supported,false);
});
