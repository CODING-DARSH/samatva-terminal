import * as U from '/ui.js';
import * as D from '/data.js';
import {groups,metrics,depthGroups,unpackReview} from './forward-math.js';

let pending,expires=0;
export function loadReview(){
 if(pending&&Date.now()<expires)return pending;
 expires=Date.now()+900000;
 pending=D.api('forward-review').then(unpackReview).then(p=>{
  if(p?.model!=='nse-full-v2'||!Array.isArray(p.rows)||!p.stats||!p.issues||!p.end)throw Error();
  expires=Math.min(expires,p.generated+900000);
  return {...p,groups:groups(p.rows)};
 }).catch(()=>{expires=Date.now()+60000;return null});
 return pending;
}
const number=n=>Number.isFinite(n)?n.toFixed(2):'—';
const pct=n=>Number.isFinite(n)?number(n)+'%':'—';
const signed=n=>Number.isFinite(n)?U.raw('<span class="'+(n>0?'positive':n<0?'negative':'muted')+'">'+pct(n)+'</span>'):'—';
const cells=s=>[s.n,s.n?pct(100*s.wins/s.n):'—',number(s.pf),number(s.stress),signed(s.mean)];
const cols=['Closed','Wins','PF','Stress PF','Mean net'];
const status=g=>g.paused?(g.ready?'Paused':'Paused · gaps'):g.ready?'Monitoring':g.dates+'/30 dates'+(g.dates===30?' · gaps':'');
const flip=r=>r.flip?r.flip+' → '+r.to:r.incomplete?'Incomplete':r.exit?'None':'Pending';
const esc=U.esc;
function ledger(host,rows){
 let page=0;
 const input=host.querySelector('input'),select=host.querySelector('select');
 const body=host.querySelector('[data-forward-rows]'),prev=host.querySelector('[data-back]'),next=host.querySelector('[data-ahead]');
 const all=rows.slice().reverse();
 function render(){
  const term=input.value.trim().toUpperCase();
  const list=all.filter(r=>r.symbol.includes(term)&&(!select.value||select.value===r.regime));
  const part=list.slice(page*15,page*15+15);
  prev.disabled=!page;next.disabled=(page+1)*15>=list.length;
  host.querySelector('[data-count]').textContent=list.length?(page*15+1)+'–'+(page*15+part.length)+' of '+list.length:'No observations';
  body.innerHTML=part.length?U.table(['Stock','Close','Published IST','Days','Points','Other horizon','Breadth','Entry','Exit','Net','Worst move','First sign flip','Outcome'],part.map(r=>[
   r.symbol,r.date,new Date(r.at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}),r.days,r.score,r.other,r.regime,r.entry,r.exit,signed(r.net),pct(r.adverse),flip(r),
   r.state+(r.state==='Pending'&&r.gap?' · gap':'')+(r.overlap?' · overlap':'')])):'';
 }
 input.oninput=select.onchange=()=>{page=0;render()};
 prev.onclick=()=>{page--;render()};next.onclick=()=>{page++;render()};render();
}
export function paintReview(host,p,date){
 const title=host.querySelector('[data-forward-title]'),body=host.querySelector('section');
 if(!p){
  title.textContent=body.childElementCount?'Refresh failed · prior review retained':'Forward archive unavailable';
  return;
 }
 const open=[...body.querySelectorAll('details')].map(x=>x.open);
 const symbol=body.querySelector('input')?.value||'',breadth=body.querySelector('select')?.value||'';
 const {issues:q,stats}=p;
 const alerts=[p.calendarPending?'Calendar update required':'',p.latest!==date?'Score archive differs from displayed close':'',
  q.badPublications.length?q.badPublications.length+' invalid publication times':'',q.invalidRows?q.invalidRows+' invalid rows':'',
  q.missingScores.length?q.missingScores.length+' missing scan'+(q.missingScores.length===1?'':'s'):'',q.missingPrices.length?q.missingPrices.length+' missing price packet'+(q.missingPrices.length===1?'':'s'):''].filter(Boolean);
 const n=p.groups.reduce((v,g)=>v+g.stats.n,0);
 const paused=p.groups.filter(g=>g.gate.paused||g.conditions.some(c=>c.name===p.regime&&c.gate.paused)).map(g=>g.label);
 title.textContent=n+' closed'+(paused.length?' · Paused '+paused.join(', '):'')+(alerts.length?' · Check data':'');
 const comparisons=[];
 for(const g of p.groups){
  const set=g.used.filter(x=>Number.isFinite(x.net));
  for(const [label,slice] of [
   ['Flipped',set.filter(r=>r.flip)],['No flip',set.filter(r=>!r.flip&&!r.incomplete)],
   ['Missing later scores',set.filter(r=>!r.flip&&r.incomplete)],['Opposing horizon at publication',set.filter(r=>r.score*r.other<0)],
   ['Same direction at publication',set.filter(r=>r.score*r.other>0)]]){
   if(slice.length)comparisons.push([g.label,label,...cells(metrics(slice))]);
  }
 }
 let depth='';
 try{
  const items=p.groups.flatMap(g=>Object.entries(depthGroups(g.used,localStorage)).filter(([,a])=>a.length).map(([k,a])=>[g.label,k,...cells(metrics(a))]));
  depth=items.length?U.table(['Signal','Pressure',...cols],items):'<p>No completed matches yet.</p>';
 }catch{depth='<p>Browser depth history unavailable.</p>'}
 const dates=[...new Set([...q.missingScores,...q.missingPrices,...q.badPublications])].sort();
 body.innerHTML='<p>'+esc([p.start||'Waiting for first publication',p.end].join(' → '))+' · '+p.sessions+' sessions · '+esc(p.regime||'Unknown')+' swing breadth</p>'+
 (alerts.length?'<p class="warn">'+esc(alerts.join(' · '))+' · '+esc(dates.slice(-6).join(', '))+'</p>':'')+
 U.table(['Signal',...cols,'Worst move','Pending','Missing','Overlap','Last 30 dates'],p.groups.map(g=>[g.label,...cells(g.stats),pct(g.stats.adverse),g.used.filter(x=>x.state==='Pending').length,g.used.filter(x=>x.state==='Missing').length,g.excluded,status(g.gate)]))+
 '<p class="small muted">First published NSE scores of ±60 or stronger with ₹10 cr turnover or more. The study uses the next open and the 7th or 42nd close, adjusted for verified actions. Worst move measures the largest adverse price excursion before costs. PF divides total gains by total losses after 0.50% round trip. Stress uses 1.00%. A dash means insufficient data or no loss. Bearish returns measure direction only. Borrowing and execution are unverified.</p>'+
 '<details><summary>Market conditions and reversals</summary><p>Breadth compares counts of positive and negative swing scores at publication among eligible stocks. A flip is a later published score crossing zero during the holding window. These comparisons describe outcomes and cannot establish causes.</p>'+
 U.table(['Signal','Breadth',...cols,'Last 30 dates'],p.groups.flatMap(g=>g.conditions.filter(c=>c.name!=='Even'||c.stats.n).map(c=>[g.label,c.name,...cells(c.stats),status(c.gate)])))+
 (comparisons.length?U.table(['Signal','Condition',...cols],comparisons):'<p>Waiting for completed calls.</p>')+'</details>'+
 '<details><summary>Order Book validation · this browser</summary><p>First live, tight-spread depth sample with three readings across at least two seconds on the entry day. Compare returns from the second open through the original exit. Neutral means no sustained direction. Unobserved means no qualified reading here. Different stocks and sampling times can skew comparisons.</p>'+depth+'</details>'+
 '<details><summary>Pause rules and data quality</summary><p>Repeated calls in the same stock, direction and horizon remain in the log but count once per holding window. A pause requires 30 mature entry dates, a result on each date, at least 90% coverage, net PF below 1 and negative average daily results in both 15-date halves. Applies by direction and horizon and separately within the current breadth group. Paused calls stay in the study. The last complete decision within the review window stands through data gaps. Dates can overlap across stocks. Historical outcomes do not predict future returns.</p>'+
 '<p>Last build '+esc(new Date(p.generated).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}))+' IST · '+stats.queries+' D1 queries · '+(stats.reads??'—')+' rows read · '+number(stats.ms)+' ms database time · up to 126 sessions. Shared market report cached for 15 minutes. Figures cover this report build only.</p></details>'+
 '<details><summary>Original calls and outcomes</summary><div class="actions"><label>Stock <input type="search" placeholder="Symbol" maxlength="30"></label><label>Breadth <select><option value="">All</option><option>Positive</option><option>Negative</option><option>Even</option></select></label><button data-back>Previous</button><span data-count></span><button data-ahead>Next</button></div><div data-forward-rows></div></details>';
 ledger(body,p.rows);
 body.querySelectorAll('details').forEach((d,i)=>d.open=open[i]||false);
 if(symbol||breadth){
  body.querySelector('select').value=breadth;
  body.querySelector('input').value=symbol;
  body.querySelector('input').oninput();
 }
}
