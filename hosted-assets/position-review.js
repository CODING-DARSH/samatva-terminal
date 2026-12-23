import * as U from '/ui.js';

const storageKey = symbol => 'samatva:conviction:position:v1:'+symbol;
const points = n => Number.isFinite(n) ? (n>0?'+':'')+n : '—';
const pct = n => Number.isFinite(n) ? (n>0?'+':'')+n.toFixed(2)+'%' : '—';
const rupees = n => Number.isFinite(n)?'₹'+n.toFixed(2):'—';
const direction = n => n>=25?1:n<=-25?-1:0;

export function trackedPositions(){
  const prefix=storageKey('');
  const entries=[];
  try {
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);
      if(!key?.startsWith(prefix))continue;
      const symbol=key.slice(prefix.length),value=savedPosition(symbol);
      if(value&&[1,7,42].includes(+value.days)&&typeof value.origin==='string')entries.push({symbol,...value});
    }
  }catch{}
  return entries;
}
export function savedPosition(symbol) {
  try { return JSON.parse(localStorage.getItem(storageKey(symbol)) || 'null'); }
  catch { return null; }
}

export function transition(previous,current) {
  if(!Number.isFinite(previous) || !Number.isFinite(current))return 'No comparison';
  const before=direction(previous), after=direction(current);
  if(before && before===-after)return 'Reversed';
  if(before && !after)return 'Lost support';
  if(!before && after)return 'New direction';
  if(!after)return 'Neutral';
  if(Math.abs(previous)>=60 && Math.abs(current)<60)return 'Below 60';
  return Math.abs(current)<Math.abs(previous)?'Weaker':'Same direction';
}

export function changeLine(row,column) {
  const previous=row.previous?.[column], score=column?row.swingScore:row.shortScore;
  const change=transition(previous,score);
  const label=Number.isFinite(previous)?points(previous)+' → '+points(score)+' · '+change:change;
  return '<small class="'+(['Reversed','Lost support','Below 60'].includes(change)?'negative':'muted')+'">'+U.esc(label)+'</small>';
}

// An entry on the ex-date already uses the new share basis. An actual fill
// may be later than that day's extreme, so only use its close on day one.
export function measurePosition(data,origin,days,fillDate,fillPrice,limit) {
  const column=days===42?1:0;
  const side=direction(origin.scores[column]);
  const firstOpen=data.completedSessions.find(d=>Date.parse(d+'T09:15:00+05:30')>Date.parse(origin.published_at));
  if(!side)return {status:'The selected score was neutral.'};
  if(!firstOpen)return {status:'Waiting for the first completed session after publication.'};
  const start=fillDate||firstOpen;
  const sessions=data.completedSessions.filter(d=>d>=start);
  if(start<firstOpen || sessions[0]!==start)return {status:'Choose a completed NSE session after publication.'};
  const window=sessions.slice(0,days);
  const byDate=new Map(data.exchangeBars.map(b=>[b.d,b]));
  const entry=fillPrice||byDate.get(start)?.o;
  if(!(entry>0))return {status:'Entry price unavailable.'};
  const path=data.publishedHistory.filter(r=>r.session_date>=start && r.session_date<=window.at(-1));
  const firstBreak=path.find(r=>direction(r.scores[column])!==side);
  let shares=1, worst=0, breach=null, net=null;
  for(const date of window){
    const bar=byDate.get(date);
    if(!bar || !(bar.c>0 && bar.h>=bar.c && bar.l>0 && bar.l<=bar.c) || (date!==start && !(bar.factor>0))) {
      return {status:'Missing verified prices or corporate actions on '+date+'. Performance withheld.',firstBreak};
    }
    if(date!==start)shares*=bar.factor;
    const extreme=fillDate && date===start ? bar.c : side===1?bar.l:bar.h;
    const adverse=side*(shares*extreme/entry-1)*100;
    worst=Math.min(worst,adverse);
    if(limit>0 && adverse<=-limit && !breach)breach=date;
    net=side*(shares*bar.c/entry-1)*100-0.5;
  }
  return {entry,start,asOf:window.at(-1),elapsed:window.length,net,worst,breach,firstBreak,
    status:window.length===days?'Window completed':'Window open'};
}

