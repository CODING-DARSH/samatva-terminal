import fs from 'node:fs';
import sectors from './worker-src/lib/sector-intelligence.cjs';
const dir='.wrangler/quarter/';
fs.mkdirSync(dir,{recursive:true});
async function save(name,url,check){
 if(fs.existsSync(dir+name))return;
 try{
 const r=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0',Referer:'https://www.nseindia.com/'},signal:AbortSignal.timeout(14000)});
 const t=await r.text();
 if(r.ok&&check(t))fs.writeFileSync(dir+name,t);
 else console.log(name,r.status,t.slice(0,35));
 }catch(e){console.log(name,e.message)}
}
await save('actions.json','https://www.nseindia.com/api/corporates-corporateActions?index=equities&from_date=01-01-2026&to_date=24-03-2026',t=>JSON.parse(t).length>50);
for(let i=Date.parse('2026-01-01');i<Date.parse('2026-03-27');i+=86400000){
 const date=new Date(i).toISOString().slice(0,10);
 if(!sectors.isSession(date))continue;
 const tag=date.split('-').reverse().join('')+'.csv';
 await Promise.all([save(tag,'https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_'+tag,t=>t.includes('DATE1')&&t.length>100000),save('idx_'+tag,'https://nsearchives.nseindia.com/content/indices/ind_close_all_'+tag,t=>t.includes('Nifty 50,'))]);
 await new Promise(resolve=>setTimeout(resolve,350));
}
console.log(fs.readdirSync(dir).length);