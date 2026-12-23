import test from 'node:test'
import assert from 'node:assert/strict'
import {stage,agreement,confirmed,review,nearest,outcome,flowCheck} from '../hosted-assets/signal-core.mjs'
test('watch and blocked rows never confirm',()=>{
 const r={status:'OK',verdict:'ACTIONABLE_PULLBACK',gatesFailed:[]}
 assert.equal(confirmed(r),true)
 assert.equal(stage({...r,verdict:'WATCH_EARLY_COIL'}),'Coiling')
 assert.equal(stage({...r,gatesFailed:['BENCHMARK_UNAVAILABLE']}),'Blocked')
 assert.equal(confirmed({...r,status:'ERROR'}),false)
})
test('direction and transaction evidence are independent',()=>{
 const r={shortScore:65,swingScore:72,turnoverCr:11,deliveryZScore:1.5,change:2}
 assert.equal(agreement(r),'Bullish')
 assert.equal(flowCheck(r),'Elevated delivery')
 assert.equal(flowCheck({...r,dealNetCr:-2}),'Conflicting')
 assert.equal(agreement({...r,shortScore:101}),'Unknown')
 assert.equal(agreement({...r,shortScore:-62}),'Split')
})
test('exclude late entries, adjust splits, reject broken paths',()=>{
 const dates=[2,3,4,5,6,9].map(i=>'2026-11-0'+i)
 const row={symbol:'T',date:dates[0],at:Date.parse(dates[0]+'T12:00Z')}
 const bars=Object.fromEntries(dates.map((d,i)=>[d,{T:i<=1?[100,110,90,105,1]:[50,55,48,50,i===2?2:1]}]))
 assert.equal(outcome(row,5,dates,bars).net,-.5)
 assert.equal(outcome({...row,at:row.at+86400000},5,dates,bars).state,'Late or partial')
 delete bars[dates[3]]
 assert.equal(outcome(row,5,dates,bars).state,'Missing')
 assert.equal(outcome(row,10,dates,bars).state,'Pending')
})
test('forward metrics exclude repeats and missing returns',()=>{
 const a=review([{state:'Closed',net:2},{state:'Closed',net:20,overlap:true},{state:'Missing'},{state:'Closed',net:-1}])
 assert.equal(a.mean,.5);assert.equal(a.pf,2);assert.equal(a.failures.length,1)
})
test('twins cannot use current or future outcomes',()=>{
 const bars=Array.from({length:61},()=>({date:'2026-02-01',c:100}))
 const sample=(s,d)=>[s,'2025-01-01',d,1,0,0,0,0,0,1]
 assert.deepEqual(nearest(bars,'A',[sample('A','2025-08-01'),sample('B','2026-02-01'),sample('C','2025-09-01')]).map(x=>x.symbol),['C'])
})
