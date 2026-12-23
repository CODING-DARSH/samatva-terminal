import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {renewedSessionCookie} from './worker-src/lib/google-auth.mjs';
import {guard,scopeId} from './worker-src/private-entry.mjs';
import fs from 'node:fs';
import http from 'node:http';
const env={GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',EQUORA_AUTH_KEY:randomBytes(32).toString('hex')};
const account=sub=>({sub,aud:env.GOOGLE_CLIENT_ID,exp:0,kind:'session',name:'Test'});
const cookie=a=>renewedSessionCookie(account(a),env).split(';')[0];
const key=a=>scopeId(account(a),env);
const server={async fetch(req){
 const p=new URL(req.url).pathname;
 if(p==='/api/v2/auth/challenge')return new Response(null,{status:503});
 if(p==='/api/v2/auth/session')return Response.json({enabled:true,user:{name:'Test'}});
 if(p.startsWith('/api/'))return Response.json({enabled:false,rows:[],testCookie:req.headers.get('Cookie')?.includes('__Host-samatva-kite=fixture')},{headers:{'set-cookie':'__Host-samatva-kite=fixture; Secure; HttpOnly; Path=/'}});
 const file='hosted-assets'+(p==='/'?'/index.html':p);
 return new Response(fs.readFileSync(file),{headers:{'content-type':p==='/'?'text/html':p.endsWith('js')?'application/javascript':p.endsWith('css')?'text/css':p.endsWith('webmanifest')?'application/manifest+json':p.endsWith('png')?'image/png':'application/octet-stream'}});
}};
const get=(path,headers={})=>guard(new Request('https://fixture.invalid'+path,{headers}),env,{},server);
env.ASSETS=server;
assert.equal((await get('/workspace.bundle.js')).status,401);
assert.equal((await get('/api/v2/cloud-state')).status,401);
assert.equal((await get('/app.js',{cookie:cookie('A')})).status,404);
assert.match(await (await get('/')).text(),/Sign in to continue/);
assert.match(await (await get('/',{cookie:cookie('A')})).text(),new RegExp(key('A')));
assert.equal((await get('/api/v2/cloud-state',{cookie:cookie('B'),'X-Samatva-Account':key('A')})).status,409);
assert.equal((await get('/Samatva-beta.apk')).status,401);
const download=await get('/Samatva-beta.apk',{cookie:cookie('A')});
assert.equal(download.status,200);
assert.equal(download.headers.get('Content-Type'),'application/vnd.android.package-archive');
assert.deepEqual(Buffer.from(await download.arrayBuffer()),fs.readFileSync('android-beta/Samatva-beta.apk'));
const ok=await get('/api/v2/cloud-state',{cookie:cookie('A'),'X-Samatva-Account':key('A')});
assert.equal(ok.status,200);
assert.match(ok.headers.get('cache-control'),/no-store/);
const broker=ok.headers.get('set-cookie').split(';')[0];
for(const who of ['A','B']){
 const result=await get('/api/v2/kite/status',{cookie:cookie(who)+'; '+broker});
 assert.equal((await result.json()).testCookie,who==='A');
}
console.log('Private page, source restrictions, stale account, broker and cache tests passed');
if(process.argv.includes('--browser')){
 const app=http.createServer(async(req,res)=>{
 try{
 if(req.url==='/desk?offline'){req.socket.destroy();return}
 const headers=new Headers(req.headers);if(!req.url.includes('guest'))headers.set('cookie',cookie(req.url.includes('second')?'B':'A'));
 const r=await guard(new Request('http://127.0.0.1:34672'+req.url,{headers}),env,{},server);
 res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
 }catch{res.writeHead(500);res.end()}
 }).listen(34672,'127.0.0.1');
 setTimeout(()=>app.close(),45000).unref();
}