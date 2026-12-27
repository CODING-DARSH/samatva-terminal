import fs from 'node:fs';
import assert from 'node:assert/strict';
import {readOI,readIndex,combine,factors} from './worker-src/lib/market-alignment.mjs';
import {outcome} from './research-shadow.mjs';
import {assess} from './worker-src/conviction/emerging.mjs';
import {pathToFileURL} from 'node:url';
const path='./.alignment-'+process.pid+'.mjs';
fs.writeFileSync(path,fs.readFileSync('research-pf.mjs','utf8')+'\nexport {archive};',{flag:'wx'});
let archive,stats;
try{({archive,stats}=await import(pathToFileURL(path)))}finally{fs.unlinkSync(path)}
const {load,benchmark,signals,verify}=await archive(),engine=await benchmark(),{days,actions}=load('2026-12-11');
verify(days,actions);
const dates=new Map(),missing=[];
for(const folder of ['.wrangler/nse_cache/','.wrangler/quarter/','.wrangler/replay/']){
 for(const f of fs.readdirSync(folder).filter(f=>/^idx_.*csv$/.test(f))){
 const text=fs.readFileSync(folder+f,'utf8');
 const date=text.match(/Nifty 50,(\d\d-\d\d-\d{4}),/i)?.[1]?.split('-').reverse().join('-');
 if(!date)continue;
 try{
 const long=readOI(fs.readFileSync('.wrangler/participant/'+date+'.csv','utf8'),date);
 dates.set(date,{date,long,...readIndex(text,date)});
 }catch{}
 }
}
const anchor=days.findIndex(x=>x.date==='2026-09-22'),groups={},pending=[];
let previous=new Map();
for(let i=48;i<days.length;i++){
 const {list,current}=signals(days,i,engine,previous);
 previous=current;
 if(i<49)continue;
 const m=combine(dates.get(days[i-5].date),dates.get(days[i].date));
 if(!m){missing.push(days[i].date);continue}
 for(const s of list){
 const {symbol,date,group,side,h}=s;
 const book=group.startsWith('Cash')?group:'Emerging';
 const r=assess(days.slice(i-20,i+1).map(d=>d.data[symbol]));
 const f=factors(m,r,side);
 assert(f);
 if(i===days.length-1&&f.aligned)pending.push({symbol,book,date,h,group,side});
 if(!days[i+h])continue;
 const period=date<'2026-06-01'?'Mar-May':date<'2026-09-01'?'Jun-Aug':date<'2026-11-01'?'Sep-Oct':'Nov-Dec';
 const bars=days.slice(i+1,i+h+1).map(d=>d.data[symbol]);
 const result=outcome(s,bars,'base');
 (groups[book]??=[]).push({date,period,h,phase:((i-anchor)%h+h)%h,...result,...f,lag:!f.relative,reset:!f.trend&&f.relative,retreat:!f.trend&&!f.relative,dip:r.week*side<0&&r.month*side>0,contrary:f.breadth<=1&&!f.relative});
 }
}
const rows=[];
for(const [book,all] of Object.entries(groups)){
 for(const period of ['Mar-May','Jun-Aug','Sep-Oct','Nov-Dec','all']){
 const a=all.filter(x=>period==='all'||x.period===period);
 for(const rule of ['base','lag','reset','retreat','dip','contrary']){
 const b=a.filter(x=>rule==='base'||(rule==='market'?x.breadth>=2:x[rule]));
 for(const phase of ['pooled',...Array.from({length:all[0].h},(_,i)=>i)]){
 const cut=b.filter(x=>phase==='pooled'||x.phase===phase);
 const t=stats(cut);
 if(phase==='pooled'&&all[0].h>1)t.dd=null;
 rows.push({book,period,rule,phase,...t});
 if(phase==='pooled'&&(period==='all'||book==='Emerging')&&['reset','retreat','dip','contrary'].includes(rule))console.log(book,period,rule,t.n,t.dates,t.pf,t.stress,t.average);
 }
 }
 }
}
const out=process.argv[2]+'/';
console.log('paired',dates.size,'missing',missing.length,missing.slice(0,10),'latest',pending.length,dates.get(days.at(-1).date));
fs.writeFileSync(out+'Alignment-alternatives.csv',[Object.keys(rows[0]).join(','),...rows.map(r=>Object.values(r).join(','))].join('\n')+'\n');
const frozen=out+'Alignment-paper-2026-12-11.json';
if(!fs.existsSync(frozen)&&dates.has(days.at(-1).date)&&dates.has(days.at(-6).date))fs.writeFileSync(frozen,JSON.stringify({createdAt:new Date().toISOString(),market:combine(dates.get(days.at(-6).date),dates.get(days.at(-1).date)),pending},null,2),{flag:'wx'});