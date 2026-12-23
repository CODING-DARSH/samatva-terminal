import {createHmac,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {isOwner} from './google-auth.mjs';
import {upstoxSession} from './hosted-upstox.mjs';
const prefix='__Host-equora-upstox=';
const clear=prefix+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0';
const origin='https://equora-research.equora-public.workers.dev';
const failure=()=>Response.json({error:'Account connection unavailable. Retry from Data Sources.'},{status:503});
function key(env,scope){
 return createHmac('sha256',env.EQUORA_AUTH_KEY).update('samatva/upstox/v1/'+scope).digest();
}
export function sealAccount(value,scope,env){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(env,scope),iv);
 return Buffer.concat([iv,cipher.update(value,'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64url');
}
export function openAccount(data,scope,env){
 const b=Buffer.from(data,'base64url');
 const cipher=createDecipheriv('aes-256-gcm',key(env,scope),b.subarray(0,12));
 cipher.setAuthTag(b.subarray(-16));
 return Buffer.concat([cipher.update(b.subarray(12,-16)),cipher.final()]).toString('utf8');
}
let ready;
async function init(db){
 if(!ready)ready=db.prepare('CREATE TABLE IF NOT EXISTS private_broker_link (scope TEXT PRIMARY KEY, sealed TEXT, expires INTEGER NOT NULL)').run().catch(e=>{ready=null;throw e});
 return ready;
}
async function store(db,scope,value,expires,initial=false){
 const sql=initial?'INSERT OR IGNORE INTO private_broker_link VALUES (?,?,?)':'INSERT INTO private_broker_link VALUES (?,?,?) ON CONFLICT(scope) DO UPDATE SET sealed=excluded.sealed,expires=excluded.expires';
 await db.prepare(sql).bind(scope,value,expires).run();
}
async function expires(value,env){
 if(!value)return 0;
 const req=new Request(origin,{headers:{cookie:prefix+value}});
 const session=await upstoxSession(req,env,new URL(origin));
 return session?.until||0;
}
export async function brokerRequest({env,user,scope,request,headers,cookies,send}){
 const u=new URL(request.url),p=u.pathname,db=env.SAMATVA_DB;
 const local=cookies.find(x=>x.startsWith(prefix))?.slice(prefix.length);
 const root=p==='/'||p==='/desk'||p==='/index.html';
 const authorized=isOwner(user,env);
 const manage=p==='/api/v2/upstox-account';
 const link=p==='/api/v2/upstox/connect'&&request.method==='POST';
 const disconnect=p==='/api/v2/upstox/disconnect'&&request.method==='POST';
 const relevant=/^\/api\/v2\/(?:upstox\/|kite\/|derivatives-desk$|derivatives-levels$|conviction-scan$|conviction-dossier$|conviction-raw-batch$|intraday-history$|pro$|history$|sources$|connections$)/.test(p);
 const pass=value=>{
  const list=cookies.filter(c=>!c.startsWith(prefix));
  if(value)list.push(prefix+value);
  headers.set('Cookie',list.join('; '));
  return send(headers);
 };
 if(!manage&&!relevant&&!(root&&local&&authorized))return pass(local);
 if(u.origin!==origin||!db)return manage?failure():pass(local);
 if((manage||link||disconnect)&&request.method==='POST'&&request.headers.get('X-Samatva-Account')!==scope)return Response.json({error:'Reload your account.'},{status:409});
 let value=null,existing;
 try{
  await init(db);
  if(link||disconnect){
   const response=await pass(null);
   if(!response.ok)return response;
   if(disconnect)await store(db,scope,null,0);
   else{
    const list=response.headers.getSetCookie?.()||[response.headers.get('set-cookie')].filter(Boolean);
    const raw=list.find(c=>c.startsWith(prefix))?.split(';')[0]||null;
    const token=raw?raw.slice(prefix.length):null;
    const until=await expires(token,env);
    if(!until)return failure();
    await store(db,scope,sealAccount(token,scope,env),until);
   }
   return Response.json({connected:link,accountLinked:link},{headers:{'Set-Cookie':clear}});
  }
  const read=()=>db.prepare('SELECT sealed,expires FROM private_broker_link WHERE scope=?').bind(scope).first();
  existing=await read();
  if(!existing&&local&&(authorized||(manage&&request.method==='POST'))){
   const until=await expires(local,env);
   if(until){
    await store(db,scope,sealAccount(local,scope,env),until,true);
    existing=await read();
   }
  }
  if(existing?.sealed&&existing.expires<=Date.now()){
   await db.prepare('UPDATE private_broker_link SET sealed=NULL, expires=0 WHERE scope=? AND expires<=?').bind(scope,Date.now()).run();
  }
  if(existing?.sealed&&existing.expires>Date.now())value=openAccount(existing.sealed,scope,env);
  else if(!existing)value=local;
  if(manage)return Response.json({linked:!!(existing&&value),local:!!(!existing&&local)});
 }catch{
  return manage||link||disconnect?failure():pass(null);
 }
 const response=await pass(value);
 if(existing&&local&&response.status!==101&&response.ok){
  const h=new Headers(response.headers);h.append('Set-Cookie',clear);
  return new Response(response.body,{status:response.status,headers:h});
 }
 return response;
}