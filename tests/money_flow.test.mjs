import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import Monitor from '../worker-src/lib/market-monitor.cjs';
import worker from '../dist/worker.js';

const today=Date.parse('2026-11-26T06:30:00Z');
const cache=(_key,load)=>load();

test('fiiDiiSnapshot parses official FII/FPI & DII cash data and handles empty feeds honestly',async t=>{
 t.mock.method(Date,'now',()=>today);
 const mon=Monitor.create({
  cached:cache,
  fetchJson:async url=>{
   assert.match(url,/fiidiiTradeReact/);
   return [
    {category:'DII',date:'27-Nov-2026',buyValue:'17263.65',sellValue:'17820.07',netValue:'-556.42'},
    {category:'FII/FPI',date:'27-Nov-2026',buyValue:'14259.45',sellValue:'12625.12',netValue:'1634.33'}
   ];
  }
 });
 const snap=await mon.fiiDiiSnapshot();
 assert.equal(snap.available,true);
 assert.equal(snap.asOf,'27-Nov-2026');
 assert.equal(snap.fii.netValue,1634.33);
 assert.equal(snap.dii.netValue,-556.42);
 assert.ok(Math.abs(snap.combinedNet-1077.91)<0.01);
 assert.equal(snap.stance,'FII_BUYING_DII_BOOKING');

 const down=Monitor.create({cached:cache,fetchJson:async()=>{throw Error('timeout');}});
 const miss=await down.fiiDiiSnapshot();
 assert.equal(miss.available,false);
});

test('breadth analytics & flowStudy regime classifier work accurately from EOD bhavcopy CSVs',async t=>{
 t.mock.method(Date,'now',()=>today);
 const header='SYMBOL,SERIES,PREV_CLOSE,CLOSE_PRICE,TTL_TRD_QNTY,TURNOVER_LACS,DELIV_PER,DELIV_QTY';
 const mon=Monitor.create({
  cached:cache,
  fetchRaw:async url=>{
   const cur=url.endsWith('25112026.csv');
   const rows=cur?[
    'STEALTH,EQ,100,101,1000,300,60,600',
    'BREAKOUT,EQ,100,104,1000,400,55,550',
    'CHURN,EQ,100,105,1000,500,15,150',
    'DIST,EQ,100,96,1000,300,55,550'
   ]:[
    'STEALTH,EQ,100,100,1000,100,40,400',
    'BREAKOUT,EQ,100,100,1000,100,40,400',
    'CHURN,EQ,100,100,1000,100,40,400',
    'DIST,EQ,100,100,1000,100,40,400'
   ];
   return {body:[header,...rows].join('\n')};
  }
 });
 const br=await mon.breadth('universe');
 assert.equal(br.up,3);
 assert.equal(br.down,1);
 assert.ok(br.analytics.advTurnoverSharePct>75);
 assert.ok(Math.abs(br.analytics.deliveryConvictionPct-66.666)<0.2);

 const scan=await mon.flowScan();
 const bySym=new Map(scan.rows.map(r=>[r.symbol,r]));
 assert.equal(bySym.get('STEALTH').flowRegime,'STEALTH_ACCUMULATION');
 assert.equal(bySym.get('BREAKOUT').flowRegime,'CONVICTION_BREAKOUT');
 assert.equal(bySym.get('CHURN').flowRegime,'SPECULATIVE_CHURN');
 assert.equal(bySym.get('DIST').flowRegime,'DISTRIBUTION_WARNING');
 assert.equal(scan.summary.stealthAccumulation,1);
 assert.equal(scan.summary.convBreakouts,1);
 assert.equal(scan.summary.speculativeChurn,1);
 assert.equal(scan.summary.distributionWarnings,1);
});

