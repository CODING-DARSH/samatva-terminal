import {metrics,policy} from './forward-math.js';
import {updateStudyTable} from './study-cache.js';
import * as U from '/ui.js';
import * as D from '/data.js';
import {prepare,evaluate,percent,settle} from './opportunity-core.js';
import {calendarFor} from './review-quality.js';
const e=U.esc, key='samatva:emerging:paper:v1';
// Shortlist and detailed reviews share only the current screen's successful public reads.
export function sharedSources(fetcher){
 const store=new Map();
 const readShared=(path,force=false)=>{
  if(!/^(?:conviction-scan$|pit-equity$|company-profile\?|original-financials\?|money-flow\?view=events(?:&|$))/.test(path))return fetcher(path);
  const prior=store.get(path);
  if(!force&&prior?.until>Date.now())return prior.task;
  const task=Promise.resolve().then(()=>fetcher(path));
  store.set(path,{task,until:Date.now()+90000});
  const forget=()=>{if(store.get(path)?.task===task)store.delete(path)};
  task.then(value=>{if(!value||value.available===false||value.error||value.archive||value.rows?.length===0)forget()},forget);
  if(store.size>50)store.delete(store.keys().next().value);
  return task;
 };
 return {readShared,clear:()=>store.clear()};
}
const saved=()=>{try{const v=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(v)?v:[]}catch{return []}};
const write=a=>{try{localStorage.setItem(key,JSON.stringify(a));return true}catch{return false}};
const final=x=>['Completed','Skipped gap','Invalidated'].includes(x.state);
const paperPolicy=rows=>policy(rows.map(x=>x.mature&&!final(x)?{...x,state:'Missing'}:x));
const label=(x,paused)=>paused&&x.state==='Review'?'Paused · observation only':x.state==='Review'?'Research candidate':x.state==='Pending'?'Financials pending':x.state;
export function mountOpportunities(host,ctx,select,redraw){
 const {readShared,clear}=sharedSources(url=>D.api(url));
 const read=async path=>{try{return await readShared(path)}catch{return null}};
 let version=0,model,entries=[],results=new Map(),busy=false,warning='',filter='Review',page=0;
 host.innerHTML='<section class="dr-review"><header><div><small>NSE EQ · Closing research</small><h2 data-title>Waiting for the exchange report…</h2></div><div class="actions"><select aria-label="Decision status" data-filter><option value="Review">Research candidates</option><option value="Pending">Financials pending</option><option value="Wait">Waiting for evidence</option><option value="Risk">Risk flags</option><option value="All">All screened</option></select><button data-more hidden>Check next six</button></div></header>'+
 '<div class="pad"><div data-stats class="dr-facts"></div><p class="small" data-health role="status"></p><div data-list></div><div class="actions" data-pages hidden><button data-prev>Previous</button><span></span><button data-next>Next</button></div></div>'+
 '<details class="dr-section"><summary><span>Forward paper results · this browser</span><b data-performance>Waiting</b></summary><section data-history></section></details>'+
 '<details class="dr-section"><summary><span>How this shortlist works</span></summary><section><p>All NSE EQ research setups get a first pass. A candidate must beat the Smallcap 250 over five sessions, show two accumulation days or a positive day with at least 40% delivery and 1.25× turnover, and trade at least ₹10 crore now and at the prior median. The downside to the prior breakout high, reclaimed floor or five-session low must be positive and at most 6%.</p><p>Requires a recent contract, agreement or credit filing for manual review, a promoter acquisition report or rising combined FII and DII ownership, and positive sales and profit growth accelerating year over year. The newest comparable quarter may be up to 165 days old. Flagged terms, conflicting prices, bearish readings and imminent high-risk events can block review. Acquisitions may be transfers. Filing summaries can omit conditions. Confirm the original document.</p><p>Research rules are experimental. Candidates have no verified profit probability. Results include disclosures available at review time, including after the reference close. BSE and SME listings remain accessible below.</p></section></details></section>';
 const el=s=>host.querySelector(s);
 function remember(x){
  const a=saved();
  if(a.some(r=>r.symbol===x.symbol&&r.date===model.date))return;
  const overlap=a.some(r=>r.symbol===x.symbol&&!r.overlap&&!r.mature&&!final(r));
  const original=model.map.get(x.symbol);
  a.push({symbol:x.symbol,overlap,date:model.date,at:Date.now(),level:x.level,setup:x.setup,
   shortScore:original?.shortScore,swingScore:original?.swingScore,close:original?.close,
   regime:model.scan?.macro?.niftyAboveEma50===true?'Above 50 EMA':model.scan?.macro?.niftyAboveEma50===false?'Below 50 EMA':'Unknown',state:'Pending',facts:x.facts,url:x.filing?.url});
  if(!write(a))warning='Browser storage unavailable. Paper observations cannot be saved.';
 }
 function history(){
  const a=saved(),closed=a.filter(x=>!x.overlap&&Number.isFinite(x.net)),sum=items=>items.reduce((v,x)=>v+x.net,0);
  const wins=closed.filter(x=>x.net>0),loss=-sum(closed.filter(x=>x.net<0));
  const pf=loss>0?(sum(wins)/loss).toFixed(2):'—';
  const changes=a.filter(r=>!final(r)&&model&&r.date<model.date).map(r=>{
   const latest=results.get(r.symbol);
   const signal=model.map.get(r.symbol);
   const why=model.issues.length?'New evidence incomplete':signal?.close>0&&signal.close<r.level?'Below original level':!latest?'Outside original queue':latest.risk[0]||latest.wait[0]||(latest.state==='Pending'?'New financial check pending':'Still meets research rules');
   return [r.symbol,r.date,U.num(r.level,2),model.date,why];
  });
  const gate=paperPolicy(a),stats=metrics(closed);
  el('[data-performance]').textContent=closed.length+' closed · PF '+pf+(gate.paused?' · Paused':'');
  const note='<p>PF at 1.00% cost '+(stats.stress?.toFixed(2)??'—')+' · worst adverse move '+percent(stats.adverse)+' · '+gate.dates+'/30 mature entry dates. The shortlist pauses when the last 30 dates have results on each day, at least 90% coverage, net PF below 1 and negative average returns in both 15-date halves. Observations continue during a pause. Older records without entry dates are excluded from this rule.</p>';
  el('[data-history]').innerHTML=(changes.length?U.table(['Open study','Origin','Frozen level','Latest scan','Change'],changes):'')+'<p>'+a.length+' saved · '+closed.length+' closed · '+(closed.length?(100*wins.length/closed.length).toFixed(1)+'% wins':'Win rate pending')+' · '+a.filter(x=>x.state==='Unresolved').length+' unresolved · '+a.filter(x=>x.state==='Skipped gap').length+' skipped gaps</p>'+
   '<p>Recorded on this device when the screen runs. Entry at the first NSE open after capture. Skip an opening at or below the frozen level. A close below it exits at the following open, otherwise exit at the fifth close. Deduct 0.50 percentage points round trip. Missing data, corporate actions and locked sessions remain unresolved. Results update on refresh. Repeat calls during an open study are logged and excluded from totals. Stocks can overlap. PF requires a realized loss.</p>'+
   note+(a.length?U.table(['Symbol','Saved IST','Setup','Level ₹','State','Net','Worst move','Short pts','Swing pts','Nifty','Entry','Exit'],a.slice(-30).reverse().map(x=>[x.symbol,new Date(x.at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}),x.setup,U.num(x.level,2),x.state+(x.overlap?' · overlap':''),percent(x.net),percent(x.adverse),x.shortScore,x.swingScore,x.regime,x.entry,x.exit])):'<p>No paper observations yet.</p>');
 }
 async function updateHistory(ok){
  for(const item of saved().filter(x=>!final(x)&&Date.now()-x.at>3600000&&Date.now()-(x.checked||0)>900000).sort((a,b)=>(a.checked||0)-(b.checked||0)).slice(0,8)){
   if(!ok())return;
   const packet=await read('opportunity-outcome?symbol='+encodeURIComponent(item.symbol)+'&at='+item.at);
   if(!ok())return;
   const a=saved(),row=a.find(x=>x.at===item.at&&x.symbol===item.symbol);
   if(!row||final(row))continue;
   const valid=packet?.symbol===row.symbol&&packet.at===row.at&&Array.isArray(packet.days)&&Array.isArray(packet.dates)&&packet.days.length===packet.dates.length&&packet.dates.length<=5&&
    packet.dates.every((d,i)=>typeof d==='string'&&(!i||d>packet.dates[i-1])&&Date.parse(d+'T09:15:00+05:30')>row.at&&Date.parse(d+'T15:30:00+05:30')<=Date.now()&&(!packet.days[i]||packet.days[i].d===d));
   if(valid&&packet.dates.length){
    row.entry=packet.dates[0];
    row.mature=packet.dates.length===5;
   }
   const result=valid?settle(row,packet.days):{state:'Unresolved'};
   if(packet?.calendarPending&&result.state==='Pending')result.state='Calendar pending';
   Object.assign(row,result,{checked:Date.now()});
   if(!write(a))warning='Could not save paper results.';
   if(model)paint();else history();
  }
 }
 function paint(){
  const values=[...results.values()];
  const count=s=>values.filter(x=>x.state===s).length;
  const paused=paperPolicy(saved()).paused;
  const n=paused?0:count('Review'),pending=count('Pending');
  el('[data-title]').textContent=paused?'Shortlist paused · forward losses':!values.length?'No eligible NSE EQ setups':n?n+' research candidate'+(n===1?'':'s'):busy?'Checking financial evidence…':pending?'Review incomplete':model.issues.length?'Evidence unavailable':'No qualifying opportunities';
  el('[data-stats]').innerHTML=[['Screened',values.length],['Research candidates',n],['Financials pending',pending],['Waiting',count('Wait')],['Risk flags',count('Risk')]].map(([k,v])=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>').join('');
  el('[data-health]').textContent=[model.date+' close',...model.issues,warning,paused?'Research tracking continues. See All screened for observations.':n?'Five-check study · Forward performance unverified.':'Choose a status to see what blocked a stock.'].filter(Boolean).join(' · ');
  el('[data-more]').hidden=!pending;el('[data-more]').disabled=busy;
  const all=values.filter(x=>filter==='All'||x.state===filter&&!(paused&&filter==='Review'));
  page=Math.max(0,Math.min(page,Math.ceil(all.length/8)-1));
  const view=all.slice(page*8,page*8+8);
  el('[data-list]').hidden=!view.length&&filter==='Review';
  updateStudyTable(el('[data-list]'),view.length?U.table(['Inspect','Status','Setup','5D lead (pp)','Risk to level','Main finding'],view.map((x,i)=>[U.raw('<button data-pick="'+i+'">'+e(x.symbol)+'</button>'),label(x,paused),x.setup,Number.isFinite(x.lead)?x.lead.toFixed(2):'—',percent(x.distance),x.risk[0]||x.wait[0]||x.filing?.category||'—'])):'<p class="small">'+(filter==='Review'?'Choose a status above to inspect other stocks.':'No matching records.')+'</p>');
  el('[data-list]').onclick=ev=>{const b=ev.target.closest('[data-pick]');if(b)select(view[Number(b.dataset.pick)].symbol)};
  el('[data-pages]').hidden=all.length<=8;
  el('[data-prev]').disabled=page===0;el('[data-next]').disabled=(page+1)*8>=all.length;
  el('[data-pages] span').textContent='Page '+(page+1)+' of '+Math.ceil(all.length/8);
  history();redraw();
 }
 async function check(list,ok){
  if(busy||!ok())return;
  busy=true;paint();
  try{
   for(const r of list){
    if(document.hidden&&!await D.waitUntilVisible())return;
    if(!ok())return;
    const suffix='?symbol='+encodeURIComponent(r.symbol);
    const [financials,profile]=await Promise.all([read('original-financials'+suffix),read('company-profile'+suffix)]);
    if(!ok())return;
    let events=calendarFor(model.calendar,r.symbol,model.date);
    if(!events?.available)events=await read('money-flow?view=events&symbol='+encodeURIComponent(r.symbol));
    if(!ok())return;
    const x=evaluate(r,model,{financials,profile,events});
    results.set(r.symbol,x);
    if(x.state==='Review')remember(x);
    paint();
   }
  }finally{if(ok()){busy=false;paint();}}
 }
 el('[data-filter]').onchange=ev=>{filter=ev.target.value;page=0;if(model)paint()};
 el('[data-prev]').onclick=()=>{page--;paint()};
 el('[data-next]').onclick=()=>{page++;paint()};
 function retain(reason){
  if(!model){unavailable(reason);return}
  version++;busy=false;clear();
  el('[data-title]').textContent='Saved study · '+model.date;
  el('[data-health]').textContent=reason+' · Historical observations only. New checks are paused.';
  el('[data-more]').hidden=true;
  el('[data-filter]').disabled=true;
  el('[data-pages]').hidden=true;
  el('[data-list]').onclick=null;
  for(const b of el('[data-list]').querySelectorAll('button[data-pick]'))b.disabled=true;
 }
 function unavailable(reason){el('[data-title]').textContent=reason||'NSE report unavailable · Refresh to retry'}
 function reset(){
  el('[data-filter]').disabled=false;
  clear();version++;filter='Review';el('[data-filter]').value=filter;model=null;results.clear();entries=[];page=0;busy=false;warning='';
  el('[data-title]').textContent='Waiting for NSE listings…';
  for(const s of ['[data-stats]','[data-health]','[data-list]'])el(s).replaceChildren();
  el('[data-more]').hidden=el('[data-pages]').hidden=true;
  history();
 }
 async function load(report,context){
  const id=version,ok=()=>id===version&&ctx.valid()&&host.isConnected;
  el('[data-title]').textContent='Checking closing scores and filings…';
  void updateHistory(ok);
  const [scan,board,pit,calendar]=await Promise.all(['conviction-scan','filing-watch','pit-equity','money-flow?view=events'].map(read));
  if(!ok())return;
  if(!report.rows.length){el('[data-title]').textContent='NSE returned no rows · Refresh to retry';return}
  model=prepare({date:report.date,context,scan,board,pit,calendar,now:Date.now()});
  entries=report.rows.filter(r=>r.series==='EQ'&&r.state==='Research queue').sort((a,b)=>b.value-a.value);
  for(const r of entries)results.set(r.symbol,evaluate(r,model));
  const batch=()=>check(entries.filter(r=>results.get(r.symbol)?.state==='Pending').slice(0,6),ok);
  el('[data-more]').onclick=()=>void batch();
  await batch();

 }
 return {reset,load,readShared,retain,unavailable,inspect(r,target){
  if(r.exchange!=='NSE'||r.series!=='EQ'){target.textContent='Unified review covers NSE EQ only.';return}
  const x=results.get(r.symbol);
  if(!x){target.textContent=r.state==='Research queue'?'Checking evidence…':'Outside the five-check study.';return}
  const url=x.filing?.url;
  target.innerHTML='<h3>Five checks · '+e(label(x,paperPolicy(saved()).paused))+'</h3>'+x.facts.map(([a,b])=>'<p><strong>'+e(a)+'</strong><br>'+e(b)+'</p>').join('')+
   (x.filing?.note?'<p>'+e(x.filing.note)+'</p>':'')+
   [...x.risk,...x.wait].map(s=>'<p>• '+e(s)+'</p>').join('')+
   (url&&/^https:\/\//.test(url)?'<a target="_blank" rel="noopener noreferrer" href="'+e(url)+'">Original NSE filing ↗</a>':'');
  if(!x.checked&&!busy){
   const btn=document.createElement('button'),id=version;
   btn.textContent='Check company financials';
   btn.onclick=()=>void check([r],()=>version===id&&ctx.valid()&&host.isConnected);
   target.append(btn);
  }
 }};
}
