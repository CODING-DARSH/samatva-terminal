import test from 'node:test';
import assert from 'node:assert/strict';
import {evidence, modelSettings} from '../hosted-assets/model-check.js';
const row={modelVersion:'vcp-logit-v1',symbol:'ABC',asOfDate:'2025-01-01',verdict:'ACTIONABLE_PULLBACK',vcpContracting:true,pLogistic:.5,brierSkillPct:1,holdoutCount:10,trainCount:20,spacedCount:10,spacedSkillPct:2};
test('both setups require contraction, positive skill and adequate test data',()=>{
 for(const verdict of ['ACTIONABLE_PULLBACK','ACTIONABLE_BREAKOUT','ACTIONABLE_BASE_BREAKOUT']){
   assert.equal(evidence({...row,verdict}),'Aligned');
 }
 for(const patch of [{spacedCount:undefined},{spacedCount:9},{spacedSkillPct:-2},{vcpContracting:false},{modelVersion:null},{pLogistic:null},{pLogistic:.49},{brierSkillPct:0},{holdoutCount:9},{trainCount:19},{verdict:'NO_TRADE_GATED'}]){
   assert.notEqual(evidence({...row,...patch}),'Aligned');
 }
});
test('joint check needs matching date, symbol and bullish swing evidence',()=>{
 const audit={symbol:row.symbol,asOfDate:row.asOfDate,swingTerm:{summary:{finalScore:26}}};
 assert.equal(evidence(row,audit),'Aligned');
 for(const patch of [{symbol:'XYZ'},{asOfDate:'2024-12-31'},{swingTerm:{summary:{finalScore:25}}}]){
   assert.notEqual(evidence(row,{...audit,...patch}),'Aligned');
 }
 assert.notEqual(evidence(row,null),'Aligned');
 assert.equal(modelSettings({horizon:30}).horizon,15);
 assert.equal(modelSettings({horizon:10}).horizon,10);
});
