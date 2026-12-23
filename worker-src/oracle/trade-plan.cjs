'use strict';

const Public=require('../cloud/public-data.cjs');
const Symbols=require('../cloud/symbols.cjs');
const Basis=require('../cloud/basis.cjs');
const {completedHistory,sessionDate}=require('../lib/completed-history.cjs');
const Cost=require('./oracle-cost.cjs');
const {simulateHistoricalEventPath}=require('./oracle-first-passage.cjs');
const {rangeEstimators}=require('./oracle-volatility.cjs');

const cashSymbols=new Set(Symbols.list().map(row=>row.symbol));
const horizons=[5,10,20];
const stressLevels=[2,5,10,20];
const mean=values=>values.reduce((sum,value)=>sum+value,0)/values.length;
const finite=Number.isFinite;
const bad=message=>{throw Object.assign(Error(message),{status:400});};

function amount(input,label,min,max,fallback){
 const value=input==null||input===''?fallback:typeof input==='number'||typeof input==='string'&&input.trim()?Number(input):NaN;
 if(!finite(value)||value<min||value>max)bad(`${label} must be between ${min} and ${max}.`);
 return value;
}

function parsePlan(body){
 if(!body||typeof body!=='object'||Array.isArray(body))bad('Enter a valid trade plan.');
 if(body.liveMode===true)throw Object.assign(Error('Trade Planner only evaluates hypothetical setups.'),{status:403});
 const symbol=Symbols.resolve(body.symbol);
 if(!cashSymbols.has(symbol))bad('Choose an NSE cash equity from the supported symbol directory.');
 const capital=amount(body.capital,'Available cash',.01,1e12);
 const maxMonetaryLoss=amount(body.maxMonetaryLoss,'Loss budget',.01,capital);
 const existingExposure=amount(body.existingExposure,'Current holding',0,1e12,0);
 const portfolioValue=amount(body.portfolioValue,'Portfolio value',capital+existingExposure,1e12,capital+existingExposure);
 const maxConcentrationPct=amount(body.maxConcentrationPct,'Single-stock limit',.01,100,25);
 const maxAdvPct=amount(body.maxAdvPct,'Daily volume limit',.0001,100,1);
 const slippageBps=amount(body.slippageBps,'One-way slippage',0,200,5);
 const brokerageBps=amount(body.brokerageBps,'One-way brokerage',0,200,0);
 const dpCharge=amount(body.dpCharge,'Delivery debit fee',0,10000,Cost.NSE_DELIVERY_TARIFF.defaultDpSellCharge);
 const horizon=amount(body.horizon,'Holding period',5,20,10);
 if(!horizons.includes(horizon))bad('Choose 5, 10 or 20 trading sessions.');
 const stressCapPct=amount(body.stressCapPct,'Gap budget scenario',0,20,0);
 if(stressCapPct&&!stressLevels.includes(stressCapPct))bad('Choose a supported gap scenario.');
 const entry=amount(body.entry,'Entry',.01,1e8);
 const stop=amount(body.stop,'Stop',.01,1e8);
 const target=amount(body.target,'Target',.01,1e8);
 if(!(stop<entry&&entry<target))bad('A long delivery plan requires stop < entry < target.');
 return {symbol,capital,maxMonetaryLoss,portfolioValue,existingExposure,maxConcentrationPct,maxAdvPct,
  slippageBps,horizon,stressCapPct,entry,stop,target,costConfig:{brokerageMode:'custom_bps',brokerageBps,dpCharge}};
}

function largestFeasible(upper,accept){
 let low=0,high=upper;
 while(low<high){const candidate=Math.ceil((low+high)/2);if(accept(candidate))low=candidate;else high=candidate-1;}
 return low;
}

