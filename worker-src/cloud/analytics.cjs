const StrategyRules=require('./strategy-rules.cjs');
const finite=v=>typeof v==='number'&&Number.isFinite(v);
function mean(a){return a.length?a.reduce((s,x)=>s+x,0)/a.length:null}
function sd(a){if(a.length<2)return null;const m=mean(a);return Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/(a.length-1))}
function ema(values,n){const out=Array(values.length).fill(null);if(values.length<n)return out;let e=mean(values.slice(0,n));out[n-1]=e;for(let i=n;i<values.length;i++){e=values[i]*2/(n+1)+e*(1-2/(n+1));out[i]=e}return out}
function rsi(values,n=14){const out=Array(values.length).fill(null);if(values.length<=n)return out;let gain=0,loss=0;for(let i=1;i<=n;i++){const d=values[i]-values[i-1];gain+=Math.max(d,0);loss+=Math.max(-d,0)}gain/=n;loss/=n;const calc=()=>loss===0?(gain===0?50:100):100-100/(1+gain/loss);out[n]=calc();for(let i=n+1;i<values.length;i++){const d=values[i]-values[i-1];gain=(gain*(n-1)+Math.max(d,0))/n;loss=(loss*(n-1)+Math.max(-d,0))/n;out[i]=calc()}return out}
function cleanBars(bars){return [...new Map((bars||[]).filter(b=>[b.t,b.o,b.h,b.l,b.c].every(finite)&&b.c>0&&b.o>0&&b.h>=Math.max(b.o,b.c)&&b.l<=Math.min(b.o,b.c)).map(b=>[b.t,b])).values()].sort((a,b)=>a.t-b.t)}
function returns(bars){return bars.slice(1).map((b,i)=>({t:b.t,r:b.c/bars[i].c-1}))}
function metricsRaw(bars,benchmark=[]){bars=cleanBars(bars);const c=bars.map(b=>b.c),last=c.at(-1);if(!last)return{};const rets=returns(bars),rv=rets.map(x=>x.r),vol=sd(rv);let peak=c[0],dd=0;for(const x of c){peak=Math.max(peak,x);dd=Math.min(dd,x/peak-1)}const bench=new Map(returns(cleanBars(benchmark)).map(x=>[new Date(x.t).toISOString().slice(0,10),x.r]));const paired=rets.map(x=>[x.r,bench.get(new Date(x.t).toISOString().slice(0,10))]).filter(x=>finite(x[1]));let beta=null,correlation=null;if(paired.length>=30){const a=paired.map(x=>x[0]),b=paired.map(x=>x[1]),ma=mean(a),mb=mean(b),cov=a.reduce((s,x,i)=>s+(x-ma)*(b[i]-mb),0)/(a.length-1),vb=sd(b),va=sd(a);if(vb>0)beta=cov/vb**2;if(va>0&&vb>0)correlation=cov/(va*vb)}const high=Math.max(...bars.map(b=>b.h));const e20=ema(c,20).at(-1),e50=ema(c,50).at(-1),e200=ema(c,200).at(-1);return{sessions:c.length,asOf:new Date(bars.at(-1).t).toISOString(),rsi:rsi(c).at(-1),ema20:e20,ema50:e50,ema200:e200,aboveEMA200:e200==null?null:last>e200,return1m:c.length>21?(last/c.at(-22)-1)*100:null,return3m:c.length>63?(last/c.at(-64)-1)*100:null,returnPeriod:(last/c[0]-1)*100,volatility:vol==null?null:vol*Math.sqrt(252)*100,maxDrawdown:dd*100,beta,correlation,betaSessions:paired.length,highWindow:high,nearHigh:last/high*100,averageVolume:mean(bars.slice(-20).map(b=>b.v).filter(finite))}}
function metrics(bars,benchmark=[]){const convert=rows=>{rows=cleanBars(rows);const use=rows.length>0&&rows.every(b=>finite(b.ac)&&b.ac>0);return{basis:use?'Complete provider adjusted-close returns':'Provider-close returns: adjusted series incomplete or unavailable',bars:rows.map(b=>{const r=use?b.ac/b.c:1;return{...b,o:b.o*r,h:b.h*r,l:b.l*r,c:use?b.ac:b.c}})}};const p=convert(bars),b=convert(benchmark),raw=metricsRaw(bars),result=metricsRaw(p.bars);const map=new Map(b.bars.map(x=>[new Date(x.t).toISOString().slice(0,10),x.c])),common=p.bars.filter(x=>map.has(new Date(x.t).toISOString().slice(0,10))),stock=[],bench=[];for(let i=1;i<common.length;i++){stock.push(common[i].c/common[i-1].c-1);bench.push(map.get(new Date(common[i].t).toISOString().slice(0,10))/map.get(new Date(common[i-1].t).toISOString().slice(0,10))-1)}let beta=null,correlation=null;if(stock.length>=30){const ma=mean(stock),mb=mean(bench),cov=stock.reduce((sum,v,i)=>sum+(v-ma)*(bench[i]-mb),0)/(stock.length-1),sa=sd(stock),sb=sd(bench);if(sb>0)beta=cov/sb**2;if(sa>0&&sb>0)correlation=cov/(sa*sb)}return{...result,rsi:raw.rsi,ema20:raw.ema20,ema50:raw.ema50,ema200:raw.ema200,aboveEMA200:raw.aboveEMA200,highWindow:raw.highWindow,nearHigh:raw.nearHigh,averageVolume:raw.averageVolume,beta,correlation,betaSessions:stock.length,returnBasis:p.basis,benchmarkBasis:b.basis,indicatorBasis:'Provider OHLC; separate from adjusted return statistics'}}
function dcf({fcf,growth,wacc,terminalGrowth,shares,netDebt=0}){for(const v of [fcf,growth,wacc,terminalGrowth,shares,netDebt])if(!finite(v))throw new Error('Enter valid numbers for every DCF input.');if(shares<=0||wacc<=terminalGrowth||wacc<=0||growth<=-100||terminalGrowth<=-100)throw new Error('Shares must be positive; WACC must exceed terminal growth; growth must exceed -100%.');const g=growth/100,w=wacc/100,t=terminalGrowth/100;const forecast=Array.from({length:5},(_,i)=>fcf*(1+g)**i);const pv=forecast.reduce((s,f,i)=>s+f/(1+w)**(i+1),0);const tv=forecast[4]*(1+t)/(w-t);const ev=pv+tv/(1+w)**5;return{forecast,presentValue:pv,terminalValue:tv,enterpriseValue:ev,equityValue:ev-netDebt,perShare:(ev-netDebt)/shares}}
function backtest(raw,{entry='ema20',exit='ema20',costBps=25,slippageBps=5,allocation=100,strategy=null,holdout=false}={},evaluationStart=null){
 const bars=cleanBars(raw);
 if(bars.length<70)throw new Error('At least 70 valid daily candles are required.');
 const ENTRIES=['ema20','ema50','golden','pullback','breakout','donchian20','rsi50','gap'];
 const EXITS=['ema20','ema50','trail10','trail12','atr2','stop8','target20','target30'];
 if(!ENTRIES.includes(entry)||!EXITS.includes(exit))throw new Error('Unsupported strategy rule');
 if(![costBps,slippageBps,allocation].every(finite)||costBps<0||slippageBps<0||costBps+slippageBps>=1000||allocation<=0||allocation>100)throw new Error('Costs and slippage must be 0–999 bps combined; allocation must be 1–100%.');
 const c=bars.map(b=>b.c),e=ema(c,20),e50=ema(c,50),r=rsi(c);
 const tr=bars.map((b,i)=>i===0?(b.h-b.l):Math.max(b.h-b.l,Math.abs(b.h-bars[i-1].c),Math.abs(b.l-bars[i-1].c)));
 const atr14=ema(tr,14);
 const start=evaluationStart===null?(holdout?Math.floor(bars.length*.7):0):bars.findIndex(bar=>bar.t>=evaluationStart),fee=costBps/10000,slip=slippageBps/10000;
 const custom=strategy===null?null:StrategyRules.compile(strategy,bars,{ema,rsi,mean,sd});
 if(start<0)throw new Error('Evaluation starts after the available history.');
 let entryIndex=0,cash=100000,qty=0,basis=0,entryPrice=0,entryDate=null,peakPrice=0,peakEquity=cash,drawdown=0,investedBars=0;
 const equity=[],benchmarkEquity=[],drawdownSeries=[],trades=[],benchStart=bars[start].c;
 let pending=null;
 const warmup=strategy===null&&['ema50','golden','pullback'].includes(entry)?50:20;
 for(let i=start;i<bars.length;i++){
  const b=bars[i];
  if(pending==='buy'&&qty===0){
   const budget=cash*allocation/100;
   entryPrice=b.o*(1+slip);qty=budget/(entryPrice*(1+fee));basis=qty*entryPrice*(1+fee);
   cash-=basis;entryDate=b.t;entryIndex=i;peakPrice=entryPrice;
  }else if(pending==='sell'&&qty>0){
   const price=b.o*(1-slip),proceeds=qty*price*(1-fee);
   cash+=proceeds;
   trades.push({entryDate,exitDate:b.t,entryPrice,exitPrice:price,pnl:proceeds-basis,returnPct:(proceeds/basis-1)*100,holdDays:Math.max(1,i-entryIndex)});
   qty=0;
  }
  pending=null;
  if(qty>0)investedBars++;
  const value=cash+qty*b.c;
  peakEquity=Math.max(peakEquity,value);
  const dd=(value/peakEquity-1);
  drawdown=Math.min(drawdown,dd);
  equity.push({t:b.t,value});
  benchmarkEquity.push({t:b.t,value:benchStart>0?100000*(b.c/benchStart):100000});
  drawdownSeries.push({t:b.t,value:dd*100});
  if(i<warmup||i>=bars.length-1)continue;
  if(qty>0){
   peakPrice=Math.max(peakPrice,b.c);
   const sell=custom?custom.exit(i,{positionReturn:100*(b.c/entryPrice-1),drawdown:100*(1-b.c/peakPrice),heldSessions:i-entryIndex+1}):
    exit==='ema20'?b.c<e[i]:
    exit==='ema50'?b.c<e50[i]:
    exit==='stop8'?(b.l<=entryPrice*.92||b.c<=entryPrice*.92):
    exit==='target20'?(b.h>=entryPrice*1.2||b.c>=entryPrice*1.2):
    exit==='target30'?(b.h>=entryPrice*1.3||b.l<=entryPrice*.9||b.c>=entryPrice*1.3||b.c<=entryPrice*.9):
    exit==='trail12'?b.c<=peakPrice*.88:
    exit==='atr2'?(atr14[i]>0&&b.c<=peakPrice-2.2*atr14[i]):
    b.c<=peakPrice*.9;
   if(sell)pending='sell';
  }else{
   let buy=false;
   if(custom)buy=custom.entry(i);
   else if(entry==='ema20')buy=c[i]>e[i]&&c[i-1]<=e[i-1];
   else if(entry==='ema50')buy=c[i]>e50[i]&&c[i-1]<=e50[i-1];
   else if(entry==='golden')buy=e[i]>e50[i]&&e[i-1]<=e50[i-1];
   else if(entry==='pullback')buy=c[i]>e50[i]&&e[i]>e50[i]&&c[i]>e[i]&&c[i-1]<=e[i-1]&&r[i]>=45&&r[i]<=68;
   else if(entry==='rsi50')buy=r[i]>50&&r[i-1]<=50;
   else if(entry==='donchian20'){const avgV=i>=20?mean(bars.slice(i-20,i).map(x=>x.v||0)):0;buy=i>=20&&c[i]>Math.max(...bars.slice(i-20,i).map(x=>x.h))&&(!avgV||!b.v||b.v>=avgV*1.1);}
   else if(entry==='breakout')buy=i>=55&&c[i]>Math.max(...bars.slice(i-55,i).map(x=>x.h));
   else buy=b.o/bars[i-1].c-1>.02;
   if(buy)pending='buy';
  }
 }
 const final=equity.at(-1).value,ret=final/100000-1,days=(bars.at(-1).t-bars[start].t)/86400000;
 const annualized=days>0?((final/100000)**(365.25/days)-1)*100:null;
 const rs=equity.slice(1).map((x,i)=>x.value/equity[i].value-1),std=sd(rs);
 const downRs=rs.filter(x=>x<0),downSd=downRs.length?Math.sqrt(mean(downRs.map(x=>x*x))):0;
 const sortino=downSd>0?mean(rs)/downSd*Math.sqrt(252):null;
 const calmar=(annualized!=null&&drawdown<0)?annualized/Math.abs(drawdown*100):null;
 const wins=trades.filter(t=>t.pnl>0),losses=trades.filter(t=>t.pnl<=0);
 const grossProfit=wins.reduce((s,t)=>s+t.pnl,0),grossLoss=Math.abs(losses.reduce((s,t)=>s+t.pnl,0));
 const profitFactor=grossLoss>0?grossProfit/grossLoss:(grossProfit>0?99.9:null);
 const expectancyPct=trades.length?mean(trades.map(t=>t.returnPct)):null;
 const avgWinPct=wins.length?mean(wins.map(t=>t.returnPct)):null;
 const avgLossPct=losses.length?mean(losses.map(t=>t.returnPct)):null;
 const bestTradePct=trades.length?Math.max(...trades.map(t=>t.returnPct)):null;
 const worstTradePct=trades.length?Math.min(...trades.map(t=>t.returnPct)):null;
 const avgHoldDays=trades.length?mean(trades.map(t=>t.holdDays)):null;
 const exposurePct=equity.length?investedBars/equity.length*100:null;
 let streak=0,maxConsecLosses=0;
 for(const t of trades){if(t.pnl<=0){streak++;maxConsecLosses=Math.max(maxConsecLosses,streak);}else streak=0;}
 return{initial:100000,final,returnPct:ret*100,annualized,maxDrawdown:drawdown*100,sharpe:std>0?mean(rs)/std*Math.sqrt(252):null,sortino,calmar,profitFactor,expectancyPct,avgWinPct,avgLossPct,bestTradePct,worstTradePct,winsCount:wins.length,lossesCount:losses.length,maxConsecLosses,avgHoldDays,exposurePct,benchmarkReturnPct:100*(bars.at(-1).c/bars[start].c-1),closedTrades:trades.length,winRate:trades.length?wins.length/trades.length*100:null,openPosition:qty>0,trades,equity,benchmarkEquity,drawdownSeries,assumptions:{entry,exit,holdout:Boolean(holdout),...(custom?{strategy}:{}),costBps,slippageBps,allocation,execution:'Signals at daily close; fills at next available open. Stops checked at daily close. Final open position marked to last close, not liquidated.',limitations:'Single-symbol historical simulation; no dividends or corporate-action adjustment guarantee; no point-in-time fundamentals or universe filters.'}};
}
module.exports={finite,mean,sd,ema,rsi,cleanBars,returns,metrics,dcf,backtest};
