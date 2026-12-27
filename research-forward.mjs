import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {parseDay} from './worker-src/conviction/emerging.mjs';
import sectors from './worker-src/lib/sector-intelligence.cjs';
import {outcome} from './research-shadow.mjs';

const hash=s=>createHash('sha256').update(s).digest('hex');
const read=f=>fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'');
export function nextDates(asOf,n){
 const dates=[];
 for(let t=Date.parse(asOf)+86400000;dates.length<n;t+=86400000){
  const date=new Date(t).toISOString().slice(0,10);
  if(sectors.isSession(date))dates.push(date);
 }
 return dates;
}
export function settle(snapshot,packets,events){
 const dates=nextDates(snapshot.asOf,packets.length);
 assert(Date.parse(snapshot.createdAt)<Date.parse(dates[0]+'T09:15:00+05:30'),'Snapshot created after opening');
 assert.deepEqual(packets.map(p=>p.date),dates);
 const rows=[];
 for(const s of snapshot.signals){
  if(s.h!==dates.length)continue;
  let previous=s.close;
  const bars=packets.map(({date,data})=>{
   const b=data[s.symbol]?.slice();
   if(!b)return;
   b.invalid=b[6]!=='EQ'||!(b[7]>=b[2]&&b[7]<=b[1]&&b[8]>0);
   b.break=events.has(date+':'+s.symbol)||Math.abs(100*(b[8]/previous-1))>0.5;
   previous=b[0];
   return b;
  });
  for(const variant of s.variants){
   const result=outcome(s,bars,variant);
   rows.push({symbol:s.symbol,group:s.group,variant,...result,net:result.status==='filled'?result.gross-.5:null});
  }
 }
 return rows;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [file,folder,h]=process.argv.slice(2),snapshot=JSON.parse(read(file));
 assert.equal(snapshot.protocol,hash(read('research-shadow.mjs')));
 assert(['1','5'].includes(h));
 const dates=nextDates(snapshot.asOf,+h),last=dates.at(-1);
 if(Date.now()<Date.parse(last+'T15:30:00+05:30'))console.log('Pending through',last);
 else{
  const actionText=read(folder+'/actions-'+last+'.json'),actions=JSON.parse(actionText);
  assert(Array.isArray(actions));
  const events=new Set(actions.map(a=>{
   assert(a.symbol&&a.exDate);
   return new Date(Date.parse(a.exDate+' 00:00 GMT')).toISOString().slice(0,10)+':'+a.symbol;
  }));
  const packets=dates.map(date=>{
   const txt=read(folder+'/'+date.split('-').reverse().join('')+'.csv'),data=parseDay(txt,date,'NSE');
   for(const l of txt.split('\n')){
    const r=l.split(','),b=data[r[0]?.trim()];
    if(b?.length===7&&b[6]===r[1]?.trim())b.push(+r[4],+r[3]);
   }
   return {date,data,sha256:hash(txt)};
  });
  const rows=settle(snapshot,packets,events);
  fs.writeFileSync(file+'.'+h+'d.json',JSON.stringify({dates,snapshot:hash(read(file)),actions:hash(actionText),prices:packets.map(p=>p.sha256),rows},null,2),{flag:'wx'});
 }
}
