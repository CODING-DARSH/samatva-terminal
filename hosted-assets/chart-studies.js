// Causal chart studies: all pivots become known only after right-hand confirmation.
export function structureStudies(bars,{pivot=3,tolerance=.001}={}){
 let high=null,low=null,priorHigh=null,priorLow=null,trend=0,lastBreak=null,zones=[],blocks=[],equalHigh=null,equalLow=null;const periods={day:null,week:null,month:null},previous={};
 return bars.map((b,i)=>{const events=[],p=i-pivot;
 if(p>=pivot){
  const center=bars[p],window=bars.slice(p-pivot,i+1);
  if(window.every((x,j)=>j===pivot||center.h>x.h)){
   priorHigh=high;
   const type=!priorHigh?'SH':center.h>priorHigh.value?'HH':center.h<priorHigh.value?'LH':'EQH';
   high={value:center.h,index:p,known:i,broken:false,type};
   events.push({type,price:high.value,pivot:p,known:i});
   if(priorHigh&&Math.abs(high.value/priorHigh.value-1)<=tolerance)equalHigh=high.value;
  }
  if(window.every((x,j)=>j===pivot||center.l<x.l)){
   priorLow=low;
   const type=!priorLow?'SL':center.l<priorLow.value?'LL':center.l>priorLow.value?'HL':'EQL';
   low={value:center.l,index:p,known:i,broken:false,type};
   events.push({type,price:low.value,pivot:p,known:i});
   if(priorLow&&Math.abs(low.value/priorLow.value-1)<=tolerance)equalLow=low.value;
  }
 }
 let breaking=0;
 if(high&&!high.broken&&b.c>high.value){
  breaking=1;lastBreak={type:trend===-1?'CHoCH ↑':'BOS ↑',price:high.value,known:i};events.push(lastBreak);high.broken=true;trend=1;
 }else if(low&&!low.broken&&b.c<low.value){
  breaking=-1;lastBreak={type:trend===1?'CHoCH ↓':'BOS ↓',price:low.value,known:i};events.push(lastBreak);low.broken=true;trend=-1;
 }
 zones=zones.filter(z=>z.direction===1?b.l>z.low:b.h<z.high);blocks=blocks.filter(z=>z.direction===1?b.c>=z.low:b.c<=z.high);
 let gap=null;if(i>=2){if(b.l>bars[i-2].h)gap={low:bars[i-2].h,high:b.l,direction:1,start:i};else if(b.h<bars[i-2].l)gap={low:b.h,high:bars[i-2].l,direction:-1,start:i};if(gap){zones.push(gap);if(breaking===gap.direction){for(let j=i-1;j>=Math.max(0,i-10);j--){if((breaking===1&&bars[j].c<bars[j].o)||(breaking===-1&&bars[j].c>bars[j].o)){blocks.push({low:bars[j].l,high:bars[j].h,direction:breaking,start:i,origin:j});break}}}}}
 const day=new Date(b.t+19800000).toISOString().slice(0,10),d=new Date(day+'T00:00:00Z'),monday=new Date(+d-((d.getUTCDay()+6)%7)*86400000).toISOString().slice(0,10),keys={day,week:monday,month:day.slice(0,7)};
 for(const k of Object.keys(keys)){if(periods[k]?.key!==keys[k]){if(periods[k])previous[k]={...periods[k]};periods[k]={key:keys[k],h:b.h,l:b.l,c:b.c}}else{periods[k].h=Math.max(periods[k].h,b.h);periods[k].l=Math.min(periods[k].l,b.l);periods[k].c=b.c}}
 const levels=Object.entries(previous).flatMap(([k,v])=>[{label:'P'+k[0].toUpperCase()+'H',value:v.h,side:'high'},{label:'P'+k[0].toUpperCase()+'L',value:v.l,side:'low'}]);if(equalHigh!=null)levels.push({label:'EQH',value:equalHigh,side:'high'});if(equalLow!=null)levels.push({label:'EQL',value:equalLow,side:'low'});
 for(const level of levels)if(level.side==='high'?b.h>level.value&&b.c<level.value:b.l<level.value&&b.c>level.value)events.push({type:'Sweep '+level.label,price:level.value,known:i});
 const prev=previous.day,pp=prev?(prev.h+prev.l+prev.c)/3:null;
 return{...b,structure:{events,high:high?{...high}:null,low:low?{...low}:null,lastBreak,trend,zones:zones.slice(-40).map(z=>({...z})),blocks:blocks.slice(-20).map(z=>({...z})),levels,equilibrium:high&&low&&high.value>low.value?(high.value+low.value)/2:null,pivots:prev?[{label:'P',value:pp},{label:'R1',value:2*pp-prev.l},{label:'S1',value:2*pp-prev.h}]:[]}};
 });
}
export function anchoredVWAP(bars,index){let pv=0,v=0,valid=true;return bars.map((b,i)=>{if(i<index)return null;if(!Number.isFinite(b.v)||b.v<0)valid=false;if(valid){pv+=(b.h+b.l+b.c)/3*b.v;v+=b.v}return valid&&v>0?pv/v:null})}
export function sessionVWAP(bars){let key='',pv=0,v=0,valid=true;return bars.map(b=>{const date=new Date(b.t+19800000).toISOString().slice(0,10);if(date!==key){key=date;pv=0;v=0;valid=true}if(!Number.isFinite(b.v)||b.v<0)valid=false;if(valid){pv+=(b.h+b.l+b.c)/3*b.v;v+=b.v}return valid&&v>0?pv/v:null})}
export function relativeVolume(bars,period=20){return bars.map((b,i)=>{if(i<period||!Number.isFinite(b.v))return null;const prior=bars.slice(i-period,i);if(prior.some(x=>!Number.isFinite(x.v)))return null;const mean=prior.reduce((s,x)=>s+x.v,0)/period;return mean>0?b.v/mean:null})}
export function sessionSlotRVOL(bars,lookback=10,minimum=5){
 const slots=new Map(),day=86400000,offset=19800000;
 return bars.map(bar=>{
  const local=bar.t+offset,slot=local%day,session=Math.floor(local/day);
  const history=slots.get(slot)||[];
  const prior=history.filter(row=>row.session<session).slice(-lookback);
  if(bar.partial||!Number.isFinite(bar.v)||bar.v<0)return null;
  const mean=prior.length>=minimum?prior.reduce((sum,row)=>sum+row.volume,0)/prior.length:null;
  if(history.at(-1)?.session!==session)history.push({session,volume:bar.v});
  if(history.length>lookback)history.shift();
  slots.set(slot,history);
  return mean>0?bar.v/mean:null;
 });
}
export function volumeProfile(bars,bins=32){const valid=bars.filter(b=>Number.isFinite(b.v)&&b.v>=0);if(valid.length!==bars.length||!valid.length)return null;const lo=Math.min(...valid.map(b=>b.l)),hi=Math.max(...valid.map(b=>b.h)),step=(hi-lo)/bins;if(!(step>0))return null;const volumes=Array(bins).fill(0);for(const b of valid){const start=Math.max(0,Math.min(bins-1,Math.floor((b.l-lo)/step))),end=Math.max(0,Math.min(bins-1,Math.floor((b.h-lo)/step)));for(let j=start;j<=end;j++)volumes[j]+=b.v/(end-start+1)}const total=volumes.reduce((a,b)=>a+b,0);if(!total)return null;const poc=volumes.indexOf(Math.max(...volumes));let l=poc,r=poc,sum=volumes[poc];while(sum<total*.7&&(l>0||r<bins-1)){if(r<bins-1&&(l===0||volumes[r+1]>volumes[l-1]))sum+=volumes[++r];else sum+=volumes[--l]}return{lo,step,volumes,poc:lo+(poc+.5)*step,val:lo+l*step,vah:lo+(r+1)*step,total}}
