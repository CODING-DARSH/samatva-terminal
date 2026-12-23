const number=value=>typeof value==='number'&&Number.isFinite(value)?value:null;
const nonnegative=value=>number(value)!==null&&value>=0?value:null;
export function optionContext(raw,expiry){
 const side=entry=>{
  const m=entry?.market_data,g=entry?.option_greeks;
  const oi=nonnegative(m?.oi),previousOI=nonnegative(m?.prev_oi);
  const price=nonnegative(m?.ltp),previousPrice=nonnegative(m?.close_price);
  return {oi,changeOI:oi!==null&&previousOI!==null?oi-previousOI:null,volume:nonnegative(m?.volume),
   price,previousPrice,premiumChangePct:price!==null&&previousPrice>0?100*(price/previousPrice-1):null,
   iv:nonnegative(g?.iv),delta:number(g?.delta),gamma:number(g?.gamma),theta:number(g?.theta),
   quoted:Number.isFinite(m?.bid_price)&&m.bid_price>0&&Number.isFinite(m?.ask_price)&&m.ask_price>=m.bid_price};
 };
 const seen=new Set();
 const rows=(Array.isArray(raw)?raw:[]).flatMap(entry=>{
  const strike=number(entry?.strike_price);
  if(!(strike>0)||entry.expiry!==expiry||seen.has(strike))return [];
  seen.add(strike);return [{strike,call:side(entry.call_options),put:side(entry.put_options)}];
 }).sort((a,b)=>a.strike-b.strike);
 const spots=Array.isArray(raw)?raw.filter(x=>x?.expiry===expiry&&number(x.underlying_spot_price)>0).map(x=>x.underlying_spot_price):[];
 const spot=spots.length&&spots.every(x=>x===spots[0])?spots[0]:null;
 const matched=rows.filter(r=>r.call.oi!==null&&r.put.oi!==null);
 const totals=matched.reduce((a,r)=>({call:a.call+r.call.oi,put:a.put+r.put.oi}),{call:0,put:0});
 const atm=spot===null?null:[...rows].sort((a,b)=>Math.abs(a.strike-spot)-Math.abs(b.strike-spot))[0];
 const top=type=>rows.filter(r=>r[type].oi>0).sort((a,b)=>b[type].oi-a[type].oi).slice(0,3).map(r=>({strike:r.strike,oi:r[type].oi}));
 const near=spot===null?[]:[...rows].sort((a,b)=>Math.abs(a.strike-spot)-Math.abs(b.strike-spot)).slice(0,13).sort((a,b)=>a.strike-b.strike);
 const usable=side=>side?.quoted&&side.iv>0;
 const wing=(type,delta)=>rows.filter(r=>spot!==null&&(type==='put'?r.strike<spot:r.strike>spot)&&usable(r[type])&&
  r[type].delta!==null&&Math.abs(r[type].delta-delta)<=.075).sort((a,b)=>Math.abs(a[type].delta-delta)-Math.abs(b[type].delta-delta))[0];
 const put=wing('put',-.25),call=wing('call',.25);
 const volatility={
  atmIV:usable(atm?.call)&&usable(atm?.put)?(atm.call.iv+atm.put.iv)/2:null,
  putStrike:put?.strike??null,callStrike:call?.strike??null,
  putDelta:put?.put.delta??null,callDelta:call?.call.delta??null,
  skew:put&&call?put.put.iv-call.call.iv:null
 };
 const oiMove=side=>{
  if(!rows.length||rows.some(r=>r[side].changeOI==null))return null;
  const delta=rows.reduce((sum,r)=>sum+r[side].changeOI,0);
  return totals[side]>delta?100*delta/(totals[side]-delta):null;
 };
 return {expiry,spot,callChangePct:oiMove('call'),putChangePct:oiMove('put'),coverage:{matched:matched.length,total:rows.length},pcr:matched.length===rows.length&&totals.call>0?totals.put/totals.call:null,
  atmStraddle:atm?.call.price>0&&atm?.put.price>0?atm.call.price+atm.put.price:null,atmStrike:atm?.strike??null,
  callOI:top('call'),putOI:top('put'),rows:near,volatility};
}
