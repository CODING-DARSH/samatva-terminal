import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {structureEvidence} from './hosted-assets/technical-research.js';
import {outcome} from './research-shadow.mjs';
const path='./.rank-'+process.pid+'.mjs';
fs.writeFileSync(path,fs.readFileSync('research-pf.mjs','utf8')+'\nexport {archive};',{flag:'wx'});
let archive,stats;
try{({archive,stats}=await import(pathToFileURL(path)))}finally{fs.unlinkSync(path)}
const {load,benchmark,signals,verify}=await archive(),engine=await benchmark(),{days,actions}=load('2026-12-11');
verify(days,actions);
const out=process.argv[2]+'/',groups=new Map();
function record(name,i,symbol,side,h){
 if(i<49||i+h>=days.length)return;
 const bars=days.slice(i+1,i+1+h).map(x=>x.data[symbol]);
 const result=outcome({side},bars,'base');
 if(!groups.has(name))groups.set(name,{name,h,items:[]});
 groups.get(name).items.push({date:days[i].date,...result});
}
let previous=new Map();
for(let i=48;i<days.length;i++){
 const {list,current}=signals(days,i,engine,previous);
 previous=current;
 for(const s of list)if(!s.group.startsWith('Cash'))record('Emerging '+s.group,i,s.symbol,1,5);
}
const symbols=new Set(days.flatMap(d=>Object.keys(d.data)));
for(const symbol of symbols){
 let rows=[];
 function processRows(start){
  if(rows.length<21)return;
  const {events}=structureEvidence(rows,{symbol,frame:'1d'});
  for(const {type,index} of events){
   if(index<20||!(/^(BOS|CHoCH|Sweep )/.test(type)))continue;
   const side=type.includes('↑')||type.endsWith('L')?1:-1;
   record('Technicals '+type,start+index,symbol,side,side===1?5:1);
  }
 }
 for(let i=0;i<days.length;i++){
  const b=days[i].data[symbol];
  if(!b||b.invalid||b.break){processRows(i-rows.length);rows=[]}
  if(!b||b.invalid)continue;
  const t=Date.parse(days[i].date);
  rows.push({t,o:b[7],h:b[1],l:b[2],c:b[0],v:b[3],candle:{finalized:true,exchange:'NSE',closeAt:t+36000000}});
 }
 processRows(days.length-rows.length);
}
const result=[];
for(const {name,h,items} of groups.values()){
 items.sort((a,b)=>a.date.localeCompare(b.date));
 result.push({name,h,...stats(items)});
}
const [header,...lines]=fs.readFileSync(out+'Alignment-alternatives.csv','utf8').trim().split(/\r?\n/);
for(const l of lines){
 const x=Object.fromEntries(header.split(',').map((k,i)=>[k,l.split(',')[i]]));
 if(x.phase!=='pooled'||x.period!=='all')continue;
 let name=x.rule==='base'?x.book:x.book==='Emerging'&&x.rule==='retreat'?'Emerging deeper pullbacks':x.book==='Cash swing bullish'&&x.rule==='reset'?'Cash swing leaders':null;
 if(name)result.push({name,h:['Cash bullish','Cash bearish'].includes(name)?1:5,...x});
}
const keys=['name','h','n','dates','missing','pf','stress','dropDay','win','average'];
result.sort((a,b)=>b.h-a.h||b.pf-a.pf);
const csv=[keys.join(','),...result.map(r=>keys.map(k=>r[k]).join(','))].join('\n');
console.log(csv);
fs.writeFileSync(out+'Feature-ranking.csv','\uFEFF'+csv+'\n');