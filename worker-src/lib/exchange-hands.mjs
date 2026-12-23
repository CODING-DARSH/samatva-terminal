import {nowIST,day,maybe,pct,read,encoded,n,validSymbol} from './research-store.mjs'
import Public from '../cloud/public-data.cjs'
import {normalize} from '../disclosures.mjs'
const from=d=>nowIST(Date.now()-day*d)
const fmt=d=>d.split('-').reverse().join('-')
const NSE='https://www.nseindia.com/api/'
const date=x=>{
 const v=String(x||'').split(/[ T]/)[0]
 if(/^\d{4}-\d\d-\d\d$/.test(v))return v
 if(/^\d\d-\d\d-\d{4}$/.test(v))return fmt(v)
 const t=Date.parse(v+' 00:00 GMT')
 return Number.isFinite(t)?new Date(t).toISOString().slice(0,10):null
}
const time=s=>String(s||'').match(/\b(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\b/)?.[0]||null
const prop='Prop Firm / HFT Algo Desk', insider='Promoter / Insider', trust='Promoter Family Trust / HUF'
export function category(name,role=''){
 const v=name+' '+role
 if(/family trust|\bHUF\b/i.test(v))return trust
 if(/promoter|insider|director|designated person|KMP/i.test(role))return insider
 if(/mutual fund|\bMF\b|asset management/i.test(v))return 'Mutual Fund (DII)'
 if(/insurance|pension|\bLIC\b/i.test(v))return 'Insurance / Pension'
 if(/\b(FII|FPI|sovereign|GIC PRIVATE|ADIA|NORGES BANK|VANGUARD|BLACKROCK)\b/i.test(v))return 'FII / FPI / Sovereign'
 if(/\b(AIF|PMS|ANCHOR|ALTERNATIVE INVESTMENT FUND)\b/i.test(v))return 'AIF / PMS / Anchor'
 if(/GRAVITON|TOWER RESEARCH|QUAD(EYE|RANT SECURITIES)|JANE STREET|NK SECURITIES|MILLENNIUM MANAGEMENT INDIA|ALGO TRADING|PROPRIETARY TRADING|JUMP TRADING|ALPHAGREP/i.test(v))return prop
 return name?'Retail / HNI / Corporate':'Unclassified'
}
export function classify(rows){
 const seen=new Map(),groups=new Map()
 for(const r of rows){
  const who=(r.client||'').toUpperCase().replace(/[^A-Z0-9]/g,'')
  const key=[r.symbol||r.company,r.date,who,r.side,r.qty,r.price,r.kind==='PIT'?r.published:r.id].join('|')
  if(seen.has(key)&&!r.id){
   const saved=seen.get(key)
   if(!saved.time&&r.time)saved.time=r.time
   if(!saved.sources.includes(r.kind))saved.sources.push(r.kind)
   continue
  }
  r.sources=[r.kind];seen.set(key,r)
  r.category=category(r.client,r.role)
  const gkey=[r.symbol,r.date,who].join('|')
  if(!groups.has(gkey))groups.set(gkey,{buy:0,sell:0,rows:[]})
  const group=groups.get(gkey)
  group.rows.push(r)
  if(!['PIT','SAST'].includes(r.kind)&&r.qty)group[r.side.toLowerCase()]+=r.qty
 }
 for(const {rows:list,buy,sell} of groups.values())for(const r of list){
  const market=!['PIT','SAST'].includes(r.kind),mode=r.mode||''
  r.churn=market&&r.category===prop&&buy+sell?200*Math.min(buy,sell)/(buy+sell):null
  r.netShares=market?buy-sell:null
  const neutral=/inter[\s-]*se|transmission|demise|inheritance|gift|family reorg/i.test(mode)
  const invocation=/invocation|invoked/i.test(mode)
  const open=/open market|market purchase|market sale/i.test(mode)
  const inst=/Mutual|Insurance|FII|AIF/.test(r.category)
  r.impact=invocation?'CAUTION / SUPPLY OVERHANG':neutral?'NEUTRAL / STRUCTURAL':
   r.churn>=80?'SHORT-TERM NOISE ONLY (1–5d) · Do not chase':
   r.side==='SELL'&&(r.kind==='Block'||r.category===insider)?'CAUTION / SUPPLY OVERHANG':
   r.side==='BUY'&&((inst&&market&&buy>sell)||(r.category===insider&&open))?'LONG-TERM SUPPORTIVE (1–6M+)':
   'Evidence pending'
 }
 return [...seen.values()].sort((a,b)=>(b.disclosed||b.date).localeCompare(a.disclosed||a.date)||(b.time||'').localeCompare(a.time||''))
}
async function pit(s){
 const to=from(0),start=from(89)
 const raw=await read(NSE+'corporate-IT-PIT-Annual?from_date='+fmt(start)+'&to_date='+fmt(to))
 return normalize(raw,start,to).rows
}
async function sast(s,symbol){
 const start=from(179),to=from(0)
 const data=await read(NSE+'corporate-announcements?index=equities&from_date='+fmt(start)+'&to_date='+fmt(to)+(symbol?'&symbol='+encoded(symbol):''))
 if(!Array.isArray(data))throw Error()
 return data.flatMap(x=>{
  const title=[x.desc,x.attchmntText].join(' '),d=date(x.an_dt)
  if(!/substantial acquisition|SAST/i.test(title)||!/\b29\b/.test(title)||!d||d<start||d>to||!validSymbol(x.symbol))return []
  return [{symbol:x.symbol,kind:'SAST',id:x.seq_id||x.attchmntFile,date:d,time:time(x.an_dt),published:x.an_dt,client:x.acquirerName||null,side:'Notice',mode:title.slice(0,300),url:/^https:\/\/(?:nsearchives|archives)\.nseindia\.com\//.test(x.attchmntFile)?x.attchmntFile:null}]
 })
}
async function all(s){
 const [bulk,block,snap,insiders,ann]=await Promise.all([
  ...['bulk','block'].map(kind=>maybe(()=>s.api('client-deals?kind='+kind))),
  maybe(()=>s.cache('large-snapshot',120,()=>read(NSE+'snapshot-capital-market-largedeal'))),
  maybe(()=>s.cache('pit90',1800,()=>pit(s))),maybe(()=>s.cache('sast180',3600,()=>sast(s,'')))])
 const reports=insiders||(await maybe(()=>s.api('pit-equity')))?.rows||[]
 const rows=[]
 const add=(kind,d,symbol,client,side,q,p,stamp)=>{
  const qty=n(String(q).replaceAll(',','')),price=n(String(p).replaceAll(',',''))
  if(!d||d<from(29)||d>from(0)||!validSymbol(symbol)||!client||!['BUY','SELL'].includes(side)||!(qty>0&&price>0))return
  rows.push({date:d,symbol,client,side,qty,price,kind,value:price*qty/1e7,time:time(stamp)})
 }
 for(const [k,p] of [['Bulk',bulk],['Block',block]]){
  for(const [d,sym,,client,side,q,price] of p?.rows||[])add(k,d,sym,client,side,q,price)
  for(const x of snap?.[k.toUpperCase()+'_DEALS_DATA']||[]){
   const side=String(x.buySell||x.side).toUpperCase()
   add(k,date(x.date),x.symbol,x.clientName,side==='B'?'BUY':side==='S'?'SELL':side,x.qty||x.quantityTraded,x.watp||x.tradePrice,x.tradeTime||x.executionTime||x.date)
  }
 }
 for(const x of reports){
  const disclosed=date(x.published)
  if(!disclosed||disclosed<from(89)||disclosed>from(0))continue
  for(const [side,qty,v] of [['BUY',x.buy,x.bValue],['SELL',x.sell,x.sValue],['PLEDGE',x.pledge,x.pledgeValue]]){
   if(!(qty>0))continue
   rows.push({kind:'PIT',symbol:x.symbol,company:x.company,client:x.person,role:x.role,side,qty,price:v>0?v/qty:null,value:v>0?v/1e7:null,
    mode:x.mode||null,date:date(x.to)||disclosed,from:date(x.from),published:x.published,disclosed,time:time(x.published)})
  }
 }
 const coverage={bulk:bulk?.day,block:block?.day,snapshot:!!snap,pit:insiders?'90d query':'Limited archive',sast:ann?'180d announcements · coverage depends on NSE result limit':'Unavailable'}
 return {coverage,rows:[...rows,...ann||[]],retrieved:new Date().toISOString()}
}
import {breakdown} from './ownership-breakdown.mjs'
export async function hands(s,symbol='',members=null,page=0,limit=100,filters={}){
 const packet=await s.cache('hands-raw-v3',180,()=>all(s))
 const [owner,extra]=symbol?await Promise.all([maybe(()=>s.cache('owners:'+symbol,21600,()=>s.api('ownership-index?symbol='+encoded(symbol)))),maybe(()=>s.cache('sast:'+symbol,3600,()=>sast(s,symbol)))]):[]
 const allRows=classify([...packet.rows,...extra||[]].filter(x=>(!symbol||x.symbol===symbol)&&(!members||members.includes(x.symbol))))
 const {rows,summary}=breakdown(allRows,filters)
 const slice=rows.slice(page*limit,(page+1)*limit)
 const symbols=[...new Set(slice.map(x=>x.symbol).filter(Boolean))].slice(0,12)
 const quotes={}
 if(limit===100)for(let i=0;i<symbols.length;i+=4)await Promise.all(symbols.slice(i,i+4).map(async sym=>{
   quotes[sym]=await maybe(()=>s.cache('quote:'+sym,90,()=>Public.quote(sym)))
 }))
 for(const x of slice){
  const q=quotes[x.symbol]
  if(q?.price>0&&q.timestamp){x.ltp=q.price;x.at=q.timestamp;x.spread=pct(q.price,x.price)}
 }
 return {coverage:packet.coverage,retrieved:packet.retrieved,total:rows.length,summary,rows:slice,ownership:owner?.rows||[]}
}
