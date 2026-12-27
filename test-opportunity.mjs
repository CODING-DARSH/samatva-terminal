import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepare,evaluate,settle} from './hosted-assets/opportunity-core.js';
import {paperWindow} from './worker-src/lib/opportunity-outcome.mjs';
const symbol='FIXTURE',date='2026-12-11',now=Date.parse('2026-12-14T05:30Z');
const entry={symbol,series:'EQ',exchange:'NSE',close:104,state:'Research queue',setup:'Breakout',ceiling:100,risks:[],median:1200,value:1300,day:3,week:4,month:12,volume:2,location:90,range:2,trades:1000};
const row={symbol,shortScore:42,swingScore:65,accumulationStreak:2,close:104};
const context={date,start:'2026-12-04',small:1,flow:1,vix:1};
const scan={date,expectedDate:date,rows:[row]};
const pit={rows:[{symbol,stamp:now-2000,role:'Promoter',buy:120}]};
const filing={symbol,stamp:now-1000,category:'Contract',flags:[],url:'https://nsearchives.nseindia.in/corporate/sample.pdf',published:'14-Dec-2026 10:59',note:'Work order'};
const board={items:[filing],latest:now-1000,retrieved:now};
const calendar={upcoming:[],count:0,available:true,asOf:'2026-12-14'};
const data={date,now,context,scan,pit,board,calendar};
const profile={symbol,quarters:['Jun 2025','Sep 2025','Jun 2026','Sep 2026'].map((period,i)=>({period,sales:[100,100,105,125][i],profit:[8,8,9,12][i]}))};

const check=(x={},r={})=>evaluate({...entry,...r},prepare({...data,...x}),{profile});
test('provisional until earnings and all five gates agree',()=>{
 assert.equal(evaluate(entry,prepare(data)).state,'Pending');
 assert.equal(check().state,'Review');
 assert.equal(check().facts.length,5);
 assert.equal(evaluate(entry,prepare(data),{profile:{...profile,symbol:'OTHER'}}).state,'Wait');
 assert.equal(check({calendar:null}).state,'Wait');
 assert.equal(check({pit:{rows:[{...pit.rows[0],symbol:'OTHER'}]}}).state,'Wait');
});
test('archived, stale, future and mismatched evidence cannot qualify',()=>{
 for(const x of [{board:{...board,archive:true}},{board:{...board,items:[{...filing,stamp:now+1}]}},{pit:null},{context:null},{context:{...context,small:8}},{scan:{...scan,expectedDate:'2026-12-14'}},{now:now+9*86400000}])assert.notEqual(check(x).state,'Review');
});
test('conflicting evidence, risk, event flags and ambiguous awards',()=>{
 for(const change of [{close:103},{distributionStreak:2},{swingScore:-48},{upcomingEvent:{daysUntil:1,hazardLevel:'HIGH'}}])assert.equal(check({scan:{...scan,rows:[{...row,...change}]}}).state,'Risk');
 assert.equal(check({board:{...board,items:[{...filing,flags:['Bid status']}]}}).state,'Wait');
 assert.equal(check({pit:{rows:[{...pit.rows[0],sell:10}]}}).state,'Risk');
 assert.equal(check({}, {ceiling:90}).state,'Risk');
});
test('no insider match can be replaced by consecutive increased institutional holdings only',()=>{
 const info=prepare({...data,pit:{rows:[{symbol:'OTHER',stamp:now}]}});
 const ownership=period=>evaluate(entry,info,{profile:{...profile,shareholding:[{period,fii:5,dii:6},{period:'Sep 2026',fii:8,dii:7}]}});
 assert.equal(ownership('Jun 2026').state,'Review');assert.equal(ownership('Mar 2026').state,'Wait');
});
test('forward outcomes use next open and reject gaps, action breaks and missing data',()=>{
 const rec={level:98},bar={o:100,c:97,l:95,h:106,factor:1};
 assert.equal(settle(rec,[bar]).state,'Exit next open');
 assert.equal(settle(rec,[bar,{...bar,o:96}]).net.toFixed(1),'-4.5');
 assert.equal(settle(rec,[{...bar,o:96}]).state,'Skipped gap');
 assert.equal(settle(rec,[{...bar,factor:2}]).state,'Unresolved');
 assert.equal(settle(rec,[null,bar]).state,'Unresolved');
 assert.equal(settle(rec,Array(5).fill({...bar,c:103})).net.toFixed(1),'2.5');
});
test('after-open capture can only enter the following session',async()=>{
 const db={prepare(){return {bind(){return {all:async()=>({results:[]})}}}}};
 const u=new URL('https://example.org/?symbol=FIXTURE&at='+now);
 const r=await paperWindow({SAMATVA_DB:db},u,Date.parse('2026-12-16T05:30Z'));
 const d=await r.json();assert.deepEqual(d.dates,['2026-12-15']);assert.deepEqual(d.days,[null]);
});