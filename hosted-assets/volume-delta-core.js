const finite=Number.isFinite;
export function deltaSessions(bars,through=''){
 const sessions=new Map();
 for(const b of bars){
  const m=b.candle;
  if(!m?.finalized||!m.sessionDate||!finite(m.openAt)||!finite(m.closeAt)||(through&&m.sessionDate>through))continue;
  if(!sessions.has(m.sessionDate))sessions.set(m.sessionDate,[]);
  sessions.get(m.sessionDate).push(b);
 }
 return [...sessions.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([date,input])=>{
  const rows=[],ordered=[...new Map(input.map(b=>[b.candle.openAt,b])).values()].sort((a,b)=>a.candle.openAt-b.candle.openAt);
  let last=null,side=0,cumulative=0,segment=0,shares=0,unclassified=0;
  for(const b of ordered){
   const contiguous=last!==null&&last.candle.closeAt===b.candle.openAt;
   if(!contiguous){side=0;cumulative=0;segment++}
   const usable=finite(b.o)&&finite(b.c)&&finite(b.v)&&b.v>=0;
   if(!usable){rows.push({at:b.candle.closeAt,delta:null,cvd:null,segment});last=null;continue}
   side=Math.sign(b.c-b.o)||(contiguous?Math.sign(b.c-last.c)||side:0);
   const delta=side*b.v;
   shares+=b.v;if(!side)unclassified+=b.v;
   cumulative+=delta;
   rows.push({at:b.candle.closeAt,delta,cvd:cumulative,segment});last=b;
  }
  return {date,rows,shares,unclassified,segmentCount:segment};
 });
}
