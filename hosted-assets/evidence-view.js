import {nearest,windows} from './signal-core.mjs'
import * as D from './data.js'
import {esc as e} from './ui.js'
import {growth,diff,history,matches,horizons,fundamentals,ist} from './evidence-core.js'
import {auditTrial} from './trial-audit.mjs'
const finite=Number.isFinite
const fmt=(x,u='')=>finite(x)?x.toLocaleString('en-IN',{maximumFractionDigits:2})+u:'—'
const signed=(x,u='%')=>'<span class="'+(x>0?'positive':x<0?'negative':'')+'">'+fmt(x,u)+'</span>'
const line=(name,value)=>'<div class="ev-line"><span>'+e(name)+'</span><strong>'+value+'</strong></div>'
const note=s=>'<p>'+e(s)+'</p>'
const table=(heads,rows)=>'<div class="rx-table" tabindex="0"><table><thead><tr>'+heads.map(h=>'<th>'+e(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
export function inspectTrial(r,date,bar){
 const {rows,split,score}=auditTrial(r,date,bar)
 return '<details class="ev-report"><summary>Check the Leading Edge inputs · '+e(date)+'</summary>'+
 line('Reconstructed P7 / reported',fmt(score)+' / '+fmt(r.pos?.pos_score))+
 note('Mean of 126 and 252-session excess returns ÷ max(63-session volatility, 15%) × (0.5 + historical consistency ÷ 200). Inputs use percentage points. Rounded exports can differ. These are component checks, not a replacement for the eligibility, quality or macro filters.')+
 rows.map(([label,value],i)=>(i===split?'<h4>VCP confirmation</h4>':'')+line(label,value===null?'Unknown':value?'Met':'Unmet')).join('')+
 note('VCP requires a prior qualifying formation. Dryness and range contraction alone do not confirm it. No matching report means no independent verification.')+'</details>'
}
function spark(values){
 const a=values.filter(finite)
 if(a.length<2)return ''
 const low=Math.min(...a),range=Math.max(...a)-low
 return '<svg class="ev-spark" viewBox="0 0 300 68" preserveAspectRatio="none" role="img" aria-label="Trend, earliest to latest"><path fill="none" stroke="currentColor" stroke-width="2" d="'+values.map((v,i)=>finite(v)?(finite(values[i-1])?'L':'M')+(4+292*i/(values.length-1))+' '+(range?61-54*(v-low)/range:34):'').join(' ')+'"/></svg>'
}
function changeLog(d,f){
 const key='ev-v2:'+d.symbol+':'+d.scope
 const source={year:f.y?.year,quarter:f.q?.period,owners:f.h?.period}
 const fields={'Profit ₹ Cr':f.y?.profit,'CFO ₹ Cr':f.y?.cfo,'Quarter sales ₹ Cr':f.q?.sales,'FII %':f.h?.fii,'DII %':f.h?.dii,'Promoters %':f.h?.promoters,'P/E':d.metrics?.pe,'ROE %':d.metrics?.roe}
 try{
  const prev=JSON.parse(localStorage.getItem(key)||'null'),items=[]
  if(!f.y&&!f.h&&!f.q)return note('No dated snapshot available.')
  const periods=[f.y?.n,f.q?.n,f.h?.n]
  if(prev&&prev.periods.some((n,i)=>finite(n)&&(!finite(periods[i])||periods[i]<n)))return note('Coverage regressed. Earlier baseline retained.')
  if(prev)for(const [k,v] of Object.entries(fields)){
   const a=prev.fields[k]
   if(finite(v)&&v!==a)items.push(line(k,fmt(a)+' → '+fmt(v)))
  }
  const stamp=Object.values(source).filter(Boolean).join(' · ')
  localStorage.setItem(key,JSON.stringify({fields,periods,stamp,at:new Date().toISOString()}))
  return prev?note('Since '+prev.at.slice(0,10)+' UTC · '+prev.stamp+' → '+stamp)+(items.join('')||note('No changed numeric fields observed.')):note('First visit saved on this device. Return to compare reported metrics.')
 }catch{return note('Device comparison unavailable.')}
}
function bridge(y){
 if(![y?.profit,y?.cfo,y?.fcf].every(finite))return ''
 const values=[0,y.profit,y.cfo,y.fcf,0],lo=Math.min(...values),scale=Math.max(...values)-lo||1
 const labels=['Profit','To operating cash','To free cash','Free cash flow']
 return '<h4>Cash bridge · ₹ Cr</h4>'+labels.map((k,i)=>{
  const a=values[i],b=values[i+1],v=i===3?a:b-a
  return line(k,signed(v,''))+'<div style="height:7px;background:var(--t-rule)"><div style="height:100%;margin-left:'+100*(Math.min(a,b)-lo)/scale+'%;width:'+100*Math.abs(b-a)/scale+'%;background:var(--ab-'+(v<0?'bear':'bull')+')"></div></div>'
 }).join('')+note('Middle bars show computed differences between reported totals.')
}
function review(d,f){
 const {bank,y,py,q,pq,h,ph}=f
 const m=d.metrics||{},b=d.bankMetrics||{}
 return note((d.scope||'Scope unavailable')+' · '+(y?.year||'Annual period unavailable')+' · '+(d.cap?.type||'Unclassified'))+
 line('Sales growth · year',signed(f.sales))+line('Profit growth · year',signed(f.profit))+
 line('Quarterly profit YoY · '+(q?.period||'—'),signed(growth(q?.profit,pq?.profit)))+
 (bank?line('NIM / credit cost',fmt(b.nim,'%')+' / '+fmt(b.credit,'%'))+line('Provision coverage',fmt(b.coverage,'%'))+note(d.basis||'Financial sector. Industrial cash tests suppressed.'):
 bridge(y)+line('Operating cash / profit',fmt(f.conversion,'×'))+line('Cash growth · year',signed(f.cash))+line('Debt / equity',y?.equity>0&&finite(y.debt)?fmt(y.debt/y.equity,'×'):'—'))+
 line('P/E · positive only',m.pe>0?fmt(m.pe,'×'):'—')+line('FII change · '+(h?.period||'—'),signed(diff(h?.fii,ph?.fii),' pp'))+
 '<h4>Items to investigate</h4>'+ (f.warnings.map(note).join('')||note('No flags from comparable inputs. Missing fields remain untested.'))+
 '<details><summary>Calculation trail</summary>'+table(['₹ Cr',py?.year||'Prior',y?.year||'Current'],['sales','profit','cfo','fcf','equity','debt'].map(k=>[k,fmt(py?.[k]),fmt(y?.[k])]))+
 note('Growth = current ÷ positive prior − 1, same month one year earlier. Holdings changes use the prior quarter in percentage points. Thresholds are review prompts. Missing or duplicate periods suppress comparisons. Period ends are not filing dates.')+'</details>'
}
function owners(f){
 const fields=['fii','dii','promoters','public','government']
 return note('Reported ownership · % of shares. Each bar has a 100% scale. Unreported categories remain blank.')+
 f.holders.map(r=>'<div class="ev-hold"><b>'+e(r.period)+'</b><div>'+fields.map((k,i)=>finite(r[k])&&r[k]>=0&&r[k]<=100?'<i style="width:'+r[k]+'%;background:var(--ev'+i+')" title="'+k+' '+fmt(r[k],'%')+'"></i>':'').join('')+'</div></div>').join('')+
 table(['Group',f.ph?.period||'Prior',f.h?.period||'Latest','Δ pp'],fields.map((k,i)=>['<span style="color:var(--ev'+i+')">●</span> '+k.toUpperCase(),fmt(f.ph?.[k]),fmt(f.h?.[k]),signed(diff(f.h?.[k],f.ph?.[k]),'')]))+
 note('A stake change can reflect issuance or reclassification. It does not establish net buying.')
}
function analogs(b){
 const rows=matches(b)
 return note((b.at(-1)?.date||'—')+' · '+b.length+' daily closes · '+rows.length+' comparable periods')+
 spark(b.slice(-90).map(r=>r.c))+
 (rows.length?table(['Signal',...horizons.map(h=>h+'d')],rows.map(x=>[x.date,...x.returns.map(v=>signed(v))])):note('Insufficient history or no close matches.'))+
 '<details><summary>Distance and limitations</summary>'+note('Same stock. Euclidean distance ≤1.5 on 5/20/60-session returns, drawdown from the 20-close high and 20-day RMS return scaled by 4/8/15/8/2 percentage points. Nearest first, at least 90 sessions apart. Gross close-to-close outcomes. Gaps over seven days or moves above 35% invalidate affected windows. Adjustment quality and smaller gaps remain unverified. No probability implied.')+'</details>'
}
function timeline(rows,b){
 const events=rows.slice().sort((a,b)=>String(b.disclosed||b.date).localeCompare(String(a.disclosed||a.date))).slice(0,40)
 const prices=b.slice(-126)
 const markers=events.map((r,i)=>{
  const j=prices.findIndex(x=>x.date>=r.disclosed)
  if(j<0||prices.length<2||prices[0].date>r.disclosed||events.slice(0,i).some(x=>x.disclosed===r.disclosed))return ''
  return '<button type="button" title="'+e(r.disclosed)+'" aria-label="Events on '+e(r.disclosed)+'" data-event="'+i+'" style="left:'+100*j/(prices.length-1)+'%"></button>'
 }).join('')
 return note('NSE · up to 40 returned events. Gold markers use disclosure dates. Select one to inspect the event.')+
 (prices.length>1?'<div class="ev-prices">'+spark(prices.map(x=>x.c))+markers+'</div>'+note(prices[0].date+' → '+prices.at(-1).date+' · daily closes'):'')+
 (events.length?events.map((r,index)=>{
  const day=r.disclosed
  const i=day?b.findIndex(x=>x.date>=day):-1
  const j=i>=0&&Date.parse(b[i].date)-Date.parse(day)<=4*86400000?i:-1
  return '<details data-row="'+index+'"><summary>'+e((day||r.date||'—')+' · '+r.kind+' · '+(r.side||'Notice'))+'</summary>'+note(r.client||'Undisclosed')+
  (finite(r.qty)?line('Reported quantity',fmt(r.qty)):'')+note('Event '+(r.date||'—')+' · Disclosed '+(day||'unknown'))+
  (j>=0?line('Close '+b[j].date+' → 5 sessions',signed(growth(b[j+5]?.c,b[j].c))):'')+
  (/^https:\/\//.test(r.url)?'<a target="_blank" rel="noopener" href="'+e(r.url)+'">Source ↗</a>':'')+'</details>'
 }).join(''):note('No disclosures returned or coverage unavailable.'))+note('Price context only. Intraday release timing and causal impact are unknown.')
}
export function installEvidence(out,d){
 const host=out.querySelector('[data-fund-panel="evidence"]'),f=fundamentals(d)
 const panels={factors:'Eight research factors',review:'Financial checks',changes:'What changed',owners:'Ownership history',patterns:'Historical matches',events:'Research timeline',trial:'Leading Edge'}
 const key='samatva-evidence-layout'
 let prefs={}
 try{prefs=JSON.parse(localStorage.getItem(key))||{}}catch{}
 const ids=[...new Set([...(Array.isArray(prefs.order)?prefs.order:[]),...Object.keys(panels)])].filter(id=>Object.hasOwn(panels,id))
 host.innerHTML='<div class="ev-tools"><span>Evidence workspace</span><button data-focus>Focus</button><button data-reset>Reset layout</button></div><div class="ev-grid">'+ids.map(k=>'<article class="ev-card" data-item="'+k+'"><header><b>'+panels[k]+'</b>'+[['up','↑'],['down','↓'],['wide','↔'],['fold','−']].map(([a,t])=>'<button title="'+a+' · '+panels[k]+'" aria-label="'+a+' '+panels[k]+'" data-cmd="'+a+'">'+t+'</button>').join('')+'</header><div class="ev-body"></div></article>').join('')+'</div>'
 const grid=host.querySelector('.ev-grid'),card=k=>grid.querySelector('[data-item="'+k+'"]')
 const fill=(k,text)=>card(k).lastElementChild.innerHTML=text
 function apply(){
  for(const el of grid.children){
   const id=el.dataset.item
   el.classList.toggle('ev-wide',!!prefs[id]?.wide)
   el.lastElementChild.hidden=!!prefs[id]?.fold
   el.querySelector('[data-cmd=fold]').textContent=prefs[id]?.fold?'+':'−'
  }
 }
 apply()
 host.onclick=ev=>{
  const btn=ev.target.closest('button')
  if(!btn)return
  if(btn.hasAttribute('data-event')){
   const row=host.querySelector('[data-row="'+btn.dataset.event+'"]')
   if(row){row.open=true;row.querySelector('summary').focus();row.scrollIntoView({block:'center'})}
   return
  }
  if(btn.hasAttribute('data-focus')){
   const on=host.classList.toggle('ev-focus')
   btn.textContent=on?'Exit focus':'Focus'
   return
  }
  if(btn.hasAttribute('data-reset')){prefs={};for(const k of Object.keys(panels))grid.append(card(k))}
  const el=btn.closest('[data-item]'),cmd=btn.dataset.cmd
  if(el&&cmd){
   const id=el.dataset.item
   if(cmd==='up'&&el.previousElementSibling)grid.insertBefore(el,el.previousElementSibling)
   if(cmd==='down'&&el.nextElementSibling)grid.insertBefore(el.nextElementSibling,el)
   if(['wide','fold'].includes(cmd)){prefs[id]??={};prefs[id][cmd]=!prefs[id][cmd]}
   btn.focus()
  }
  apply();prefs.order=[...grid.children].map(x=>x.dataset.item)
  try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}
 }
 host.onkeydown=ev=>{if(ev.key==='Escape'&&host.classList.contains('ev-focus'))host.querySelector('[data-focus]').click()}
 fill('factors','Checking dated inputs…');fill('review',review(d,f));fill('changes',changeLog(d,f));fill('owners',owners(f))
 let started=false
 return async()=>{
  if(started)return
  started=true
  for(const id of ['patterns','events','trial'])fill(id,'Loading…')
  const q=new URLSearchParams({symbol:d.symbol})
  const bars=D.api('history?'+q+'&range=5y').then(x=>x.symbol&&x.symbol!==d.symbol?[]:history(x.bars)).catch(()=>[])
  const deals=D.api('exchange-of-hands?'+q).catch(()=>null)
  const filings=D.api('disclosures?'+q).catch(()=>null)
  const trial=D.api('leading-edge').catch(()=>null)
  const b=await bars
  if(!host.isConnected)return
  fill('patterns',analogs(b)+'<button data-match>Find historical twins</button><div data-twins></div>')
  const btn=card('patterns').querySelector('[data-match]')
  btn.onclick=async()=>{
   btn.disabled=true
   const out=btn.nextElementSibling
   out.textContent='Comparing price paths…'
   try{
    const results=nearest(b,d.symbol,(await import('./neighbors.json')).default)
    out.innerHTML=note('Sampled top 500 by historical rank, every 126 sessions. Closest other symbols by 5/20/60-session return, drawdown and volatility. All outcomes end before this observation. Next open to close less 15 bps per side. Similarity is descriptive.')+(results.length?table(['Symbol','Date','Rank',...windows.map(n=>n+'S')],results.map(r=>['<a href="#technicals?'+e(new URLSearchParams({symbol:r.symbol}))+'">'+e(r.symbol)+'</a> · <a class="sym-sublink" href="#fundamentals?'+e(new URLSearchParams({symbol:r.symbol}))+'">Fund</a>',e(r.date),r.rank,...r.returns.map(v=>signed(v))])):note('Insufficient evidence: no sufficiently close earlier examples met the similarity threshold.'))
   }catch{out.textContent='History unavailable.';btn.disabled=false}
  }
  const data=await trial,r=data?.rows?.find(x=>x.symbol===d.symbol)
  const snap=b.at(-1),date=snap?.date,aligned=date&&date===data?.date&&r?.as_of===date&&Math.abs(snap.c-r.close)<.01
  const recent=b.slice(-64),valid=recent.length===64&&recent.slice(1).every((x,i)=>x.t-recent[i].t<=604800000&&Math.abs(x.c/recent[i].c-1)<=.35)
  const draw=valid?growth(snap.c,Math.max(...recent.map(x=>x.c))):null
  const ema=aligned&&[r.ema50,r.ema200].every(finite)?(r.close>r.ema50&&r.ema50>r.ema200?'Above aligned EMAs':'Trend unconfirmed'):'—'
  const dims=[
   ['Quality · '+(f.y?.year||'—'),f.bank?fmt(d.bankMetrics?.nim,'% NIM'):fmt(f.conversion,'× cash / profit')],
   ['Profit YoY · '+(f.q?.period||'—'),signed(growth(f.q?.profit,f.pq?.profit))],
   ['63-session excess',aligned?signed(r.rs63_tri,' pp'):'—'],
   ['Trend · 50 / 200',ema],
   ['Institutional Δ · quarter',finite(diff(f.h?.fii,f.ph?.fii))&&finite(diff(f.h?.dii,f.ph?.dii))?signed(diff(f.h.fii,f.ph.fii)+diff(f.h.dii,f.ph.dii),' pp'):'—'],
   ['Valuation · P/E',d.metrics?.pe>0?fmt(d.metrics.pe,'×'):'—'],
   ['Trial macro gate',aligned&&typeof data.macro==='boolean'?(data.macro?'Open':'Closed'):'—'],
   ['Below 64-close high',signed(draw)]]
  const count=dims.filter(([,v])=>!v.includes('—')).length
  fill('factors',note(count+' / 8 available · coverage only')+dims.map(([k,v])=>line(k,v)).join('')+note('Daily close '+(date||'unavailable')+' · Trial '+(data?.date||'unavailable')+' · Ownership '+(f.h?.period||'unavailable')+'. Relative strength, trend and macro require a matching session and price. No aggregate rating without validated weights.')+'<a href="#conviction?symbol='+encodeURIComponent(d.symbol)+'">Open conviction audit ↗</a>')
  fill('trial',r?note('Trial session '+data.date+' · '+(r.vcp?.stage||'No VCP stage')+' · '+(r.rrg_quadrant||'Sector unknown'))+inspectTrial(r,data.date,{...b.find(x=>x.date===data.date),symbol:d.symbol}):note('No matching trial report.'))
  const report=await deals
  const notices=await filings
  if(!host.isConnected)return
  const docs=(notices?.items||[]).filter(r=>r.symbol===d.symbol&&/^https:\/\/(?:nsearchives|archives|www)\.nseindia\.com\//i.test(r.url)).map(r=>{
   const stamp=finite(r.stamp)?r.stamp:Date.parse(r.publishedAt+' GMT+0530')
   const date=finite(stamp)&&stamp>1e12&&stamp<=Date.now()?ist(stamp):null
   return {date,disclosed:date,client:r.title,kind:r.category||'Filing',url:r.url}
  }).filter(r=>r.date)
  const flagged=docs.filter(x=>/auditor|resignation|pledge|dilution|allotment|exceptional|related.party|default|fraud/i.test(x.client+' '+x.kind))
  if(flagged.length)card('review').lastElementChild.insertAdjacentHTML('beforeend','<h4>Filing keywords · verify in source</h4>'+flagged.slice(0,6).map(x=>'<p><a href="'+e(x.url)+'" target="_blank" rel="noopener">'+e(x.date+' · '+x.client)+'</a></p>').join(''))
  const transactions=(report?.rows||[]).filter(r=>r.symbol===d.symbol)
  const activity=[...docs,...transactions]
  if(activity.length)try{
   const key='ev-seen:'+d.symbol
   const seen=JSON.parse(localStorage.getItem(key)||'null')
   const ids=activity.map(r=>JSON.stringify([r.date,r.kind,r.client,r.side,r.qty,r.url]))
   if(seen)card('changes').lastElementChild.insertAdjacentHTML('beforeend',note(ids.filter(id=>!seen.includes(id)).length+' newly observed records in the returned disclosure windows.'))
   localStorage.setItem(key,JSON.stringify([...new Set([...ids,...seen||[]])].slice(0,400)))
  }catch{}
  fill('events',note(docs.length+' dated announcements · '+transactions.length+' ownership records. '+(!report?'Ownership feed unavailable. ':'')+(!notices?'Filing feed unavailable.':''))+timeline(activity,b)+'<a href="#exchange-of-hands?'+q+'">Full ownership ledger ↗</a>')
 }
}
