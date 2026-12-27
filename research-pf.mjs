import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {outcome,profit,drawdown} from './research-shadow.mjs';

const sum=a=>a.reduce((s,x)=>s+x,0),mean=a=>sum(a)/a.length,round=x=>Number(x.toFixed(3));
const hash=x=>createHash('sha256').update(x).digest('hex');
const read=f=>fs.readFileSync(f,'utf8');
// Preserve the original file byte for byte because existing forward records depend on its hash.
async function archive(){
 const source=read('research-shadow.mjs');
 assert.equal(hash(source),'09e650b217d2503cefce5aef0d6261f5a44a2960f801896d6fe746327a84f20f');
 const path='./.pf-history-'+process.pid+'.mjs';
 const module=source.replace('[cache,dir]',"[cache,dir,'.wrangler/quarter/']")
 .replace("...json(dir+'early.json')","...json('.wrangler/quarter/actions.json'),...json(dir+'early.json')")
 .replace("'2026-03-27'","'2026-01-01'")+'\nexport {load,signals,verify,benchmark};';
 fs.writeFileSync(path,module,{flag:'wx'});
 try{return await import(pathToFileURL(path))}finally{fs.unlinkSync(path)}
}
const books=['Emerging','Cash bullish','Cash bearish','Cash swing bullish'];
export function filters(s){
 const rules=['all'],aligned=(s.regime==='above')===(s.side===1);
 if(aligned)rules.push('trend');
 if(s.liquid)rules.push('liquid');
 if(s.atr/s.close<=.03)rules.push('lowerRange');
 if(s.delivery>=45&&s.relative*s.side>0)rules.push('deliveryLead');
 if(aligned&&s.breadth*s.side>0&&s.liquid)rules.push('broadTrend');
 if(s.group==='Breakout')rules.push('breakouts');
 if(s.group==='Quiet pullback')rules.push('pullbacks');
 return rules;
}
export function stats(rows){
 const filled=rows.filter(r=>r.status==='filled'),net=filled.map(r=>r.gross-.5);
 const daily=new Map();
 for(const r of filled){
  if(!daily.has(r.date))daily.set(r.date,[]);
  daily.get(r.date).push(r.gross-.5);
 }
 const buckets=[...daily.values()].map(mean);
 const worstCase=rows.map(r=>r.status==='filled'?r.gross-1:-5);
 const top=[...daily.keys()].sort((a,b)=>sum(daily.get(b))-sum(daily.get(a)))[0];
 return {n:net.length,dates:daily.size,missing:rows.length-net.length,
  pf:profit(net),stress:profit(net.map(n=>n-.5)),dropDay:profit(filled.filter(x=>x.date!==top).map(x=>x.gross-.5)),
  adverse:profit(worstCase),win:net.length?round(100*net.filter(n=>n>0).length/net.length):null,
  average:net.length?round(mean(net)):null,basket:buckets.length?round(mean(buckets)):null,
  dd:buckets.length?drawdown(buckets):null};
}
export function qualify(rows,h){
 const a=stats(rows);
 if(a.n<50||a.dates<20||a.missing>rows.length*.1||a.basket<=0)return null;
 const phases=Array.from({length:h},(_,i)=>stats(rows.filter(r=>r.phase===i)));
 if(phases.some(p=>p.dates<3||p.dd< -12)||phases.filter(p=>p.pf>1).length<=h/2)return null;
 const floor=Math.min(a.stress,a.dropDay,a.adverse);
 return floor>1?floor:null;
}
export function choose(records,cutoff,h){
 const rules=new Map();
 for(const r of records){
  if(!r.exit||r.exit>=cutoff)continue;
  for(const key of r.rules){
   if(!rules.has(key))rules.set(key,[]);
   rules.get(key).push(r);
  }
 }
 let best={rule:'PASS',floor:null};
 for(const [rule,rows] of rules){
  const floor=qualify(rows,h);
  if(floor>best.floor)best={rule,floor};
 }
 return best;
}
function csv(rows){
 return [Object.keys(rows[0]).join(','),...rows.map(r=>Object.values(r).join(','))].join('\n')+'\n';
}
async function run(){
 const out=process.argv[2]+'/';
 assert(process.argv[2]);
 const {load,signals,verify,benchmark}=await archive();
 const {days,actions}=load('2026-12-11'),engine=await benchmark();
 assert.equal(days[0].date,'2026-01-01');
 verify(days,actions);
 const anchor=days.findIndex(d=>d.date==='2026-09-22');
 const records=Object.fromEntries(books.map(x=>[x,[]]));
 let prior=new Map();
 for(let i=48;i<days.length;i++){
  const {list,current}=signals(days,i,engine,prior);
  prior=current;
  if(i<49)continue;
  const d=days[i],breadth=sum(Object.values(d.data).filter(b=>!b.invalid&&!b.break).map(b=>Math.sign(b[0]-b[8])));
  for(const s of list){
   const book=s.group.startsWith('Cash')?s.group:'Emerging',h=s.h;
   const liquid=days.slice(i-19,i+1).filter(x=>x.data[s.symbol][4]>=1000).length>=10;
   const keys=filters({...s,breadth,liquid});
   const exit=days[i+h]?.date;
   const bars=days.slice(i+1,i+h+1).map(x=>x.data[s.symbol]);
   for(const execution of ['base','stop']){
    const rules=keys.map(k=>k+'-'+execution);
    records[book].push({date:d.date,symbol:s.symbol,exit,phase:((i-anchor)%h+h)%h,rules,
     ...(exit?outcome(s,bars,execution):{status:'pending'})});
   }
  }
 }
 const decisions=[],scores=[],paper=[];
 for(const book of books){
  const r=records[book],h=book==='Emerging'||book.includes('swing')?5:1;
  const picks=[],base=[];
  for(let m=6;m<=12;m++){
   const month='2026-'+String(m).padStart(2,'0'),choice=choose(r,month+'-01',h);
   const pool=r.filter(x=>x.date.startsWith(month));
   const baseline=pool.filter(x=>x.exit&&x.rules.includes('all-base'));
   const selected=pool.filter(x=>x.exit&&x.rules.includes(choice.rule));
   base.push(...baseline);picks.push(...selected);
   decisions.push({book,month,...choice,eligible:baseline.length,...stats(selected)});
   if(m===12)paper.push({book,...choice,signals:pool.filter(x=>x.date===days.at(-1).date&&x.rules.includes(choice.rule)).map(x=>x.symbol)});
  }
  for(const [strategy,subset] of [['benchmark',base],['adaptive',picks]]){
   for(let phase=0;phase<h;phase++)scores.push({book,strategy,phase,...stats(subset.filter(r=>r.phase===phase))});
   const {dd,...summary}=stats(subset);
   console.log(book,strategy,JSON.stringify(summary));
   scores.push({book,strategy,phase:'pooled',...stats(subset),dd:h===1?dd:null});
  }
 }
 console.log(days.length,days[49].date,paper);
 fs.writeFileSync(out+'PF-monthly.csv',csv(decisions));
 fs.writeFileSync(out+'PF-audit.csv',csv(scores));
 const file=out+'PF-paper-2026-12-11.json',data={asOf:days.at(-1).date,protocol:hash(read('research-pf.mjs')),paper};
 if(fs.existsSync(file))assert.deepEqual(JSON.parse(read(file)).data,data);
 else fs.writeFileSync(file,JSON.stringify({createdAt:new Date().toISOString(),data},null,2),{flag:'wx'});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await run();
