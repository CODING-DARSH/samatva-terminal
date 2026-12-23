const sourceUrl='https://pivoq.in/market/fii-dii';
const text=html=>html.replace(/<!--[\s\S]*?-->|<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
const num=str=>/^[+-]?[\d,]+(?:\.\d+)?$/.test(str)?Number(str.replaceAll(',','')):null;
export async function publishedCashFlow(request){
 if(request.method!=='GET')return Response.json({error:'Use GET.'},{status:405,headers:{Allow:'GET'}});
 try{
  const res=await fetch(sourceUrl,{signal:AbortSignal.timeout(6500),cf:{cacheEverything:true,cacheTtlByStatus:{'200-299':1800,'400-599':0}}});
  if(!res.ok)throw Error('Published cash-flow report unavailable.');
  const html=await res.text(),now=Date.now(),india=new Date(now+19800000);
  const lastSessionDate=Date.UTC(india.getUTCFullYear(),india.getUTCMonth(),india.getUTCDate()-(india.getUTCHours()<16?1:0));
  for(const table of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)){
   const rows=[...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
   if(text(rows[0]?.[1]||'').toLowerCase()!=='date fii buy fii sell fii net dii buy dii sell dii net')continue;
   const eligible=[];
   for(const row of rows.slice(1)){
    const cells=[...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>text(m[1]));
    if(cells.length!==7||!/^\d{2} [A-Z][a-z]{2} 20\d{2}$/.test(cells[0]))continue;
    const time=Date.parse(cells[0]+' 00:00 GMT');
    if(!Number.isFinite(time)||time>lastSessionDate)continue;
    const values=cells.slice(1).map(num);
    if(!values.every(Number.isFinite))continue;
    const [fb,fs,fn,db,ds,dn]=values;
    if(Math.min(fb,fs,db,ds)<0||Math.abs(fb-fs-fn)>.05||Math.abs(db-ds-dn)>.05)continue;
    eligible.push({time,asOf:cells[0],fii:{buyValue:fb,sellValue:fs,netValue:fn},dii:{buyValue:db,sellValue:ds,netValue:dn},combinedNet:fn+dn});
   }
   const row=eligible.sort((a,b)=>b.time-a.time)[0];
   if(row)return Response.json({...row,available:true,republished:true,sourceUrl},{headers:{'Cache-Control':'public, max-age=900'}});
  }
 }catch{}
 return Response.json({available:false,reason:'No dated provisional cash-flow report available.'},{headers:{'Cache-Control':'public, max-age=60'}});
}

