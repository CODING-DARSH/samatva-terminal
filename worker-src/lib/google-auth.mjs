import crypto from 'node:crypto';
const {createHmac,createPublicKey,randomBytes,timingSafeEqual,verify}=crypto;

const issuerKeys='https://www.googleapis.com/oauth2/v3/certs';
const sessionName='__Host-equora-session';
const sessionLifetime=365*24*60*60;
const challengeName='__Host-equora-challenge';
let keys,keysExpire=0,lastFetch=0,pending;
const json=(body,status=200,headers={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}});
export const authEnabled=env=>/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(env.GOOGLE_CLIENT_ID||'')&&
 typeof env.EQUORA_AUTH_KEY==='string'&&/^[0-9a-f]{64}$/i.test(env.EQUORA_AUTH_KEY);
const encode=body=>Buffer.from(JSON.stringify(body)).toString('base64url');
const decode=part=>JSON.parse(Buffer.from(part,'base64url').toString('utf8'));
const sign=(text,key)=>createHmac('sha256',Buffer.from(key,'hex')).update(text).digest();
const seal=(body,key)=>{const part=encode(body);return part+'.'+sign(part,key).toString('base64url');};
function unseal(value,key,kind,now){
 if(!value||value.length>3800)return null;
 const [part,sig,extra]=value.split('.');
 if(!part||!sig||extra!==undefined)return null;
 try{
  const actual=Buffer.from(sig,'base64url'),expected=sign(part,key);
  if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return null;
  const body=decode(part);
  return body.kind===kind&&body.exp>now?body:null;
 }catch{return null;}
}
const cookie=(name,value,maxAge)=>name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+maxAge;
const getCookie=(request,name)=>request.headers.get('Cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1);

async function loadKeys(kid){
 const now=Date.now();
 if(keys?.has(kid)&&keysExpire>now)return keys.get(kid);
 if(!pending&&(!keys||keysExpire<=now||now-lastFetch>30000)){
  lastFetch=now;
  pending=(async()=>{
   const response=await fetch(issuerKeys,{signal:AbortSignal.timeout(5000)});
   if(!response.ok)throw Error('Google keys unavailable');
   const result=await response.json();
   keys=new Map(result.keys.filter(k=>k.kty==='RSA'&&k.alg==='RS256'&&k.use==='sig').map(k=>[k.kid,createPublicKey({key:k,format:'jwk'})]));
   const ttl=Number(/max-age=(\d+)/i.exec(response.headers.get('Cache-Control')||'')?.[1]||300);
   keysExpire=Date.now()+Math.min(3600,ttl)*1000;
  })().finally(()=>{pending=null;});
 }
 if(pending)await pending;
 return keys?.get(kid);
}

async function validateCredential(token,clientId,nonce,now){
 if(typeof token!=='string'||token.length>10000||!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token))return null;
 const [head,payload,signature]=token.split('.');
 let header,claims;
 try{header=decode(head);claims=decode(payload);}catch{return null;}
 if(header?.alg!=='RS256'||typeof header.kid!=='string'||!claims||claims.aud!==clientId||
  !['accounts.google.com','https://accounts.google.com'].includes(claims.iss)||
  !Number.isSafeInteger(claims.exp)||claims.exp<=now||!Number.isSafeInteger(claims.iat)||claims.iat>now+60||
  (claims.nbf!==undefined&&(!Number.isSafeInteger(claims.nbf)||claims.nbf>now))||
  (claims.azp!==undefined&&claims.azp!==clientId)||
  claims.nonce!==nonce||typeof claims.sub!=='string'||!/^\d{1,255}$/.test(claims.sub))return null;
 const key=await loadKeys(header.kid);
 if(!key||!verify('RSA-SHA256',Buffer.from(head+'.'+payload),key,Buffer.from(signature,'base64url')))return null;
 const email=claims.email_verified===true&&typeof claims.email==='string'?claims.email.toLowerCase():'';
 return {sub:claims.sub,name:typeof claims.name==='string'?claims.name.slice(0,100):'',email};
}

