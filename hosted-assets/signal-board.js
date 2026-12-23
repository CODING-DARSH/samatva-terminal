import {esc as e} from './ui.js'
import {gated} from './forward-math.js'
import {flowCheck,stage,gateName,agreement,confirmed} from './signal-core.mjs'
import {evidence} from './model-check.js'
function marketProfile(rows){
 const groups=['large','mid','small','unclassified']
 return '<details class="sg-profile"><summary>Market DNA · directional breadth by size</summary><p>Full scan before filters. Each symbol receives one vote. Green and red require both scores to reach ±60. Grey includes mixed and unavailable scores.</p>'+groups.map(k=>{
  const pool=rows.filter(r=>(groups.includes(r.cap)?r.cap:'unclassified')===k)
  if(!pool.length)return ''
  const up=pool.filter(r=>agreement(r)==='Bullish').length,down=pool.filter(r=>agreement(r)==='Bearish').length
  return '<div class="ev-line"><strong>'+k.toUpperCase()+' · '+pool.length+'</strong><span>'+up+' bullish · '+down+' bearish</span></div><div style="height:8px;display:flex;justify-content:space-between;background:var(--t-rule);margin-bottom:9px"><i style="width:'+100*up/pool.length+'%;background:var(--ab-bull)"></i><i style="width:'+100*down/pool.length+'%;background:var(--ab-bear)"></i></div>'
 }).join('')+'</details>'
}
const ok=Number.isFinite
export const number=(x,s='')=>ok(x)?x.toLocaleString('en-IN',{maximumFractionDigits:2})+s:'—'
export const signed=(n,s='%')=>'<span class="'+(n>0?'positive':n<0?'negative':'')+'">'+(n>0?'+':'')+number(n,s)+'</span>'
export function meter(n,limit=100){
 return '<span class="sg-meter">'+(ok(n)?'<i style="width:'+Math.min(50,50*Math.abs(n)/limit)+'%;'+(n<0?'right:50%;background:var(--ab-bear)':'left:50%')+'"></i>':'')+'</span>'
}
export function board(host,radar,inspect){
 let report=null,pin=null,rows=[],date='',active='All',page=0,chosen='',rev=0
 const names=radar?['Confirmed','Coiling','Pullback watch','Blocked','Review','Unavailable']:['Bullish','Bearish','Split','Other','Unknown']
 host.innerHTML='<header><div><small>'+(radar?'SETUP PIPELINE':'DIRECTIONAL AGREEMENT')+'</small><h2>'+(radar?'Setup monitor':'Conviction monitor')+'</h2></div><a href="#journal">Research journal ↗</a></header><div class="sg-tabs"></div><div class="sg-tools"><input aria-label="Filter monitor" type="search" placeholder="Search stocks"><select aria-label="Monitor filter">'+(radar?'<option value="">All evidence</option><option>Aligned</option><option>Breakout</option><option>Pullback</option>':'<option value="">All sizes</option><option value="large">Large cap</option><option value="mid">Mid cap</option><option value="small">Small cap</option>')+'</select><span role="status"></span></div><div class="sg-view"></div><div class="sg-pages"></div><div class="sg-reasons"></div><small data-save-note></small>'
 const q=s=>host.querySelector(s),group=radar?stage:agreement
 const flow=document.createElement('select')
 flow.setAttribute('aria-label','Evidence check')
 flow.innerHTML='<option value="">All checks</option>'+(radar?['Positive skill','No holdout edge','Insufficient evidence']:['Elevated delivery','Conflicting','Thin or unknown','Missing flow','Paused']).map(k=>'<option>'+k+'</option>').join('')
 q('.sg-tools').insertBefore(flow,q('[role=status]'))
 const refinements=document.createElement('details')
 refinements.className='sg-refine'
 refinements.innerHTML='<summary>Filters</summary><div></div>'
 const tools=q('.sg-tools')
 tools.append(refinements)
 refinements.lastChild.append(q('select'),flow)
 q('header div').remove()
 q('header').prepend(q('[role=status]'))
 q('.sg-tabs').before(tools)

 const compact=()=>q('.sg-view').clientWidth<760
 const paused=r=>gated(report,7,r.shortScore)||gated(report,42,r.swingScore)
 const filters=refinements.querySelector('select'),query=q('input')
 function render(){
  const pool=rows.filter(r=>(!flow.value||(radar?flow.value==='Positive skill'?r.brierSkillPct>0:evidence(r)===flow.value:flow.value==='Paused'?paused(r):flowCheck(r)===flow.value))&&r.symbol.toUpperCase().includes(query.value.trim().toUpperCase())&&(!filters.value||(radar?filters.value==='Aligned'?evidence(r)==='Aligned':String(r.setupClass).includes(filters.value.toUpperCase()):r.cap===filters.value)))
  refinements.firstChild.textContent='Filters'+(filters.value||flow.value?' · '+[filters,flow].filter(x=>x.value).length:'')
  const list=pool.filter(r=>active==='All'||group(r)===active)
  const counts=new Map()
  for(const r of pool)counts.set(group(r),(counts.get(group(r))||0)+1)
  q('.sg-tabs').innerHTML=['All',...names.filter(k=>counts.get(k)||active===k)].map(k=>'<button data-stage="'+k+'" aria-pressed="'+(active===k)+'">'+k+'<b>'+(k==='All'?pool.length:counts.get(k)||0)+'</b></button>').join('')
  const pages=Math.ceil(list.length/7)
  page=Math.max(0,Math.min(page,pages-1))
  const part=list.slice(page*7,page*7+7)
  const mobile=compact()
  const picked=part.find(r=>r.symbol===chosen)
  const focus=picked||part[0]
  q('[role=status]').textContent=date.replace(/^(\d+)\/(\d+) · /,'$1 of $2 checked · ')
  const view=q('.sg-view')
  if(!focus)view.innerHTML='<p>No stocks to show. Check the filters or refresh.</p>'
  else{
   const brief=r=>{
    if(!radar)return paused(r)?'Review paused':flowCheck(r)
    if(r.status!=='OK')return 'No data'
    if(r.gatesFailed?.length)return gateName(r.gatesFailed[0])
    if(confirmed(r))return r.verdict.includes('PULLBACK')?'Pullback':'Breakout'
    return ({Coiling:'Waiting for a break','Pullback watch':'Price extended',Review:'Check trend'})[stage(r)]||stage(r)
   }
   const tone=r=>['Confirmed','Bullish'].includes(group(r))?'positive':group(r)==='Bearish'?'negative':''
   const body=part.map((r,i)=>{
    const score=radar?r.compositeScore:r.swingScore
    return '<button data-row-index="'+i+'" aria-expanded="'+(picked===r)+'" aria-pressed="'+(r===focus&&(!mobile||!!picked))+'"><b>'+e(r.symbol)+'</b><span class="'+tone(r)+'">'+e(group(r))+'</span><span class="sg-why">'+e(brief(r))+'</span><strong>'+signed(score,'')+'</strong></button>'
   }).join('')
   const r=focus,s=encodeURIComponent(r.symbol)
   const factsFor=r=>radar?[
    ['Logistic estimate',number(ok(r.pLogistic)?100*r.pLogistic:null,'%')],
    ['Setup',e((r.setupClass||r.status||'Unknown').replaceAll('_',' '))],['VCP + logistic',e(evidence(r))],['Holdout / skill',number(r.holdoutCount)+' / '+signed(r.brierSkillPct)],['Distinct windows / skill',number(r.spacedCount)+' / '+signed(r.spacedSkillPct)],['63D relative strength',signed(r.rs63Pct)],['Trigger / stop',number(r.entryTrigger)+' / '+number(r.stopLoss)],['Model EV',signed(r.estimatedEvPct)]
   ]:[['Flow check',flowCheck(r)],['Forward review',paused(r)?'Paused':report?'See journal':'Unavailable'],['Short / swing',signed(r.shortScore,'')+' / '+signed(r.swingScore,'')],['Cap',e(r.cap||'Unclassified')],['Turnover',number(r.turnoverCr,' Cr')],['Delivery / z-score',number(r.deliveryPct,'%')+' / '+signed(r.deliveryZScore,'')],['Futures',e(r.futuresRegime||'Unknown')],['Deals',signed(r.dealNetCr,' Cr')]]
   const facts=factsFor(r),other=pin&&pin.symbol!==r.symbol?factsFor(pin):null
   const note=radar?r.status!=='OK'?r.error||'Coverage unavailable':r.gatesFailed?.length?r.gatesFailed.map(gateName).join(' · '):confirmed(r)?'Passed setup gates. Inspect model evidence separately.':r.actionText||'Awaiting confirmation.':r.turnoverCr>=10?'Both scores must reach +60 or −60 for agreement. Scores are descriptive.':'Liquidity below ₹10 Cr or unknown. Excluded from journal outcomes.'
   const caption=radar?'Score':'Swing'
   const info=radar?['Trigger / stop','63D relative strength']:['Short / swing','Cap']
   const line=([k,v],i)=>'<div class="ev-line"><span>'+k+'</span><strong>'+v+(other?' · '+other[i][1]:'')+'</strong></div>'
   const simple=facts.map((a,i)=>info.includes(a[0])?line(a,i):'').join('')
   const rest=facts.map((a,i)=>info.includes(a[0])?'':line(a,i)).join('')
   const detail='<article><header><h3>'+e(r.symbol)+'</h3><b class="'+tone(r)+'">'+e(group(r))+'</b></header><p>'+e(brief(r))+' · '+e(r.asOfDate||date)+'</p>'+(other?'<div class="ev-line"><span>Current / pinned</span><strong>'+e(r.symbol)+' / '+e(pin.symbol)+'</strong></div>':'')+simple+'<div class="actions"><button class="primary" data-inspect>Inspect</button><a href="#technicals?symbol='+s+'">Chart ↗</a><button data-pin>'+(pin?'Unpin':'Compare')+'</button></div><details '+(other?'open':'')+'><summary>Evidence</summary>'+rest+'<p>'+e(note)+'</p><a href="#fundamentals?symbol='+s+'&panel=evidence">Company research ↗</a></details></article>'
   view.innerHTML='<div class="sg-list"><small class="sg-labels"><span>Stock</span><span>Result</span><span class="sg-why">'+(radar?'Setup / reason':'Flow')+'</span><span>'+caption+'</span></small>'+body+'</div>'+detail
   if(mobile){
    const article=view.querySelector('article')
    if(picked)view.querySelector('[aria-expanded=true]').after(article)
    else article.hidden=true
   }
   q('[data-pin]').onclick=()=>{pin=pin?null:r;render()}
   q('[data-inspect]').onclick=()=>inspect(r.symbol)
   view.querySelectorAll('[data-row-index]').forEach(b=>b.onclick=()=>{const key=part[+b.dataset.rowIndex].symbol;chosen=mobile&&chosen===key?'':key;render();q('[data-row-index="'+b.dataset.rowIndex+'"]')?.focus({preventScroll:true})})
  }
  q('.sg-pages').innerHTML=pages>1?'<button data-shift="-1" '+(!page?'disabled':'')+'>←</button> '+(page+1)+' / '+pages+' <button data-shift="1" '+(page+1===pages?'disabled':'')+'>→</button>':''
  if(radar){
   const gates=new Map()
   for(const r of pool)for(const code of r.gatesFailed||[]){const k=gateName(code);gates.set(k,(gates.get(k)||0)+1)}
   q('.sg-reasons').innerHTML=[...gates].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([k,n])=>'<span>'+e(k)+' <b>'+n+'</b></span>').join('')
  }
 }
 host.addEventListener('click',ev=>{
  const el=ev.target.closest('button')
  if(el?.dataset.stage){active=el.dataset.stage;page=0;chosen='';render()}
  if(el?.dataset.shift){page+=Number(el.dataset.shift);chosen='';render()}
 })
 flow.onchange=filters.onchange=query.oninput=()=>{page=0;render()}
 q('.sg-view').innerHTML='<p>Waiting for market data…</p>'
 host.insertAdjacentHTML('beforeend','<details><summary>How to read this monitor</summary><p>'+(radar?'Confirmed means the setup passed the engine gates. Aligned also requires contraction, a logistic estimate ≥50%, positive skill against the training base rate and at least 20 training and 10 holdout examples. The model tracks a +1.5 ATR move before a −1.25 ATR move. A second skill check uses at least 10 non-overlapping outcome windows.':'Elevated delivery requires same-direction scores, ₹10 Cr turnover, a matching price move, delivery z-score ≥1 and no opposing reported deals of ₹1 Cr or more. Delivery has no buyer identity. Paused reflects the published forward audit. Counts include paused rows.')+'</p><a href="#journal?lab">Compare historical screens ↗</a></details>')
 const foot=document.createElement('details')
 foot.className='sg-foot'
 foot.innerHTML='<summary>More insights</summary>'
 const method=host.lastElementChild
 foot.append(q('.sg-reasons'),method)
 host.append(foot)
 let narrow=compact()
 const resize=new ResizeObserver(()=>{
  if(!host.isConnected){resize.disconnect();return}
  const next=compact()
  if(host.clientWidth&&next!==narrow){narrow=next;if(rows.length)render()}
 })
 resize.observe(host)
 return (data,label,audit=null)=>{
  report=audit
  if(pin)pin=data.find(r=>r.symbol===pin.symbol)||null
  rows=data.slice()
  if(!radar&&rows.length){
   const expanded=q('.sg-profile')?.open
   q('.sg-profile')?.remove()
   q('.sg-foot').prepend(document.createRange().createContextualFragment(marketProfile(rows)))
   q('.sg-profile').open=!!expanded
  }
  if(!radar)rows.sort((a,b)=>Math.min(b.swingScore??-101,b.shortScore??-101)-Math.min(a.swingScore??-101,a.shortScore??-101)||a.symbol.localeCompare(b.symbol))
  else rows.sort((a,b)=>Number(confirmed(b))-Number(confirmed(a))||Number(evidence(b)==='Aligned')-Number(evidence(a)==='Aligned'))
  date=label
  const id=++rev
  requestAnimationFrame(()=>{if(id===rev&&host.isConnected)render()})
 }
}
