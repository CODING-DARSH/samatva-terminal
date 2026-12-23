import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import worker from '../dist/worker.js';

const origin='https://equora-local.test';
const env={GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',EQUORA_AUTH_KEY:'a1'.repeat(32)};
const call=(path,{body,headers={},config=env}={})=>worker.fetch(new Request(origin+'/api/v2/auth/'+path,{
 method:body?'POST':'GET',headers:{...(body?{origin,'content-type':'application/json'}:{}),...headers},
 body:body?JSON.stringify(body):undefined
}),config);

test('verified Google identity issues a browser session and rejects invalid requests',async t=>{
 const baseClock=Date.now();
 t.mock.timers.enable({apis:['Date'],now:baseClock});
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 t.mock.method(globalThis,'fetch',async url=>{
  assert.equal(url,'https://www.googleapis.com/oauth2/v3/certs');
  return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid:'fixture',use:'sig',alg:'RS256'}]});
 });
 const guest=await call('session',{config:{}});
 assert.deepEqual(await guest.json(),{enabled:false,user:null});
 assert.equal((await call('challenge',{body:{},headers:{origin:'https://different.test'}})).status,403);
 const start=await call('challenge',{body:{}});
 const {nonce}=await start.json();
 const challenge=start.headers.get('set-cookie').split(';')[0];
 const now=Math.floor(Date.now()/1000);
 function token(overrides={}){
  const pack=data=>Buffer.from(JSON.stringify(data)).toString('base64url');
  const message=pack({alg:'RS256',kid:'fixture'})+'.'+pack({
   iss:'https://accounts.google.com',aud:env.GOOGLE_CLIENT_ID,sub:'123456',name:'Local test',
   iat:now,exp:now+60,nonce,...overrides
  });
  return message+'.'+sign('RSA-SHA256',Buffer.from(message),privateKey).toString('base64url');
 }
 for(const credential of [token({nonce:'wrong'}),token({aud:'wrong'}),token({exp:now-1}),token().replace(/\.[^.]+$/,'.AAAA')]){
  assert.equal((await call('google',{body:{credential},headers:{cookie:challenge}})).status,401);
 }
 assert.equal((await call('google',{body:{credential:token()}})).status,401);
 const login=await call('google',{body:{credential:token()},headers:{cookie:challenge}});
 assert.equal(login.status,200);
 const session=login.headers.getSetCookie().find(x=>x.startsWith('__Host-equora-session='));
 assert.match(session,/Secure; HttpOnly; SameSite=Lax; Max-Age=31536000$/);
 const sessionCookie=session.split(';')[0];
 assert.deepEqual((await (await call('session',{headers:{cookie:sessionCookie}})).json()).user,{name:'Local test'});
 const tampered=sessionCookie.replace(/\.[^.]+$/,'.AAAA');
 assert.equal((await (await call('session',{headers:{cookie:tampered}})).json()).user,null);
 assert.match((await call('logout',{body:{},headers:{cookie:sessionCookie}})).headers.get('set-cookie'),/Max-Age=0/);
 const day=86400000;
 for(const elapsed of [day,365*day-1000]){
  t.mock.timers.setTime(baseClock+elapsed);
  assert.deepEqual((await (await call('session',{headers:{cookie:sessionCookie}})).json()).user,{name:'Local test'});
 }
 t.mock.timers.setTime(baseClock+365*day);
 assert.equal((await (await call('session',{headers:{cookie:sessionCookie}})).json()).user,null);
});