export function signedInUser(request,env,now=Math.floor(Date.now()/1000)){
 if(!authEnabled(env))return null;
 const user=unseal(getCookie(request,sessionName),env.EQUORA_AUTH_KEY,'session',now);
 return user?.aud===env.GOOGLE_CLIENT_ID?user:null;
}
export function renewedSessionCookie(user,env,now=Math.floor(Date.now()/1000)){
 if(!user||!authEnabled(env))return null;
 // Extend the 365-day sticky session automatically whenever >1h has elapsed since issue/refresh.
 if(!Number.isFinite(user.exp)||user.exp-now>sessionLifetime-3600)return null;
 const next={...user,exp:now+sessionLifetime};
 return cookie(sessionName,seal(next,env.EQUORA_AUTH_KEY),sessionLifetime);
}
const isOwnerEmail=(email,env)=>Boolean(email&&env.EQUORA_OWNER_EMAIL?.toLowerCase().split(',').map(value=>value.trim()).includes(email));
export const isOwner=(user,env)=>isOwnerEmail(user?.ownerEmail,env);
const publicUser=(user,env)=>user?{name:user.name,...(isOwner(user,env)?{owner:true}:{})}:null;

export async function googleAuth(request,env,url){
 const now=Math.floor(Date.now()/1000),key=env.EQUORA_AUTH_KEY;
 const enabled=authEnabled(env);
 if(url.pathname==='/api/v2/auth/session'&&request.method==='GET'){
  const user=signedInUser(request,env,now);
  const renewed=renewedSessionCookie(user,env,now);
  const headers=renewed?{'Set-Cookie':renewed}:{};
  return json({enabled,user:publicUser(user,env),...(user?{expiresAt:new Date(user.exp*1000).toISOString()}:{})},200,headers);
 }
 if(!enabled)return json({error:'Google sign-in is awaiting configuration.'},503);
 if(request.method!=='POST'||request.headers.get('Origin')!==url.origin)return json({error:'Use a same-origin POST request.'},403);
 if(url.pathname==='/api/v2/auth/challenge'){
  const nonce=randomBytes(24).toString('base64url');
  return json({clientId:env.GOOGLE_CLIENT_ID,nonce},200,{'Set-Cookie':cookie(challengeName,seal({kind:'challenge',nonce,exp:now+300},key),300)});
 }
 if(url.pathname==='/api/v2/auth/logout')return json({user:null},200,{'Set-Cookie':cookie(sessionName,'',0)});
 if(url.pathname!=='/api/v2/auth/google')return json({error:'Unknown sign-in endpoint.'},404);
 const challenge=unseal(getCookie(request,challengeName),key,'challenge',now);
 if(!challenge)return json({error:'Sign-in expired. Reopen the account panel.'},401);
 let credential;
 try{const body=await request.text();if(body.length>11000)return json({error:'Credential is too large.'},413);({credential}=JSON.parse(body));}
 catch{return json({error:'Invalid credential.'},400);}
 let user;
 try{user=await validateCredential(credential,env.GOOGLE_CLIENT_ID,challenge.nonce,now);}
 catch{return json({error:'Google verification is temporarily unavailable.'},503);}
 if(!user)return json({error:'Google credential could not be verified.'},401);
 const headers=new Headers();
 headers.append('Set-Cookie',cookie(challengeName,'',0));
 const {email,...identity}=user;
 const ownerEmail=isOwnerEmail(email,env)?email:undefined;
 const session={kind:'session',aud:env.GOOGLE_CLIENT_ID,...identity,ownerEmail,exp:now+sessionLifetime};
 headers.append('Set-Cookie',cookie(sessionName,seal(session,key),sessionLifetime));
 headers.set('Cache-Control','no-store');
 return Response.json({user:publicUser(session,env),expiresAt:new Date(session.exp*1000).toISOString()},{headers});
}
