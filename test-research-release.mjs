import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {renewedSessionCookie} from './worker-src/lib/google-auth.mjs'
import release from './worker-src/review-entry.mjs'
import {classify} from './worker-src/lib/exchange-hands.mjs'
import {compareFutures,rotationData} from './worker-src/lib/research-market.mjs'
import {financials,assess} from './worker-src/lib/business-dossier.mjs'
import {levels} from './worker-src/lib/horizon.mjs'
import {analyzeOptionChainPayload} from './worker-src/lib/derivatives-levels.mjs'
import fs from 'node:fs'
import http from 'node:http'
const sql=new DatabaseSync(':memory:')
const db={prepare(query){
 const stmt=sql.prepare(query);let a=[]
 return {bind(...args){a=args;return this},async run(){return {meta:stmt.run(...a)}},async all(){return {results:stmt.all(...a)}},async first(key){const r=stmt.get(...a);return key?r?.[key]:r}}
}}
const env={GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',EQUORA_AUTH_KEY:randomBytes(32).toString('hex'),SAMATVA_DB:db,ASSETS:{async fetch(req){
 const p=new URL(req.url||req).pathname
 if(!/^\/[a-zA-Z0-9_\-/.]*$/.test(p)||p.includes('..'))return new Response(null,{status:404})
 const path='hosted-assets'+(p==='/'?'/index.html':p)
 if(!fs.existsSync(path))return new Response(null,{status:404})
 return new Response(fs.readFileSync(path),{headers:{'content-type':p==='/'?'text/html':p.endsWith('js')?'application/javascript':p.endsWith('css')?'text/css':p.endsWith('json')?'application/json':p.endsWith('webmanifest')?'application/manifest+json':p.endsWith('svg')?'image/svg+xml':'application/octet-stream'}})
}}}
const cookie=renewedSessionCookie({kind:'session',aud:env.GOOGLE_CLIENT_ID,exp:0,name:'Local Test',sub:'layout'},env).split(';')[0]
const root='https://equora-research.equora-public.workers.dev'
const call=(path,body,origin=root)=>release.fetch(new Request(root+path,{headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},method:body?'POST':'GET',body:body?JSON.stringify(body):undefined}),env,{waitUntil(){}})
globalThis.fetch=async ()=>{throw Error('Offline test')}
const deal={date:'2026-11-27',symbol:'XYZ',price:1,client:'Graviton',kind:'Bulk',side:'BUY',qty:10}
const paired=classify([{...deal},{...deal,kind:'Block'},{...deal,side:'SELL'},{...deal,kind:'PIT',role:'Promoter',mode:'inter se transfer',qty:15}])
assert.equal(paired.length,3);assert.equal(paired[0].churn,100);assert.match(paired[2].impact,/NEUTRAL/)
const series=[4,3,2,1].map((v,i)=>({expiry:'same',oi:v*100,futClose:v*2,priceChgPct:2,date:i}))
assert.equal(compareFutures(series).oi3,300);series[1].expiry='old';assert.equal(compareFutures(series).oi,null);assert.equal(compareFutures(series).oi3,null)
const chain={records:{underlyingValue:100,expiryDates:['A'],data:[{expiryDate:'A',strikePrice:100,CE:{openInterest:100,changeinOpenInterest:20},PE:{openInterest:200,changeinOpenInterest:0}}]}}
assert.equal(analyzeOptionChainPayload(chain,'TEST').callChangePct,25)
chain.records.data[0].PE=null;assert.equal(analyzeOptionChainPayload(chain,'TEST').pcr,null)
assert.equal(financials({rows:[]}).annual.length,0)
assert.equal(assess([],[],null,{}).grade,'Mixed / Proof Pending')
assert.equal(levels({bars:[]}),null)
assert.equal((await release.fetch(new Request(root+'/api/v2/exchange-of-hands'),env,{})).status,401)
assert.equal((await call('/api/v2/research-chat',{question:'hi'},'https://example.org')).status,403)
assert.equal((await call('/api/v2/research-fo?symbol=../../')).status,400)
for(const route of ['rotation-tri','horizon-scan?horizon=position','exchange-of-hands','concall-dossier?symbol=TCS','research-fo?symbol=NIFTY','market-overview','research-wire','research-chat']){
 const res=await call('/api/v2/'+route,route==='research-chat'?{question:'Compare INFY vs TCS'}:undefined)
 const packet=await res.json()
 console.log(route,res.status,packet.total||packet.rows?.length||packet.events?.length||packet.status||packet.error||'-')
 assert.equal(res.status,200)
 if(route==='rotation-tri'){assert.ok(packet.rows.length>=8);assert.equal(packet.rows[0].points.length,5)}
 if(route.startsWith('horizon'))assert.ok(packet.total>100)
}
if(process.argv.includes('--serve')){
 http.createServer(async(req,res)=>{
  try{
   let body='';for await(const part of req)body+=part
   const r=await call(req.url,body?JSON.parse(body):undefined)
   res.writeHead(r.status,{'content-type':r.headers.get('Content-Type')||'text/plain'});res.end(Buffer.from(await r.arrayBuffer()))
  }catch{res.writeHead(500);res.end()}
 }).listen(4892,'127.0.0.1',()=>console.log('Fixture ready'))
}
