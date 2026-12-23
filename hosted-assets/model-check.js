const fin=Number.isFinite;
export function modelSettings(saved){
 if(!saved){
   try{saved=JSON.parse(localStorage.getItem('equora:breakout-engine:v1'))}catch{}
 }
 saved ||= {};
 return {
    horizon: [5, 10, 15, 20, 25].includes(Number(saved.horizon)) ? Number(saved.horizon) : 15,
    capital: fin(saved.capital) && saved.capital > 0 ? saved.capital : 500000,
    maxMonetaryLoss: fin(saved.maxMonetaryLoss) && saved.maxMonetaryLoss > 0 ? saved.maxMonetaryLoss : 10000,
    slippageBps: fin(saved.slippageBps) && saved.slippageBps >= 0 ? saved.slippageBps : 5,
    brokerageMode: saved.brokerageMode || 'zero',
 };
}

export function evidence(d,audit) {
 const m=d?.modelTournament||d;
 if(m?.modelVersion!=='vcp-logit-v1'||!Number.isFinite(m.pLogistic)||!Number.isFinite(m.brierSkillPct)||!(m.trainCount>=20&&m.holdoutCount>=10))return 'Insufficient evidence';
 if(!(d.models?.vcp?.isVcpContracting??d.vcpContracting))return 'No contraction';
 if(m.brierSkillPct<=0)return 'No holdout edge';
 {
   if(!Number.isInteger(m.spacedCount)||m.spacedCount<10||!fin(m.spacedSkillPct))return 'Too few distinct windows';
   if(m.spacedSkillPct<=0)return 'No spaced holdout edge';
 }
 if(m.pLogistic<.5)return 'Below 50%';
 if(!/^ACTIONABLE_(BASE_BREAKOUT|BREAKOUT|PULLBACK)$/.test(d.verdict))return 'Setup pending';
 if(audit!==undefined){
   if(!audit||audit.symbol!==d.symbol||!d.asOfDate||audit.asOfDate!==d.asOfDate)return 'Awaiting matching audit';
   if(!(audit.swingTerm?.summary?.finalScore>=26))return 'Swing score below 26';
 }
 return 'Aligned';
}
