import assert from 'node:assert/strict';
import test from 'node:test';
import Monitor from '../worker-src/lib/market-monitor.cjs';
import Rotation from '../worker-src/lib/rotation.cjs';

const today=Date.parse('2026-11-26T06:30:00Z');
const cache=(_key,load)=>load();

test('market breadth counts the full eligible EQ universe and excludes duplicate or invalid closes',async t=>{
 t.mock.method(Date,'now',()=>today);
 const header='SYMBOL,SERIES,PREV_CLOSE,CLOSE_PRICE,TTL_TRD_QNTY,TURNOVER_LACS,DELIV_PER,DELIV_QTY';
 const report=[header,'UP,EQ,5,6,10,2,50,5','DOWN,EQ,5,4,30,2,50,15','FLAT,EQ,5,5,0,0,,',
  'MISSING,EQ,,8,10,2,50,5','DUPE,EQ,5,6,10,2,50,5','DUPE,EQ,5,4,10,2,50,5','DEBT,N1,1,2,10,2,50,5'].join('\n');
 const monitor=Monitor.create({cached:cache,fetchRaw:async url=>{
  assert.match(url,/25112026\.csv$/);
  return {body:report};
 }});
 const result=await monitor.breadth('universe');
 assert.deepEqual([result.date,result.expected,result.universe,result.total,result.up,result.down,result.flat],
  ['2026-11-25','2026-11-25',5,3,1,1,1]);
 assert.deepEqual(result.rows.map(r=>r.symbol),['UP','DOWN','FLAT']);
 assert.equal('rows' in await monitor.breadth('activity'),false);
});

test('official index snapshots preserve published counts, reject unavailable rows and parse IST',async t=>{
 t.mock.method(Date,'now',()=>today);
 const group='BROAD MARKET INDICES';
 const monitor=Monitor.create({cached:cache,fetchJson:async()=>({timestamp:'26-Nov-2026 11:58',data:[
  {index:'NIFTY 50',key:group,last:101,previousClose:100,advances:'29',declines:'20',unchanged:'1'},
  {index:'NIFTY 50',key:'INDICES ELIGIBLE IN DERIVATIVES',advances:'29',declines:'20',unchanged:'1'},
  {index:'NIFTY 500',key:group,advances:'-',declines:'-',unchanged:'0'}
 ]})});
 const packet=await monitor.indexSnapshot();
 assert.equal(new Date(packet.at).toISOString(),'2026-11-26T06:28:00.000Z');
 assert.deepEqual(packet.indices,[{name:'NIFTY 50',up:29,down:20,flat:1,total:50}]);
 assert.equal(packet.quotes.length,1);
 assert.equal(packet.quotes[0].name,'NIFTY 50');
 assert.equal(packet.quotes[0].price,101);
 assert.ok(Math.abs(packet.quotes[0].pct-1)<1e-8);
});

test('current-week rotation uses the latest closed session and preserves completed-week results',async t=>{
 t.mock.method(Date,'now',()=>today);
 const report={body:'INDEX NAME,CLOSING INDEX VALUE\nNifty 50,25000\nNifty Bank,55000'};
 const rotation=Rotation.create({cached:cache,fetchRaw:async url=>{
  assert.doesNotMatch(url,/26112026/);
  return report;
 }},null,null);
 const latest=await rotation.run(new URLSearchParams('mode=public-weekly&period=latest'));
 const completed=await rotation.run(new URLSearchParams('mode=public-weekly&period=completed'));
 assert.equal(latest.asOf,'2026-11-25');
 assert.equal(latest.completedThrough,'2026-11-20');
 assert.equal(latest.provisional,true);
 assert.equal(completed.asOf,'2026-11-20');
 assert.equal(completed.provisional,false);
 assert.equal(latest.rows.find(row=>row.name==='Nifty Bank').latest.date,latest.asOf);
});

