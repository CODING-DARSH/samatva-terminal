import {confirmed,agreement} from './signal-core.mjs'
let db
const saved=new Set()
function connect(){
 if(!db)db=new Promise((resolve,reject)=>{
  const open=indexedDB.open('samatva-observations',1)
  open.onupgradeneeded=()=>open.result.createObjectStore('market',{keyPath:'id'})
  open.onsuccess=()=>resolve(open.result)
  open.onerror=()=>reject(open.error)
 })
 return db
}
export async function record(method,rows,session,horizon){
 const at=Date.now()
 const fields=method==='Radar'?'symbol asOfDate currency setupClass verdict compositeScore lastClose rs21Pct rs63Pct rvol pLogistic modelVersion trainCount holdoutCount brierSkillPct gatesFailed entryTrigger stopLoss target1 macroHealthy vcpContracting estimatedEvPct':'symbol shortScore swingScore cap turnoverCr close change futuresRegime deliveryPct deliveryZScore dealNetCr from52wHighPct'
 const stored=rows.filter(r=>method!=='Radar'||r.status==='OK').map(r=>{
  const date=session||r.asOfDate
  if(!/^\d{4}-\d\d-\d\d$/.test(date)||!r.symbol)return null
  const label=method==='Radar'?r.verdict:agreement(r)
  const inputs=Object.fromEntries(fields.split(' ').map(k=>[k,r[k]??null]))
  const candidate=method==='Radar'?confirmed(r)&&r.currency==='INR'&&!r.symbol.includes(':')&&!r.symbol.endsWith('.BO'):label==='Bullish'&&r.turnoverCr>=10
  return {id:[method,'v1',date,r.symbol,horizon].join('|'),date,at,method,label,symbol:r.symbol,horizon,inputs,candidate}
 }).filter(Boolean)
 return appendRecords(stored)
}
export async function appendRecords(stored){
 const fresh=stored.filter(r=>!saved.has(r.id))
 if(!fresh.length)return
 const database=await connect()
 return new Promise((resolve,reject)=>{
  const tx=database.transaction('market','readwrite'),store=tx.objectStore('market')
  for(const r of fresh)store.add(r).onerror=e=>{if(e.target.error.name==='ConstraintError'){e.preventDefault();e.stopPropagation()}}
  tx.oncomplete=()=>{for(const r of fresh)saved.add(r.id);resolve()};tx.onabort=()=>reject(tx.error)
 })
}
export async function entries(){
 const database=await connect()
 return new Promise((resolve,reject)=>{
  const req=database.transaction('market').objectStore('market').getAll()
  req.onsuccess=()=>resolve(req.result.sort((a,b)=>b.at-a.at))
  req.onerror=()=>reject(req.error)
 })
}
