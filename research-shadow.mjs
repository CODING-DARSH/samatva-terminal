import fs from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {assess,parseDay} from './worker-src/conviction/emerging.mjs';
import {reviewStock} from './worker-src/conviction/conviction-analyst.mjs';
import {windowFactors} from './worker-src/conviction/score-cohorts.mjs';
import sectors from './worker-src/lib/sector-intelligence.cjs';
const dir='.wrangler/replay/', cache='.wrangler/nse_cache/';
const read=f=>fs.readFileSync(f,'utf8'),json=f=>JSON.parse(read(f));
const sum=x=>x.reduce((a,b)=>a+b,0), avg=x=>sum(x)/x.length, pct=(a,b)=>100*(a/b-1);
const iso=t=>new Date(t).toISOString().slice(0,10), day=86400000;
const hash=s=>createHash('sha256').update(s).digest('hex');
async function benchmark(){
 const source=read('dist/worker.js');
 assert.equal(hash(source),'9ae5d94e276693c59e152b28ea3ca18c9e07db251f6a509b591bf62c0398bc97','Worker changed. Review benchmark before running.');
 const file=dir+'fixture-'+process.pid+'.mjs';
 fs.writeFileSync(file,source+'\nexport const engine=Vr();',{flag:'wx'});
 try{return (await import(pathToFileURL(file))).engine}finally{fs.unlinkSync(file)}
}
function load(end){
 const prices=new Map(),indices=new Map(),actions=[...json(dir+'early.json'),...json(dir+'em-actions.json')];
 const events=new Set(actions.map(a=>iso(Date.parse(a.exDate+' 00:00 GMT'))+':'+a.symbol));
 let duplicates=0;
 for(const folder of [cache,dir])for(const file of fs.readdirSync(folder)){
  if(!/^(idx_|bhav_|\d{8}\.csv)/.test(file)||!file.endsWith('.csv'))continue;
  const text=read(folder+file);
  if(text.length<1000)continue;
  if(file.startsWith('idx_')){
   const lines=text.split('\n'),r=lines.find(l=>/^Nifty 50,/i.test(l))?.split(',');
   if(!r)continue;
   const date=r[1].trim().split('-').reverse().join('-');
   indices.set(date,{open:+r[2],close:+r[5],indiaVix:+lines.find(l=>/^India VIX,/i.test(l))?.split(',')[5]||null});
   continue;
  }
  const t=Date.parse(text.split('\n',2)[1]?.split(',')[2]?.trim()+' 00:00 GMT');
  if(!Number.isFinite(t))continue;
  const date=iso(t);
  if(prices.has(date)){duplicates++;continue}
  const data=parseDay(text,date,'NSE');
  for(const line of text.split('\n')){
   const r=line.split(','),b=data[r[0]?.trim()];
   if(b?.length===7&&b[6]===r[1]?.trim())b.push(+r[4],+r[3],+r[13],+r[14]);
  }
  prices.set(date,data);
 }
 const days=[];
 for(let t=Date.parse('2026-03-27');t<=Date.parse(end);t+=day){
  const date=iso(t);
  if(!sectors.isSession(date))continue;
  const data=prices.get(date),index=indices.get(date);
  assert(data && index?.open>0 && index?.close>0,'Missing session '+date);
  for(const [symbol,b] of Object.entries(data)){
   const prev=days.at(-1)?.data[symbol];
   b.invalid=b[6]!=='EQ'||!(b[7]>=b[2]&&b[7]<=b[1]&&b[8]>0);
   b.break=events.has(date+':'+symbol)||!!(prev&&Math.abs(pct(b[8],prev[0]))>0.5);
  }
  days.push({date,data,index});
 }
 return {days,actions,duplicates};
}
function verify(days,actions){
 const published=json('hosted-assets/emerging-replay.json'),sets={};
 for(const [date,last] of published.dates){
  const i=days.findIndex(d=>d.date===date);
  assert.equal(days[i+5].date,last);
  const factors=windowFactors(actions,days[i+1].date,last);
  for(const symbol of Object.keys(days[i].data)){
   const r=assess(days.slice(i-20,i+1).map(d=>d.data[symbol]));
   if(!r||r.risks.length)continue;
   const g=sets[r.setup]??={a:[],missing:0},future=days.slice(i+1,i+6).map(d=>d.data[symbol]);
   const factor=factors.has(symbol)?factors.get(symbol):1;
   if(!factor||!future[0]?.[7]||future.some(b=>!b)){g.missing++;continue}
   g.a.push(pct(future[4][0]*factor,future[0][7])-0.5);
  }
 }
 for(const {setup,n,missing,win,pf,mean,worst} of published.table){
  const g=sets[setup],a=g.a;
  assert.deepEqual([a.length,g.missing,+winRate(a).toFixed(1),profit(a),round(avg(a)),round(Math.min(...a))],[n,missing,win,pf,mean,worst],setup);
 }
 console.log('Published replay matched',published.dates.length,'cohorts');
}
function cash(symbol,bars){
 const a=bars.slice(-8),b=a.at(-1),prior=a.slice(0,7);
 if(a.some(x=>!(x[9]>=0&&x[10]>=0&&x[10]<=100)))return;
 const base=avg(prior.map(x=>x[10])),qty=avg(prior.map(x=>x[9]));
 const sd=Math.sqrt(sum(prior.map(x=>(x[10]-base)**2))/6);
 const deliveryDelta=b[10]-base,deliveryPct=b[10],relativeTurnover=b[4]/avg(prior.map(x=>x[4])),change=pct(b[0],b[8]);
 function streak(side){
  let n=0;
  for(const x of a.slice().reverse()){
   if(!(x[9]>=1.15*qty||x[10]>=Math.max(45,base+4))||side*(pct(x[0],x[8])+0.75)<0)break;
   n++;
  }
  return n;
 }
 const mass=x=>x[4]*x[10];
 return {symbol,available:true,close:b[0],turnover:b[4],change,relativeTurnover,deliveryPct,deliveryDelta,
 deliveryZScore:sd>1?deliveryDelta/sd:null,accumulationStreak:streak(1),distributionStreak:streak(-1),
 netDeliveryBiasPct:100*sum(a.map(x=>Math.sign(x[0]-x[8])*mass(x)))/(sum(a.map(mass))||1),
 flowRegime:change>=1.5&&relativeTurnover>=1.5&&deliveryPct>=45&&deliveryDelta>=0?'CONVICTION_BREAKOUT':
 change>=-1&&change<=2.5&&relativeTurnover>=1.4&&deliveryPct>=50&&deliveryDelta>=5?'STEALTH_ACCUMULATION':
 change>=2&&relativeTurnover>=1.8&&(deliveryPct<25||deliveryDelta<=-6)?'SPECULATIVE_CHURN':
 change<=-1.5&&relativeTurnover>=1.5&&deliveryPct>=45?'DISTRIBUTION_WARNING':'NEUTRAL'};
}
function signals(days,i,engine,previous){
 const d=days[i],hist=days.slice(i-20,i+1),market=pct(d.index.close,hist[0].index.close);
 const ema=days.slice(0,i+1).reduce((e,x)=>e+(x.index.close-e)*2/51,days[0].index.close);
 const above=d.index.close>ema,regime=above?'above':'below';
 const scanRows=[],list=[],bySymbol=new Map();
 for(const symbol of Object.keys(d.data)){
  const bars=hist.map(x=>x.data[symbol]);
  if(bars.some((b,k)=>!b||b.invalid||(k&&b.break)))continue;
  const b=bars[20],row=cash(symbol,bars),r=assess(bars);
  const atr=avg(bars.slice(7).map((x,k)=>Math.max(x[1],bars[k+6][0])-Math.min(x[2],bars[k+6][0])));
  if(!(atr>0))continue;
  const base={symbol,date:d.date,regime,atr,close:b[0],high:b[1],low:b[2],delivery:b[10],relative:pct(b[0],bars[0][0])-market};
  if(r&&!r.risks.length&&r.setup!=='No setup')list.push({...base,group:r.setup,side:1,h:5});
  if(row&&row.turnover>=1000){scanRows.push(row);bySymbol.set(symbol,{bars,base})}
 }
 const current=new Map();
 for(const row of engine.screenConvictionUniverse({scanRows,macro:{niftyAboveEma50:above}})){
  const {symbol,shortScore,swingScore}=row;
  current.set(symbol,shortScore);
  if(Math.max(Math.abs(shortScore),Math.abs(swingScore))<60)continue;
  const {bars,base}=bySymbol.get(symbol);
  const r=reviewStock(row,bars.map(b=>({[symbol]:[b[7],b[1],b[2],b[0],1]})),market);
  if(!['bullish','bearish'].includes(r.side))continue;
  const side=r.side==='bullish'?1:-1;
  const item={...base,side,shortScore,swingScore,persistent:side*previous.get(symbol)>=25};
  if(r.short)list.push({...item,group:'Cash '+r.side,h:1});
  if(r.swing&&side>0)list.push({...item,group:'Cash swing bullish',h:5});
 }
 return {list,current};
}
export function variants(s){
 const v=['base','trigger','stop','trigger+stop'];
 if((s.regime==='above')===(s.side===1))v.push('market');
 if(s.relative*s.side>=5)v.push('relative');
 if(s.delivery>=45)v.push('delivery');
 if(s.persistent)v.push('persistent');
 return v;
}
export function outcome(s,bars,v){
 const {side,atr,high,low}=s;
 let entry,exit;
 for(const b of bars){
  if(!b||b.invalid||b.break||b[1]===b[2])return {status:'unresolved'};
  if(entry==null){
   entry=b[7];
   if(v.includes('trigger')){
    const trigger=side===1?high:low;
    if(side===1?b[1]<=trigger:b[2]>=trigger)return {status:'unfilled'};
    entry=side===1?Math.max(entry,trigger):Math.min(entry,trigger);
   }
  }
  const stop=entry-side*1.5*atr;
  if(v.includes('stop')&&(side===1?b[2]<=stop:b[1]>=stop)){
   exit=side===1?Math.min(stop,b[7]):Math.max(stop,b[7]);
   break;
  }
  exit=b[0];
 }
 return {status:'filled',gross:side*pct(exit,entry)};
}
const round=x=>+x.toFixed(2),winRate=a=>100*a.filter(x=>x>0).length/a.length;
export function profit(a){
 const losses=-sum(a.filter(x=>x<0));
 return losses?round(sum(a.filter(x=>x>0))/losses):null;
}
export function drawdown(a){
 let equity=1,peak=1,dd=0;
 for(const x of a){equity*=1+x/100;peak=Math.max(peak,equity);dd=Math.min(dd,pct(equity,peak))}
 return round(dd);
}
export function block(date){return date<'2026-09-01'?'early':date<'2026-11-01'?'validation':'late'}
function aggregate(rows){
 const filled=rows.filter(x=>x.status==='filled'),a=filled.map(x=>x.gross-.5),dates=new Map();
 for(const x of filled){
  if(!dates.has(x.date))dates.set(x.date,[]);
  dates.get(x.date).push(x.gross-.5);
 }
 const baskets=[...dates.values()].map(avg);
 return {n:a.length,dates:dates.size,unfilled:rows.filter(x=>x.status==='unfilled').length,unresolved:rows.filter(x=>x.status==='unresolved').length,
 win:a.length?round(winRate(a)):null,pf:profit(a),mean:a.length?round(avg(a)):null,stressPF:profit(a.map(x=>x-.5)),withoutBestPF:profit([...a].sort((x,y)=>y-x).slice(1)),
 basketMean:baskets.length?round(avg(baskets)):null,basketDD:baskets.length?drawdown(baskets):null};
}
async function run(){
 const out=(process.argv[2]||dir)+'/',end='2026-12-11';
 fs.mkdirSync(out,{recursive:true});
 const engine=await benchmark(),{days,actions,duplicates}=load(end);
 console.log(days.length,'sessions',duplicates,'duplicates');
 verify(days,actions);
 const records=new Map(),anchor=days.findIndex(x=>x.date==='2026-09-22');
 let previous=new Map(),latest;
 for(let i=48;i<days.length;i++){
  const {list,current}=signals(days,i,engine,previous);
  previous=current;
  if(i<49)continue;
  latest=list;
  for(const s of list){
   const {date,h,group,symbol,regime}=s,split=block(date),phase=((i-anchor)%h+h)%h;
   if(!days[i+h]||split!==block(days[i+h].date))continue;
   const bars=days.slice(i+1,i+1+h).map(d=>d.data[symbol]);
   for(const variant of variants(s)){
    const result=outcome(s,bars,variant);
    for(const market of ['all',regime]){
     const key=[group,h,split,phase,market,variant].join(',');
     if(!records.has(key))records.set(key,[]);
     records.get(key).push({date,...result});
    }
   }
  }
 }
 const rows=[...records].map(([key,items])=>({...Object.fromEntries(['group','sessions','split','phase','regime','variant'].map((k,i)=>[k,key.split(',')[i]])),...aggregate(items)}));
 fs.writeFileSync(out+'Samatva-results.csv',[Object.keys(rows[0]).join(','),...rows.map(r=>Object.values(r).join(','))].join('\n')+'\n');
 console.table(rows.filter(r=>r.phase==='0'&&r.regime==='all'&&r.variant==='base').map(({group,split,n,dates,pf,mean,stressPF,basketDD})=>({group,split,n,dates,pf,mean,stressPF,basketDD})));
 const snapshot=out+'Samatva-shadow-'+end+'.json',signalsFrozen=latest.map(s=>({...s,variants:variants(s)}));
 if(!fs.existsSync(snapshot))fs.writeFileSync(snapshot,JSON.stringify({asOf:end,createdAt:new Date().toISOString(),protocol:hash(read('research-shadow.mjs')),signals:signalsFrozen},null,2),{flag:'wx'});
 else assert.deepEqual(json(snapshot).signals,JSON.parse(JSON.stringify(signalsFrozen)),'Frozen snapshot differs');
 console.log('Snapshot',latest.length);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await run();
