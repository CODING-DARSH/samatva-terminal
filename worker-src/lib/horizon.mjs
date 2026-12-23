import {gunzipSync} from 'node:zlib'
import {history,ema,scan,members} from './research-market.mjs'
const decodeEv=v=>JSON.parse(typeof v==='string'&&v.startsWith('gz:')?gunzipSync(Buffer.from(v.slice(3),'base64')).toString():v)
import {maybe,read,nowIST,day} from './research-store.mjs'
import {accounts,valuation} from './business-dossier.mjs'
import {hands} from './exchange-hands.mjs'
import Symbols from '../cloud/symbols.cjs'
const ok=Number.isFinite
export async function breadth(s){
 return s.cache('n500-breadth',900,async()=>{
  const ids=await members(s,'nifty500')
  if(ids.length<480)throw Error()
  const counts=new Map()
  for(let i=0;i<ids.length;i+=125){
   const tickers=ids.slice(i,i+125).map(x=>'NSE:'+x.replaceAll('-','_'))
   const data=await read('https://scanner.tradingview.com/india/scan',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({symbols:{tickers},columns:['close','EMA20','EMA50','last_bar_update_time']})})
   for(const {s:key,d} of data.data){
    if(!tickers.includes(key)||!d?.every(x=>ok(x)&&x>0)||d.length!==4)continue
    const date=nowIST(d[3]*1000)
    if(!counts.has(date))counts.set(date,new Map())
    counts.get(date).set(key,d)
   }
  }
  const [date,m]=[...counts].sort(([a],[b])=>b.localeCompare(a))[0]||[]
  if(!m?.size)throw Error()
  const p=i=>100*[...m.values()].filter(x=>x[0]>x[i]).length/m.size
  return {date,total:ids.length,count:m.size,above20:p(1),above50:p(2)}
 })
}
export function levels(h){
 const bars=(h?.bars||[]).filter(b=>b.c>0&&b.h>=b.c&&b.l<=b.c&&b.l>0&&b.v>=0).slice(-100)
 if(bars.length<51)return null
 const c=bars.map(b=>b.c),last=c.at(-1),prev=bars.slice(-21,-1)
 const high=Math.max(...prev.map(x=>x.h)),low=Math.min(...prev.map(x=>x.l))
 const anchor=bars.findLastIndex((x,i)=>i<bars.length-1&&x.l===low)
 const volume=prev.reduce((s,x)=>s+x.v,0)
 let sum=0,total=0
 const points=bars.map((b,i)=>{
  if(i>=anchor){sum+=b.v*(b.h+b.l+b.c)/3;total+=b.v}
  return {d:nowIST(b.t),close:b.c,ema20:ema(c.slice(0,i+1),20),ema50:ema(c.slice(0,i+1),50),vwap:total?sum/total:null}
 })
 const atr=bars.slice(-14).reduce((s,b,i)=>s+Math.max(b.h-b.l,Math.abs(b.h-c.at(i-15)),Math.abs(b.l-c.at(i-15))),0)/14
 if(!(atr>0))return null
 const bandwidth=atr*.45
 const prices=bars.slice(-50,-1).flatMap(x=>[x.h,x.l])
 const density=prices.map(p=>[p,prices.reduce((v,q)=>v+Math.exp(-.5*((p-q)/bandwidth)**2),0)]).sort((a,b)=>b[1]-a[1])
 const support=density.find(([p])=>p<last)?.[0],resistance=density.find(([p])=>p>last)?.[0]
 const {vwap,ema20,ema50,d}=points.at(-1)
 const base=vwap?Math.max(ema20,vwap):null
 const upper=base?base+.65*atr:null,stop=base?base-1.5*atr:null
 const status=!base?'Volume unavailable':last>upper?'Stretched':last<base||ema20<ema50?'Wait for confirmation':'Inside model zone'
 return {date:d,source:h.source,points:points.slice(-50),anchor:points[anchor].d,high,low,last,rvol:volume?20*bars.at(-1).v/volume:null,support,resistance,bandwidth,base,upper,stop,t1:base?base+1.5*atr:null,t2:base?base+3*atr:null,status}
}
export async function technical(s,symbol){return levels(await history(s,symbol))}
export async function screen(s,pos,id,page){
 const [hist,market,allowed]=await Promise.all([s.asset('stock-evidence'),scan(s),id?members(s,id):null])
 const lookup=new Map(Symbols.list().map(x=>[x.symbol,x.isin]))
 const today=new Map((market?.rows||[]).map(x=>[x.symbol,x]))
 const rows=[]
 const checked=new Map()
 const packets=await maybe(()=>s.db.prepare("SELECT k,v FROM samatva_evidence_v1 WHERE k LIKE 'check:%' AND t>?").bind(Date.now()-6*3600000).all())
 for(const {k,v} of packets?.results||[])checked.set(k.slice(6),decodeEv(v))
 for(const [symbol,[isin,years,risk,wins,n]] of Object.entries(hist.rows)){
  if(allowed&&!allowed.includes(symbol)||lookup.get(symbol)!==isin)continue
  const row=today.get(symbol)
  const hit=n>=10?100*wins/n:null
  const consistency=years.length>=3?years.filter(v=>v>0).length/years.length:null
  if(pos&&(consistency==null||risk==null)||!pos&&hit==null&&!ok(row?.swingScore))continue
  const proof=checked.get(symbol)
  if(pos&&proof?.gate==='Fail'||!pos&&proof?.shield==='Non-positive equity')continue
  let rank=pos?consistency*(1+Math.tanh(risk/2))*50:ok(row?.swingScore)?(row.swingScore+100)*.35+(hit??50)*.3:hit
  if(!pos&&proof){
   if(proof.status==='Stretched')rank-=10
   if(proof.status==='Inside model zone')rank+=5
   if(proof.rvol>=1.5&&proof.status==='Inside model zone')rank+=5
  }
  rows.push({symbol,gate:pos?proof?.gate:proof?.shield,status:proof?.status,years:years.length,risk,consistency,hit,n,rank,delivery:row?.deliveryPct,regime:row?.futuresRegime,flow:row?.flowRegime,entry:row?.entryStatus})
 }
 rows.sort((a,b)=>(pos?Number(b.gate==='Pass')-Number(a.gate==='Pass'):0)||b.rank-a.rank)
 return {date:hist.date,start:hist.start,marketDate:market?.date,total:rows.length,rows:rows.slice(page*40,page*40+40)}
}
export async function qualify(s,symbol){
 const [hist,fin,tech,market,book]=await Promise.all([maybe(()=>s.asset('stock-evidence')),maybe(()=>accounts(s,symbol)),maybe(()=>technical(s,symbol)),maybe(()=>valuation(s,symbol)),maybe(()=>hands(s,symbol,null,0,500))])
 const a=fin?.annual?.[0]
 const net=book?.rows.filter(x=>/FII|Mutual Fund|Insurance|AIF/.test(x.category)&&ok(x.value)&&['Bulk','Block'].includes(x.kind)).map(x=>x.side==='BUY'?x.value:-x.value)
 const inst=net?.length?net.reduce((p,x)=>p+x,0):null
 const shield=!ok(a?.equity)?'Unknown':a.equity>0?'Positive equity':'Non-positive equity'
 const checks=[a?.growth,a?.patGrowth,a?.conversion,inst]
 const gate=checks.some(x=>!ok(x))?'Evidence incomplete':a.growth>=0&&a.patGrowth>=0&&a.conversion>=80&&inst>0?'Pass':'Fail'
 const rec=hist?.rows?.[symbol]
 const rs=rec&&Symbols.findBySymbol(symbol)?.isin===rec[0]?{risk:rec[2],date:hist.date}:null
 if(a||tech)await s.put('check:'+symbol,{shield,gate,rvol:tech?.rvol,status:tech?.status,date:tech?.date})
 return {symbol,market,tech,a,inst,shield,gate,rs}
}