test('sliding Google session renews cookie after 24h and money-flow endpoint is public without 401',async t=>{
 const baseClock=Date.now();
 t.mock.timers.enable({apis:['Date'],now:baseClock});
 const origin='https://equora-local.test';
 const env={GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',EQUORA_AUTH_KEY:'b2'.repeat(32)};
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 t.mock.method(globalThis,'fetch',async url=>{
  if(url==='https://www.googleapis.com/oauth2/v3/certs'){
   return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid:'kid1',use:'sig',alg:'RS256'}]});
  }
  if(String(url).includes('fiidiiTradeReact')){
   return Response.json([{category:'FII/FPI',date:'27-Nov-2026',buyValue:'1000',sellValue:'800',netValue:'200'}]);
  }
  return Response.json({});
 });
 const start=await worker.fetch(new Request(origin+'/api/v2/auth/challenge',{method:'POST',headers:{origin},body:'{}'}),env);
 const {nonce}=await start.json();
 const chal=start.headers.get('set-cookie').split(';')[0];
 const now=Math.floor(Date.now()/1000);
 const pack=d=>Buffer.from(JSON.stringify(d)).toString('base64url');
 const msg=pack({alg:'RS256',kid:'kid1'})+'.'+pack({iss:'https://accounts.google.com',aud:env.GOOGLE_CLIENT_ID,sub:'77',name:'Trader',iat:now,exp:now+60,nonce});
 const cred=msg+'.'+sign('RSA-SHA256',Buffer.from(msg),privateKey).toString('base64url');
 const login=await worker.fetch(new Request(origin+'/api/v2/auth/google',{method:'POST',headers:{origin,'content-type':'application/json',cookie:chal},body:JSON.stringify({credential:cred})}),env);
 const cookie1=login.headers.getSetCookie().find(x=>x.startsWith('__Host-equora-session=')).split(';')[0];

 // Within first 24h: no unnecessary cookie churn
 const s1=await worker.fetch(new Request(origin+'/api/v2/auth/session',{headers:{cookie:cookie1}}),env);
 assert.equal(s1.headers.getSetCookie().length,0);

 // After 2 days: session endpoint issues a fresh 365-day rolling cookie
 t.mock.timers.setTime(baseClock+2*86400000);
 const s2=await worker.fetch(new Request(origin+'/api/v2/auth/session',{headers:{cookie:cookie1}}),env);
 const renewed=s2.headers.getSetCookie().find(x=>x.startsWith('__Host-equora-session='));
 assert.match(renewed,/Max-Age=31536000$/);

 // Free Money Flow FII/DII endpoint works publicly without 401 login gate
 const mf=await worker.fetch(new Request(origin+'/api/v2/money-flow?view=fii-dii'),env);
 assert.equal(mf.status,200);
 const mfData=await mf.json();
 assert.equal(mfData.available,true);
 assert.equal(mfData.fii.netValue,200);
});

test('targeted flowStudy(symbols), csv fast parser, and BSE:/NSE:/US: Yahoo ticker mapping work accurately',async t=>{
 t.mock.method(Date,'now',()=>today);
 const seenUrls=[];
 t.mock.method(globalThis,'fetch',async url=>{
  const u=String(url);
  seenUrls.push(u);
  if(u.includes('query1.finance.yahoo.com/v8/finance/chart/')){
   const ts=Math.floor(Date.UTC(2026,10,20,10,0,0)/1000);
   return Response.json({chart:{result:[{meta:{symbol:'MOCK',exchangeTimezoneName:'Asia/Kolkata'},timestamp:[ts,ts+86400],indicators:{quote:[{open:[100,101],high:[102,103],low:[99,100],close:[101,102],volume:[1000,1200]}],adjclose:[{adjclose:[101,102]}]}}]}});
  }
  return Response.json({});
 });
 for(const sym of ['BSE:500325','BSE:RELIANCE','NSE:TCS','US:NVDA']){
  const res=await worker.fetch(new Request('https://equora-local.test/api/v2/pro?symbol='+encodeURIComponent(sym)+'&frame=daily&range=1mo'),{});
  assert.ok([200,400].includes(res.status),'route reached public-data without crashing');
 }
 assert.ok(seenUrls.some(u=>u.includes('/chart/500325.BO?')),'BSE:500325 maps to 500325.BO');
 assert.ok(seenUrls.some(u=>u.includes('/chart/RELIANCE.BO?')),'BSE:RELIANCE maps to RELIANCE.BO');
 assert.ok(seenUrls.some(u=>u.includes('/chart/TCS.NS?')),'NSE:TCS maps to TCS.NS');
 assert.ok(seenUrls.some(u=>u.includes('/chart/NVDA?')),'US:NVDA maps to NVDA');

 const header='SYMBOL,SERIES,PREV_CLOSE,CLOSE_PRICE,TTL_TRD_QNTY,TURNOVER_LACS,DELIV_PER,DELIV_QTY';
 const mon=Monitor.create({
  cached:cache,
  fetchRaw:async url=>({body:[header,
   'STEALTH,EQ,100,101,1000,'+(url.endsWith('25112026.csv')?'300,60,600':'100,40,400'),
   'OTHER,EQ,200,210,1000,100,20,200',
   'DUP,EQ,100,102,1000,100,50,500',
   'DUP,EQ,100,102,1000,100,50,500'
  ].join('\n')})
 });
 const targeted=await mon.flowStudy(['STEALTH','DUP','MISSING']);
 assert.equal(targeted.rows.length,3);
 assert.equal(targeted.rows[0].available,true);
 assert.equal(targeted.rows[0].flowRegime,'STEALTH_ACCUMULATION');
 assert.equal(targeted.rows[0].accumulationStreak >= 1,true);
 assert.ok(targeted.rows[0].netDeliveryBiasPct > 50);
 assert.ok(Number.isFinite(targeted.rows[0].stealthScore));
 assert.equal(targeted.rows[1].available,false);
 assert.equal(targeted.rows[2].available,false);
});

