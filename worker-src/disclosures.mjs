import Symbols from './cloud/symbols.cjs';
const iso=t=>new Date(t+19800000).toISOString().slice(0,10);
const day=s=>s.split('-').reverse().join('-');
const identity=s=>String(s||'').toLowerCase().replace(/\bltd\b/g,'limited').replace(/&/g,'and').replace(/[^a-z0-9]/g,'');
const number=x=>String(x??'').trim() && Number.isFinite(+x) && +x>=0?+x:null;
export function normalize(raw,from,to){
 const names=new Map();
 for(const {name,symbol} of Symbols.list()){
  const id=identity(name);names.set(id,names.has(id)&&names.get(id)!==symbol?'':symbol);
 }
 const rows=[],seen=new Set();let repeats=0;
 for(const r of raw){
  if(r.type!=='Equity'||!r.companyName||!r.promoterName)continue;
  const stamp=Date.parse(String(r.brodcastDt)+' GMT+0530');
  if(!Number.isFinite(stamp)||iso(stamp)<from||iso(stamp)>to)continue;
  const row={company:r.companyName,symbol:names.get(identity(r.companyName))||'',person:r.promoterName,role:r.categoryPromoter,from:r.fromDtAllotment,to:r.toDtAllotment,published:r.brodcastDt,stamp,
   buy:number(r.buyNoOfShares),sell:number(r.saleNoOfShares),pledge:number(r.pledgeNoOfShares),mode:r.modeOfAcquisition||r.modeOfAcquisitionDisposal||r.modeOfAcq||null,pledgeValue:number(r.pledgeValueSecurities),bValue:number(r.buyValueSecurities),sValue:number(r.saleValueSecurities)};
  if(!(row.buy||row.sell||row.pledge))continue;
  const key=JSON.stringify(Object.keys(r).sort().map(k=>[k,r[k]]));
  if(seen.has(key)){repeats++;continue}seen.add(key);
  rows.push(row);
 }
 if(!rows.length)throw Error('No verifiable equity reports');
 return {from,to,repeats,rows:rows.sort((a,b)=>b.stamp-a.stamp)};
}
export async function disclosures(req,env){
 if(req.method!=='GET')return new Response(null,{status:405});
 const db=env.SAMATVA_DB,now=Date.now();
 let saved;
 try{
  await db.prepare('CREATE TABLE IF NOT EXISTS pit_feed (id INTEGER PRIMARY KEY, checked INTEGER, payload TEXT)').run();
  saved=await db.prepare('SELECT checked,payload FROM pit_feed WHERE id=1').first();
  if(!saved||now-saved.checked>1800000){
   const from=iso(now-11*86400000),to=iso(now);
   const headers={Accept:'application/json, text/plain, */*','User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',Referer:'https://www.nseindia.com/companies-listing/corporate-filings-insider-trading'};
   let fetched=null;
   for(const host of ['www.nseindia.com','www.nseindia.in']){
    try{
     const res=await fetch('https://'+host+'/api/corporate-IT-PIT-Annual?from_date='+day(from)+'&to_date='+day(to),{signal:AbortSignal.timeout(7000),headers});
     if(!res.ok)continue;
     const json=await res.json();
     fetched={...normalize(json,from,to),retrieved:now};
     break;
    }catch{}
   }
   if(fetched?.rows?.length){
    const oldRows=saved?.payload?JSON.parse(saved.payload)?.rows:null;
    if(!oldRows?.length||fetched.rows[0].stamp>=oldRows[0].stamp){
     const payload=JSON.stringify(fetched);
     await db.prepare('INSERT INTO pit_feed (id,checked,payload) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET checked=excluded.checked, payload=excluded.payload').bind(now,payload).run();
     saved={payload};
    }
   }
  }
 }catch{}
 const seed=await env.ASSETS.fetch(new URL('/history/pit-equity.json',req.url)).then(r=>r.ok?r.json():null).catch(()=>null);
 const last=saved?.payload?JSON.parse(saved.payload):null;
 const lastStamp=last?.rows?.[0]?.stamp??-Infinity;
 const seedStamp=seed?.rows?.[0]?.stamp??-Infinity;
 const best=last?.rows?.length&&lastStamp>=seedStamp?last:seed;
 if(!best)return Response.json({error:'NSE disclosures unavailable'},{status:503});
 return Response.json({...best,archive:best===seed||now-(best.retrieved||0)>1800000},{headers:{'Cache-Control':'public, max-age=300'}});
}
