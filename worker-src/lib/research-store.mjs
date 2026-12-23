import {gzipSync,gunzipSync} from 'node:zlib'
// Only public exchange observations go in this cache. Never persist prompts, sessions or account quotes.
export const day=86400000, nowIST=(t=Date.now())=>new Date(t+19800000).toISOString().slice(0,10)
export const encoded=encodeURIComponent
export const validSymbol=s=>/^[A-Z0-9][A-Z0-9&.-]{0,28}$/.test(s)
export const n=v=>v!==null&&v!==''&&v!==undefined&&Number.isFinite(+v)?+v:null
export const pct=(a,b)=>Number.isFinite(a)&&b>0?100*(a/b-1):null
export const maybe=async task=>{try{return await task()}catch{return null}}
export async function read(url,opts={},as='json'){
 const res=await fetch(url,{signal:AbortSignal.timeout(6500),redirect:'error',...opts})
 if(!res.ok)throw Error('Source unavailable')
 return res[as]()
}
export function store(env,request,base){
 const pending=new Map()
 const db=env.SAMATVA_DB, origin=new URL(request.url).origin
 const api=async path=>{
  const h=new Headers()
  const session=request.headers.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-equora-session='))
  if(session)h.set('Cookie',session)
  const res=await base.fetch(new Request(origin+'/api/v2/'+path,{headers:h}),env)
  if(!res.ok)throw Error('Source unavailable')
  return res.json()
 }
 const asset=async name=>(await env.ASSETS.fetch(new URL('/history/'+name+'.json',origin))).json()
 let ready
 const init=()=>ready??=(async()=>{
  await db.prepare('CREATE TABLE IF NOT EXISTS samatva_evidence_v1 (k TEXT PRIMARY KEY,t INTEGER NOT NULL,v TEXT NOT NULL)').run()
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_sev_t ON samatva_evidence_v1(t)').run()
 })().catch(e=>{ready=null;throw e})
 async function get(key){
  await init()
  const row=await db.prepare('SELECT t,v FROM samatva_evidence_v1 WHERE k=?').bind(key).first()
  return row?{t:row.t,data:JSON.parse(row.v.startsWith('gz:')?gunzipSync(Buffer.from(row.v.slice(3),'base64')).toString():row.v)}:null
 }
 async function put(key,data){
  let v=JSON.stringify(data)
  if(v?.length>150000)v='gz:'+gzipSync(v,{level:1}).toString('base64')
  if(!v||v.length>1400000)throw Error('Packet too large')
  await init()
  await db.prepare('INSERT OR REPLACE INTO samatva_evidence_v1 VALUES (?,?,?)').bind(key,Date.now(),v).run()
  return data
 }
 async function cache(key,seconds,loader){
  if(pending.has(key))return pending.get(key)
  const task=(async()=>{
   const old=await get(key)
   if(old&&Date.now()-old.t<seconds*1000)return old.data
   const data=await loader(old?.data)
   if(data==null)throw Error('No verified observations')
   return put(key,data)
  })().finally(()=>pending.delete(key))
  pending.set(key,task)
  return task
 }
 return {db,api,asset,get,put,cache,env}
}
