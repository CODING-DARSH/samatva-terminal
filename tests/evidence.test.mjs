import test from 'node:test'
import assert from 'node:assert/strict'
import {auditTrial} from '../hosted-assets/trial-audit.mjs'
import {fundamentals,history,matches,growth} from '../hosted-assets/evidence-core.js'
import {flowReading,ranks} from '../hosted-assets/flow-evidence.mjs'
import {breakdown} from '../worker-src/lib/ownership-breakdown.mjs'
import rolling from '../hosted-assets/rolling.json' with {type:'json'}
import trial from '../worker-src/lib/trial-market.json' with {type:'json'}
test('year comparisons require exact prior date and positive base',()=>{
 const history=[{year:'Mar 2026',profit:200},{year:'Mar 2024',profit:100}]
 assert.equal(fundamentals({history}).profit,null)
 history.push({year:'Mar 2025',profit:100})
 assert.equal(fundamentals({history}).profit,100)
 assert.equal(growth(3,0),null);assert.equal(growth(3,-1),null)
 history.push(history.at(-1));assert.equal(fundamentals({history}).profit,null)
})
test('financial companies skip industrial cash flow tests',()=>{
 const row={history:[{year:'Mar 2026',profit:100,cfo:-100}]}
 assert.equal(fundamentals(row).warnings.length,1)
 assert.equal(fundamentals({...row,bank:true}).warnings.length,0)
})
test('missing, future and contradictory bars are not fabricated',()=>{
 const t=Date.parse('2025-01-01')
 assert.equal(history([{t,c:20,partial:true},{t:t+3e9,c:25}],t+1e9).length,0)
 assert.throws(()=>history([{t,c:4},{t,c:5}]))
})
test('analog outcomes mature before the target and never overlap',()=>{
 const bars=Array.from({length:700},(_,i)=>({t:i*86400000,c:200+Math.sin(i/10),date:i}))
 const rows=matches(bars)
 assert.ok(rows.length>=2)
 for(const a of rows){assert.ok(a.i+90<699);for(const b of rows)if(a!==b)assert.ok(Math.abs(a.i-b.i)>=90)}
})
test('P7 reconstruction tracks the dated export within rounding',()=>{
 const scores=trial.rows.filter(r=>r.pos).map(r=>Math.abs(auditTrial(r,trial.date).score-r.pos.pos_score))
 console.log('P7 rows',scores.length,'max difference',Math.max(...scores))
 assert.ok(scores.length&&Math.max(...scores)<.03)
})
test('VCP close location requires identical symbol, session and close',()=>{
 const date='2026-01-01',r={symbol:'X',as_of:date,close:165,vcp:{date}},b={date,symbol:'X',c:165,h:200,l:100}
 assert.equal(auditTrial(r,date,b).rows.at(-1)[1],true)
 assert.equal(auditTrial(r,date,{...b,symbol:'Y'}).rows.at(-1)[1],null)
 assert.equal(auditTrial(r,'2025-01-01').rows.length,0)
})
test('unobserved returns and unknown values do not imply a flow direction',()=>{
 assert.equal(flowReading(null,2),'Flow unavailable')
 assert.match(flowReading(-500,null),/unavailable/)
 assert.doesNotMatch(flowReading(-500,2),/domestic/i)
 assert.deepEqual(ranks([{netLatestHalfCr:null}]),[[],[]])
 const {summary}=breakdown([{kind:'Bulk',side:'BUY',value:null}])
 assert.equal(summary.missing,1);assert.equal(summary.market,0)
})
test('all forward runs have ordered tail frequencies and reconcile regimes',()=>{
 for(const folds of Object.values(rolling)){
  assert.deepEqual(folds.map(f=>f.year),[2024,2025,2026])
  for(const {rows} of folds)for(const r of Object.values(rows)){
   assert.ok(r.hits[0]>=r.hits[1]&&r.hits[1]>=r.hits[2])
   assert.ok(r.states.reduce((s,[n])=>s+n,0)<=r.n)
   if(r.n>1)assert.ok(r.stress<=r.avg&&r.trim<=r.avg)
  }
 }
})
