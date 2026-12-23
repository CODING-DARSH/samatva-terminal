import * as D from '/data.js';
export async function contextFor(date){
 try{
  const {market:m}=await D.api('market-alignment?date='+encodeURIComponent(date));
  if(m?.date===date&&m.start<date&&[m.small,m.flow,m.vix].every(Number.isFinite))return m;
 }catch{}
 return null;
}
export function marketLine(m){
 if(m===undefined)return 'Checking NSE reports…';
 if(!m)return 'NSE market context unavailable · Benchmark filters paused';
 const sign=x=>(x>0?'+':'')+x.toFixed(2);
 return m.start+' → '+m.date+' · Nifty Smallcap 250 '+sign(m.small)+'% · India VIX '+sign(m.vix)+'% · FII index futures long share '+sign(m.flow)+' pp';
}
export function pullback(m,r){
 return !!m&&m.small<0&&r.exchange==='NSE'&&r.series==='EQ'&&r.state==='Research queue'&&Number.isFinite(r.week)&&r.week<=m.small;
}
export function leader(m,r){
 return !!m&&m.small<0&&r?.side==='bullish'&&r.swing===true&&Number.isFinite(r.week)&&r.week>m.small;
}