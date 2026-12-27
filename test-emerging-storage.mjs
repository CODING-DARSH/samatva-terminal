import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {schema,withEmergingTables} from './worker-src/lib/emerging-storage.mjs';
test('Emerging uses no schema writes on a ready database and initializes an empty one only once',()=>{
 return (async()=>{
  const sql=new DatabaseSync(':memory:');
  let setups=0;
  const db={prepare(q){setups++;return sql.prepare(q)}};
  try{
   const load=()=>withEmergingTables(db,()=>sql.prepare('SELECT COUNT(*) n FROM emerging_reviews').get().n);
   assert.equal(await load(),0);assert.equal(setups,2);
   for(let i=0;i<20;i++)assert.equal(await load(),0);
   assert.equal(setups,2);
   assert.equal(sql.prepare('SELECT COUNT(*) n FROM emerging_daily').get().n,0);
  }finally{sql.close()}
 })();
});
test('setup failure can recover and unrelated errors never trigger table creation',async()=>{
 let statements=0,reads=0;
 const db={prepare(sql){assert.ok(schema.includes(sql));return {run(){if(++statements===1)throw Error('offline')}}}};
 const task=()=>withEmergingTables(db,()=>{if(++reads<3)throw Error('D1_ERROR: no such table: main.emerging_daily: SQLITE_ERROR');return 'ok'});
 await assert.rejects(task(),/offline/);assert.equal(await task(),'ok');
 await assert.rejects(withEmergingTables(db,()=>{throw Error('database unavailable')}),/unavailable/);
 await assert.rejects(withEmergingTables(db,()=>{throw Error('no such table: another_table')}),/another_table/);
 assert.equal(statements,3);
});