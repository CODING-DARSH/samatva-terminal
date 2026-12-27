// Measured on raw OHLCV only. The lookback excludes the impulse.
export function evidence(bars,i,m){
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
export function follow(bars,i,m){
 const b=bars[i+1],x=bars[i],r=b.h-b.l;
 return [(b.c-x.c)/m.atr,(b.l-m.resistance)/m.atr,(b.c-b.l)/r,Math.log(b.v/x.v),(b.h-b.l)/m.atr];
}
