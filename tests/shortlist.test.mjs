import test from 'node:test'
import assert from 'node:assert/strict'
import {tickers,validSymbol,compareStock} from '../hosted-assets/confirmation.mjs'
const date='2026-02-12'
const row={symbol:'TCS',close:100,shortScore:69,swingScore:78,turnoverCr:200,deliveryZScore:1,change:1}
const scan={date,expectedDate:date,rows:[row]}
const setup={symbol:'TCS',status:'OK',lastClose:100,asOfDate:date,currency:'INR',verdict:'ACTIONABLE_PULLBACK',gatesFailed:[]}
const audit={end:date,groups:[7,42].map(days=>({days,side:1,gate:{ready:true},conditions:[]}))}
function check(stock={},radar={},report=null,review=audit){
 return compareStock('TCS',report,{...scan,rows:[{...row,...stock}]},{...setup,...radar},review,Date.parse('2026-02-13')).status
}
test('NSE paste normalizes duplicates and rejects other exchanges',()=>{
 assert.deepEqual(tickers('TCS, nse:tcs M&M.NS; INFY-EQ'),['TCS','M&M','INFY'])
 assert.equal(validSymbol('BSE:TCS'),false)
})
test('no agreement across sessions, symbols, or prices',()=>{
 assert.equal(check({},{},{date:'2026-02-11',close:100}),'Date mismatch')
 assert.equal(check({},{lastClose:95}),'Price mismatch')
 assert.equal(check({},{symbol:'INFY'}),'Unverified')
 assert.equal(check({close:null}),'Unverified')
})
test('agreement requires published review and passed setup',()=>{
 assert.equal(check(),'Aligned')
 assert.equal(check({},{},null,null),'Review')
 assert.equal(check({shortScore:-9}),'Conflict')
 assert.equal(check({},{verdict:'WATCH_EARLY_COIL'}),'Wait')
 assert.equal(check({},{gatesFailed:['MACRO_REGIME_RISK']}),'Blocked')
 assert.equal(check({},{},null,{...audit,groups:[{days:7,side:1,gate:{paused:true}}]}),'Paused')
 assert.equal(check({},{modelVersion:'vcp-logit-v1',trainCount:35,holdoutCount:14,pLogistic:.6,spacedCount:12,spacedSkillPct:3,brierSkillPct:4,vcpContracting:true}),'Aligned + VCP')
})
import {capture,pairedStats} from '../hosted-assets/paired-core.mjs'
import {outcome} from '../hosted-assets/signal-core.mjs'
test('weak scores remain descriptive and missing gates never pass',()=>{
 assert.equal(check({shortScore:26,swingScore:35}),'Support only')
 assert.equal(check({shortScore:12,swingScore:35}),'Watch')
 assert.equal(check({},{gatesFailed:undefined}),'Unverified')
 assert.equal(check({},{gatesFailed:['BENCHMARK_UNAVAILABLE']}),'Unverified')
 assert.equal(check({},{modelVersion:'vcp-logit-v1',trainCount:30,holdoutCount:30,vcpContracting:true,pLogistic:.65,brierSkillPct:2,spacedSkillPct:-5,spacedCount:12}),'Aligned')
})
test('record failed setups, keep data gaps distinct, compare like for like',()=>{
 const first=capture(row,setup,'Aligned',date,'Manual',15,1)
 const gap=capture(row,setup,'Price mismatch',date,'Report',15,1)
 assert.notEqual(first.id,gap.id);assert.equal(gap.usable,false)
 const blocked=capture(row,{...setup,verdict:'NO_TRADE_GATED',gatesFailed:['NO_SETUP']},'Blocked',date,'Manual',15,1)
 assert.equal(blocked.usable,true)
 const r=pairedStats([{...first,net:2},{...blocked,net:8},{...blocked,net:-1},{...first,net:18,overlap:true},{net:null}],true)
 assert.equal(r[0].n,3);assert.equal(r[2].lift,-1);assert.equal(r[2].missed,1);assert.equal(r[2].avoided,1)
 for(const n of [7,30,42])assert.equal(outcome(first,n,[date],{}).state,'Pending')
})
