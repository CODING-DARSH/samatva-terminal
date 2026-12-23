const ok=Number.isFinite
export function auditTrial(r,date,bar){
 const p=r.pos||{},v=r.vcp||{},rows=[]
 const check=(name,values,fn)=>rows.push([name,values.every(ok)?fn(...values):null])
 if(!date||r.as_of!==date)return {rows,score:null}
 check('50-day median turnover ≥ ₹10 Cr',[r.turnover50_cr],x=>x>=10)
 check('Close > EMA50 > EMA200',[r.close,r.ema50,r.ema200],(c,a,b)=>c>a&&a>b)
 check('CMF20 > 0.03',[r.cmf20],x=>x>.03)
 rows.push(['Sector leading',r.rrg_quadrant?r.rrg_quadrant==='LEADING':null])
 let score=null
 if(p.as_of===date){
  check('63 / 126 / 252-session excess all positive',[p.rs63_pp,p.rs126_pp,p.rs252_pp],(...xs)=>xs.every(x=>x>0))
  check('63-session volatility >5% and ≤55%',[p.vol63_pct],x=>x>5&&x<=55)
  check('At least 85% of prior high',[p.prox_52w],x=>x>=.85)
  if([p.rs126_pp,p.rs252_pp,p.vol63_pct,p.hist_uptaker_pct].every(ok)&&p.vol63_pct>0&&p.hist_uptaker_pct>=0&&p.hist_uptaker_pct<=100)
   score=(p.rs126_pp+p.rs252_pp)/2/Math.max(p.vol63_pct,15)*(.5+.005*p.hist_uptaker_pct)
 }
 const split=rows.length
 if(v.date===date){
  check('Close above pivot',[r.close,v.pivot],(x,y)=>x>y)
  check('Relative volume ≥1.5×',[v.rvol],x=>x>=1.5)
  check('Delivered quantity ≥1.2×',[v.delivery_ratio],x=>x>=1.2)
  check('Positive CMF and accumulation ≥ distribution',[v.cmf,v.accum,v.dist],(x,y,z)=>x>0&&y>=z)
  const b=bar?.date===date&&bar.symbol===r.symbol&&Math.abs(bar.c-r.close)<.01?bar:{}
  check('Close in top 35% of candle',[b.h,b.l,b.c],(h,l,c)=>h>l&&c<=h&&(c-l)/(h-l)>=.65)
 }
 return {rows,split,score}
}
