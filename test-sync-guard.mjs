import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import app from './dist/private.js';
import {renewedSessionCookie} from './worker-src/lib/google-auth.mjs';
import {scopeId} from './worker-src/private-entry.mjs';
const db=new DatabaseSync(':memory:');
db.exec('CREATE TABLE samatva_user_state(user_id TEXT PRIMARY KEY,email_hash TEXT,payload TEXT,revision INTEGER,updated_at TEXT)');
const env={GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',EQUORA_AUTH_KEY:randomBytes(32).toString('hex'),SAMATVA_DB:{prepare:sql=>({bind:(...a)=>({first:async()=>db.prepare(sql).get(Object.fromEntries(a.map((v,i)=>['?'+(i+1),v])))})})}};
async function state(sub,revision,value){
 const origin='https://fixture.invalid';
 const u={sub,kind:'session',exp:0,aud:env.GOOGLE_CLIENT_ID};
 const cookie=renewedSessionCookie(u,env).split(';')[0];
 const headers={cookie,origin,'X-Samatva-Account':scopeId(u,env),'content-type':'application/json'};
 return app.fetch(new Request(origin+'/api/v2/cloud-state',{headers,method:value?'PUT':'GET',body:value?JSON.stringify({revision,state:{kv:{'samatva:watchlist':value,'samatva:kite-api-key':'excluded','samatva:ticker-cache:v1':'local','samatva:conviction:position:v1:ABC':'local','samatva:emerging:paper:v1':'local'}}}):undefined}),env,{});
}
assert.equal((await state('A',0,'A1')).status,200);
assert.equal((await state('B',0,'B1')).status,200);
assert.equal((await state('A',0,'old')).status,409);
assert.equal((await state('A',1,'A2')).status,200);
assert.equal((await state('A',1,'stale')).status,409);
assert.equal((await state('A',undefined,'unversioned')).status,409);
for(const [account,expected] of [['A','A2'],['B','B1']]){
 const r=await (await state(account)).json();
 assert.deepEqual(r.state.kv,{'samatva:watchlist':expected});
}
db.close();
console.log('Two-account, two-device stale write and credential exclusion checks passed');