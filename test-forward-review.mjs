import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import app from './worker-src/review-entry.mjs';
import {renewedSessionCookie} from './worker-src/lib/google-auth.mjs';
import {ledger,buildReview,packReview} from './worker-src/lib/forward-review.mjs';
import cal from './worker-src/lib/sector-intelligence.cjs';
import {unpackReview,policy,metrics,groups,gated,storeDepth,depthGroups} from './hosted-assets/forward-math.js';
import {settle} from './hosted-assets/opportunity-core.js';
const dates=cal.sessionDates('2026-09-15','2026-12-15');
const ts=d=>d+'T17:01:00+05:30';
const now=Date.parse(dates.at(-1)+'T20:30:00+05:30');
function run(change=()=>{}){
 const b=ledger(dates,now);
 dates.forEach((d,i)=>{
  const packet={published_at:ts(d),signals:JSON.stringify({ABC:i===0?[72,-68,10]:i===1?[64,0,10]:[-5,2,10],LOW:[85,77,9]}),
   prices:JSON.stringify({ABC:[i===2?104:100,112,95,110,1]})};
  change(packet,i);
  b.daily(i,packet);
 });
 return b.finish();
}
test('original scores, both directions, entry/exit, reversals, adverse move and overlap',()=>{
 const {rows:[a,b,c],rows}=run();
 assert.equal(rows.length,3);assert.equal(a.score,72);assert.equal(a.other,-68);
 assert.equal(a.flip,dates[2]);assert.equal(a.to,-5);assert.equal(a.entry,dates[1]);assert.equal(a.exit,dates[7]);
 assert.equal(a.net,9.5);assert.equal(a.adverse,5);assert.equal(a.later,5.2692);
 assert.equal(b.net,-10.5);assert.equal(b.adverse,12);assert.equal(b.exit,dates[42]);assert.equal(c.overlap,true);
 assert.equal(groups(rows)[0].stats.n,1);
});
test('missing or contradictory prices cannot shorten a holding window',()=>{
 for(const value of [null,[90,90,90,90,1],[100,90,85,95,1],[100,105,95,100,null],['100',102,95,100,1]]){
  const {rows:[a]}=run((p,i)=>{if(i===4)p.prices=JSON.stringify({ABC:value})});
  assert.equal(a.state,'Missing');assert.equal(a.exit,dates[7]);assert.equal(a.net,undefined);
 }
 const result=run((p,i)=>{if(i===0)p.published_at=ts(dates[1])});
 assert.deepEqual(result.issues.badPublications,[dates[0]]);
 assert.ok(!result.rows.some(r=>r.date===dates[0]));
});
test('verified split factors only apply after entry',()=>{
 const {rows:[a]}=run((p,i)=>{if(i>=1)p.prices=JSON.stringify({ABC:i===1?[100,110,95,105,2]:[52,56,50,55,i===2?2:1]})});
 assert.equal(a.net,9.5);assert.equal(a.adverse,5);assert.equal(a.later,5.2692);
});
test('pauses require broad mature losses across two halves and clear on recovery',()=>{
 const lost=dates.slice(0,30).map(entry=>({entry,net:-1,regime:'Negative',days:7,score:62}));
 assert.ok(policy(lost).paused);assert.ok(gated({groups:groups(lost)},7,65));
 assert.ok(!gated({groups:groups(lost)},7,-65));assert.ok(!gated({groups:groups(lost)},42,65));
 assert.ok(!policy(lost.slice(0,-1)).paused);
 assert.ok(policy([...lost,{entry:dates[30],state:'Missing'}]).paused);
 assert.ok(!policy(lost.map(x=>({...x,entry:dates[0]}))).paused);
 assert.ok(!policy(lost.concat(lost.map(x=>({entry:x.entry,state:'Missing'})))).paused);
 assert.ok(!policy(lost.map((x,i)=>i<15?x:{...x,net:0.1})).paused);
 assert.ok(!policy(lost.concat(dates.slice(30,60).map(entry=>({entry,net:1})))).paused);
 assert.equal(metrics([{net:3},{net:0},{net:-2},{}]).pf,1.5);
 assert.equal(metrics([{net:3},{net:0},{net:-2},{}]).stress,2.5/3);
 assert.equal(metrics([{net:1}]).pf,null);
});
test('order book keeps first eligible live sample and uses only later returns',()=>{
 const map=new Map(),store={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),length:0};
 const [r]=run().rows;
 const ms=Date.parse(r.entry+'T11:00:00+05:30');
 const sample={symbol:'ABC',rankable:true,tight:true,pressure:1,samples:3,sampleReady:true,asOf:new Date(ms).toISOString()};
 storeDepth(store,[sample],ms+45000);storeDepth(store,[{...sample,sampleReady:false}],ms);
 assert.equal(map.size,0);
 storeDepth(store,[sample],ms);storeDepth(store,[{...sample,pressure:-1}],ms+1000);
 assert.deepEqual(depthGroups([r],store).Aligned,[{net:r.later}]);
 assert.equal(depthGroups([{...r,at:ms}],store).Unobserved.length,1);
});
test('Emerging stops measuring adverse movement on the exit open',()=>{
 const result=settle({level:98},[{d:dates[1],o:100,l:96,h:101,c:97,factor:1},{d:dates[2],o:94,l:80,h:99,c:92,factor:1}]);
 assert.equal(result.exit,dates[2]);assert.equal(result.adverse.toFixed(2),'6.00');
});
test('D1 joins, incomplete publications and database cost counters',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE conviction_exchange_days(date TEXT PRIMARY KEY,prices TEXT);CREATE TABLE conviction_score_cohorts(model_key TEXT,session_date TEXT,published_at TEXT,signals TEXT,PRIMARY KEY(model_key,session_date))');
 for(const [i,date] of dates.entries()){
  if(i!==3)db.prepare('INSERT INTO conviction_score_cohorts VALUES (?,?,?,?)').run('nse-full-v2',date,ts(date),JSON.stringify({ABC:i?[0,0,14]:[63,40,14]}));
  db.prepare('INSERT INTO conviction_exchange_days VALUES (?,?)').run(date,JSON.stringify({ABC:[100,105,96,104,1]}));
 }
 const result=await buildReview({prepare:sql=>({bind:(...args)=>({all:()=>({results:db.prepare(sql).all(...args),meta:{rows_read:2,duration:0.25}})})})},now);
 assert.equal(result.rows[0].net,3.5);assert.equal(result.rows[0].incomplete,true);
 assert.deepEqual(result.issues.missingScores,[dates[3]]);assert.equal(result.stats.reads,result.stats.queries*2);
 assert.equal(result.stats.ms,result.stats.queries/4);
 db.close();
});
test('production wrapper uses original private guard, cache avoids repeat reads',async()=>{
 let reads=0;
 const env={EQUORA_AUTH_KEY:randomBytes(32).toString('hex'),GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',
  SAMATVA_DB:{prepare:()=>({bind:()=>({all:()=>{reads++;return {results:[],meta:{duration:1,rows_read:0}}}})})}};
 const cookie=renewedSessionCookie({sub:'example',name:'Test',kind:'session',aud:env.GOOGLE_CLIENT_ID,exp:0},env).split(';')[0];
 const call=headers=>app.fetch(new Request('https://fixture.invalid/api/v2/forward-review',{headers}),env,{});
 assert.equal((await call({})).status,401);
 assert.equal((await call({cookie,'X-Samatva-Account':'wrong'})).status,409);assert.equal(reads,0);
 const a=await call({cookie});assert.equal(a.status,200);assert.match(a.headers.get('cache-control'),/no-store/);
 assert.deepEqual(unpackReview(await a.json()).rows,[]);
 const b=await call({cookie});assert.equal(b.headers.get('X-Forward-Cache'),'hit');assert.equal(reads,1);
});

test('compact transfer retains all outcomes including partial and missing scores',()=>{
 const result=run((p,i)=>{if(i===0)p.signals=JSON.stringify({ABC:[71,null,11]});if(i===3)p.prices=null});
 const packed=JSON.parse(JSON.stringify(packReview(result)));
 const {rows,issues}=unpackReview(packed);
 assert.equal(issues.invalidRows,1);
 assert.equal(rows[0].score,71);assert.equal(rows[0].other,null);
 assert.equal(rows[0].state,'Missing');assert.ok(rows[1].overlap);
 assert.equal(unpackReview(JSON.parse(JSON.stringify(packReview(run())))).rows[0].net,9.5);
});