test('activity scanner covers valid NSE EQ stocks and reports missing baselines',async t=>{
 t.mock.method(Date,'now',()=>today);
 const header='SYMBOL,SERIES,PREV_CLOSE,CLOSE_PRICE,TTL_TRD_QNTY,TURNOVER_LACS,DELIV_PER,DELIV_QTY';
 const monitor=Monitor.create({cached:cache,fetchRaw:async url=>{
  const current=url.endsWith('25112026.csv');
  const rows=current?['LIQUID,EQ,100,110,1000,2000,60,600','NEW,EQ,30,31,100,500,50,50','OTHER,BE,10,11,10,60,50,5']:
   ['LIQUID,EQ,100,100,1000,1000,40,400'];
  return {body:[header,...rows].join('\n')};
 }});
 const result=await monitor.flowScan();
 assert.equal(result.reports,20);
 assert.deepEqual(result.rows.map(row=>row.symbol),['LIQUID','NEW']);
 assert.equal(result.rows[0].relativeTurnover,2);
 assert.equal(result.rows[0].deliveryDelta,20);
 assert.equal(result.rows[0].turnoverSessions,20);
 assert.equal(result.rows[1].relativeTurnover,null);
 assert.deepEqual((await monitor.flowStudy(['LIQUID'])).rows,[result.rows[0]]);
});

test('latest sector rotation accepts a timestamped same-session NSE index snapshot',async t=>{
 t.mock.method(Date,'now',()=>today);
 const report={body:'INDEX NAME,CLOSING INDEX VALUE\nNifty 50,25000\nNifty Bank,55000'};
 const rotation=Rotation.create({cached:cache,fetchRaw:async()=>report},null,null,async()=>({
  at:today-60000,quotes:[{name:'NIFTY 50',price:25100},{name:'NIFTY BANK',price:55600}]
 }));
 const latest=await rotation.run(new URLSearchParams('mode=public-weekly&period=latest'));
 assert.equal(latest.asOf,'2026-11-26');
 assert.equal(latest.snapshotAt,today-60000);
 assert.equal(latest.rows.find(row=>row.name==='Nifty Bank').latest.date,latest.asOf);
 const completed=await rotation.run(new URLSearchParams('mode=public-weekly&period=completed'));
 assert.equal(completed.asOf,'2026-11-20');
 assert.equal(completed.snapshotAt,null);
});

test('intraday movers and active futures carry published timestamps and exclude invalid observations',async t=>{
 t.mock.method(Date,'now',()=>today);
 const monitor=Monitor.create({cached:cache,fetchJson:async url=>{
  const timestamp='26-Nov-2026 11:58:30';
  if(url.includes('stock_fut'))return {timestamp,data:[
   {instrumentType:'FUTSTK',underlying:'INFY',contract:'INFY DEC',expiryDate:'29-Dec-2026',lastPrice:1000,openInterest:650,change:-10},
   {instrumentType:'FUTSTK',underlying:'TCS',expiryDate:'29-Dec-2026',lastPrice:1200,openInterest:null}
  ]};
  const change=url.endsWith('gainers')?1:-1;
  return {allSec:{timestamp,data:[
   {symbol:'INFY',series:'EQ',ltp:999,perChange:change,turnover:'17.20 Cr'},
   {symbol:'TCS',series:'EQ',ltp:1200,perChange:-change,turnover:'20 L'}
  ]}};
 }});
 const futures=await monitor.activeFutures();
 assert.equal(futures.at,today-90000);
 assert.equal(futures.rows.length,1);
 assert.deepEqual([futures.rows[0].symbol,futures.rows[0].oi,futures.rows[0].expiry],['INFY',650,'2026-12-29']);
 const moves=await monitor.intradayMovers();
 assert.equal(moves.gainers.at,futures.at);
 assert.deepEqual(moves.gainers.rows,[{symbol:'INFY',price:999,change:1,turnover:'17.20 Cr'}]);
 assert.equal(moves.decliners.rows[0].change,-1);
});
