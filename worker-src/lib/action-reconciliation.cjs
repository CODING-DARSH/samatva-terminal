'use strict';
const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
function exchangeDate(value){
  const match=/^([0-9]{2})-([A-Za-z]{3})-([0-9]{4})$/.exec(value||'');
  if(!match)return null;
  const month=months.indexOf(match[2].toLowerCase())+1;
  return month?match[3]+'-'+String(month).padStart(2,'0')+'-'+match[1]:null;
}
function classify(subject){
  if(/scheme of arrangement|ncrps|preference|debenture/i.test(subject))return {kind:'other capital action',factor:null};
  if(/bonus/i.test(subject)){
    const m=subject.match(/([0-9.]+)\s*:\s*([0-9.]+)/);
    return {kind:'bonus',factor:m&&Number(m[2])>0?1+Number(m[1])/Number(m[2]):null};
  }
  if(/split|sub.division/i.test(subject)){
    const m=subject.match(/from\s*(?:r(?:s|e)\.?|inr)?\s*([0-9.]+).*?\bto\s*(?:r(?:s|e)\.?|inr)?\s*([0-9.]+)/i);
    return {kind:'split',factor:m&&Number(m[2])>0?Number(m[1])/Number(m[2]):null};
  }
  if(/rights|demerger|amalgamation|merger|capital reduction|consolidation of shares/i.test(subject))return {kind:'other capital action',factor:null};
  return null;
}
function reconcile(symbol,exchange,provider){
  const rows=exchange.filter(row=>row.symbol===symbol).map(row=>{
    const date=exchangeDate(row.exDate),action=classify(String(row.subject||''));
    return date&&action?{date,subject:row.subject,...action}:null;
  }).filter(Boolean);
  const splits=(provider?.events||[]).filter(row=>row.type==='split');
  const dates=[...new Set([...rows,...splits].map(row=>row.date))].sort().reverse();
  return dates.map(date=>{
    const actions=rows.filter(row=>row.date===date),observations=splits.filter(row=>row.date===date);
    const expected=actions.length===1?actions[0].factor:null;
    const observation=observations.length===1?observations[0]:null;
    const actual=observation?.denominator>0?observation.numerator/observation.denominator:null;
    const comparable=expected>0&&actual>0;
    return {date,actions,providerFactor:actual,exchangeFactor:expected,
      state:!provider?'Provider unavailable':comparable?Math.abs(expected/actual-1)<1e-8?'Matched date and ratio':'Ratio differs':
        !actions.length?'No matching exchange action':!observations.length?'No matching provider split':'Manual review'};
  });
}
module.exports={reconcile,exchangeDate,classify};
