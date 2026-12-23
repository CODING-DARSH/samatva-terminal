import {closed} from './chart-review-core.js';
import {sessionSlotRVOL} from './chart-studies.js';

export const goldRules='A completed bullish candle must clear the prior 20-bar high by at least 0.10 average true range. Resistance must be established at least three bars before the breakout, with no intervening close through it. Recent closes must be rising on average. The body must cover at least 40% of the range and close in the upper quarter. Volume must reach 1.5× the prior 20-bar average, or the same time slot across at least five earlier sessions for intraday charts. Gold uses raw prices, including in Heikin-Ashi view.';

function eligible(b){
 return closed(b)&&!b.partialRange&&!b.partialVolume&&!b.stale&&!b.synthetic&&
  [b.t,b.o,b.h,b.l,b.c,b.v].every(Number.isFinite)&&b.v>0&&b.l>0&&b.h>b.l&&
  b.h>=Math.max(b.o,b.c)&&b.l<=Math.min(b.o,b.c);
}

// No visible-range inputs, future candles, custom display thresholds or synthetic prices.
export function breakoutCandidates(bars,intraday=false){
 const marks=Array(bars.length).fill(null);
 const valid=bars.map(eligible);
 const slots=intraday?sessionSlotRVOL(bars.map((b,i)=>valid[i]?b:{...b,partial:true})):null;
 for(let i=20;i<bars.length;i++){
  const b=bars[i],range=b.h-b.l;
  if(!valid[i]||b.c-b.o<.40*range||b.c-b.l<.75*range)continue;
  let resistance=0,level=0,vol=0,early=0,recent=0,tr=0,ok=true;
  for(let k=i-20;k<i;k++){
   const p=bars[k],prev=bars[k-1];
   if(!valid[k]||p.t>=bars[k+1].t||Math.abs(bars[k+1].o/p.c-1)>.25){ok=false;break}
   if(k<i-2)level=Math.max(level,p.h);
   else if(p.c>level){ok=false;break}
   resistance=Math.max(resistance,p.h);
   vol+=p.v;
   if(k<i-5)early+=p.c;else recent+=p.c;
   tr+=k===i-20?p.h-p.l:Math.max(p.h-p.l,Math.abs(p.h-prev.c),Math.abs(p.l-prev.c));
  }
  const atr=tr/20,rvol=intraday?slots[i]:20*b.v/vol;
  if(!ok||!(atr>0)||!Number.isFinite(rvol)||rvol<1.5||recent/5<=early/15||
     resistance-level>.25*atr||b.c<resistance+.10*atr)continue;
  marks[i]={resistance,rvol,atr,closePct:100*(b.c-b.l)/range,clearance:(b.c-resistance)/atr};
 }
 return marks;
}

// Five-bar outcomes are available only AFTER all five closes have been observed.
// Sample the first simple 20-bar break outside each holding period. No signal
// bar, current-day return, chart zoom, benchmark or future outcome enters the prior.
function localEvidence(bars){
 const completed=[],valid=bars.map(eligible);
 let next=20,run=0;
 for(let i=0;i<bars.length;i++){
  const b=bars[i],prev=bars[i-1];
  if(!valid[i]){run=0;continue}
  run=run&&prev.t<b.t&&Math.abs(b.o/prev.c-1)<=.25?run+1:1;
  if(run<26)continue;
  const k=i-5;
  if(k<next)continue;
  const level=Math.max(...bars.slice(k-20,k).map(x=>x.h));
  if(bars[k].c<=level)continue;
  const net=100*(b.c/bars[k+1].o-1)-.4;
  completed.push({i,net});
  next=k+5;
 }
 return completed;
}
function prior(outcomes,i){
 const x=outcomes.filter(a=>a.i<i&&a.i>=i-1000);
 let gain=0,loss=0,best=0,wins=0;
 for(const {net} of x){
  if(net>0){wins++;gain+=net;best=Math.max(best,net)}
  else loss-=net;
 }
 const n=x.length,z=1.281551565545,p=n?wins/n:0;
 const lower=n?(p+z*z/(2*n)-z*Math.sqrt((p*(1-p)+z*z/(4*n))/n))/(1+z*z/n):0;
 const pf=loss>0?(gain-best)/loss:null;
 return {n,wins,lower,pf,pass:n>=15&&lower>.50&&gain-best>0&&gain-best>=1.5*loss};
}
// Measured on raw OHLCV only. The lookback excludes the impulse.
function evidence(bars,i,m){
 const x=bars[i],p=bars.slice(i-20,i),atr=m.atr,r=x.h-x.l;
 const sum=(a,fn)=>a.reduce((s,b)=>s+fn(b),0);
 const vol=sum(p,b=>b.v),prev=p[19];
 let reclaim=0,reject=0;
 for(let k=15;k<20;k++){
  const a=p.slice(k-5,k),low=Math.min(...a.map(b=>b.l)),high=Math.max(...a.map(b=>b.h)),b=p[k];
  if(b.l<low&&b.c>low&&b.c>=.5*(b.h+b.l))reclaim++;
  if(b.h>high&&b.c<high&&b.c<=.5*(b.h+b.l))reject++;
 }
 const cashflow=sum(p,b=>b.v*(2*b.c-b.l-b.h)/(b.h-b.l))/vol;
 const features=[
  Math.log(Math.min(15,m.rvol)), Math.min(5,r/atr), Math.min(4,m.clearance),
  (x.c-x.o)/r,(x.h-x.c)/r, (x.o-prev.c)/atr,
  Math.log(atr/prev.c), (prev.c-p[0].c)/atr,
  sum(p.slice(-5),b=>b.h-b.l)/5/atr, sum(p.slice(-5),b=>b.v)*4/vol,
  cashflow, reclaim, reject, sum(p,b=>+(b.h>=m.resistance-.35*atr)),
  Math.min(6,(m.resistance-prev.c)/atr),
  Math.log(1+Math.max(...p.map((b,k)=>b.c<(p[k-1]?.c??b.o)?b.v:0))/x.v)
 ];
 return {features,reclaim,reject,cashflow};
}

