import {rollingReport} from './audit-report.js'
import regimes from './regime-results.json';
import report from './conviction-study.json';
import replay from './score-study.json';
const pct=n=>Number.isFinite(n)?n.toFixed(2)+'%':'—'
const signed=n=>'<span class="'+(n>0?'positive':n<0?'negative':'')+'">'+pct(n)+'</span>'
const name={large:'Large cap',mid:'Mid cap',small:'Small cap'}
function table(head,rows){
 return '<div class="rx-table" tabindex="0"><table><thead><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
}
export function study(){
 const list=Object.entries(report)
 return '<section class="rx study-board card pad"><h3>30-session strategy review</h3><p>Pullback led the selection year in each group. No rule selected in the original study passed its final test. Scores remain descriptive.</p>'+
 rollingReport()+
 table(['Selected rule','Test trades','Mean net','Median','Win rate','Unmatched baseline'],list.map(([k,r])=>{
 const t=r.results[r.best][1]
 return [name[k]+' · '+r.best,t.n,signed(t.mean),signed(t.median),pct(t.win),signed(r.results['Liquid universe'][1].mean)]
 }))+
 '<details><summary>Market regime breakdown · final test year</summary><p>Nifty 500 TRI above its 200-session average with a positive 63-session return defines an uptrend. Below both thresholds defines a downtrend. Other sessions are mixed. These are descriptive slices of the same held-out trades. Small samples and overlapping holdings limit conclusions.</p>'+
 Object.entries(regimes).map(([cap,states])=>'<h4>'+name[cap]+'</h4>'+table(['Method','Uptrend · mean / n','Mixed · mean / n','Downtrend · mean / n'],Object.keys(states.Uptrend).map(k=>[k,...['Uptrend','Mixed','Downtrend'].map(state=>signed(states[state][k].mean)+' / '+states[state][k].n)]))).join('')+'</details>'+
 '<details><summary>Compare seven strategies by market cap</summary>'+
 list.map(([k,r])=>'<h4>'+name[k]+'</h4>'+table(['Rule','Selection mean','Test mean','Median','Win rate','10th percentile','Scored','Excluded'],Object.entries(r.results).map(([rule,[v,t]])=>[rule,signed(v.mean),signed(t.mean),signed(t.median),pct(t.win),signed(t.p10),t.n,t.missing]))).join('')+
 '<p>AMFI ranks 1–100, 101–250 and 251+. NSE daily history from 29 Nov 2021 to 27 Nov 2026. Fit through 27 Nov 2024, select through 27 Nov 2025, test the final year. Each outcome ends within its own period. Each rule takes the first eligible signal per stock and waits 30 sessions. Next open to session 30 close, less 0.30% round trip. Excludes missing or flagged paths and single-price fills. ₹1 Cr minimum average daily turnover over 20 sessions. Results are per trade, with correlated positions and possible missing-data bias.</p>'+
 '<p>Selection uses highest mean with 75+ trades across at least six signal months. Test requires the same coverage, positive median and a mean above both zero and the baseline. The logistic rule predicts positive net return at a 55% cutoff using trend, momentum, pivot distance, volume and contraction. The separate breakout model estimates target hits.</p></details>'+
 '<details><summary>Existing Conviction Engine · five-year price and volume replay</summary>'+
 table(['Cohort','Trades','Mean net','Win rate'],Object.entries(replay).flatMap(([k,rows])=>rows.map((r,i)=>[name[k]+' · '+['All','Swing ≥26','Swing ≥62'][i],r.n,signed(r.mean),pct(r.win)])))+
 '<p>Fixed 30-session sampling across the full five years with up to 252 prior bars and the same cost assumption. This isolates price and volume inputs. Historical filings, benchmark, flows and derivatives were unavailable for this replay. Compare scores against their own group baseline.</p></details></section>'
}
export function stockStudy(d,row,date){
 const x=d.study30
 if(!Array.isArray(x)||x.length!==8||!x.every(Number.isFinite))return '<p>30-session study unavailable for this history.</p>'
 const cap=row?.cap
 const r=date===d.asOfDate&&Object.hasOwn(report,cap)?report[cap]:null
 const [trend,mom,pivot,rv,dry,depth,vcp,week]=x
 const up=trend>0
 
 const checks={'Pullback':up&&week<-.03&&mom>0,'VCP':up&&vcp===1,'Volume dry-up':up&&dry<.65,'Breakout':pivot>0&&rv>=1.5,'Tight base':up&&depth<.08&&dry<.8,'Reversal':mom<-.12&&week>0}
 return '<section class="model-strip"><strong>30-session research · '+(r?name[cap]:'Cap or date unmatched')+'</strong><p>Patterns present · '+(Object.keys(checks).filter(k=>checks[k]).join(' · ')||'None')+'</p><p>5-session return '+signed(100*week)+' · 20-session return '+signed(100*mom)+' · Volume ratio '+dry.toFixed(2)+'× · Forecast withheld · no validated probability</p><small>Pullback requires a close above the 50-day average, positive 20-session momentum and a five-session fall over 3%. Pattern check only. Liquidity and execution are unverified. No independent validation for this stock.</small></section>'
}
