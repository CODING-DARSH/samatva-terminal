import P from './cloud/providers.cjs';

const date=t=>new Date(t).toISOString().slice(0,10);
const format=d=>d.split('-').reverse().join('-');
const num=v=>Number(String(v??'').replaceAll(',','').trim());
const isoDate=d=>{const t=Date.parse(d+' 00:00 GMT');return Number.isFinite(t)?date(t):''};
const cols=s=>s.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(v=>v.trim().replace(/^"|"$/g,'').replaceAll('""','"').trim());
export function parseDeals(txt,from,to){
 const clean=String(txt||'').trim();
 if(!clean||clean.startsWith('<'))throw Error('Invalid CSV response');
 const [head,...lines]=clean.split(/\r?\n/);
 const hdr=head.toUpperCase();
 if(!hdr.includes('CLIENT NAME')||!hdr.includes('QUANTITY TRADED'))throw Error('Missing columns');
 const rows=lines.filter(l=>l.trim()).flatMap(l=>{
  const [day,symbol,company,client,rawSide,q,p]=cols(l);
  const d=isoDate(day),qty=num(q),price=num(p);
  const sUp=String(rawSide||'').trim().toUpperCase();
  const side=sUp==='BUY'||sUp==='B'?'BUY':sUp==='SELL'||sUp==='S'?'SELL':'';
  const sym=String(symbol||'').trim().toUpperCase();
  const comp=String(company||sym).trim();
  const cl=String(client||'').trim();
  if(!d||d<from||d>to||!sym||!cl||!side||!Number.isFinite(qty)||qty<=0||!(price>0&&Number.isFinite(price)))return [];
  return [[d,sym,comp,cl,side,Math.round(qty),price]];
 });
 if(!rows.length)throw Error('Empty report');
 return rows.sort((a,b)=>b[0].localeCompare(a[0]));
}
export function closes(txt,day){
 const clean=String(txt||'').trim();
 if(!clean||clean.startsWith('<'))throw Error('Invalid CSV response');
 const [h,...lines]=clean.split(/\r?\n/);
 const keys=h.split(',').map(x=>x.trim().toUpperCase());
 const rows={};
 for(const line of lines){
  const v=line.split(',').map(x=>x.trim());
  const [s,series,d,c,p]=['SYMBOL','SERIES','DATE1','CLOSE_PRICE','PREV_CLOSE'].map(k=>v[keys.indexOf(k)]);
  if(['EQ','SM','BE','ST'].includes(series)&&isoDate(d)===day&&+c>0&&+p>0)rows[s]=[+c,+p];
 }
 if(Object.keys(rows).length<1000)throw Error('Incomplete cash report');
 return {day,rows};
}
async function get(url){
 const raw=await P.fetchRaw(url,{timeout:9000});
 const body=typeof raw==='string'?raw:raw?.body;
 if(!body||String(body).trimStart().startsWith('<'))throw Error('NSE unavailable');
 return body;
}
const requests=new Map();
async function load(env,kind,day,req){
 const seed=await env.ASSETS.fetch(new URL('/history/nse-'+kind+'-archive.json',req.url)).then(r=>r.ok?r.json():null).catch(()=>null);
 const db=env.SAMATVA_DB;
 let prior=seed;
 try{
  if(db){
   await db.prepare('CREATE TABLE IF NOT EXISTS nse_ledgers (kind TEXT PRIMARY KEY, checked INTEGER, payload TEXT)').run();
   const saved=await db.prepare('SELECT checked,payload FROM nse_ledgers WHERE kind=?').bind(kind).first();
   if(saved?.payload)prior=JSON.parse(saved.payload);
   if(saved?.payload&&Date.now()-saved.checked<1800000)return prior;
  }
  let packet;
  if(kind==='close'){
   packet=closes(await get('https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_'+format(day).replaceAll('-','')+'.csv'),day);
  }else{
   const from=date(Date.parse(day)-29*86400000);
   const histUrl='https://www.nseindia.com/api/historicalOR/bulk-block-short-deals?optionType='+kind+'_deals&from='+format(from)+'&to='+format(day)+'&csv=true';
   let rows;
   try{
    rows=parseDeals(await get(histUrl),from,day);
   }catch{
    const dailyCsvUrl='https://nsearchives.nseindia.com/content/equities/'+kind+'.csv';
    rows=parseDeals(await get(dailyCsvUrl),from,day);
   }
   packet={day:rows[0][0],from,to:day,rows};
  }
  if(prior&&prior.day>packet.day)return prior;
  if(db){
   await db.prepare('INSERT INTO nse_ledgers (kind, checked, payload) VALUES (?, ?, ?) ON CONFLICT(kind) DO UPDATE SET checked=excluded.checked, payload=excluded.payload')
    .bind(kind,Date.now(),JSON.stringify(packet)).run();
  }
  return packet;
 }catch{return prior}
}
export async function ledger(req,env){
 if(req.method!=='GET')return new Response(null,{status:405});
 const url=new URL(req.url),kind=url.searchParams.get('kind');
 if(!['bulk','block','close'].includes(kind))return new Response(null,{status:400});
 let t=Date.now()+19800000;
 if(new Date(t).getUTCHours()<16)t-=86400000;
 while([0,6].includes(new Date(t).getUTCDay()))t-=86400000;
 const day=date(t),key=kind+day;
 if(!requests.has(key))requests.set(key,load(env,kind,day,req).finally(()=>requests.delete(key)));
 const packet=await requests.get(key);
 if(!packet)return Response.json({error:'No verified NSE report available'},{status:503});
 const symbols=(url.searchParams.get('symbols')||'').split(',').slice(0,50);
 const rows=kind==='close'?Object.fromEntries(symbols.filter(s=>Object.hasOwn(packet.rows,s)).map(s=>[s,packet.rows[s]])):packet.rows;
 return Response.json({...packet,rows,target:day},{headers:{'Cache-Control':'public,max-age=300'}});
}
