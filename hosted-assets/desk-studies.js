export function eventLevels(bars,index){
 const prior=bars.slice(Math.max(0,index-20),index);
 if(prior.length<20||prior.some(b=>b.partial||!(b.v>=0&&Number.isFinite(b.v))))return null;
 const anchor=prior.reduce((a,b)=>a.v>b.v?a:b);
 if(!anchor.v)return null;
 const window=prior.slice(prior.indexOf(anchor));
 const volume=window.reduce((sum,b)=>sum+b.v,0);
 return {anchor:anchor.t,high:anchor.h,low:anchor.l,vwap:window.reduce((sum,b)=>sum+b.v*(b.h+b.l+b.c)/3,0)/volume};
}
export function buildup(previous,current){
 if(![previous?.oi,current?.oi,previous?.futuresClose,current?.futuresClose].every(Number.isFinite)||!(previous.oi>0&&current.oi>=0&&Number.isFinite(current.oi))||!(previous.futuresClose>0&&current.futuresClose>0))return null;
 const price=current.futuresClose-previous.futuresClose,oi=current.oi-previous.oi;
 return {price,oi,oiPct:100*oi/previous.oi,label:!price||!oi?'Mixed / unchanged':oi>0?(price>0?'Price up · OI up':'Price down · OI up'):(price>0?'Price up · OI down':'Price down · OI down')};
}
export function rangeEvent(bars,index){
 const prior=bars.slice(Math.max(0,index-20),index),b=bars[index];
 if(prior.length!==20||!b)return null;
 const high=Math.max(...prior.map(r=>r.h)),low=Math.min(...prior.map(r=>r.l));
 const label=b.c>high?'Closed above range':b.c<low?'Closed below range':b.h>high&&b.l<low?'Both edges rejected':b.h>high?'Upper break rejected':b.l<low?'Lower break rejected':'Inside range';
 return {label,high,low};
}
