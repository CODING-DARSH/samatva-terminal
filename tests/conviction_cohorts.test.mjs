import test from 'node:test';
import assert from 'node:assert/strict';
import { compareBands } from '../worker-src/conviction/score-cohorts.mjs';
import forward from '../worker-src/conviction/forward-evidence.cjs';

test('same-date cohorts separate score columns, liquidity and missing prices', () => {
  const scores = { A:[-10,60,12], B:[0,0,10], C:[30,30,10], D:[60,-10,15], E:[90,90,9] };
  const entry = new Map(Object.keys(scores).map(sym=>[sym,{reportedOpen:100}]));
  const exit = new Map([['A',{close:80}],['B',{close:100}],['D',{close:125}]]);
  const short = compareBands(scores,7,entry,exit);
  assert.deepEqual(short.map(r=>r.eligible),[1,1,1,1]);
  assert.equal(short[2].mean,null);
  assert.equal(short[3].mean,25);
  assert.equal(compareBands(scores,42,entry,exit)[0].mean,25);
});

test('execution stress uses archived rupee turnover and counts missing sized observations', () => {
  const dates=['2026-01-01','2026-01-02','2026-01-05'];
  const bars=dates.map(d=>({d,o:100,h:102,l:99,c:101,factor:1}));
  const history=dates.slice(0,2).map((date,i)=>({session_date:date,published_at:date+'T11:00:00Z',scores:i?[61,10]:[61,10,10]}));
  const [day] = forward.evaluatePublishedSignals(history,bars,bars);
  assert.equal(day.scenarios[0].count,2);
  assert.equal(day.scenarios[1].count,1);
  assert.ok(Math.abs(day.scenarios[2].mean-0.3)<1e-9);
  assert.equal(day.scenarios[2].drawdown,0);
});

import { windowFactors, independentPeriods, pairedStats, latestCohorts } from '../worker-src/conviction/score-cohorts.mjs';
import { DatabaseSync } from 'node:sqlite';

test('ex-date boundaries, compounded equity actions and ambiguous records', () => {
  const event=(symbol,exDate,subject)=>({symbol,exDate,subject});
  const bonus=event('A','04-Dec-2026','Bonus 1:1');
  const factors=windowFactors([event('A','01-Dec-2026','Bonus 2:1'),bonus,bonus,
    event('A','07-Dec-2026','Face Value Split (Sub-Division) - From Rs 5/- Per Share To Re 1/- Per Share'),
    event('B','03-Dec-2026','Scheme Of Arrangement - Bonus Ncrps 46:1'),
    event('C','03-Dec-2026','Bonus ratio pending')],'2026-12-01','2026-12-07');
  assert.equal(factors.get('A'),10);
  assert.equal(factors.get('B'),null);
  assert.equal(factors.get('C'),null);
  const g=compareBands({A:[72,70,20],B:[72,65,20]},7,new Map(['A','B'].map(s=>[s,{reportedOpen:100}])),new Map(['A','B'].map(s=>[s,{close:10}])),factors)[3];
  assert.equal(g.mean,0);
  assert.equal(g.n,1);
  assert.equal(g.unresolved,1);
});

test('non-overlapping samples, matched complete bands, ties and even-sample median',()=>{
  const windows=[{start:'01',end:'07'},{start:'07',end:'13'},{start:'08',end:'14'}];
  assert.deepEqual(independentPeriods(windows),[windows[0],windows[2]]);
  const sample=(a,b,idx,n=1)=>({bands:[{},{},{n,eligible:1,mean:b},{n:1,eligible:1,mean:a}],indices:{'NIFTY 500':idx}});
  const rows=[sample(3,3,2.5),sample(6,2,3),sample(4,0,null,0)];
  assert.deepEqual(pairedStats(rows,false),{n:2,wins:1,median:2});
  assert.deepEqual(pairedStats(rows,true),{n:2,wins:1,median:1.25});
});

test('end-to-end maturity, official response wrappers and durable results',async()=>{
  const sqlite=new DatabaseSync(':memory:');
  const db={prepare(sql){let args=[];return {bind(...a){args=a;return this},first(col){const r=sqlite.prepare(sql).get(...args);return col?r?.[col]:r},all(){return {results:sqlite.prepare(sql).all(...args)}},run(){sqlite.prepare(sql).run(...args)}}}};
  sqlite.exec('CREATE TABLE conviction_score_cohorts(model_key,session_date,published_at,signals)');
  const dates=['01','02','03','04','07','08','09','10','11'].map(d=>'2026-12-'+d);
  for(const date of dates.slice(0,2))db.prepare('INSERT INTO conviction_score_cohorts VALUES(?,?,?,?)').bind('m',date,date+'T12:00:00Z',JSON.stringify({S1:[65,65,12],S2:[40,40,15]})).run();
  const bhav='SYMBOL,SERIES,OPEN_PRICE,CLOSE_PRICE,TURNOVER_LACS\n'+Array.from({length:60},(_,i)=>'S'+i+',EQ,100,101,2000').join('\n');
  const indices='INDEX NAME,OPEN INDEX VALUE,CLOSING INDEX VALUE\nNIFTY 50,100,102\nNIFTY 500,100,103';
  let calls=0;
  const P={cached:(k,fn)=>fn(),fetchRaw:async url=>{calls++;return {body:url.includes('bhav')?bhav:indices}},fetchJson:async()=>[]};
  const out=await latestCohorts(db,P,'m',dates,'');
  assert.equal(out[0].history.lower.n,2);
  assert.equal(out[1].history.lower.n,1);
  assert.equal(out[2].status,'Awaiting a mature archived scan');
  const before=calls;
  assert.deepEqual(await latestCohorts(db,P,'m',dates,''),out);
  assert.equal(calls,before);
  sqlite.close();
});
