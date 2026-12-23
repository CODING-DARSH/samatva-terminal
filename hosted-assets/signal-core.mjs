const ok=Number.isFinite
export const windows=[5,10,20,30,60,90]
export const confirmed=r=>r.status==='OK'&&/^ACTIONABLE_(BREAKOUT|BASE_BREAKOUT|PULLBACK)$/.test(r.verdict)&&!r.gatesFailed?.length
export function flowCheck(r){
 const dir=Math.sign(r.swingScore)
 if(!dir||!ok(r.swingScore)||!ok(r.shortScore)||Math.sign(r.shortScore)!==dir)return 'Mixed scores'
 if(!ok(r.turnoverCr)||r.turnoverCr<10)return 'Thin or unknown'
 if(!ok(r.change)||!ok(r.deliveryZScore))return 'Missing flow'
 if(r.change*dir<=0||ok(r.dealNetCr)&&r.dealNetCr*dir<=-1)return 'Conflicting'
 return r.deliveryZScore>=1?'Elevated delivery':'Unconfirmed'
}
export function agreement(r){
 const [a,b]=[r.shortScore,r.swingScore]
 if(![a,b].every(v=>ok(v)&&Math.abs(v)<=100))return 'Unknown'
 if(a>=60&&b>=60)return 'Bullish'
 if(a<=-60&&b<=-60)return 'Bearish'
 if(a*b<0)return 'Split'
 return 'Other'
}
export function gateName(code){
 const key=String(code).split(' ')[0]
 return ({BENCHMARK_UNAVAILABLE:'Benchmark missing',MACRO_REGIME_RISK:'Benchmark risk',NO_ACTIVE_BREAKOUT_OR_PULLBACK_SETUP:'No active setup',FAILED_BREAKOUT_REJECTION:'Rejected pivot',ZERO_ADMISSIBLE_SHARES:'Budget constraint',NON_POSITIVE_FIRST_PASSAGE_EV:'Non-positive model EV'})[key]||key.replaceAll('_',' ')
}
export function stage(r){
 if(r.status!=='OK')return 'Unavailable'
 if(confirmed(r))return 'Confirmed'
 if(r.gatesFailed?.length||r.verdict==='NO_TRADE_GATED')return 'Blocked'
 if(r.verdict==='WAIT_FOR_PULLBACK')return 'Pullback watch'
 if(r.verdict==='WATCH_EARLY_COIL')return 'Coiling'
 return 'Review'
}
export function summarize(rows){
 const x=rows.filter(r=>ok(r.net)).map(r=>r.net).sort((a,b)=>a-b),n=x.length
 if(!n)return {n}
 const sum=a=>a.reduce((v,b)=>v+b,0)
 const wins=x.filter(y=>y>0),loss=-sum(x.filter(y=>y<0))
 return {n,win:100*wins.length/n,mean:sum(x)/n,median:(x[(n-1)>>1]+x[n>>1])/2,pf:loss?sum(wins)/loss:null,worst:x[0]}
}
export function review(rows){
 const usable=rows.filter(r=>!r.overlap&&r.state==='Closed'&&ok(r.net))
 const failures=usable.filter(r=>r.net<=0)
 return {...summarize(usable),usable,failures,missing:rows.filter(r=>!r.overlap&&r.state==='Missing').length,pending:rows.filter(r=>!r.overlap&&r.state==='Pending').length,overlap:rows.filter(r=>r.overlap).length}
}
export function nearest(bars,symbol,library){
 if(bars.length<61)return []
 const prices=bars.slice(-61).map(r=>r.c)
 if(prices.some((v,i)=>!ok(v)||v<=0||i&&Math.abs(v/prices[i-1]-1)>.35))return []
 const last=prices[60],features=[...[5,20,60].map(n=>last/prices[60-n]-1),last/Math.max(...prices.slice(-20))-1,Math.sqrt(prices.slice(-20).reduce((s,v,i)=>s+(v/prices[40+i]-1)**2,0)/20)]
 const picks=[],seen=new Set()
 for(const row of library){
  if(row[0]===symbol||row[2]>=bars.at(-1).date)continue
  const distance=Math.hypot(...features.map((v,i)=>(v-row[4+i])/[.04,.08,.15,.08,.02][i]))
  if(distance<=1.5)picks.push({symbol:row[0],date:row[1],rank:row[3],returns:row.slice(9),distance})
 }
 return picks.sort((a,b)=>a.distance-b.distance).filter(r=>!seen.has(r.symbol)&&seen.add(r.symbol)).slice(0,10)
}
export function outcome(row,days,dates,prices){
 const i=dates.indexOf(row.date)
 if(i<0||![...windows,7,42].includes(days))return {state:'Outside archive'}
 if(!dates[i+1])return {state:'Pending'}
 if(!ok(row.at)||row.at<Date.parse(row.date+'T15:30:00+05:30')||row.at>=Date.parse(dates[i+1]+'T09:15:00+05:30'))return {state:'Late or partial'}
 if(!dates[i+days])return {state:'Pending'}
 let factor=1,entry,close,low=Infinity
 for(let j=1;j<=days;j++){
  const bar=prices[dates[i+j]]?.[row.symbol]
  if(!Array.isArray(bar)||bar.length!==5||!bar.every(ok))return {state:'Missing'}
  const [o,h,l,c,f]=bar
  if(l<=0||h<=l||h<Math.max(o,c)||l>Math.min(o,c)||f<=0)return {state:'Missing'}
  if(j===1)entry=o
  else factor*=f
  low=Math.min(low,l*factor);close=c*factor
 }
 return {state:'Closed',entry:dates[i+1],exit:dates[i+days],net:100*(close/entry-1)-.5,adverse:100*(1-low/entry)}
}
