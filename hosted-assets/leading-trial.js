import {shortlist} from './shortlist.js'
import {inspectTrial} from './evidence-view.js'
import * as D from '/data.js'
import {esc} from '/ui.js'
import {trialFiles,importTrial,evaluateTrial} from './trial-engine.mjs'
const e=x=>esc(String(x??'—')), n=(x,d=2)=>Number.isFinite(x)?x.toLocaleString('en-IN',{maximumFractionDigits:d}):'—'
const pct=x=>Number.isFinite(x)?n(x)+'%':'—'
const signed=x=>`<span class="${x>0?'positive':x<0?'negative':''}">${pct(x)}</span>`
const dateNow=()=>new Date(Date.now()+19800000).toISOString().slice(0,10)
let current,request,linkedFolder,checked=0
async function getTrial(force=false){
 if(!force&&current&&Date.now()-checked<90000)return current
 if(current?.local)return current
 if(!request)request=D.api('leading-edge').then(x=>{
   checked=Date.now()
   if(current?.local)return current
   if(current&&current.date>x.date)throw Error('Older report withheld')
   if(current&&current.date===x.date&&current.synced===x.synced)return current
   return current=evaluateTrial(x)
  }).finally(()=>request=null)
 return request
}
function table(headers,rows){
 return `<div class="rx-table" tabindex="0"><table><thead><tr>${headers.map(h=>'<th>'+e(h)+'</th>').join('')}</tr></thead><tbody>${rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`
}
function details(r,data){
 const p=r.pos,v=r.vcp,sym=encodeURIComponent(r.symbol)
 const cell=(label,value)=>'<div><small>'+label+'</small><b>'+value+'</b></div>'
 const methods=[r.risk&&'Risk First',r.logistic&&'Logistic',r.confirmed&&'VCP'].filter(Boolean)
 return `<div class="le-detail">
 <div class="le-title"><strong>${e(r.symbol)} · ₹${n(r.close)}</strong><small>${e(data.date)} · ${e(r.industry)}</small></div>
 ${inspectTrial(r,data.date)}
 <div class="le-grid">
 ${cell('Swing filters',methods.join(' / ')||'No pass')}
 ${cell('Uncalibrated score / cutoff',pct(r.stat_win_prob)+' / '+pct(r.model_cutoff_prob))}
 ${cell('Quality',e(r.quality_check))}
 ${cell('Sector',e(r.rrg_quadrant))}
 ${cell('Futures',e(r.fo_label).replaceAll('_',' '))}
 ${cell('Median turnover · 50d','₹'+n(r.turnover50_cr)+' Cr')}
 </div>
 ${p?`<h4>Positional · ${r.slot?'Research basket #'+r.slot:r.positional?'Qualified outside basket':'Watch only'}</h4>
 <div class="le-grid">${cell('P7 / rank',n(p.pos_score,3)+' / #'+n(p.p7_rank))}${cell('Relative strength · 63 / 126 / 252d',[p.rs63_pp,p.rs126_pp,p.rs252_pp].map(x=>n(x,1)).join(' / ')+' pp')}${cell('Volatility · 63d',pct(p.vol63_pct))}${cell('CMF · 20d',n(r.cmf20,3))}${cell('Entry band',n(p.entry_trigger)+' – '+n(p.entry_cap))}${cell('Stop / trail trigger',n(p.stop_loss_ref)+' / '+n(p.trail_trigger_ref))}</div>
 <small>${[!data.macro&&'Macro filter closed',!p.pos_quality_ok&&'Quality or event risk',p.is_stretched&&'Extended',r.earnings_soon&&'Earnings approaching',p.rev_shrink&&'Revenue contraction'].filter(Boolean).join(' · ')}</small>`:''}
 ${v?`<h4>VCP · ${e(v.stage)}</h4><p>${e(v.reason)} · Mother candle ${e(v.mother)} · ${n(v.inside)} inside sessions</p>
 <div class="le-grid">${cell('Floor / pivot',n(v.floor)+' / '+n(v.pivot))}${cell('Dry volume / range',n(v.dry)+'× / '+n(v.squeeze)+'×')}${cell('RVOL / delivery',n(v.rvol)+'× / '+n(v.delivery_ratio)+'×')}${cell('Accumulation / distribution',n(v.accum)+' / '+n(v.dist))}</div>`:''}
 ${r.pullback?'<p>Pullback watch · '+n(r.pullback.pullback_zone_low)+' – '+n(r.pullback.pullback_zone_high)+'</p>':''}
 <p>${e(r.setup_type).replaceAll('_',' ')} · Swing reference ${n(r.entry_trigger)} – ${n(r.entry_cap)} · Stop ${n(r.stop_loss)} · First target ${n(r.exit_primary)}</p>
 <small>Unmet checks across methods · ${e(r.failed_checks||'None recorded')}</small>
 <div class="actions"><a href="#fundamentals?panel=evidence&symbol=${sym}">Evidence lab ↗</a><a href="#conviction?symbol=${sym}">Deep audit ↗</a><a href="#breakout-radar?symbol=${sym}">Breakout ↗</a><a href="#technicals?symbol=${sym}">Chart ↗</a><a href="#exchange-of-hands?symbol=${sym}">Ownership ↗</a></div></div>`
}
export async function trialBaskets(){
 const data=await getTrial()
 return [
  ['le-p7','P7 research basket',r=>r.slot],
  ['le-vcp','VCP watch',r=>r.vcp],
  ['le-swing','Confirmed swing',r=>r.risk||r.logistic||r.confirmed]
 ].map(([id,label,test])=>({id,label:label+' · '+data.date,symbols:data.rows.filter(test).sort((a,b)=>a.slot-b.slot).map(r=>r.symbol)}))
}
export async function trialContext(host,symbol,date){
 if(!host)return
 const id=host.dataset.lookup=symbol+'|'+(date||'')
 try{
  const data=await getTrial()
  if(!host.isConnected||host.dataset.lookup!==id)return
  const r=data.rows.find(x=>x.symbol===symbol)
  const status=date&&date!==data.date?' · Different session':data.date!==dateNow()?' · Historical':''
  host.innerHTML=`<details class="card pad le-context"><summary>Leading Edge · ${e(data.date)}${status} · ${r?([r.slot?'Basket #'+r.slot:r.pos?'P7 watch':'',r.vcp?.stage,r.risk&&'Risk First',r.logistic&&'Logistic'].filter(Boolean).map(e).join(' · ')||'No match'):'Outside trial'}</summary>${r?details(r,data):''}<a href="#conviction?view=leading">All Leading Edge results ↗</a></details>`
 }catch{if(host.dataset.lookup===id)host.textContent='Leading Edge report unavailable.'}
}
function performance(data){
 const rows=data.results.filter(r=>r.window==='Full_OOS')
 if(!rows.length)return '<p>No out-of-sample report available.</p>'
 return `<details class="le-method"><summary>Walk-forward results and methodology</summary>
 <p>Trial replay · ${e(rows[0].start_date)} to ${e(rows[0].end_date)} · 0.40% round trip · Nifty 500 TRI CAGR ${pct(rows[0].tri_cagr_pct)}</p>
 ${table(['Model','Trades','Win rate','Profit factor','CAGR','Max drawdown'],rows.map(r=>[e(r.model).replaceAll('_',' '),n(r.trades),pct(r.win_rate_pct),n(r.profit_factor),signed(r.cagr_pct),signed(r.max_drawdown_pct)]))}
 <p>Historical simulation from the trial. Current quality and derivatives filters were unavailable historically. The universe can have survivorship bias. The positional replay and live trial use different trailing-stop activation rules.</p>
 <p><b>P7</b> ranks 126- and 252-session excess returns adjusted for volatility and consistency. Candidates require a leading sector, positive 63/126/252-session strength, close above EMA 50 above EMA 200, CMF above 0.03 and a close within 15% of the prior yearly high. Composite ranking also accounts for quality, flows and event risk.</p>
 <p><b>Research basket</b> takes up to six qualified candidates with two per sector when the macro filter passes. It excludes stretched setups, near earnings and quality exceptions. It ignores personal holdings.</p>
 <p><b>Risk First</b> requires a fresh eligible setup, sector and market approval, stop within 2.4 ATR, first target covering risk and the training cutoff. <b>Logistic</b> uses the broader swing rules and a 21-session limit. The displayed model score was trained on longer trades. It is not a calibrated 21-session forecast.</p>
 <p><b>VCP</b> tracks contractions inside a mother candle. Dry volume ≤0.65× precedes a break above its high. Confirmation requires RVOL ≥1.5×, delivery ≥1.2×, a strong close, positive CMF and accumulation at least matching distribution. A standalone VCP is for review.</p></details>`
}
export function mountTrial(host,ctx,capFor){
 let data,mode='P7',page=0,selected='',folder=linkedFolder,busy=false,lastStamp='',disposed=false
 host.innerHTML=`<section class="rx le-panel card pad">
 <div class="le-title"><h2>Leading Edge</h2><small data-le-date>Loading trial reports…</small><button data-le-refresh>Refresh</button></div>
 <div data-shortlist></div><details class="le-method"><summary>Update from trial output</summary>
 <p>Completed reports sync from the desktop. The date shown is the report session. For a local override, use the files below. Select the trial’s output folder to follow new runs every two minutes while this panel is visible, or select the six files together. Local updates stay in this browser tab until reload.</p>
 <p>${trialFiles.join(' · ')}</p>
 <div class="actions"><button data-folder>Connect output folder</button><button data-select>Select files</button><input type="file" hidden multiple accept=".csv,.json"></div></details>
 <p data-le-notice role="status"></p>
 <details data-le-body hidden><summary>Browse screener results</summary><div class="le-filters" role="group" aria-label="Leading Edge screens"></div>
 <div class="le-tools"><input type="search" placeholder="Search stock or sector" aria-label="Search Leading Edge"><select aria-label="Market cap"><option value="">All caps</option><option value="large">Large</option><option value="mid">Mid</option><option value="small">Small</option><option value="unclassified">Unclassified</option></select><label><input type="checkbox"> Basket only</label></div>
 <div class="le-scan-links"><a href="#breakout-radar?trial=le-p7">Scan P7 basket ↗</a><a href="#breakout-radar?trial=le-vcp">Scan VCP watch ↗</a></div><button data-jump>Review shortlist ↑</button><div data-le-rows></div><div data-le-detail></div><div data-le-results></div></details></section>`
 const get=s=>host.querySelector(s),note=get('[data-le-notice]'),search=get('[type=search]'),cap=get('select'),basket=get('[type=checkbox]'),input=get('[type=file]')
 const checks=shortlist(get('[data-shortlist]'),ctx)
 function render(){
  if(!data||disposed)return
  const rows=data.rows,query=search.value.trim().toLowerCase()
  const filters={'P7':r=>r.pos,'VCP':r=>r.vcp,'Risk First':r=>r.risk,'Logistic':r=>r.logistic,'Pullbacks':r=>r.pullback,'Audit':()=>true}
  const base=rows.filter(r=>(!query||(r.symbol+' '+r.company+' '+r.industry).toLowerCase().includes(query))&&(!cap.value||capFor(r.symbol)===cap.value)&&(!basket.checked||r.slot))
  get('.le-filters').innerHTML=Object.entries(filters).map(([k,f])=>`<button data-mode="${k}" aria-pressed="${mode===k}">${k}<b>${base.filter(f).length}</b></button>`).join('')
  const matched=base.filter(filters[mode]).sort((a,b)=>mode==='P7'?(a.slot||99)-(b.slot||99)||Number(b.positional)-Number(a.positional)||b.pos.pos_composite_score-a.pos.pos_composite_score:mode==='VCP'?Number(b.confirmed)-Number(a.confirmed)||Number(b.vcp.stage==='Dry watch')-Number(a.vcp.stage==='Dry watch')||a.vcp.dry-b.vcp.dry:b.swing_priority_score-a.swing_priority_score)
  const headers=mode==='P7'?['Basket','Composite','P7 rank','RS 126d','RS 252d']:mode==='VCP'?['Stage','Pivot','Dry vol','RVOL','Delivery']:['Setup','Model score','Cutoff','Quality','Sector']
  page=Math.max(0,Math.min(page,Math.ceil(matched.length/15)-1))
  const list=matched.slice(page*15,page*15+15)
  get('[data-le-rows]').innerHTML=!list.length?'<p>No matches. Check the Audit screen for unmet conditions or clear the filters.</p>':table(['Check','Stock','Close',...headers,'Cap'],list.map(r=>[
   '<button data-add="'+e(r.symbol)+'" aria-label="Add '+e(r.symbol)+' to shortlist">'+(checks.has(r.symbol)?'✓ Added':'+ Add')+'</button>',
   `<button class="le-stock" data-symbol="${e(r.symbol)}" aria-expanded="${selected===r.symbol}">${e(r.symbol)}</button>`,n(r.close),
   ...(mode==='P7'?[r.slot?'#'+r.slot:r.positional?'Qualified':'Watch',n(r.pos.pos_composite_score,1),n(r.pos.p7_rank),n(r.pos.rs126_pp)+' pp',n(r.pos.rs252_pp)+' pp']:mode==='VCP'?[e(r.vcp.stage),n(r.vcp.pivot),n(r.vcp.dry)+'×',n(r.vcp.rvol)+'×',n(r.vcp.delivery_ratio)+'×']:[e(r.setup_type).replaceAll('_',' '),pct(r.stat_win_prob),pct(r.model_cutoff_prob),e(r.quality_check),e(r.rrg_quadrant)]),e(capFor(r.symbol))
  ]))+`<div class="le-title"><small>${page*15+1}–${page*15+list.length} of ${matched.length} · Select a stock for evidence</small><button data-step="-1" ${!page?'disabled':''}>Previous</button><button data-step="1" ${(page+1)*15>=matched.length?'disabled':''}>Next</button></div>`
  const row=list.find(r=>r.symbol===selected)
  get('[data-le-detail]').innerHTML=row?details(row,data):''
 }
 function show(next){
  if(disposed)return
  data=next
  checks.report(data)
  get('[data-le-date]').textContent=(data.local?(folder?'Folder connected':'Local') :data.synced?'Cloud sync':'Backup copy')+' · '+data.date+(data.date===dateNow()?'':' · Historical')+' · '+data.rows.length+' stocks · Macro '+(data.macro?'open':'closed')
  get('[data-le-body]').hidden=false
  get('[data-le-results]').innerHTML=performance(data)
  note.textContent=(data.synced?'Last upload '+new Date(data.synced).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST · ':'')+(data.date!==dateNow()?'Check the session before using historical signals. ':'')+'Caps use the terminal directory. Pullbacks include unconfirmed coils.'
  render()
 }
 async function refresh(files){
  if(busy||disposed)return
  busy=true
  try{
   if(folder&&!files)files=await Promise.all(trialFiles.map(async k=>(await folder.getFileHandle(k)).getFile()))
   if(!files){const next=await getTrial(true);if(next!==data||note.textContent.startsWith('Report update failed'))show(next);return}
   const source=trialFiles.map(k=>Array.from(files).find(x=>x.name===k))
   if(source.some(x=>!x||x.size>12000000))throw Error('Select all six trial files from one completed run.')
   const stamp=source.map(x=>x.lastModified+'-'+x.size).join(',')
   if(folder&&stamp===lastStamp)return
   const raw=Object.fromEntries(await Promise.all(source.map(async x=>[x.name,await x.text()])))
   const next=evaluateTrial(importTrial(raw))
   if(disposed)return
   if(data&&next.date<data.date)throw Error('Older report. Keeping the newer session.')
   linkedFolder=folder;current={...next,local:true}
   lastStamp=stamp
   show(current)
  }catch(err){note.textContent='Report update failed. '+err.message+(data?' Showing '+data.date+'.':'')}
  finally{busy=false}
 }
 get('[data-folder]').hidden=!window.showDirectoryPicker
 get('[data-folder]').onclick=async()=>{try{folder=await window.showDirectoryPicker({mode:'read'});lastStamp='';await refresh()}catch(err){if(err.name!=='AbortError')note.textContent='Choose the six files instead.'}}
 get('[data-select]').onclick=()=>input.click()
 input.onchange=()=>{if(input.files.length){linkedFolder=folder=null;refresh([...input.files]);input.value=''}}
 get('[data-le-refresh]').onclick=()=>refresh()
 let filterTimer=0
 for(const field of [cap,search,basket])field.oninput=()=>{
  clearTimeout(filterTimer)
  const delay=field===search?140:0
  filterTimer=setTimeout(()=>{page=0;selected='';render()},delay)
 }
 get('[data-le-body]').onclick=ev=>{
  const b=ev.target.closest('button')
  if(!b)return
  if(b.hasAttribute('data-jump')){get('[data-shortlist]').scrollIntoView({block:'start'});return}
  if(b.dataset.add){
   b.textContent=checks.add(b.dataset.add)?'✓ Added':'Full'
   return
  }
  if(b.dataset.mode){mode=b.dataset.mode;page=0;selected=''}
  else if(b.dataset.step){page+=Number(b.dataset.step);selected=''}
  else if(b.dataset.symbol)selected=selected===b.dataset.symbol?'':b.dataset.symbol
  else return
  render()
  if(selected)get('[data-le-detail]').scrollIntoView({block:'nearest'})
 }
 const timer=setInterval(()=>{if((folder||!current?.local)&&!document.hidden&&host.getClientRects().length)refresh()},120000)
 ctx.cleanup(()=>{disposed=true;clearInterval(timer)})
 if(current)show(current)
 refresh()
 return render
}

