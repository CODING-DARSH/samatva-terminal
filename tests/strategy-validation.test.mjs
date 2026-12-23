import assert from 'node:assert/strict';
import test from 'node:test';
import {createHmac} from 'node:crypto';
import Research from '../worker-src/cloud/strategy-validation.cjs';
import Analytics from '../worker-src/cloud/analytics.cjs';
import worker from '../dist/worker.js';

const day=86400000;
const t0=Date.UTC(2024,7,15,4);
const prices=Array.from({length:220},(_,i)=>{
 const c=100+i/8+12*Math.sin(i/5);
 return {t:t0+i*day,o:c+0.1,h:c+2,l:c-2,c,v:10000};
});
const packet=(symbol,bars)=>({symbol,ok:true,data:{bars,basis:'Fixture basis'}});
const request=args=>Research.request({symbol:'RELIANCE',...args});

test('watchlist backtest shares dates, skips gaps, and starts each simulation without positions',()=>{
 const {rules}=request({mode:'basket',symbols:['FIRST','SECOND','GAP','MISSING'],holdout:true});
 const result=Research.run('basket',[
  packet('FIRST',prices),packet('SECOND',prices.slice(20,210)),
  packet('GAP',prices.filter((_,i)=>i!==190)),{symbol:'MISSING',ok:false,error:'Provider unavailable'}
 ],rules,'5y');
 assert.deepEqual(result.rows.map(r=>r.symbol),['FIRST','SECOND']);
 assert.deepEqual(result.unavailable.map(r=>r.symbol).sort(),['GAP','MISSING']);
 for(const row of result.rows){
  assert.equal(row.from,result.from);
  assert.equal(row.through,result.through);
 }
 const sameRun=Analytics.backtest(prices.slice(0,210),rules,prices[153].t);
 assert.equal(result.sessions,57);
 assert.equal(result.rows[0].returnPct,sameRun.returnPct);
 assert.equal(result.rows[0].closedTrades,sameRun.closedTrades);
});

test('diagnostics reconcile annual compounding and concentration with the backtest',()=>{
 const {rules}=request({mode:'diagnostics'});
 const report=Research.run('diagnostics',[packet('RELIANCE',prices)],rules,'5y');
 const expected=Analytics.backtest(prices,rules);
 const trades=expected.trades.map(t=>t.pnl),winners=trades.filter(v=>v>0).sort((a,b)=>b-a);
 assert.ok(expected.closedTrades>0);
 const compounded=report.years.reduce((v,p)=>v*(1+p.returnPct/100),1);
 assert.ok(Math.abs(compounded-(1+expected.returnPct/100))<1e-9);
 assert.ok(Math.abs(report.realizedPnl-trades.reduce((a,b)=>a+b,0))<1e-9);
 assert.equal(report.realizedWithoutTopFive,report.realizedPnl-winners.slice(0,5).reduce((a,b)=>a+b,0));
 assert.equal(report.years.reduce((sum,p)=>sum+p.sessions,0),prices.length);
});

test('advanced research endpoints require owner access while the preview is active',async()=>{
 const env={GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',EQUORA_AUTH_KEY:'cd'.repeat(32),EQUORA_OWNER_EMAIL:'owner@example.com'};
 function cookie(ownerEmail){
  const p=Buffer.from(JSON.stringify({kind:'session',aud:env.GOOGLE_CLIENT_ID,sub:'1',ownerEmail,exp:Math.floor(Date.now()/1000)+120})).toString('base64url');
  return '__Host-equora-session='+p+'.'+createHmac('sha256',Buffer.from(env.EQUORA_AUTH_KEY,'hex')).update(p).digest('base64url');
 }
 const run=auth=>worker.fetch(new Request('https://equora.example/api/v2/strategy-validation',{
  method:'POST',headers:auth?{cookie:auth}:{},body:'{}'
 }),env);
 assert.equal((await run()).status,401);
 assert.equal((await run(cookie())).status,403);
 assert.equal((await run(cookie('owner@example.com'))).status,400);
});
