'use strict';

const A=require('./analytics.cjs');
const {date}=require('../lib/market-data.cjs');
const StrategyRules=require('./strategy-rules.cjs');
const error=(message,status=400)=>Object.assign(Error(message),{status});

function request(args){
 const {mode,range='5y',entry='ema20',exit='ema20',strategy=null,costBps=25,slippageBps=5,allocation=100,holdout=false}=args;
 const symbols=mode==='basket'?args.symbols:[args.symbol];
 if(!['basket','diagnostics'].includes(mode)||!Array.isArray(symbols)||
  symbols.length<(mode==='basket'?2:1)||symbols.length>8||
  !symbols.every(s=>typeof s==='string'&&s.trim()&&s.length<=60))throw error('Enter one NSE symbol for Diagnostics or 2–8 for Watchlist Backtest.');
 if(!['2y','5y','10y','max'].includes(range)||typeof holdout!=='boolean')throw error('Choose a supported testing window.');
 if(!['ema20','rsi50','breakout','gap'].includes(entry)||!['ema20','stop8','target20','trail10'].includes(exit))throw error('Choose supported entry and exit rules.');
 if(![costBps,slippageBps,allocation].every(A.finite)||costBps<0||slippageBps<0||costBps+slippageBps>=1000||allocation<1||allocation>100)throw error('Check the fees, slippage and capital allocation.');
 if(strategy!==null)StrategyRules.compile(strategy,[],A);
 return {mode,range,symbols,rules:{entry,exit,strategy,costBps,slippageBps,allocation,holdout}};
}

function summarize(result){
 const wins=result.trades.filter(t=>t.pnl>0).sort((a,b)=>b.pnl-a.pnl);
 const grossProfit=wins.reduce((sum,t)=>sum+t.pnl,0);
 const grossLoss=-result.trades.reduce((sum,t)=>sum+Math.min(0,t.pnl),0);
 const topFiveProfit=wins.slice(0,5).reduce((sum,t)=>sum+t.pnl,0);
 const realizedPnl=grossProfit-grossLoss;
 const periods=new Map();
 let prior=result.initial;
 for(const row of result.equity){
  const year=date(row.t).slice(0,4);
  if(!periods.has(year))periods.set(year,{year,from:date(row.t),startValue:prior,peak:prior,maxDrawdown:0,sessions:0});
  const p=periods.get(year);
  p.endValue=row.value;
  p.through=date(row.t);
  p.sessions++;
  p.peak=Math.max(p.peak,row.value);
  p.maxDrawdown=Math.min(p.maxDrawdown,100*(row.value/p.peak-1));
  prior=row.value;
 }
 return {
  from:date(result.equity[0].t),through:date(result.equity.at(-1).t),
  returnPct:result.returnPct,maxDrawdown:result.maxDrawdown,sharpe:result.sharpe,
  benchmarkReturnPct:result.benchmarkReturnPct,closedTrades:result.closedTrades,
  winRate:result.winRate,openPosition:result.openPosition,
  profitFactor:grossLoss>0?grossProfit/grossLoss:null,
  realizedPnl,grossProfit,grossLoss,realizedWithoutTopFive:realizedPnl-topFiveProfit,
  topFiveShare:grossProfit>0?100*topFiveProfit/grossProfit:null,
  averageClosedPnl:result.closedTrades?realizedPnl/result.closedTrades:null,
  years:[...periods.values()].map(({peak,...p})=>({...p,returnPct:100*(p.endValue/p.startValue-1)})),
 };
}

function run(mode,packets,rules,range){
 const unavailable=packets.filter(row=>!row.ok||row.data.bars.length<70)
  .map(row=>({symbol:row.symbol,error:row.error||'Fewer than 70 usable daily candles.'}));
 const candidates=packets.filter(row=>row.ok&&row.data.bars.length>=70);
 if(mode==='diagnostics'){
  if(!candidates.length)throw error(unavailable[0]?.error||'History unavailable.',422);
  const {symbol,data}=candidates[0];
  return {mode,symbol,range,rules,returnBasis:data.basis,source:data.source,...summarize(A.backtest(data.bars,rules))};
 }
 if(candidates.length<2)throw error('The watchlist needs at least two symbols with 70 usable daily candles.',422);
 // Pick a common date window and retain each symbol's own earlier indicator history.
 const first=candidates.map(row=>date(row.data.bars[0].t)).sort().at(-1);
 const through=candidates.map(row=>date(row.data.bars.at(-1).t)).sort()[0];
 const calendar=[...new Set(candidates.flatMap(row=>row.data.bars.map(bar=>date(bar.t))))]
  .filter(d=>d>=first&&d<=through).sort();
 if(calendar.length<70)throw error('The selected symbols share fewer than 70 daily sessions. Use a wider window or remove newer listings.',422);
 const sessions=calendar.slice(rules.holdout?Math.floor(calendar.length*.7):0), from=sessions[0];
 const rows=[];
 for(const {symbol,data} of candidates){
  const bars=data.bars.filter(b=>date(b.t)<=through);
  const evaluated=bars.filter(b=>date(b.t)>=from);
  if(evaluated.length!==sessions.length||evaluated.some((b,i)=>date(b.t)!==sessions[i])){
   unavailable.push({symbol,error:'Missing one or more sessions in the comparison window.'});
   continue;
  }
  const result=A.backtest(bars,rules,evaluated[0].t);
  const {years,realizedPnl,grossProfit,grossLoss,realizedWithoutTopFive,topFiveShare,averageClosedPnl,...summary}=summarize(result);
  rows.push({symbol,returnBasis:data.basis,...summary,excessPct:summary.returnPct-summary.benchmarkReturnPct});
 }
 return {mode,range,rules,from,through,sessions:sessions.length,rows,unavailable};
}
module.exports={request,run};
