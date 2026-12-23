import {gunzipSync} from 'node:zlib'
import Public from '../cloud/public-data.cjs'
const decodeEv=v=>JSON.parse(typeof v==='string'&&v.startsWith('gz:')?gunzipSync(Buffer.from(v.slice(3),'base64')).toString():v)
import {maybe,day,nowIST,read,encoded,validSymbol,pct} from './research-store.mjs'
import {fetchFoDayIndex} from './futures-oi-series.mjs'
import {routeDerivativesLevels} from './derivatives-levels.mjs'
import {security} from './company-profile.mjs'
import {readOI} from './market-alignment.mjs'
import calendar from './sector-intelligence.cjs'
import Rotation from './rotation.cjs'
import sectors from '../cloud/rotation-sectors.json' with {type:'json'}
const catalog=[...sectors,{id:'nifty500',name:'Nifty 500',csv:'ind_nifty500list.csv'}]
export const indices={NIFTY:'NIFTY 50',BANKNIFTY:'NIFTY BANK',FINNIFTY:'NIFTY FINANCIAL SERVICES',MIDCPNIFTY:'NIFTY MIDCAP SELECT',NIFTY500:'NIFTY 500',INDIAVIX:'INDIA VIX'}
const start=days=>nowIST(Date.now()-days*day)
const dates=()=>Array.from({length:18},(_,i)=>start(i)).filter(d=>calendar.isSession(d))
const dateTag=d=>d.split('-').reverse().join('')
const mean=a=>a.reduce((p,v)=>p+v,0)/a.length
export async function members(s,id){
 const item=catalog.find(x=>x.id===id)
 if(!item)throw Error()
 return s.cache('members:'+id,86400,async()=>{
  const text=await read(item.constituentsURL||'https://nsearchives.nseindia.com/content/indices/'+item.csv,{},'text')
  const list=Rotation.csv(text,['SYMBOL']).map(x=>x.SYMBOL).filter(validSymbol)
  if(!list.length)throw Error()
  return [...new Set(list)]
 })
}
async function series(name){
 const dt=d=>new Date(d).toUTCString().slice(5,16)
 const fields={name,indexName:name,startDate:dt(start(180)),endDate:dt(nowIST())}
 const packet=await read('https://www.niftyindices.com/BackPage/getTotalReturnIndexString',{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'XMLHttpRequest',Referer:'https://www.niftyindices.com/reports/historical-data'},body:JSON.stringify({cinfo:JSON.stringify(fields)})})
 const rows=typeof packet.d==='string'?JSON.parse(packet.d):packet.d
 const data=rows.flatMap(x=>{
  const t=Date.parse(x.Date+' 00:00 UTC'),v=Number(x.TotalReturnsIndex)
  return x['Index Name']?.toUpperCase()===name&&Number.isFinite(t)&&t<Date.now()&&v>0?[[new Date(t).toISOString().slice(0,10),v]]:[]
 })
 if(data.length<64)throw Error()
 return data.sort(([a],[b])=>a.localeCompare(b))
}
export function rotationData(data,archive=false){
 const bench=new Map(data['NIFTY 500']),allDates=[...bench.keys()]
 const common=allDates.filter(d=>Object.entries(data).some(([name,r])=>name!=='NIFTY 500'&&r.some(x=>x[0]===d))).at(-1)
 const aligned=allDates.filter(d=>d<=common).slice(-70)
 const rows=[]
 for(const [name,values] of Object.entries(data)){
  if(name==='NIFTY 500')continue
  const map=new Map(values)
  if(aligned.length<64||!aligned.slice(-64).every(d=>map.get(d)>0))continue
  const points=Rotation.trail(aligned,map,bench).slice(-5),latest=points.at(-1)
  if(!latest)continue
  const id=catalog.find(c=>c.name.toUpperCase()===name)?.id
  const excess=[5,21,63].map(k=>100*(map.get(common)/map.get(aligned.at(-1-k))-bench.get(common)/bench.get(aligned.at(-1-k))))
  rows.push({name,id,points,latest,excess,score:(latest.x+latest.y)/2})
 }
 return {benchmark:'Nifty 500 TRI',daily:true,archive,asOf:common,rows:rows.sort((a,b)=>b.score-a.score)}
}
export async function rotation(s){
 return s.cache('daily-rs-v2',1800,async old=>{
  const source=await s.asset('rotation-tri')
  const others=catalog.map(x=>x.name.toUpperCase()).filter(x=>!source[x]);const cursor=Math.floor(Date.now()/1800000)*4%others.length
  const names=[...Object.keys(source),...others.slice(cursor,cursor+4)]
  const fresh={}
  for(let i=0;i<names.length;i+=5)await Promise.all(names.slice(i,i+5).map(async name=>{
   const r=await maybe(()=>s.cache('tri-series:'+name,3600,()=>series(name)))
   if(r)fresh[name]=r
  }))
  const prior=await s.db.prepare("SELECT k,v FROM samatva_evidence_v1 WHERE k LIKE 'tri-series:%' AND t>?").bind(Date.now()-86400000).all()
  for(const {k,v} of prior.results){const rows=decodeEv(v);if(Array.isArray(rows))fresh[k.slice(11)]=rows}
  const d=rotationData(fresh)
  if(d.rows.length&&d.asOf>=source['NIFTY AUTO'].at(-1)[0]&&(!old?.asOf||d.asOf>=old.asOf))return d
  if(old?.rows?.length)return {...old,archive:true}
  return rotationData(source,true)
 })
}
export function compareFutures(list){
 const current=list[0]
 if(!current)return null
 const consistent=k=>list.length>k&&list.slice(0,k+1).every(r=>r?.expiry===current.expiry&&r.oi>0)
 const price=consistent(1)&&current.priceChgPct!=null?pct(current.futClose,list[1].futClose):null
 const oi=consistent(1)?pct(current.oi,list[1].oi):null
 const regime=!Number.isFinite(oi)||!Number.isFinite(price)?'Comparison unavailable':!oi||!price?'Neutral':price>0?(oi>0?'Long Buildup':'Short Covering'):(oi>0?'Short Buildup':'Long Unwinding')
 return {date:current.date,expiry:current.expiry,close:current.futClose,price,oi,oi3:consistent(3)?pct(current.oi,list[3].oi):null,regime,previous:consistent(1)?list[1].regime:null,roll:list.slice(1,4).some(r=>r&&r.expiry!==current.expiry)}
}
async function futureMaps(s){
 return s.cache('fo-maps',600,async()=>{
  const days=dates().slice(0,6)
  const maps=await Promise.all(days.map(d=>maybe(()=>s.cache('fo-db:'+d,d===nowIST()?300:86400,()=>fetchFoDayIndex(d)))))
  const i=maps.findIndex(Boolean)
  if(i===-1)throw Error()
  return maps.slice(i,i+4)
 })
}
export async function scan(s){
 return maybe(async()=>{
  const raw=await s.db.prepare('SELECT payload FROM conviction_nse_snapshot WHERE model_key=?').bind('nse-full-v2').first('payload')
  const d=JSON.parse(raw)
  return d?.snapshotType==='nse-close'?d:null
 })
}
async function bans(s){
 return s.cache('ban:'+nowIST(),900,async()=>{
  const raw=await read('https://nsearchives.nseindia.com/content/fo/fo_secban.csv',{},'text')
  const date=raw.split('\n')[0].match(/\d{1,2}[- /]\w+[- /]\d{4}/)?.[0]
  if(!date||!/ban/i.test(raw))throw Error()
  return {date,values:raw.split(/\r?\n/).slice(1).map(x=>x.split(',').at(-1).trim()).filter(validSymbol)}
 })
}
export async function derivatives(s,symbol){
 if(['NIFTY500','INDIAVIX'].includes(symbol))return {symbol,reason:'No verified contract in this feed'}
 const [maps,options,report,market]=await Promise.all([maybe(()=>futureMaps(s)),maybe(()=>s.cache('opt:'+symbol,120,async()=>{
  const result=await routeDerivativesLevels(symbol,null,{cached:(_k,f)=>f()})
  if(!result.available)return null
  const {expiry,timestamp,spot,ceWalls,peWalls,pcr,maxPain,callChangePct,putChangePct,retrievedAt}=result
  return {expiry,timestamp,spot,ceWalls,peWalls,pcr,maxPain,callChangePct,putChangePct,retrievedAt}
 })),maybe(()=>bans(s)),scan(s)])
 const future=compareFutures((maps||[]).map(m=>m?.[symbol]))
 let cash=market?.rows?.find(x=>x.symbol===symbol),deliveryDate=market?.date
 if(!cash&&!Object.hasOwn(indices,symbol)){
  const raw=await maybe(()=>s.cache('delivery:'+symbol,1200,()=>s.api('money-flow?symbols='+encoded(symbol))))
  cash=raw?.rows?.find(x=>x.symbol===symbol);deliveryDate=raw?.date
 }
 const divergence=cash&&deliveryDate===future?.date&&Number.isFinite(cash.deliveryZScore)&&Number.isFinite(future.oi)?cash.deliveryZScore>0&&future.oi<0?'Above-average delivery with falling OI':cash.deliveryZScore<0&&future.oi>0?'Below-average delivery with rising OI':'No divergence under this rule':null
 return {symbol,future,options,ban:report?.values?.length?{date:report.date,listed:report.values.includes(symbol)}:null,delivery:cash?.deliveryPct,deliveryDate,divergence}
}
export function ema(c,k){
 if(c.length<k)return null
 return c.slice(k).reduce((a,x)=>a+(x-a)*2/(k+1),mean(c.slice(0,k)))
}
export async function history(s,symbol){
 return s.cache('bars:'+symbol,900,async()=>{
  const h=await Public.history(symbol==='INDIAVIX'?'INDIA_VIX':symbol,'2y')
  if(h.stale||h.partial||!h.bars?.length)throw Error()
  return {source:h.source||h.bars.at(-1).source||'History API',bars:h.bars.filter(b=>b.c>0&&Number.isFinite(b.t)).slice(-270)}
 })
}
async function participants(s){
 return s.cache('participants',1800,async()=>{
  const sessions=dates()
  const at=async d=>{
   const raw=await read('https://nsearchives.nseindia.com/content/nsccl/fao_participant_oi_'+dateTag(d)+'.csv',{},'text')
   readOI(raw,d)
   if(!/Future Stock Long,Future Stock Short/i.test(raw))throw Error()
   return raw.split(/\r?\n/).flatMap(l=>{
    const [who,...nums]=l.split(',')
    if(!/^(FII|DII|Pro|Client)$/i.test(who)||!nums.slice(0,4).every(x=>/^\d+$/.test(x.trim()))||nums.length<4)return []
    return [{who,index:nums[0]-nums[1],stock:nums[2]-nums[3]}]
   })
  }
  for(let i=0;i<3;i++){
   const rows=await maybe(()=>at(sessions[i]))
   if(!rows?.length)continue
   const prior=await maybe(()=>at(sessions[i+5]))
   for(const r of rows){const prev=prior?.find(x=>x.who===r.who);if(prev)r.change=r.stock-prev.stock}
   return {date:sessions[i],rows}
  }
 })
}
export async function overview(s){
 const [snap,flow,oi]=await Promise.all([maybe(()=>s.cache('index-ticker',60,()=>s.api('index-ticker'))),maybe(()=>s.cache('cash',300,()=>s.api('money-flow?view=fii-dii'))),maybe(()=>participants(s))])
 const ids={FINNIFTY:'CNXFINANCE',MIDCPNIFTY:'NIFTY_MID_SELECT',NIFTY500:'CNX500'}
 const rows=await Promise.all(Object.entries(indices).map(async ([sym,name])=>{
  const key=ids[sym]||sym
  const quote=await maybe(()=>s.cache('spot:'+sym,60,async()=>{
   const x=await security('NSE:'+key,'name type close EMA20 EMA50 EMA200 last_bar_update_time Perf.1M change'.split(' '))
   if(x.type!=='index'||x.name!==key||!(x.close>0&&x.last_bar_update_time>0))throw Error()
   return {sym,name,spot:x.close,pct:x.change,ema:[x.EMA20,x.EMA50,x.EMA200],date:new Date(1000*x.last_bar_update_time).toISOString(),source:'TradingView NSE',month:x['Perf.1M']}
  }))
  if(quote)return quote
  if(['FINNIFTY','MIDCPNIFTY'].includes(sym))return {sym,name,ema:[]}
  const h=await maybe(()=>history(s,sym)),q=snap?.quotes?.find(x=>x.name===name)
  const c=h?.bars.map(b=>b.c)||[]
  return {sym,name,spot:q?.price,pct:q?.pct,date:c.length?nowIST(h.bars.at(-1).t):null,source:h?.source,ema:[20,50,200].map(k=>ema(c,k)),month:null}
 }))
 return {at:snap?.at,rows,flow,oi}
}