test('multi-day delivery streaks, delivery Z-score, NSE bulk/block deals, and event hazard calendar work accurately',async t=>{
 t.mock.method(Date,'now',()=>today);
 const header='SYMBOL,SERIES,PREV_CLOSE,CLOSE_PRICE,TTL_TRD_QNTY,TURNOVER_LACS,DELIV_PER,DELIV_QTY';
 const mon=Monitor.create({
  cached:cache,
  fetchRaw:async url=>{
   if(url.endsWith('bulk.csv')){
    return {body:[
     'Date,Symbol,Security Name,Client Name,Buy/Sell,Quantity Traded,Trade Price / Wght. Avg. Price,Remarks',
     '26-NOV-2026,ALPHA,Alpha Ltd,GLOBAL FUND,BUY,100000,500.00,-',
     '26-NOV-2026,ALPHA,Alpha Ltd,RETAIL DESK,SELL,40000,505.00,-'
    ].join('\n')};
   }
   if(url.endsWith('block.csv')){
    return {body:[
     'Date,Symbol,Security Name,Client Name,Buy/Sell,Quantity Traded,Trade Price / Wght. Avg. Price',
     '26-NOV-2026,ALPHA,Alpha Ltd,SOVEREIGN MF,BUY,200000,502.00'
    ].join('\n')};
   }
   const isRecent=['25112026.csv','24112026.csv','23112026.csv'].some(s=>url.endsWith(s));
   return {body:[header,
    isRecent?'STREAKER,EQ,100,101.2,1000,250,65,650':'STREAKER,EQ,100,100,1000,100,35,350',
    isRecent?'DUMPER,EQ,100,98,1000,250,65,650':'DUMPER,EQ,100,100,1000,100,35,350'
   ].join('\n')};
  },
  fetchJson:async url=>{
   if(url.includes('event-calendar')){
    return [
     {symbol:'POWERGRID',company:'Power Grid Corp',purpose:'Financial Results',bm_desc:'To consider Q3 results',date:'30-Nov-2026'},
     {symbol:'RELIANCE',company:'Reliance Industries',purpose:'Fund Raising',bm_desc:'NCD issuance',date:'05-Dec-2026'}
    ];
   }
   return [];
  }
 });

 const scan=await mon.flowScan();
 const map=new Map(scan.rows.map(r=>[r.symbol,r]));
 assert.ok(map.get('STREAKER').accumulationStreak>=2,'3 recent high-delivery days yield >=2D streak');
 assert.ok(map.get('STREAKER').deliveryZScore>1.0);
 assert.ok(map.get('STREAKER').netDeliveryBiasPct>25);
 assert.ok(map.get('DUMPER').distributionStreak>=2,'negative red high-delivery sessions yield distribution streak');
 assert.ok(scan.summary.multiDayStreaks>=1);

 const deals=await mon.bulkBlockDeals('ALPHA');
 assert.equal(deals.available,true);
 assert.equal(deals.deals.length,3);
 assert.ok(deals.summary.buyValueCr>deals.summary.sellValueCr);
 assert.ok(Math.abs(deals.summary.netQty-260000)<1);

 const evs=await mon.eventCalendar('POWERGRID');
 assert.equal(evs.available,true);
 assert.equal(evs.events.length,1);
 assert.equal(evs.events[0].hazardLevel,'HIGH');
 assert.equal(evs.events[0].date,'2026-11-30');
});