function evaluatePlan(plan,history,now=Date.now()){
 const validated=completedHistory(history,plan.symbol,now);
 const raw=validated.bars;
 const adjusted=Basis.adjusted(raw);
 const bars=adjusted.bars;
 const last=raw.at(-1);
 const provenance={source:history?.source??null,retrievedAt:history?.fetchedAt??null,
  firstDate:last?sessionDate(raw[0].t):null,lastDate:last?sessionDate(last.t):null,lastRawClose:last?.c??null,
  bars:bars.length,basis:adjusted.basis,quality:validated.quality.counts};
 const volume=raw.slice(-20).map(bar=>bar.v);
 if(volume.length<20||volume.some(value=>!finite(value)||value<=0))return {status:'UNAVAILABLE',symbol:plan.symbol,provenance,
  reason:'A complete set of 20 prior-session positive volumes is required to apply the liquidity limit.'};
 const advShares=mean(volume);
 // Keep entered prices as scenarios. The execution venue is responsible for validating instrument tick and band rules.
 const base=Cost.sizeLongPosition({...plan,advShares,maxConcentrationPct:100,snapTicks:false});
 const economics=shares=>Cost.evaluateTradeEconomics({...plan,advShares,shares});
 const exposureLimit=Math.max(0,plan.portfolioValue*plan.maxConcentrationPct/100-plan.existingExposure);
 const effectiveEntry=base.sizing.effectiveEntry;
 const concentrationCap=Math.floor(exposureLimit/effectiveEntry);
 const gapFill=(pct)=>Math.max(.01,plan.stop*(1-pct/100)*(1-plan.slippageBps/10000));
 const netAt=(price,position)=>position.shares*(price-position.effectiveEntry)-position.buyCosts.total-
  Cost.legTransactionCost(price*position.shares,'sell',plan.costConfig).total;
 const maximum=Math.min(base.sizing.shares,concentrationCap);
 const shares=plan.stressCapPct?largestFeasible(maximum,q=>-netAt(gapFill(plan.stressCapPct),economics(q))<=plan.maxMonetaryLoss+1e-9):maximum;
 const position=economics(shares);
 const binding=shares<maximum?'Gap stress':concentrationCap<=base.sizing.shares?'Concentration':
  ({liquidity_adv_cap:'Liquidity',capital:'Available cash',risk_budget:'Loss budget',insufficient_budget_or_fixed_fees:'Cash, loss budget or fees'})[base.constraints.bindingConstraint]||'Available cash';
 const stress=stressLevels.map(pct=>({pct,fill:gapFill(pct),loss:-netAt(gapFill(pct),position)}));

 const conservative=[],optimistic=[];
 let targetFirst=0,stopFirst=0,timeExit=0,ambiguous=0,gaps=0,sample=0;
 const {entry,stop,target,horizon,slippageBps}=plan;
 for(let start=bars.length-horizon-1;start>=0;start-=horizon+1){
  const window=bars.slice(start,start+horizon+1);
  if(window.some((bar,i)=>i&&bar.t-window[i-1].t>7*86400000))continue;
  const event=simulateHistoricalEventPath({i:start,t:window[0].t,entryClose:window[0].c,windowBars:window.slice(1)},target/entry,stop/entry,{horizon});
  sample++;
  if(event.ambiguous)ambiguous++;
  else if(event.conservative.outcome==='TARGET_FIRST')targetFirst++;
  else if(event.conservative.outcome==='STOP_FIRST')stopFirst++;
  else timeExit++;
  if(event.conservative.gapThroughStop)gaps++;
  if(shares){
   const proceeds=outcome=>outcome.outcome==='TARGET_FIRST'?position.effectiveTarget:
    Math.max(.01,entry*outcome.exitRatio*(1-slippageBps/10000));
   conservative.push(netAt(proceeds(event.conservative),position));
   optimistic.push(netAt(proceeds(event.optimistic),position));
  }
 }
 const range=rangeEstimators(bars,21)?.yangZhang;
 const tailSize=Math.ceil(conservative.length*.05);
 const tail=tailSize>=5?[...conservative].sort((a,b)=>a-b).slice(0,tailSize):[];
 const evidence={status:sample>=25?'HISTORICAL_SAMPLE':'INSUFFICIENT_SAMPLE',sample,
  ...(sample>=25?{targetFirst,stopFirst,timeExit,ambiguous,gaps,
   targetFirstRange:[targetFirst/sample,(targetFirst+ambiguous)/sample],
   stopFirstRange:[stopFirst/sample,(stopFirst+ambiguous)/sample],
   meanNetPnlRange:shares?[mean(conservative),mean(optimistic)]:null,
   tailSize,tailMean:tail.length?mean(tail):null,tailBoundary:tail.at(-1)??null}:{}),
  annualizedVolPct:range?.annualizedVolPct??null,
  scaledMovePct:range?100*Math.expm1(range.dailyVol*Math.sqrt(horizon)):null};
 return {status:'OK',symbol:plan.symbol,horizon,provenance,
  constraints:{advShares,liquidityCap:base.constraints.liquidityCapShares,concentrationCap,lossBudget:plan.maxMonetaryLoss,
   portfolioValue:plan.portfolioValue,stressCapPct:plan.stressCapPct,binding},
  position:{shares,entry,stop,target,capital:position.capitalDeployed,stopLoss:position.plannedNetLossAtStop,
   targetProfit:position.netProfitAtTarget,rewardRisk:position.netRiskReward,breakEven:position.breakEvenWinProb,
   stopFees:position.buyCosts.total+position.stopSellCosts.total,targetFees:position.roundTripCostAtTarget,
   effectiveEntry:position.effectiveEntry,effectiveStop:position.effectiveStop,effectiveTarget:position.effectiveTarget},
  stress,evidence,tariff:Cost.NSE_DELIVERY_TARIFF.version,costConfig:plan.costConfig};
}

async function runTradePlan(body){
 const plan=parsePlan(body);
 return evaluatePlan(plan,await Public.history(plan.symbol,'5y'));
}

module.exports={evaluatePlan,parsePlan,runTradePlan};
