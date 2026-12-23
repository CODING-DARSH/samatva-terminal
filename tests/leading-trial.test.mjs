import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluateTrial,importTrial} from '../hosted-assets/trial-engine.mjs'
import report from '../worker-src/lib/trial-market.json' with {type:'json'}
const base={quality_check:'Pass',fo_label:'NOT_COVERED',liquid_10:true,technical_eligible:true,logistic_signal:true,industry:'IT',pos:{pos_actionable:true,pos_quality_ok:true,pos_composite_score:90}}
test('quality, short buildup and liquidity block every swing method',()=>{
 for(const patch of [{quality_check:'High pledge'},{fo_label:'SHORT_BUILDUP'},{liquid_10:false}]){
 const [row]=evaluateTrial({macro:true,rows:[{...base,vcp:{stage:'Volume confirmed'},...patch}]}).rows
 assert.ok(!row.risk&&!row.logistic&&!row.confirmed&&!row.slot)
 }
})
test('a developing VCP and a dry watch remain separate from confirmation',()=>{
 const rows=evaluateTrial({rows:['Developing','Dry watch','Volume confirmed'].map(stage=>({...base,vcp:{stage}}))}).rows
 assert.deepEqual(rows.map(r=>r.confirmed),[false,false,true])
})
test('basket requires macro and caps both the sector and total',()=>{
 const rows=Array.from({length:18},(_,i)=>({...base,industry:Math.floor(i/4)}))
 const result=evaluateTrial({macro:true,rows}).rows.filter(x=>x.slot)
 assert.equal(result.length,6)
 assert.equal(result.filter(x=>x.industry===0).length,2)
 assert.equal(evaluateTrial({macro:false,rows}).rows.filter(x=>x.slot).length,0)
})
test('only research fields reach hosted report',()=>{
 JSON.stringify(report,(key,value)=>{assert.doesNotMatch(key,/held_|broker|dhan|live_ltp|access_token|pnl_rupees|basket_slot/i);return value})
 assert.ok(report.rows.every(r=>r.as_of===report.date))
 assert.equal(new Set(report.rows.map(x=>x.symbol)).size,report.rows.length)
})
test('incomplete import rejected',()=>assert.throws(()=>importTrial({'TRIAL_SCREENER_SUMMARY.json':'{}'})))

