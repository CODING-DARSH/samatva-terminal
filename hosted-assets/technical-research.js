import {structureStudies,relativeVolume} from './chart-studies.js';
import {swingLevels} from './chart-intelligence.js';
export const version='equora-structure/1';
export const confirmedBars=rows=>rows.filter(b=>b.candle?.finalized===true&&!b.partial);
export function structureEvidence(rows,{symbol,frame,pivot=3}={}){
 const bars=structureStudies(confirmedBars(rows),{pivot}),rvol=relativeVolume(bars),events=[];
 const add=(b,index,type,price,at=b)=>events.push({symbol,exchange:b.candle.exchange,frame,version,pivot,type,price,
  eventTime:at.t,confirmationTime:b.candle.closeAt,availabilityTime:b.candle.closeAt,
  candleTime:b.t,index,source:b.candle.source,adjustment:b.candle.adjustment,status:b.candle.closeAt===null?'bar-confirmed; close time unknown':'confirmed'});
 let zones=new Map(),blocks=new Map();
 for(let i=0;i<bars.length;i++){
  const b=bars[i],s=b.structure;
  for(const event of s.events)add(b,i,event.type,event.price,bars[event.pivot]||b);
  const kind=(current,previous,label)=>{
   for(const z of current.filter(z=>z.start===i))add(b,i,label+' '+(z.direction>0?'↑':'↓'),z.direction>0?z.high:z.low,bars[z.origin]||b);
   if(label==='FVG')for(const z of previous.values()){
    const filled=z.direction>0?b.l<=z.low:b.h>=z.high;
    if(filled)add(b,i,'FVG filled '+(z.direction>0?'↑':'↓'),z.direction>0?z.low:z.high);
    else if(!z.retested&&(z.direction>0?b.l<=z.high:b.h>=z.low)){add(b,i,'FVG retest '+(z.direction>0?'↑':'↓'),z.direction>0?z.high:z.low);z.retested=true}
   }
   return new Map(current.map(z=>[z.start,previous.get(z.start)||{...z}]));
  };
  zones=kind(s.zones,zones,'FVG');blocks=kind(s.blocks,blocks,'Order block');
  if(rvol[i]>=2&&s.events.some(x=>x.type==='BOS ↑'))add(b,i,'BOS ↑ with RVOL ≥ 2',s.lastBreak.price);
 }
 const index=bars.length-1,last=bars[index],s=last?.structure;
 return {bars,events,rvol:rvol[index]??null,trend:s?.trend??null,lastBreak:s?.lastBreak,levels:swingLevels(bars,index),
  zones:s?.zones||[],forming:rows.at(-1)?.candle?.finalized===false,unknown: rows.at(-1)?.candle?.finalized===null};
}
// Only comparable observed window endpoints count. Intraday signals do not enter this daily study.
const dated=t=>new Date(t+19800000).toISOString().slice(0,10);
const actionCrosses=(splitDates,from,to)=>splitDates.some(d=>d>dated(from)&&d<=dated(to));
export function eventStudy(rows,events,{type='BOS ↑',horizons=[5,10,15,20],benchmark=[],splitDates=[]}={}){
 const dateKey=t=>Math.floor((t+19800000)/86400000);
 const bench=new Map(benchmark.map(x=>[dateKey(x.t),x.c]));
 const percentile=(sorted,p)=>sorted[Math.floor((sorted.length-1)*p)]??null;
 return horizons.map(h=>{
  const samples=[];let excludedActions=0;
  for(const e of events){
   if(e.type!==type||e.frame!=='daily')continue;
   const entry=rows[e.index+1],exit=rows[e.index+h];
   if(!entry||!exit||entry.t<=e.candleTime)continue;
   if(actionCrosses(splitDates,e.candleTime,exit.t)){excludedActions++;continue}
   const path=rows.slice(e.index+1,e.index+h+1),basis=entry.o;
   const benchStart=bench.get(dateKey(e.candleTime)),benchEnd=bench.get(dateKey(exit.t));
   const start=rows[e.index];
   samples.push({event:e.candleTime,entry:entry.t,exit:exit.t,ret:100*(exit.c/basis-1),
    mfe:100*(Math.max(...path.map(x=>x.h))/basis-1),mae:100*(Math.min(...path.map(x=>x.l))/basis-1),
    excess:benchStart>0&&benchEnd>0?100*(exit.c/start.c-benchEnd/benchStart):null});
  }
  const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
  const returns=samples.map(x=>x.ret).sort((a,b)=>a-b);
  return {horizon:h,count:samples.length,excludedActions,mean:mean(returns),median:returns.length%2?percentile(returns,.5):returns.length?(returns[returns.length/2-1]+returns[returns.length/2])/2:null,
   winRate:mean(returns.map(x=>x>0?100:0)),p10:percentile(returns,.1),p90:percentile(returns,.9),
   mfe:mean(samples.map(x=>x.mfe)),mae:mean(samples.map(x=>x.mae)),excess:mean(samples.map(x=>x.excess).filter(Number.isFinite)),samples};
 });
}
export function simulate(rows,events,{type='BOS ↑',holding=10,stopPct=5,feeBps=10,slippageBps=10,allocationPct=25,capital=100000,from=0}={}){
 if(![holding,stopPct,feeBps,slippageBps,allocationPct,capital,from].every(Number.isFinite)||!Number.isInteger(holding)||holding<1||stopPct<=0||stopPct>=100||feeBps<0||feeBps>=10000||slippageBps<0||slippageBps>=10000||allocationPct<=0||allocationPct>100||capital<=0)throw Error('Invalid execution assumptions.');
 const signals=new Set(events.filter(e=>e.frame==='daily'&&e.type===type&&e.candleTime>=from).map(e=>e.index));
 let cash=capital,position=null,peak=capital,maxDrawdown=0;const trades=[],equity=[];
 for(let i=1;i<rows.length;i++){
  const bar=rows[i],last=i===rows.length-1;
  if(!position&&!last&&signals.has(i-1)&&bar.t>rows[i-1].t){
   const price=bar.o*(1+slippageBps/10000),unit=price*(1+feeBps/10000),shares=Math.floor(cash*allocationPct/100/unit);
   if(shares>0){position={entry:bar.t,index:i,shares,unit,price,stop:price*(1-stopPct/100)};cash-=shares*unit}
  }
  if(position){
   const gap=bar.o<=position.stop,stop=gap||bar.l<=position.stop,expiry=i-position.index+1>=holding;
   if(stop||expiry||last){
    const price=(gap?bar.o:stop?position.stop:bar.c)*(1-slippageBps/10000),net=price*(1-feeBps/10000);
    cash+=position.shares*net;trades.push({...position,exit:bar.t,exitPrice:price,pnl:position.shares*(net-position.unit),reason:gap?'gap through stop':stop?'stop':expiry?'time exit':'end of sample'});position=null;
   }
  }
  const value=cash+(position?position.shares*bar.c:0);peak=Math.max(peak,value);maxDrawdown=Math.max(maxDrawdown,100*(1-value/peak));equity.push({t:bar.t,value});
 }
 const gains=trades.reduce((sum,t)=>sum+Math.max(0,t.pnl),0),losses=-trades.reduce((sum,t)=>sum+Math.min(0,t.pnl),0);
 return {trades,equity,maxDrawdown,profitFactor:losses>0?gains/losses:null,returnPct:100*(cash/capital-1),expectancy:trades.length?(gains-losses)/trades.length:null};
}
