import fs from 'node:fs';
import sectors from './worker-src/lib/sector-intelligence.cjs';
const dir='.wrangler/participant/';
fs.mkdirSync(dir,{recursive:true});
for(let i=Date.parse('2026-01-01');i<=Date.parse('2026-12-11');i+=86400000){
 const date=new Date(i).toISOString().slice(0,10);
 if(!sectors.isSession(date)||fs.existsSync(dir+date+'.csv'))continue;
 try{
  const res=await fetch('https://nsearchives.nseindia.com/content/nsccl/fao_participant_oi_'+date.split('-').reverse().join('')+'.csv',{signal:AbortSignal.timeout(7000)});
  const text=await res.text();
  if(res.ok&&text.includes('Future Index Long')&&text.includes('FII,'))fs.writeFileSync(dir+date+'.csv',text);
  else console.log(date,res.status);
  if(res.status===429)break;
 }catch(e){console.log(date,e.message)}
 await new Promise(resolve=>setTimeout(resolve,220));
}
console.log(fs.readdirSync(dir).length);