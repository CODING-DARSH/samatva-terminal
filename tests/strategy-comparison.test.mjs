import test from 'node:test';
import assert from 'node:assert/strict';
import API from '../worker-src/cloud/api.cjs';
import Providers from '../worker-src/cloud/providers.cjs';

const route = args => API.route({method:'POST',args},new URL('https://equora.example/api/v2/backtest'));
const trend = {entry:{mode:'all',conditions:[{field:'emaGap',operator:'crossesAbove',value:0,period:10}]},
 exit:{mode:'any',conditions:[{field:'emaGap',operator:'below',value:0,period:10}]}};

test('backtest comparison shares history, holdout, costs and stress while preserving baseline results',async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.UTC(2026,10,27,9)});
 let requests=0;
 t.mock.method(Providers,'fetchJson',async ()=>{
  requests++;
  const timestamp=Array.from({length:450},(_,i)=>Date.UTC(2024,0,1+i,4)/1000);
  const close=timestamp.map((_,i)=>100+i/8+9*Math.sin(i/7));
  return {chart:{result:[{timestamp,indicators:{quote:[{
   open:close.map(value=>value-.3),high:close.map(value=>value+2),low:close.map(value=>value-2),
   close,volume:close.map(()=>10000)
  }],adjclose:[{adjclose:close}]}}]}};
 });
 const settings={symbol:'RELIANCE',range:'5y',holdout:true,stress:true,costBps:21,slippageBps:7,allocation:67};
 const {comparison,...primary}=await route({...settings,comparison:trend});
 assert.equal(requests,1);
 assert.deepEqual(primary,await route(settings));
 const separate=await route({...settings,strategy:trend});
 assert.deepEqual(comparison.equity,separate.equity);
 assert.deepEqual(comparison.stress,separate.stress);
 assert.deepEqual(primary.equity.map(row=>row.t),comparison.equity.map(row=>row.t));
 for(const key of ['holdout','costBps','slippageBps','allocation'])assert.equal(primary.assumptions[key],comparison.assumptions[key]);
 assert.equal(comparison.stress.length,4);
 await assert.rejects(route({...settings,comparison:[]}),{status:400});
});
