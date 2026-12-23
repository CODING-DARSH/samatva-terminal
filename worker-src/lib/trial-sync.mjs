import {gzipSync,gunzipSync} from 'node:zlib'
import pub from './sync-public.json' with {type:'json'}
const response=(status,data={})=>Response.json(data,{status,headers:{'Cache-Control':'private,no-store'}})
export async function receive(request,env){
 if(request.method!=='POST')return response(405)
 const sig=request.headers.get('x-trial-signature')
 if(sig?.length!==88)return response(401)
 if(!(Number(request.headers.get('content-length'))>0&&Number(request.headers.get('content-length'))<=1600000))return response(413)
 const raw=await request.arrayBuffer()
 try{
  const key=await crypto.subtle.importKey('jwk',pub,'Ed25519',false,['verify'])
  if(!await crypto.subtle.verify('Ed25519',key,Buffer.from(sig,'base64'),raw))return response(401)
 }catch{return response(401)}
 const {trial,sent}=JSON.parse(new TextDecoder().decode(raw))
 if(!Number.isSafeInteger(sent)||Math.abs(Date.now()-sent)>300000||!/^\d{4}-\d\d-\d\d$/.test(trial?.date)||!trial.rows?.length||!trial.rows.every(r=>r.as_of===trial.date))return response(422)
 const db=env.SAMATVA_DB
 await db.prepare('CREATE TABLE IF NOT EXISTS leading_edge_close(id INTEGER PRIMARY KEY,session TEXT,stamp INTEGER,report TEXT)').run()
 const compressed=gzipSync(raw,{level:1}).toString('base64')
 const written=await db.prepare('INSERT INTO leading_edge_close VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET session=excluded.session,stamp=excluded.stamp,report=excluded.report WHERE excluded.session>=session AND excluded.stamp>stamp').bind(trial.date,sent,compressed).run()
 if(!written.meta?.changes)return response(409)
 return response(200,{date:trial.date,count:trial.rows.length,received:new Date(sent).toISOString()})
}
export async function readTrial(db,fallback){
 try{
  const row=await db.prepare('SELECT stamp,session,report FROM leading_edge_close WHERE id=1').first()
  if(row?.session>=fallback.date){
   const {trial}=JSON.parse(gunzipSync(Buffer.from(row.report,'base64')).toString())
   return {...trial,synced:new Date(row.stamp).toISOString()}
  }
 }catch{}
 return {...fallback,archive:true}
}
