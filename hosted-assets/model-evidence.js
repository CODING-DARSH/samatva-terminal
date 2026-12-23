import {esc} from '/ui.js';

import {evidence} from '/model-check.js';
export {evidence};
const pct=n=>Number.isFinite(n)?n.toFixed(1)+'%':'—';
export function modelPanel(d,audit){
 const conviction=audit!==undefined;
 const link=`<a href="#${conviction?'breakout-radar':'conviction'}?symbol=${encodeURIComponent(d.symbol)}">${conviction?'Breakout &amp; pullback':'Conviction Engine'} ↗</a>`;
 const m=d.modelTournament;
 if(m?.modelVersion!=='vcp-logit-v1')return '<p>VCP + logistic check unavailable. '+link+'</p>';
 const v=d.models.vcp,state=evidence(d,audit);
 return `<section class="model-strip">
 <header><strong>VCP + logistic probability</strong><span class="${state==='Aligned'?'positive':'muted'}">${state}</span>${link}</header>
 <small>${esc(d.symbol)} · ${esc(d.asOfDate)} · ${Number(d.horizon)} sessions · ${esc(d.setupClass.replaceAll('_',' '))}</small>
 <div class="model-grid">
 <div>VCP depth<b>${v.legs.map(l=>pct(l.depthPct)).join(' → ')}</b></div>
 <div>Target first<b>${pct(m.pLogisticPct)}</b></div>
 <div>Base rate<b>${pct(m.baseRatePct)}</b></div>
 <div>Brier skill<b class="${m.brierSkillPct>0?'positive':m.brierSkillPct<0?'negative':''}">${pct(m.brierSkillPct)}</b></div>
 ${conviction?`<div>Swing score<b>${esc(String(audit?.swingTerm?.summary?.finalScore??'—'))}</b></div>`:''}
 </div>
 <details><summary>How alignment works</summary>
 <p>Requires a breakout or pullback that passes the setup checks, shrinking ranges over 28, 17 and 10 sessions (each shrinks over 10%, last depth under 10.5%), a probability of at least 50% and positive Brier skill against a constant training rate.${conviction?' The same symbol and date must also have a swing score of at least 26.':''}</p>
 <p>The logistic model includes VCP. It estimates whether price reaches +1.5 ATR before −1.25 ATR from the close within ${Number(d.horizon)} sessions. A tie or timeout counts as a miss. This differs from the chart’s trade levels.</p>
 <p>Chronological test · ${m.trainCount} training samples · ${m.purgeCount} excluded for overlap · ${m.holdoutCount} held out. Samples can overlap within each group. The current estimate uses all labeled samples.</p></details></section>`;
}