// L2 logistic ranker (penalty 30), 2,845 daily observations ending before 2025.
// Target: five closes holding the level AND positive next-open to fifth-close
// return after 40bp. Cut at the training upper quartile. Never display as odds.
const fit={"weights": [-0.4543883104174869, 0.014446951834955835, 0.020154457553251175, 0.125560988817837, 0.08620362602469911, -0.053714421386743975, 0.0016687411544800887, 0.07150111458578366, -0.009266174120023736, 0.11291566544534917, -0.07948155328222506, 0.09555984515477975, 0.06575554970236809, -0.056330800517487595, 0.032488177984444595, -0.05067204462292711, 0.026830532705820902], "means": [1.1631448618212132, 2.2020831545708615, 0.9496569733248915, 0.7627077334136543, 0.13774738837335618, 0.15565885962722492, -3.489751979560311, 2.0699076411634003, 0.9887521207640814, 1.0408650616870663, 0.028082479023544656, 0.17996485061511425, 0.6295254833040422, 2.9884007029876978, 0.9073272221574751, 0.45940813402304487], "scale": [0.584232725912044, 0.8738985526366037, 0.758359206063487, 0.11159412802947093, 0.058368242897120545, 0.32404237915162687, 0.3227866954908678, 1.631905078714053, 0.22824258101986852, 0.41758371656172066, 0.14079727605313058, 0.42581793368589166, 0.6927999935572303, 1.5247941718481854, 0.48996412369495973, 0.2409676617618121], "threshold": -0.288};
export function goldStudy(bars,intraday=false,frame='daily'){
 const raw=breakoutCandidates(bars,intraday),events=localEvidence(bars);
 const marks=Array(bars.length).fill(null),notes=Array(bars.length).fill(null);
 const failures=Array(bars.length).fill(null);
 let active=null;
 for(let i=0;i<bars.length;i++){
  const b=bars[i];
  if(active){
   if(i-active.index>5||!eligible(b))active=null;
   else if(b.c<active.level){failures[i]=active.level;active=null}
  }
  const m=raw[i];
  if(!m)continue;
  const {features,reclaim,reject,cashflow}=evidence(bars,i,m);
  const daily=!intraday&&frame==='daily'&&b.t>=Date.UTC(2024,11,31,18,30);
  const score=features.reduce((s,v,k)=>s+fit.weights[k+1]*(Math.max(-10,Math.min(15,v))-fit.means[k])/fit.scale[k],fit.weights[0]);
  const reasons=[];
  if(daily&&!(score>=fit.threshold))reasons.push('below daily threshold');
  if(!daily&&cashflow<=0&&!reclaim)reasons.push('weak volume flow');
  if(reject&&!reclaim&&cashflow<=0)reasons.push('rejected high sweep');
  if(features[1]>4||features[5]>1.5||m.clearance>3)reasons.push('extended move');
  const check={...m,history:prior(events,i),reclaim,reject,cashflow,reasons,daily};
  notes[i]=check;
  if(!reasons.length){marks[i]=check;active={level:m.resistance,index:i}}
 }
 return {marks,notes,failures};
}
export function goldBreakouts(bars,intraday=false,frame='daily'){return goldStudy(bars,intraday,frame).marks}
