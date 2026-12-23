import * as U from '/ui.js';
import * as D from '/data.js';
import {closed,day,sweep,readSetup,riskPlan} from './chart-review-core.js';
import {replay} from './chart-replay.js';
const fmt=n=>Number.isFinite(n)?U.num(n,2):'—';
const keyFor=(symbol,frame)=>'samatva:close-alert:'+symbol+':'+frame;
function history(rows,current,frame){
 const samples=[];
 for(let i=20;i+5<rows.length;i++){
  const s=readSetup(rows.slice(i-20,i+1),frame);
  if(!s||!current.side||s.pattern!==current.pattern||s.trend!==current.trend||s.event?.side!==current.event?.side)continue;
  if(rows[i+1].o>0)samples.push(100*(rows[i+5].c/rows[i+1].o-1)*s.side-.5);
  i+=4;
 }
 return samples.length<10?samples.length+' prior matches · too few for a rate':samples.length+' samples · '+fmt(samples.filter(x=>x>0).length*100/samples.length)+'% positive · '+fmt(samples.reduce((a,b)=>a+b,0)/samples.length)+'% mean';
}
export function mountCoach(host,{anchorAt,bars,symbol,frame,intraday,asOf,benchmark,redraw,paneHeight,volumeHeight,saveLayout,loadLayout}){
 const getBars=()=>bars().filter(closed),basis=intraday?'intraday':frame;
 const box=document.createElement('div');box.className='cr-tools';
 box.innerHTML='<div class="cr-actions"><button data-check>Setup review</button><button data-replay>Replay</button><button data-risk>Risk ruler</button><button data-events-panel>Events</button><button data-alert>Alerts</button><button data-save>Layouts</button><span role="status"></span></div><div data-contents hidden></div><dialog class="cr-replay"></dialog>';
 host.querySelector('.chart-series-legend').before(box);
 const get=s=>box.querySelector(s),panel=get('[data-contents]'),dialog=get('dialog'),notice=get('[role=status]');
 const status=t=>notice.textContent=t;
 let mode='',revision=0,lines=null,handles=[],disposed=false;
 const label=(a,b)=>'<div><small>'+U.esc(a)+'</small><strong>'+U.esc(b)+'</strong></div>';
 const latest=()=>readSetup(getBars(),basis);
 const alertKey=keyFor(symbol,frame);
 function checkAlert(){
  if(asOf)return;
  try{
   const a=JSON.parse(localStorage.getItem(alertKey)),s=latest();
   if(!a||!s||s.b.t<=a.last)return;
   const hit=a.type==='sweep'?s.event?.title:a.type==='break'?s.pattern.startsWith('Close')&&s.pattern:a.type==='volume'?s.volume>=2&&'Volume ≥ 2×':a.type==='above'?s.b.c>a.level&&'Close above '+a.level:s.b.c<a.level&&'Close below '+a.level;
   a.last=s.b.t;
   if(hit){a.hit=hit+' · '+day(s.b.t);status(a.hit);U.toast(symbol+' · '+a.hit)}
   localStorage.setItem(alertKey,JSON.stringify(a));
  }catch{}
 }
 function risk(){
  const s=latest();if(!s)return;
  const price=s.b.c,unit=s.b.atr>0?s.b.atr:Math.max(.01,(s.ceiling-s.floor)/6);
  if(!lines)lines={entry:price,stop:Math.max(.01,price-unit),target:price+2*unit};
  panel.innerHTML='<div class="cr-inputs">'+Object.entries(lines).map(([k,v])=>'<label>'+k+' ₹<input type="number" min="0.01" step="0.01" data-line="'+k+'" value="'+v.toFixed(2)+'"></label>').join('')+'<button data-reverse>Flip side</button><button data-clear>Remove</button><b data-plan></b></div><p>Hypothetical prices. Drag the price label on the left or edit a value. Costs, gaps and slippage are excluded. No order is sent.</p>';
  for(const input of panel.querySelectorAll('[data-line]'))input.oninput=()=>{lines[input.dataset.line]=input.valueAsNumber;plan();redraw()};
  get('[data-reverse]').onclick=()=>{lines={entry:lines.entry,stop:2*lines.entry-lines.stop,target:2*lines.entry-lines.target};risk()};
  get('[data-clear]').onclick=()=>{lines=null;open('');redraw()};
  plan();redraw();
 }
 function plan(){
  const out=get('[data-plan]');if(!out||!lines)return;
  const r=riskPlan(lines.entry,lines.stop,lines.target);
  out.textContent=r?r.side+' · ₹'+fmt(r.risk)+' risk per share · '+fmt(r.multiple)+'R reward':'Use positive prices with entry between stop and target';
 }
 async function checkDepth(out,id){
  out.textContent='Requesting three fresh Upstox depth snapshots…';
  const valid=()=>!disposed&&revision===id&&out.isConnected&&!document.hidden;
  try{
   const [{sampleDepth},{inspectDepth}]=await Promise.all([import('./order-pressure.js'),import('./depth-quality.js')]);
   const samples=new Map();
   let result;
   for(let i=0;i<3;i++){
    if(i)await new Promise(done=>setTimeout(done,1600));
    if(!valid()){out.textContent='Sampling stopped.';return}
    const data=await D.api('upstox/order-pressure?scope=nse&compact=1&fresh=1');
    if(!data.marketOpen){out.textContent='Market closed or unverified · No depth confirmation.';return}
    const row=data.rows?.find(r=>r.symbol===symbol);
    const age=Date.now()-Date.parse(row?.asOf);
    if(!row?.rankable||!(row.capRank>=1&&row.capRank<=500)||!Number.isFinite(age)||age>15000||age< -2000||!Number.isFinite(row.book)){
     out.textContent='Fresh eligible depth unavailable.';return
    }
    const check=inspectDepth(row);
    if(check.error){out.textContent=check.error;return}
    result=sampleDepth(samples,{...row,...check});
    if(!result.rankable){out.textContent='Depth timestamps out of sequence.';return}
   }
   if(!valid()){out.textContent='Sampling stopped.';return}
   const text=(result.pressure===1?'Persistent bids':result.pressure===-1?'Persistent offers':'No persistent pressure')+' · Total '+fmt(result.book*100)+'% · Top five '+fmt(result.fiveLevelImbalance*100)+'% · '+fmt(result.spreadBps)+' bps · '+U.time(result.asOf);
   const expiry=Date.parse(result.asOf)+15000-Date.now();
   out.textContent=expiry>0?text:'Depth expired';
   setTimeout(()=>{out.textContent='Depth expired · Refresh for a new check.'},Math.max(0,expiry));
  }catch(e){out.textContent=e.status===401?'Connect Upstox in Data sources.':'Depth unavailable. No confirmation.'}
 }
 async function review(s,id){
  const rows=getBars(),ev=s.event;
  const m=new Map((benchmark||[]).map(r=>[day(r.t),r.c])),v=m.get(day(s.b.t)),u=m.get(day(rows.at(-21).t));
  const rel=u>0&&v>0?100*(s.b.c/rows.at(-21).c-v/u):null;
  panel.innerHTML='<div class="cr-grid">'+label('Closed bar · '+(intraday?U.time(new Date(s.b.t).toISOString()):day(s.b.t)),s.pattern)+label('Sweep · close confirmed',ev?ev.title+' · '+ev.labels:'None on this bar')+label('Prior range · 20 bars',fmt(s.floor)+' – '+fmt(s.ceiling))+label('Range contraction · 5 vs 15',s.contraction?'Yes · under 75%':'No')+label('Close / EMA 20 / EMA 50',s.trend===1?'Rising alignment':s.trend===-1?'Falling alignment':'Mixed or unavailable')+label('Volume vs prior 20 mean',s.volume?fmt(s.volume)+'×':'Unavailable')+label('Sweep extreme for review',ev?.invalid?'₹'+fmt(ev.invalid):'—')+label('20 bars vs benchmark',intraday||rel==null?'Not compared':fmt(rel)+' pp')+'</div><div data-extra></div>';
  const candidates=rows.slice(-60).filter((x,i,a)=>sweep(x,basis)).reverse().slice(0,4);
  if(candidates.length){
   const strip=document.createElement('div');strip.setAttribute('data-event-list','');
   strip.innerHTML=candidates.map((b,i)=>'<button data-sweep-anchor="'+i+'">VWAP · '+U.esc(sweep(b,basis).labels)+' · '+U.esc(intraday?U.time(new Date(b.t).toISOString()):day(b.t))+'</button>').join('');
   for(const el of strip.children)el.onclick=()=>status(anchorAt(candidates[+el.dataset.sweepAnchor].t)?'Anchored to sweep':'Volume unavailable');
   panel.append(strip);
  }
  if(frame==='daily'){
   panel.insertAdjacentHTML('beforeend','<details><summary>Prior five-session results · '+U.esc(history(rows,s,basis))+'</summary><p>Exploratory only. Same 20-bar break or reversal, EMA alignment and sweep direction. Next open to fifth close in pattern direction, less 0.50 percentage points. Non-overlapping, loaded history only. No borrow costs or stop simulation. Price adjustments may change results.</p></details>');
  }
  const extra=get('[data-extra]');
  if(asOf||frame!=='daily'){extra.textContent='Daily scan comparison is available on current daily charts only.';return}
  extra.textContent='Checking dated NSE evidence…';
  try{
   const d=await D.api('conviction-scan');
   if(id!==revision||disposed)return;
   const r=d.rows?.find(x=>x.symbol===symbol);
   if(!r||d.date!==day(s.b.t)||(d.expectedDate&&d.expectedDate!==d.date)){extra.textContent='WAIT · No matching current NSE scan for this close. Latest scan '+(d.date||'unavailable');return}
   const sector=d.sectors?.find(x=>x.name===r.sector);
   const side=x=>x==='BULLISH'?1:x==='BEARISH'?-1:0;
   const score=x=>fmt(r[x+'Score'])+' pts · '+(r[x+'Bias']||'Unavailable');
   const both=side(r.shortBias)&&side(r.shortBias)===side(r.swingBias)?side(r.shortBias):0;
   const conflict=s.side&&[s.trend,side(r.shortBias),side(r.swingBias),ev?.side].some(x=>x===-s.side);
   const verdict=conflict?'CONFLICT · Directional evidence disagrees':!both||both!==s.side||s.trend!==both||ev?.side===0?'WAIT · No aligned pattern':'REVIEW · Pattern, trend and both horizons align';
   const link=encodeURIComponent(symbol);
   extra.innerHTML='<h3>'+verdict+'</h3><div class="cr-grid">'+label('Intraday – 7 sessions',score('short'))+label('5 – 42 sessions',score('swing'))+label('Nifty / EMA 50',d.macro?.niftyAboveEma50===true?'Above':d.macro?.niftyAboveEma50===false?'Below':'Unavailable')+label('Sector · 1 week',sector&&Number.isFinite(sector.returns?.['1W'])?sector.name+' '+fmt(sector.returns['1W'])+'%':'Unmapped')+label('Delivery / flow',fmt(r.deliveryPct)+(r.deliveryPct!=null?'%':'')+' · '+(r.flowRegime||'—'))+label('Accumulation / distribution',fmt(r.accumulationStreak)+' / '+fmt(r.distributionStreak))+'</div><p>Scan '+U.esc(d.date)+' · Market and flows are context. Depth requires a fresh check. <a href="#conviction?symbol='+link+'">Deep audit ↗</a> '+(r.capRank>0&&r.capRank<=500?'<a href="#money-flow?book='+link+'">Check fresh depth ↗</a>':'')+' <a href="#money-flow?issuer='+link+'">Filings ↗</a></p>';
   if(r.capRank>0&&r.capRank<=500){
    const btn=document.createElement('button'),out=document.createElement('p');
    btn.textContent='Sample depth here';btn.onclick=async()=>{btn.disabled=true;const line=document.createElement('span');out.replaceChildren(line);await checkDepth(line,id);btn.disabled=false};
    extra.append(btn,out);
   }
  }catch{if(id===revision)extra.textContent='WAIT · Scan unavailable. No directional confirmation.'}
 }
 let eventCache=null,markers=[];
 async function showEvents(id){
  if(asOf||frame!=='daily'){panel.textContent='Event overlays require a current daily chart.';return}
  panel.textContent='Loading exchange disclosures…';
  const sym=encodeURIComponent(symbol);
  const [fin,act,calendar]=await (eventCache??=Promise.all([D.api('original-financials?symbol='+sym),D.api('action-review?symbol='+sym),D.api('money-flow?view=events&symbol='+sym)].map(p=>p.catch(()=>null))));
  if(disposed||id!==revision)return;
  const dates=new Map(),rows=getBars();
  for(const r of fin?.rows||[])if(r.frequency==='quarterly'&&r.publishedDate)dates.set(r.publishedDate+'E',{date:r.publishedDate,kind:'E',label:'Results filed'});
  for(const ev of act?.events||[])if(ev.date)dates.set(ev.date+'A',{date:ev.date,kind:'A',label:String(ev.kind||'Corporate action')});
  markers=[];
  for(const item of dates.values()){
   if(item.date<day(rows[0].t))continue;
   const bar=rows.find(b=>day(b.t)>=item.date),next=rows.find(b=>day(b.t)>item.date);
   if(bar)markers.push({...item,t:bar.t,anchor:next?.t});
  }
  markers.sort((a,b)=>b.t-a.t);
  const upcoming=(calendar?.events||[]).filter(e=>e.daysUntil>=0).slice(0,3);
  panel.innerHTML='<p>E · Quarterly filing date　A · Capital action. Dates map to the first available session on or after publication. Select an event to anchor VWAP at the next session after its date.</p><div data-event-list></div><p>'+U.esc([!fin?.rows?.length?'Results unavailable':'Latest loaded filing '+(markers.find(x=>x.kind==='E')?.date||'outside chart'),!act?.exchangeAvailable?'Action feed unavailable':'Exchange actions checked',!calendar?.available?'Calendar unavailable':upcoming.length?upcoming.map(e=>e.date+' '+e.purpose).join(' · '):'No upcoming dates returned'].join(' · '))+'</p><button data-hide-events>Hide markers</button>';
  get('[data-event-list]').innerHTML=markers.slice(0,24).map((m,i)=>'<button data-ev="'+i+'" '+(m.anchor?'':'disabled')+'>'+U.esc(m.label+' · '+m.date)+'</button>').join('')||'No matching events in this window.';
  for(const b of panel.querySelectorAll('[data-ev]'))b.onclick=()=>{const t=markers[+b.dataset.ev].anchor;status(anchorAt(t)?'VWAP from '+day(t):'No usable volume')};
  get('[data-hide-events]').onclick=()=>{markers=[];redraw();open('')};redraw();
 }
 function open(next){
  const id=++revision;
  mode=mode===next?'':next;panel.hidden=!mode;panel.innerHTML='';
  for(const b of box.querySelectorAll('.cr-actions button'))b.setAttribute('aria-pressed',String(!!mode&&b.hasAttribute('data-'+mode)));
  if(!mode)return;
  const s=latest();
  if(mode==='events-panel'){void showEvents(id);return}
  if(mode==='save'){
   panel.innerHTML='<div class="cr-inputs"><label>Template<select>'+['Swing','Intraday','Position'].map(x=>'<option>'+x+'</option>').join('')+'</select></label><button data-store>Save studies</button><button data-load>Load studies</button><label>Volume height<input data-vol type="range" min="32" max="140" value="'+volumeHeight+'"></label><label>Study height<input data-pane type="range" min="46" max="125" value="'+paneHeight+'"></label></div>';
   get('[data-store]').onclick=()=>status(saveLayout(get('select').value));get('[data-load]').onclick=()=>status(loadLayout(get('select').value));
   get('[data-vol]').oninput=e=>{volumeHeight=+e.target.value;redraw(volumeHeight,paneHeight)};
   get('[data-pane]').oninput=e=>{paneHeight=+e.target.value;redraw(volumeHeight,paneHeight)};return;
  }
  if(!s){panel.textContent='At least 21 closed candles required.';return}
  if(mode==='check')void review(s,id);
  if(mode==='risk')risk();
  if(mode==='alert'){
   if(asOf){panel.textContent='Alerts are disabled during replay.';return}
   let a;try{a=JSON.parse(localStorage.getItem(alertKey))}catch{}
   panel.innerHTML='<div class="cr-inputs"><select aria-label="Alert condition"><option value="sweep">Liquidity sweep</option><option value="break">20-bar range break</option><option value="volume">2× volume</option><option value="above">Close above</option><option value="below">Close below</option></select><input aria-label="Price level" type="number" min=".01" step=".01" value="'+s.b.c.toFixed(2)+'"><button data-arm>Save alert</button><button data-remove>Clear</button></div><p>Alt + ↑ / ↓ cycles the watchlist. One local rule per symbol and interval. Checks the newest completed bar when this chart loads or refreshes. No background monitoring. '+U.esc(a?.hit||'')+'</p>';
   if(a){get('select').value=a.type;get('input').value=a.level}
   get('[data-arm]').onclick=()=>{try{const level=get('input').valueAsNumber;if(!(level>0))return status('Enter a valid level');localStorage.setItem(alertKey,JSON.stringify({type:get('select').value,level,last:s.b.t}));status('Alert saved')}catch{status('Storage unavailable')}};
   get('[data-remove]').onclick=()=>{localStorage.removeItem(alertKey);status('Alert cleared');open('')};
  }
 }
 for(const k of ['risk','alert','save','check','events-panel'])get('[data-'+k+']').onclick=()=>open(k);
 get('[data-replay]').onclick=()=>{const rows=getBars();if(rows.length<22)return status('Load at least 22 closed bars');replay(dialog,rows,symbol,basis)};
 checkAlert();
 return {draw(ctx,y,left,right,top,h,data,x){
  if(markers.length){
   ctx.save();ctx.font='bold 11px monospace';ctx.textAlign='center';let last=-50;
   data.forEach((r,i)=>{const m=markers.find(a=>a.t===r.t);if(!m||x(i)-last<18)return;
    last=x(i);ctx.fillStyle='#f2b952';ctx.fillRect(last-7,top+h-16,14,14);ctx.fillStyle='#0d1014';ctx.fillText(m.kind,last,top+h-5)});
   ctx.restore();
  }
  handles=[];if(!lines)return;
  ctx.save();ctx.font='bold 12px monospace';ctx.textAlign='left';
  for(const [k,color] of [['entry','#e6ac50'],['stop','#f16b75'],['target','#38cd8a']]){
   const py=y(lines[k]);if(!Number.isFinite(py)||py<top||py>top+h)continue;
   handles.push({k,py});ctx.fillStyle=ctx.strokeStyle=color;ctx.setLineDash([5,4]);ctx.beginPath();ctx.moveTo(left,py);ctx.lineTo(right,py);ctx.stroke();
   ctx.fillRect(left,py-9,123,18);ctx.fillStyle='#080c11';ctx.fillText(k+' '+fmt(lines[k]),left+4,py+4);
  }
  ctx.restore();
 },pick(x,y){return mode==='risk'&&x<145&&handles.find(h=>Math.abs(y-h.py)<=9)?.k},
 move(k,v){if(!lines||!(v>0))return;lines[k]=+v.toFixed(2);const input=get('[data-line='+k+']');if(input)input.value=lines[k];plan()},
 close(){disposed=true;if(dialog.open)dialog.close();box.remove()}};
}
