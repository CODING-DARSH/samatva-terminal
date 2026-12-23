const finite=Number.isFinite;
export function quoteTime(q,now=Date.now()){
 if(!finite(q?.price)||q.price<=0)return null;
 const t=Date.parse(q.timestamp);
 if(q.sessionDate){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(q.sessionDate))return null;
  const close=Date.parse(q.sessionDate+'T15:30:00+05:30');
  return finite(close)&&close<=now&&new Date(close).toISOString().slice(0,10)===q.sessionDate?close:null;
 }
 return finite(t)&&t>0&&t<=now+60000?t:null;
}
export function verifiedQuote(result,symbol,prior,now=Date.now()){
 const q=result?.data,stamp=quoteTime(q,now),last=quoteTime(prior,now);
 if(result?.ok===false||stamp==null||q.symbol&&q.symbol!==symbol||last!==null&&stamp<last)
  return last!==null?{...prior,stale:true,status:'cached'}:null;
 return q.stale?{...q,status:'cached'}:q;
}
export function validBreadth(b){
 return b?.total>0&&[b.total,b.up,b.down,b.flat].every(n=>Number.isSafeInteger(n)&&n>=0)&&b.up+b.down+b.flat===b.total;
}
export function sectorExtremes(rows){
 const sorted=(Array.isArray(rows)?rows:[]).filter(x=>x?.name&&typeof x.name==='string'&&finite(x.move)).sort((a,b)=>b.move-a.move);
 const unique=[...new Map(sorted.map(x=>[x.name.toUpperCase().trim(),x])).values()];
 return unique.length<=4?unique:[...unique.slice(0,2),...unique.slice(-2)];
}
export function dailyCloses(bars,now=Date.now()){
 const dates=new Map();
 for(const b of Array.isArray(bars)?bars:[]){
  if(!(finite(b?.t)&&b.t>0&&b.t<=now&&finite(b.c)&&b.c>0)||b.partial||b.candle?.finalized===false)continue;
  const date=new Date(b.t+19800000).toISOString().slice(0,10);
  if(dates.has(date)&&dates.get(date).c!==b.c)throw Error('Conflicting daily closes. Refresh the report.');
  dates.set(date,b);
 }
 return [...dates.values()].sort((a,b)=>a.t-b.t);
}
export function flowDate(value){
 if(typeof value!=='string')return NaN;
 const m=/^(\d{1,2})[- ]([a-z]{3})[- ](\d{4})$/i.exec(value.trim());
 const day=m?m[3]+'-'+String('jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(m[2].toLowerCase())+1).padStart(2,'0')+'-'+m[1].padStart(2,'0'):value;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return NaN;
 const t=Date.parse(day);
 return finite(t)&&new Date(t).toISOString().slice(0,10)===day?t:NaN;
}
export function validFlows(report,now=Date.now()){
 const t=flowDate(report?.asOf);
 if(!report?.available||!finite(t)||t>now+19800000||!finite(report.combinedNet))return false;
 for(const r of [report.fii,report.dii]){
  if(!finite(r?.netValue)||(r.date&&flowDate(r.date)!==t))return false;
  if(finite(r.buyValue)&&finite(r.sellValue)&&Math.abs(r.buyValue-r.sellValue-r.netValue)>0.05)return false;
 }
 return Math.abs(report.fii.netValue+report.dii.netValue-report.combinedNet)<=0.05;
}
