const finite=Number.isFinite
export const horizons=[5,10,20,30,60,90]
export const ist=t=>new Date(t+19800000).toISOString().slice(0,10)
export function ordered(rows,field){
 const month=s=>{
  if(!/^[A-Z][a-z]{2} 20\d\d$/.test(s))return NaN
  const m='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ').indexOf(s.slice(0,3))
  return m===-1?NaN:Number(s.slice(4))*12+m
 }
 const seen=new Set(),list=[]
 for(const r of rows||[]){
  const n=month(r[field])
  if(!finite(n)||seen.has(n))return []
  seen.add(n);list.push({...r,n})
 }
 return list.sort((a,b)=>a.n-b.n)
}
export const diff=(a,b)=>finite(a)&&finite(b)?a-b:null
export const growth=(a,b)=>finite(a)&&finite(b)&&b>0?100*(a/b-1):null
export function fundamentals(d){
 const years=ordered(d.history,'year'),quarters=ordered(d.quarters,'period'),holders=ordered(d.shareholding,'period')
 const y=years.at(-1),q=quarters.at(-1),h=holders.at(-1)
 const py=years.find(x=>x.n===y.n-12),pq=quarters.find(x=>x.n===q.n-12),ph=holders.find(x=>x.n===h.n-3)
 const bank=d.bank||/bank|finance|financial|insurance|lending|nbfc/i.test([d.priceContext?.industry,d.priceContext?.sector,d.name].join(' '))
 const sales=growth(y?.sales,py?.sales),profit=growth(y?.profit,py?.profit),cash=growth(y?.cfo,py?.cfo)
 const conversion=y?.profit>0&&finite(y.cfo)?y.cfo/y.profit:null
 const warnings=[]
 if(!bank){
  if(conversion!==null&&conversion<.8)warnings.push('Operating cash flow covers less than 80% of reported profit.')
  if(finite(profit)&&finite(cash)&&profit-cash>=15)warnings.push('Profit growth exceeds operating cash growth by at least 15 percentage points.')
  if(finite(y?.fcf)&&y.fcf<0)warnings.push('Negative free cash flow. Review investment spending and working capital.')
  if(diff(y?.de,py?.de)>.25)warnings.push('Debt to equity increased by more than 0.25×.')
  if(y?.equity<=0&&finite(y.equity))warnings.push('Non-positive equity. Leverage multiples are not interpretable.')
 }
 if(diff(h?.promoters,ph?.promoters)<-1)warnings.push('Promoter ownership fell by over one percentage point in a quarter.')
 return {years,quarters,holders,y,q,h,py,pq,ph,bank,sales,profit,cash,conversion,warnings}
}
export function history(rows,now=Date.now()){
 const map=new Map()
 for(const b of rows||[]){
  if(!finite(b?.t)||b.t<1e12||b.t>now||b.partial||b.candle?.finalized===false)continue
  const date=ist(b.t)
  if(Date.parse(date+'T15:30:00+05:30')>now)continue
  const prev=map.get(date)
  if(!finite(b.c)||b.c<=0||prev&&['c','v','o'].some(k=>prev[k]!==b[k]))throw Error('Conflicting or invalid daily history')
  map.set(date,{...b,date})
 }
 return [...map.values()].sort((a,b)=>a.t-b.t)
}
export function matches(bars){
 const n=bars.length
 if(n<61)return []
 const broken=[0]
 for(let i=1;i<n;i++)broken.push(broken[i-1]+Number(bars[i].t-bars[i-1].t>7*86400000||Math.abs(bars[i].c/bars[i-1].c-1)>.35))
 function vector(i){
  if(i<60||broken[i]!==broken[i-60])return null
  const c=bars[i].c,b=bars.slice(i-19,i+1)
  return [c/bars[i-5].c-1,c/bars[i-20].c-1,c/bars[i-60].c-1,c/Math.max(...b.map(x=>x.c))-1,Math.sqrt(b.reduce((s,x,j)=>s+(x.c/bars[i-20+j].c-1)**2,0)/20)]
 }
 const target=vector(n-1),list=[],picked=[]
 if(!target)return []
 for(let i=60;i+90<n-1;i++){
  const x=vector(i)
  if(!x)continue
  const distance=Math.hypot(...x.map((v,j)=>(v-target[j])/[.04,.08,.15,.08,.02][j]))
  if(distance<=1.5)list.push({i,distance,date:bars[i].date})
 }
 for(const x of list.sort((a,b)=>a.distance-b.distance)){
  if(picked.some(y=>Math.abs(x.i-y.i)<90))continue
  x.returns=horizons.map(h=>broken[x.i+h]===broken[x.i]?growth(bars[x.i+h].c,bars[x.i].c):null)
  picked.push(x)
  if(picked.length===12)break
 }
 return picked
}
