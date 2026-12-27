import {closed} from './hosted-assets/chart-review-core.js';
import {sessionSlotRVOL} from './hosted-assets/chart-studies.js';

export const goldRules='A completed bullish candle must clear the prior 20-bar high by at least 0.10 average true range. Resistance must be established at least three bars before the breakout, with no intervening close through it. Recent closes must be rising on average. The body must cover at least 40% of the range and close in the upper quarter. Volume must reach 1.5× the prior 20-bar average, or the same time slot across at least five earlier sessions for intraday charts. Gold uses raw prices, including in Heikin-Ashi view.';

function eligible(b){
 return closed(b)&&!b.partialRange&&!b.partialVolume&&!b.stale&&!b.synthetic&&
  [b.t,b.o,b.h,b.l,b.c,b.v].every(Number.isFinite)&&b.v>0&&b.l>0&&b.h>b.l&&
  b.h>=Math.max(b.o,b.c)&&b.l<=Math.min(b.o,b.c);
}

// No visible-range inputs, future candles, custom display thresholds or synthetic prices.
export function goldBreakouts(bars,intraday=false){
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