export function mountPositionReview(host,data) {
  host.replaceChildren();
  const history=data?.publishedHistory || [];
  if(!history.length)return;
  const saved=savedPosition(data.symbol);
  const initial=history.find(r=>r.session_date===saved?.origin) ||
    history.slice(0,-1).reverse().find(r=>r.scores.slice(0,2).some(direction)) || history.at(-1);
  const initialDays=saved?.days || (direction(initial.scores[0])?7:42);
  host.innerHTML=`<div class="card pad"><h3>Original signal review</h3>
    <p class="small muted">Choose the scan you acted on. Leave both fill fields blank to model the first NSE open after publication. One saved entry per symbol stays in this browser. Saving again replaces that entry.</p>
    <form class="conv-filter-grid">
      <label>Scan date<select name="origin">${history.slice().reverse().map(r=>`<option value="${U.esc(r.session_date)}" ${r===initial?'selected':''}>${U.esc(r.session_date)} · ${points(r.scores[0])} / ${points(r.scores[1])}</option>`).join('')}</select></label>
      <label>Holding period<select name="days">${[1,7,42].map(n=>`<option value="${n}" ${n===initialDays?'selected':''}>${n===1?'Intraday':n+' sessions'}</option>`).join('')}</select></label>
      <label>Actual fill date<input type="date" name="fillDate" max="${U.esc(data.completedSessions.at(-1)||'')}"></label>
      <label>Fill price ₹<input name="price" type="number" step="any" min="0.0001" placeholder="Next open"></label>
      <label>Loss alert %<input type="number" name="limit" step="any" min="0.01" placeholder="Optional"></label>
      <button type="submit">Track this signal</button><button type="button" data-clear>Stop tracking</button>
    </form><div role="status" data-result></div>
    <p class="small muted">${U.esc(data.reviewSource||"NSE exchange prices")} · End-of-day review only. Net move assumes 0.50% round-trip costs. Worst move and loss alerts use adjusted session extremes before costs, with the fill-day close for actual entries. Alerts appear here after refresh. Bearish moves exclude borrowing costs.</p>
    <details><summary>Published scores and times · ${history.length} scans</summary>
    ${U.table(['NSE close','Published IST','Short','Positional','Turnover ₹ cr'],history.slice().reverse().map(r=>[r.session_date,new Date(r.published_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}),points(r.scores[0]),points(r.scores[1]),r.scores[2]??'—']))}</details></div>`;
  const form=host.querySelector('form'), fields=form.elements, output=host.querySelector('[data-result]');
  const clear=host.querySelector('[data-clear]');
  clear.hidden=!saved;
  if(saved && saved.origin!==initial.session_date){
    output.textContent='The tracked scan is outside the available 90-scan history.';
    fields.origin.value='';
  }else{
    for(const key of ['fillDate','price','limit'])fields[key].value=saved?.[key]||'';
  }
  function update(save=false){
    const values=Object.fromEntries(new FormData(form));
    const origin=history.find(r=>r.session_date===values.origin);
    if(!origin)return;
    if(Boolean(values.fillDate)!==Boolean(values.price) || !form.checkValidity()){
      output.textContent='Use a valid fill date and price together, or leave both blank.';return;
    }
    const days=Number(values.days),column=days===42?1:0;
    const result=measurePosition(data,origin,days,values.fillDate,Number(values.price),Number(values.limit));
    const latest=history.at(-1);
    const state=transition(origin.scores[column],latest.scores[column]);
    const first=result.firstBreak;
    const alerts=[result.breach?'Loss threshold reached on '+result.breach:null,
      first?'Original direction first lost on '+first.session_date+' (published '+new Date(first.published_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST)':null].filter(Boolean);
    const title=points(origin.scores[column])+' → '+points(latest.scores[column])+' pts · '+state+' · '+result.status;
    output.innerHTML='<p><strong>'+U.esc(title)+'</strong></p>'+alerts.map(a=>'<p class="negative">'+U.esc(a)+'</p>').join('')+
      (result.entry?U.table(['Entry','Price','Through','Sessions','Net move','Worst observed move'],[[result.start,rupees(result.entry),result.asOf,result.elapsed+' / '+days,pct(result.net),pct(result.worst)]]):'');
    const trackable=direction(origin.scores[column]) && (result.entry || (!values.fillDate && result.status.startsWith('Waiting')));
    if(save && trackable){
      try {
        localStorage.setItem(storageKey(data.symbol),JSON.stringify({...values,days,score:origin.scores[column]}));
        clear.hidden=false;host.dispatchEvent(new Event('trackingchange'));
        output.insertAdjacentHTML('beforeend','<small>Tracking this signal on this browser.</small>');
      }catch{output.insertAdjacentHTML('beforeend','<small>Browser storage unavailable.</small>');}
    }
  }
  form.oninput=()=>update();
  form.onsubmit=e=>{e.preventDefault();update(true);};
  clear.onclick=()=>{
    try{localStorage.removeItem(storageKey(data.symbol));clear.hidden=true;host.dispatchEvent(new Event('trackingchange'));output.textContent='Tracking stopped.';}
    catch{output.textContent='Browser storage unavailable.';}
  };
  update();
}
