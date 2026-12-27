import fs from 'node:fs';
import {assess,parseDay} from './worker-src/conviction/emerging.mjs';
import {windowFactors} from './worker-src/conviction/score-cohorts.mjs';
import sectors from './worker-src/lib/sector-intelligence.cjs';
const dir=process.argv[2]+'/';
const actions=JSON.parse(fs.readFileSync(dir+'em-actions.json','utf8'));
const packets=[];
for(let time=Date.parse('2026-08-24');time<=Date.parse('2026-12-11');time+=86400000){
 const date=new Date(time).toISOString().slice(0,10);
 if(!sectors.isSession(date))continue;
 const tag=date.split('-').reverse().join('');
 const name=fs.existsSync(dir+tag+'.csv')?dir+tag+'.csv':process.argv[3]+'/sec_bhavdata_full_'+tag+'.csv';
 const txt=fs.readFileSync(name,'utf8');
 const data=parseDay(txt,date,'NSE');
 for(const l of txt.split('\n')){const r=l.split(',');if(data[r[0]]?.[6]===r[1]?.trim() && data[r[0]]?.length===7)data[r[0]].push(Number(r[4]));}
 packets.push({date,data});
}
const scores={};let dates=[];
for(let i=20;i+5<packets.length;i+=5){
 const entry=packets[i+1],end=packets[i+5],factors=windowFactors(actions,entry.date,end.date);
 dates.push([packets[i].date,end.date]);
 for(const symbol of Object.keys(packets[i].data)){
  const bars=packets.slice(i-20,i+1).map(x=>x.data[symbol]);
  const r=assess(bars);
  if(!r || r.risks.length)continue;
  const group=scores[r.setup]??={returns:[],missing:0};
  const open=entry.data[symbol]?.[7],close=end.data[symbol]?.[0],factor=factors.has(symbol)?factors.get(symbol):1;
  if(!open || !close || !factor || packets.slice(i+1,i+6).some(x=>!x.data[symbol])){group.missing++;continue}
  group.returns.push((close*factor/open-1)*100-0.5);
 }
}
const table=Object.entries(scores).map(([setup,{returns,missing}])=>{
 const wins=returns.filter(x=>x>0), net=returns.reduce((a,b)=>a+b,0),gain=wins.reduce((a,b)=>a+b,0);
 return {setup,n:returns.length,missing,win:+(wins.length/returns.length*100).toFixed(1),pf:+(gain/(gain-net)).toFixed(2),mean:+(net/returns.length).toFixed(2),worst:+Math.min(...returns).toFixed(2)}
});
console.log(dates[0],dates.at(-1),dates.length,table);
fs.writeFileSync('hosted-assets/emerging-replay.json',JSON.stringify({dates,table}));
