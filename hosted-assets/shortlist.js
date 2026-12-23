import {readCloses} from './decision-review.js'
import {capture,support} from './paired-core.mjs'
import {appendRecords} from './journal-store.js'
import {esc} from './ui.js'
import * as D from './data.js'
import {loadReview} from './forward-review.js'
import {modelSettings,evidence} from './model-check.js'
import {stage,flowCheck} from './signal-core.mjs'
import {breakoutScanBatchOffload} from './compute-client.js'
import {compareStock,tickers,validSymbol} from './confirmation.mjs'
import {renderOrthogonalPills} from './orthogonal-pills.mjs'
import {analyzeBasketRisk} from './basket-risk.mjs'
const key='samatva:shortlist:v1',e=x=>esc(String(x??'—'))
const fmt=x=>Number.isFinite(x)?x.toLocaleString('en-IN',{maximumFractionDigits:2}):'—'
export function shortlist(host,ctx){
 let report=null,run=0,saved=[]
 try{saved=JSON.parse(sessionStorage.getItem(key)||'[]').filter(validSymbol).slice(0,30)}catch{}
 host.innerHTML=`<section class="sg-panel sl-desk">
 <header><div><h2>Check stocks</h2></div><button data-clear>Clear</button></header>
 <p>Paste NSE symbols or add stocks from the report below.</p>
 <form><textarea rows="2" maxlength="1000" aria-label="NSE shortlist" placeholder="TCS, INFY, HDFCBANK"></textarea>
 <div class="actions"><button class="primary" type="submit">Check both</button><button type="button" data-basket>P7 basket</button><button type="button" data-stop hidden>Stop</button>
 <label><input type="checkbox" data-latest> Use latest close</label></div></form>
 <div class="actions"><a href="#journal?audit">Engine audit ↗</a></div><p role="status"></p><small data-save></small><div data-cards></div>
 <details><summary>What counts as agreement?</summary><p>Directional support starts at +25 for each horizon. This is descriptive and does not qualify a stock. Strict agreement requires both scores ≥60, turnover ≥₹10 Cr, matching closes within 0.1%, no opposing flow, and an actionable breakout or pullback with no failed gates. Incomplete forward checks stay in review. A coil alone stays on watch. VCP adds a separate check for contraction, a logistic estimate ≥50% and positive skill on both the full holdout and at least 10 non-overlapping outcome windows. The engines share price inputs, so agreement is not independent validation or a trade instruction.</p>
 <p>Report stocks use the report date and price by default. Pasted symbols outside the report use the latest NSE scan. Rechecking ignores the historical report price and qualification. The shortlist stays in this browser tab.</p></details></section>`
 const q=s=>host.querySelector(s),input=q('textarea'),msg=q('[role=status]'),cards=q('[data-cards]'),stop=q('[data-stop]'),latest=q('[data-latest]')
 input.value=saved.join(', ')
 const symbols=()=>tickers(input.value)
 function reset(){
  run++;stop.hidden=true;cards.replaceChildren()
  const list=symbols()
  for(const b of host.parentNode.querySelectorAll('[data-add]'))b.textContent=list.includes(b.dataset.add)?'✓ Added':'+ Add'
  msg.textContent=list.length+' / 30 stocks'+(report?' · Report '+report.date:' · Manual list available')
  if(list.length<=30&&list.every(validSymbol))try{sessionStorage.setItem(key,JSON.stringify(list))}catch{}
 }
 function set(list){input.value=list.join(', ');reset()}
 reset()
 input.oninput=latest.onchange=reset
 q('[data-clear]').onclick=()=>set([])
 q('[data-basket]').onclick=()=>{
  const names=report?.rows.filter(x=>x.slot).sort((a,b)=>a.slot-b.slot).map(r=>r.symbol)
  if(!names?.length){msg.textContent='No P7 basket available in this report.';return}
  set(names)
 }
 stop.onclick=()=>{run++;stop.hidden=true;msg.textContent='Stopped · partial results only'}
 function result(symbol,trial,scan,setup,audit,horizon){
  const row=scan?.rows?.find(r=>r.symbol===symbol),s=encodeURIComponent(symbol)
  const source=trial&&!latest.checked?{date:report.date,close:trial.close}:null
  const {status,note}=compareStock(symbol,source,scan,setup,audit)
  const tone=status.startsWith('Aligned')?'positive':['Conflict','Blocked','Paused'].includes(status)?'negative':''
  const label=trial?[trial.slot?'P7 #'+trial.slot:'',trial.risk?'Risk First':'',trial.logistic?'Logistic':'',trial.vcp?.stage,trial.pullback?'Pullback':''].filter(Boolean).join(' · ')||'Report row':'Manual'
  const badge=setup?.status==='OK'?(stage(setup)==='Confirmed'?setup.verdict.includes('PULLBACK')?'Pullback':'Breakout':stage(setup)):'Unavailable'
  const card=document.createElement('article')
  card.innerHTML='<header><strong>'+e(symbol)+'</strong><b class="'+tone+'">'+e(status)+'</b></header><small>'+e(label)+(trial?' · '+e(report.date)+(latest.checked?' · idea only':' · ₹'+fmt(trial.close)):'')+'</small>'+
  '<div class="sl-pair"><div><a href="#conviction?symbol='+s+'">Conviction ↗</a><strong>'+fmt(row?.shortScore)+' / '+fmt(row?.swingScore)+'</strong><small>Short / swing · '+e(support(row))+'</small><small>'+e(row?flowCheck(row):'Unavailable')+'</small><small>'+e(scan?.date)+' · ₹'+fmt(row?.close)+'</small></div>'+
  '<div><a href="#breakout-radar?check=1&symbol='+s+'">Breakout &amp; pullback ↗</a><strong>'+e(badge)+'</strong><small>VCP + logistic · '+e(evidence(setup))+'</small><small>'+e(setup?.asOfDate)+' · ₹'+fmt(setup?.lastClose)+'</small></div></div>'+
  '<p>'+e(note)+'</p><details><summary>Levels and evidence</summary><p>Trigger '+fmt(setup?.entryTrigger)+' · Stop '+fmt(setup?.stopLoss)+' · First target '+fmt(setup?.target1)+'</p><p>Holdout '+fmt(setup?.holdoutCount)+' · Brier skill '+fmt(setup?.brierSkillPct)+'% · Distinct windows '+fmt(setup?.spacedCount)+' · Distinct skill '+fmt(setup?.spacedSkillPct)+'% · RVOL '+fmt(setup?.rvol)+'× · Turnover ₹'+fmt(row?.turnoverCr)+' Cr</p><p>'+e([...(row?.shortReasons||[]),...(row?.swingReasons||[]),...(setup?.gatesFailed||[])].join(' · ')||'No additional reasons returned')+'</p></details><a href="#technicals?symbol='+s+'">Open chart ↗</a>'
  const pair=card.querySelector('.sl-pair'),more=card.querySelector('details')
  const details=document.createElement('div')
  details.className='sl-pair'
  for(const col of pair.children){
   const group=document.createElement('div')
   for(const node of col.querySelectorAll('small'))group.append(node)
   details.append(group)
  }
  more.querySelector('summary').after(details)
  more.append(card.lastElementChild)
  cards.append(card)
  if(scan?.date&&validSymbol(symbol)){
   const entry=capture(row,setup||{symbol},status,scan.date,!trial?'Manual':latest.checked?'Latest':'Report',horizon,Date.now())
   return entry
  }
 }
 q('form').onsubmit=async ev=>{
  ev.preventDefault()
  const list=symbols(),invalid=list.filter(s=>!validSymbol(s))
  if(!list.length||list.length>30||invalid.length){msg.textContent=invalid.length?'Check NSE tickers: '+invalid.join(', '):'Choose 1 to 30 NSE stocks.';return}
  const id=++run,alive=()=>ctx.valid()&&id===run,settings=modelSettings()
  cards.replaceChildren();stop.hidden=false;msg.textContent='Checking NSE close and forward review…'
  try{
   let [scan,audit]=await Promise.all([D.api('conviction-scan').catch(()=>null),loadReview().catch(()=>null)])
   if(!alive())return
   const missing=scan?.rows?.filter(x=>list.includes(x.symbol)&&!Number.isFinite(x.close)).map(x=>x.symbol)
   if(missing?.length&&scan.date){
    const closes=await readCloses(missing,scan.date).catch(()=>new Map())
    scan={...scan,rows:scan.rows.map(r=>missing.includes(r.symbol)?{...r,close:closes.get(r.symbol)}:r)}
   }
  const riskHost=document.createElement('div');
  riskHost.className='card pad';
  riskHost.style.marginBottom='12px';
  const table=document.createElement('div');
  table.className='rx-table';
  table.innerHTML='<table><thead><tr><th>Stock</th><th>RS · Timing · Regime</th><th>Conviction</th><th>Risk</th><th>Research status</th></tr></thead><tbody></tbody></table>';
  const tbody=table.querySelector('tbody');
  cards.append(riskHost,table);
  const basketItems=[];
  for(let i=0;i<list.length;i+=3){
   if(!alive())return
   const batch=list.slice(i,i+3)
   msg.textContent='Checking '+batch.join(', ')+' · '+i+' / '+list.length
   const answer=await breakoutScanBatchOffload({symbols:batch,...settings})
   if(!alive())return
   const records=batch.map(symbol=>{
    const trial=report?.rows.find(r=>r.symbol===symbol);
    const setup=answer?.rows?.find(r=>r.symbol===symbol);
    const row=scan?.rows?.find(r=>r.symbol===symbol);
    const source=trial&&!latest.checked?{date:report.date,close:trial.close}:null;
    const {status}=compareStock(symbol,source,scan,setup,audit);
    const convText=row?`${fmt(row.shortScore)} / ${fmt(row.swingScore)}`:'Unavailable';
    const riskText=row&&Number.isFinite(row.turnoverCr)&&row.turnoverCr<10?'Thin liq':setup?.gatesFailed?.length?setup.gatesFailed.length+' gate(s)':'Standard';
    const tone=status.startsWith('Aligned')?'positive':['Conflict','Blocked','Paused'].includes(status)?'negative':'';
    const pills=renderOrthogonalPills({
     rs63Pct:trial?.pos?.rs63_pp??setup?.rs63Pct??null,
     rs126Pct:trial?.pos?.rs126_pp??null,
     setupClass:setup?.setupClass||'',
     vcpStage:trial?.vcp?.stage||'',
     extended:Boolean(trial?.pos?.is_stretched||setup?.setupClass==='EXTENDED_WAIT_PULLBACK'),
     regimeState:scan?.macro?.regimeState||(scan?.macro?.niftyAboveEma50===true?'OPEN':scan?.macro?.niftyAboveEma50===false?'DEFENSIVE':'')
    },e);
    basketItems.push({symbol,sector:trial?.industry||row?.sector||'',retSig:setup?.retSig||null});
    const tr=document.createElement('tr');
    tr.innerHTML='<td><a href="#fundamentals?symbol='+encodeURIComponent(symbol)+'"><strong>'+e(symbol)+'</strong></a></td><td>'+pills+'</td><td>'+e(convText)+'</td><td>'+e(riskText)+'</td><td class="'+tone+'">'+e(status)+'</td>';
    tbody.append(tr);
    return result(symbol,trial,scan,setup,audit,settings.horizon);
   }).filter(Boolean)
   if(records.length)await appendRecords(records).catch(()=>{q('[data-save]').textContent='Could not save results in this browser.'})
  }
  const bRisk=analyzeBasketRisk(basketItems,{indiaVix:scan?.macro?.indiaVix??null});
  riskHost.innerHTML='<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px"><strong>Basket Risk &amp; Correlation Guard · '+bRisk.count+' stock(s)</strong><span class="pill '+bRisk.vixTone+'">Size '+e(bRisk.vixLabel)+'</span></div>'+
   '<p class="small muted" style="margin:6px 0">Effective risk/trade: <strong>'+bRisk.effectiveRiskPerPos+'%</strong> · Aggregate 1R heat: <strong>'+bRisk.aggregateRiskPct+'%</strong> · High-corr pairs (≥0.65): <strong>'+bRisk.highCorrPairs.length+'</strong> · Sector cap (>2): <strong>'+bRisk.overweightSectors.length+'</strong></p>'+
   (bRisk.warnings.length?'<ul class="small" style="margin:4px 0 0;color:var(--ab-bear)">'+bRisk.warnings.map(w=>'<li>'+e(w)+'</li>').join('')+'</ul>':'<p class="small positive" style="margin:4px 0 0">No sector-cap, correlation-cluster, or heat warnings flagged.</p>');
   if(!alive())return
   msg.textContent=list.length+' checked · '+settings.horizon+'-session setup model · '+(scan?.date?'NSE '+scan.date:'NSE scan unavailable')+' · '+(latest.checked?'Latest close only':'Report dates checked where available')
  }catch(err){if(alive())msg.textContent='Partial results · '+([429,503].includes(err.status)?'Provider busy. Wait 30 seconds before retrying.':'Could not finish. '+err.message)}
  finally{if(alive())stop.hidden=true}
 }
 return {
  has:s=>symbols().includes(s),
  report(data){if(report!==data){report=data;reset()}},
  add(symbol){
   const list=symbols()
   if(!list.includes(symbol)&&list.length<30)set([...list,symbol])
   msg.textContent=list.includes(symbol)?symbol+' already selected':list.length>=30?'Shortlist full':symbol+' added · '+(list.length+1)+' selected'
   return list.includes(symbol)||list.length<30
  }
 }
}
