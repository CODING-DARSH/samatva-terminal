import {test} from 'node:test';
import assert from 'node:assert/strict';
import {goldBreakouts,goldStudy} from './hosted-assets/gold-breakout.js';

function series(){
 const bars=Array.from({length:20},(_,i)=>({o:100+i*.1,c:100.5+i*.1,h:101+i*.1,l:99+i*.1,v:100,t:Date.UTC(2026,5,1+i)}));
 bars[11].h=104;
 bars.push({o:102,c:105.8,h:106,l:101.5,v:160,t:Date.UTC(2026,5,21)});
 return bars;
}
test('gold requires a closed strong 20-bar break, volume and an established ceiling',()=>{
 const bars=series();
 const hit=goldBreakouts(bars).at(-1);
 assert.equal(hit.resistance,104);assert.equal(hit.rvol,1.6);
 for(const patch of [{c:103,h:103.1},{v:149},{c:104.1,h:104.2},{o:105.5},{h:110},{partial:true},{live:true},{stale:true},{partialVolume:true},{partialRange:true},{awaitingConfirmation:true},{candle:{finalized:false}}]){
  const sample=series();Object.assign(sample[20],patch);
  assert.equal(goldBreakouts(sample).at(-1),null,JSON.stringify(patch));
 }
 assert.equal(goldBreakouts(bars.slice(1)).at(-1),null);
 const yesterday=series();yesterday[19].h=105;
 assert.equal(goldBreakouts(yesterday).at(-1),null);
 const missing=series();missing[13].v=null;
 assert.equal(goldBreakouts(missing).at(-1),null);
 const duplicate=series();duplicate[4].t=duplicate[3].t;
 assert.equal(goldBreakouts(duplicate).at(-1),null);
});
test('gold does not repaint and does not repeat on consecutive highs',()=>{
 const bars=series(),before=goldBreakouts(bars);
 bars.push({o:105,c:109,h:110,l:105,v:900,t:bars.at(-1).t+86400000});
 assert.deepEqual(goldBreakouts(bars).slice(0,-1),before);
 assert.equal(goldBreakouts(bars).at(-1),null);
});
test('intraday volume needs at least five earlier comparable time slots',()=>{
 const bars=series();assert.ok(goldBreakouts(bars,true).at(-1));
 bars.forEach((b,i)=>b.t=Date.UTC(2026,5,11,4,i*5));
 assert.equal(goldBreakouts(bars,true).at(-1),null);
});
test('no minimum stock history gate, failure appears only after a completed close',()=>{
 const bars=series(),result=goldStudy(bars);
 assert.equal(result.marks.at(-1).history.n,0);
 bars.push({o:105,h:106,l:101,c:102,v:130,t:bars.at(-1).t+86400000,partial:true});
 assert.equal(goldStudy(bars).failures.at(-1),null);
 bars.at(-1).partial=false;
 assert.equal(goldStudy(bars).failures.at(-1),104);
 assert.deepEqual(goldStudy(bars).marks[20],result.marks[20]);
 const spike=series();
 Object.assign(spike.at(-1),{h:115,c:114});
 assert.ok(goldStudy(spike).notes.at(-1).reasons.includes('extended move'));
 assert.equal(goldBreakouts(spike).at(-1),null);
});
