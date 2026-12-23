const IST=19800000;
const day=t=>new Date(t+IST).toISOString().slice(0,10);
const positive=n=>Number.isFinite(n)&&n>0;

export function alignFuturesHistory(futures,spot,{from,to,expiry}){
 function map(data){
  const rows=new Map(),duplicates=new Set();
  for(const row of data?.candles||[]){
   if(!Array.isArray(row))continue;
   const t=Date.parse(row[0]),close=row[4];
   if(!Number.isFinite(t)||!positive(close))continue;
   const date=day(t);
   if(date<from||date>to||date>expiry)continue;
   if(rows.has(date))duplicates.add(date);
   rows.set(date,{close,oi:Number.isFinite(row[6])&&row[6]>=0?row[6]:null});
  }
  for(const date of duplicates)rows.delete(date);
  return rows;
 }
 const cash=map(spot),contracts=map(futures);
 return [...contracts].sort(([a],[b])=>a.localeCompare(b)).map(([date,r])=>{
  const spotClose=cash.get(date)?.close??null;
  return {date,futuresClose:r.close,spotClose,basis:spotClose===null?null:r.close-spotClose,oi:r.oi};
 });
}
