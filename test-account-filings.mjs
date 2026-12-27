import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {guard,scopeId} from './worker-src/private-entry.mjs';
import {renewedSessionCookie} from './worker-src/lib/google-auth.mjs';
import {terms,screen} from './worker-src/lib/filing-watch.mjs';
import {openAccount} from './worker-src/lib/account-broker.mjs';
const db=new DatabaseSync(':memory:');
const env={GOOGLE_CLIENT_ID:'example.apps.googleusercontent.com',EQUORA_AUTH_KEY:randomBytes(32).toString('hex'),EQUORA_FYERS_APP_SECRET:randomBytes(32).toString('hex'),EQUORA_OWNER_EMAIL:'test@example.com',SAMATVA_DB:{prepare(sql){let a=[];return {bind(...args){a=args;return this},async first(){return db.prepare(sql).get(...a)},async run(){return db.prepare(sql).run(...a)}}}}};
const origin='https://equora-research.equora-public.workers.dev';
const account=sub=>({sub,aud:env.GOOGLE_CLIENT_ID,ownerEmail:sub==='A'?'test@example.com':undefined,exp:0,kind:'session',name:'Test'});
const id=sub=>scopeId(account(sub),env);
const token=randomBytes(40).toString('hex');
const req=(sub,path,post=false,extra='')=>{
 const headers={'X-Samatva-Account':id(sub),cookie:renewedSessionCookie(account(sub),env).split(';')[0]+'; '+extra,origin,'content-type':'application/json'};
 return new Request(origin+'/api/v2/'+path,{method:post?'POST':'GET',headers,body:post?JSON.stringify({token}):undefined});
};
test('verified connect, restore on device two, isolation, disconnect and legacy owner import',async()=>{
 const orig=global.fetch;
 global.fetch=async u=>{if(!String(u).startsWith('https://api.upstox.com/'))throw Error('Unexpected upstream');return Response.json({status:'success',data:{test:{last_price:101}}})};
 try{
 const call=(sub,path,post,extra)=>guard(req(sub,path,post,extra),env,{waitUntil(){}});
 const status=async(sub,extra)=>(await (await call(sub,'upstox/status',false,extra)).json()).connected;
 assert.equal(await status('A'),false);
 const connect=await call('A','upstox/connect',true);
 if(!connect.ok)console.log(await connect.clone().text());assert.equal(connect.status,200);
 assert.equal((await connect.json()).accountLinked,true);
 assert.match(connect.headers.get('set-cookie'),/Max-Age=0/);
 const saved=db.prepare('select sealed from private_broker_link where scope=?').get(id('A')).sealed;
 assert(!saved.includes(token));
 assert.throws(()=>openAccount(saved,id('B'),env));
 const legacy=openAccount(saved,id('A'),env);
 const cookie='__Host-equora-upstox-'+id('A')+'='+legacy;
 assert.equal(await status('A'),true);
 assert.equal(await status('B',cookie),false);
 assert.equal(await status('B'),false);
 assert.equal((await call('A','upstox/disconnect',true)).status,200);
 assert.equal(await status('A',cookie),false);
 assert.equal(await status('A'),false);
 db.exec('delete from private_broker_link');
 assert.equal(await status('A',cookie),true);
 assert.equal(await status('A'),true);
 assert.equal((await guard(new Request(origin+'/api/v2/filing-watch'),env,{})).status,401);
 }finally{global.fetch=orig}
});
test('contract and pledge exceptions',()=>{
 const order=voiceSummary=>terms({desc:'Awarding of order(s)/contract(s)',voiceSummary});
 assert.match(order('Letter of Termination').flags[0],/termination/);
 assert.match(order('Lowest bidder').flags[0],/Bid status/);
 assert.equal(terms({desc:'Action(s) taken or orders passed',voiceSummary:'Tax order'}),null);
 assert.equal(terms({desc:'Newspaper Publication',voiceSummary:'Equity shares cannot be transferred or pledged'}),null);
 assert.equal(terms({desc:'Update',voiceSummary:'Promoter created a pledge on equity shares'}).category,'Pledge');
 assert.equal(terms({desc:'Disclosure under SEBI Takeover Regulations',voiceSummary:'inter-se transfer'}).category,'Ownership');
});
test('deduplicate, exclude future and offsite filings',()=>{
 const r={symbol:'ABC',desc:'Acquisition',attchmntText:'Preferential allotment of warrants',exchdisstime:'11-Dec-2026 12:30:00',attchmntFile:'https://nsearchives.nseindia.in/corporate/a.pdf'};
 const d=screen([r,r,{...r,attchmntFile:'https://example.com/f.pdf'},{...r,seq_id:2,exchdisstime:'14-Dec-2026 19:00:00'}],Date.parse('2026-12-13T13:00Z'));
 assert.equal(d.items.length,1);
 assert.equal(d.items[0].category,'Warrants');
});