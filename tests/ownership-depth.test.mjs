import {breakdown} from '../worker-src/lib/ownership-breakdown.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
const first={symbol:'XYZ',client:'Test fund',kind:'Bulk',side:'BUY',date:'2025-01-02',qty:100,value:2}
const rows=[first,{...first,side:'SELL',qty:40,value:1,date:'2025-01-03'},{...first,kind:'PIT'},{...first,kind:'PIT',side:'PLEDGE'},{...first,kind:'SAST',side:'Notice'}]
test('market and regulatory filings are separated',()=>{
 const {summary:s}=breakdown(rows)
 assert.deepEqual([s.buys,s.sells,s.pit,s.pledges,s.notices],[2,1,1,1,1])
 assert.equal(s.repeat.length,1)
 assert.equal(s.repeat[0].buy-s.repeat[0].sell,60)
 assert.equal(s.leaders.length,2)
})
test('filter applies to all records before paging',()=>{
 const b=breakdown([...Array(120).fill(first),...rows],{kind:'Bulk',party:'FUND',side:'BUY'})
 assert.equal(b.summary.buys,242)
 assert.equal(b.rows.length,121)
 assert.equal(b.summary.repeat.length,0)
})
