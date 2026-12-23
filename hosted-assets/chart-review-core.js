export const day=t=>new Date(t+19800000).toISOString().slice(0,10);
export function closed(b){return !!b&&!b.partial&&!b.live&&!b.awaitingConfirmation&&(!b.candle||b.candle.finalized===true)}
export function sweep(b,frame){
 if(!closed(b))return null;
 const events=(b.structure?.events||[]).filter(x=>x.type.startsWith('Sweep ')&&(['daily','intraday'].includes(frame)||x.type.includes('EQ')));
 const low=events.filter(x=>x.type.endsWith('L')),high=events.filter(x=>x.type.endsWith('H'));
 if(!low.length&&!high.length)return null;
 const side=low.length&&high.length?0:low.length?1:-1;
 const level=side>0?Math.max(...low.map(x=>x.price)):side<0?Math.min(...high.map(x=>x.price)):null;
 return {side,level,labels:events.map(e=>e.type.slice(6)).join(' / '),title:side>0?'Low reclaimed':side<0?'High rejected':'Both sides swept',invalid:side>0?b.l:side<0?b.h:null};
}
export function riskPlan(entry,stop,target){
 if(![entry,stop,target].every(x=>Number.isFinite(x)&&x>0)||(stop-entry)*(target-entry)>=0)return null;
 return {side:target>entry?'Long':'Short',risk:Math.abs(entry-stop),reward:Math.abs(target-entry),multiple:Math.abs((target-entry)/(stop-entry))};
}
export function readSetup(bars,frame){
 const b=bars.at(-1),prior=bars.slice(-21,-1);
 if(!closed(b)||prior.length<20)return null;
 const floor=Math.min(...prior.map(x=>x.l)),ceiling=Math.max(...prior.map(x=>x.h));
 const avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
 const widths=prior.map(x=>100*(x.h-x.l)/x.c);
 const vol=prior.map(x=>x.v);
 const volume=vol.every(x=>x>0)&&b.v>0?b.v/avg(vol):null;
 const contraction=avg(widths.slice(-5))<0.75*avg(widths.slice(0,-5));
 const low=b.l<floor&&b.c>floor,high=b.h>ceiling&&b.c<ceiling;
 const pattern=high&&low?'Two-sided reversal':low?'Failed breakdown':high?'Failed breakout':b.c>ceiling?'Close above range':b.c<floor?'Close below range':'Inside range';
 const side=high&&low?0:low||b.c>ceiling?1:high||b.c<floor?-1:0;
 return {b,pattern,side,floor,ceiling,contraction,volume,event:sweep(b,frame),trend:!Number.isFinite(b.ema50)||!Number.isFinite(b.ema20)?0:b.c>b.ema20&&b.ema20>b.ema50?1:b.c<b.ema20&&b.ema20<b.ema50?-1:0};
}
