const five=300000,offset=19800000,open=555*60000;
export function canonicalBars(packet,symbol){
 if(packet.symbol!==symbol||packet.frame!=='m5'||!packet.source)throw Error('Auction instrument or resolution mismatch');
 const unique=new Map();
 for(const b of packet.chart){
  if(!Number.isFinite(b.t))continue;
  const old=unique.get(b.t);
  if(unique.has(b.t)&&(!old||['o','h','l','c','v'].some(k=>old[k]!==b[k])))unique.set(b.t,null);
  else unique.set(b.t,b);
 }
 const rows=[];let next=-1;
 for(const [t,b] of [...unique].sort(([a],[b])=>a-b)){
  const slot=((t+offset)%86400000-open)/five;
  if(slot===0)next=t;
  if(!b||t!==next||!Number.isInteger(slot)||slot<0||slot>=75)continue;
  const m=b.candle;
  if(m?.symbol!==symbol||m.exchange!=='NSE'||m.source!==packet.source||m.timeframe!=='m5'||m.finalized!==true||m.closeAt!==t+five||m.openAt!==t||b.partial||![b.o,b.h,b.l,b.c,b.v].every(Number.isFinite)||b.v<0||b.l<=0||Math.max(b.o,b.c)>b.h||Math.min(b.o,b.c)<b.l)continue;
  rows.push({...b,slot});next+=five;
 }
 return rows;
}
export function atClose(row,map){
 const end=row.candle?.closeAt;if(!Number.isFinite(end))return null;
 return map.get(end)||null;
}
const pending=new Map();
export function sourcePacket(symbol,fetcher){
 const current=pending.get(symbol);
 if(current&&Date.now()-current.at<30000)return current.promise;
 const promise=fetcher().catch(e=>{if(pending.get(symbol)?.promise===promise)pending.delete(symbol);throw e});
 pending.set(symbol,{at:Date.now(),promise});return promise;
}
