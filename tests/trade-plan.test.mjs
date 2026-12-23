import test from 'node:test';
import assert from 'node:assert/strict';
import Trade from '../worker-src/oracle/trade-plan.cjs';
import Cost from '../worker-src/oracle/oracle-cost.cjs';
import Ind from '../worker-src/singularity/singularity-indicators.cjs';
import {completedHistory} from '../worker-src/lib/completed-history.cjs';

const now=Date.parse('2026-11-26T12:00:00+05:30');
const input={symbol:'RELIANCE',capital:100000,maxMonetaryLoss:2400,entry:100,stop:96,target:110,horizon:5,stressCapPct:5};
const rows=Array.from({length:650},(_,i)=>({t:Date.UTC(2023,0,i+1,4),o:100,c:100,ac:90,h:115,l:90,v:10000}));
const history={bars:rows,source:'Isolated test fixture'};

test('largest whole-share gap-budget size matches independent exhaustive cost check',()=>{
 const plan=Trade.parsePlan(input),result=Trade.evaluatePlan(plan,history,now);
 assert.equal(result.status,'OK');
 const gapFill=96*.95*.9995;
 let maximum=0;
 for(let q=1;q<=1000;q++){
  const basis=Cost.legTransactionCost(q*100.05,'buy',plan.costConfig).total;
  const fees=Cost.legTransactionCost(q*gapFill,'sell',plan.costConfig).total;
  if(q*(100.05-gapFill)+basis+fees<=2400)maximum=q;
 }
 // Remove the liquidity limit for the stress-size comparison.
 const uncapped=Trade.evaluatePlan(Trade.parsePlan({...input,maxAdvPct:10,maxConcentrationPct:100}),history,now);
 assert.equal(uncapped.constraints.binding,'Gap stress');
 assert.equal(uncapped.position.shares,maximum);
 const size=uncapped.position.shares;
 const testLoss=q=>q*(100.05-gapFill)+Cost.legTransactionCost(q*100.05,'buy',plan.costConfig).total+
  Cost.legTransactionCost(q*gapFill,'sell',plan.costConfig).total;
 assert.ok(testLoss(size)<=2400&&testLoss(size+1)>2400);
 assert.equal(result.position.shares,100);
 assert.equal(result.evidence.ambiguous,result.evidence.sample);
 assert.deepEqual(result.evidence.targetFirstRange,[0,1]);
 assert.ok(result.evidence.meanNetPnlRange[0]<0&&result.evidence.meanNetPnlRange[1]>0);
 assert.ok(Number.isFinite(result.evidence.tailMean));
});

test('invalid plans, incomplete volume, thin tails, and current-session exclusion stay explicit',()=>{
 assert.throws(()=>Trade.parsePlan({...input,symbol:'NIFTY'}),e=>e.status===400);
 assert.throws(()=>Trade.parsePlan({...input,liveMode:true}),e=>e.status===403);
 assert.throws(()=>Trade.parsePlan({...input,stop:102}),e=>e.status===400);
 const last=[...rows.slice(0,-1),{...rows.at(-1),v:null}];
 assert.equal(Trade.evaluatePlan(Trade.parsePlan(input),{bars:last},now).status,'UNAVAILABLE');
 const long=Trade.evaluatePlan(Trade.parsePlan({...input,horizon:20}),history,now);
 assert.equal(long.evidence.status,'HISTORICAL_SAMPLE');
 assert.equal(long.evidence.tailMean,null);
 const sameDay={t:Date.parse('2026-11-26T09:15:00+05:30'),o:100,c:155,h:155,l:100,v:999999};
 const previous={...sameDay,t:sameDay.t-86400000,c:102};
 assert.deepEqual(completedHistory({bars:[previous,sameDay]},'RELIANCE',now).bars.map(row=>row.c),[102]);
});

test('variance ratio z uses the unscaled heteroskedastic variance of the ratio',()=>{
 const returns=Array.from({length:120},(_,i)=>.01*Math.sin(i/2)+.005*Math.cos(i/11));
 const q=5,mean=returns.reduce((a,b)=>a+b)/returns.length;
 const squared=returns.map(value=>(value-mean)**2);
 const sum=squared.reduce((a,b)=>a+b);
 let variance=0;
 for(let k=1;k<q;k++)variance+=(2*(q-k)/q)**2*squared.slice(k).reduce((out,value,i)=>out+value*squared[i],0)/sum**2;
 const result=Ind.varianceRatio(returns,q);
 assert.ok(Math.abs(result.zStat-(result.vr-1)/Math.sqrt(variance))<1e-10);
});
