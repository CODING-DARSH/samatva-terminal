import {pairedView} from './paired-view.js'
import * as U from './ui.js'
import * as D from './data.js'
import {loadReview} from './forward-review.js'
import {entries} from './journal-store.js'
import {windows,review,outcome,summarize} from './signal-core.mjs'
import {number,signed,meter} from './signal-board.js'
import study from './horizons.json'
import {rollingReport} from './audit-report.js'
const e=U.esc
const table=(head,rows)=>rows.length?'<div class="rx-table" tabindex="0"><table><thead><tr>'+head.map(x=>'<th>'+e(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(c=>'<tr>'+c.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p>No matching records yet.</p>'
const tiles=items=>'<div class="sg-tiles">'+items.map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join('')+'</div>'
const link=s=>'<a href="#conviction?symbol='+encodeURIComponent(s)+'">'+e(s)+'</a>'
const stats=r=>tiles([['Closed',r.n],['Mean net',signed(r.mean)],['Median',signed(r.median)],['Profit factor',number(r.pf)],['Win rate',number(r.win,'%')],['Worst trade',signed(r.worst)]])
const groups=(rows,fn)=>{
 const m=new Map()
 for(const r of rows){const k=fn(r);if(!m.has(k))m.set(k,[]);m.get(k).push(r)}
 return [...m]
}
function breakdown(list,fn){
 return table(['Group','Closed','Mean net','Median','Wins','Profit factor'],groups(list,fn).map(([key,rows])=>{
  const r=summarize(rows)
  return [e(key),r.n,signed(r.mean),signed(r.median),number(r.win,'%'),number(r.pf)]
 }))
}
function archive(host,data,fail){
 if(!data){host.innerHTML='<p>Published archive unavailable. Device observations and historical tests remain separate.</p>';return}
 host.innerHTML='<div class="sg-tools"><select aria-label="Horizon"><option value="42">42 sessions</option><option value="7">7 sessions</option></select><select aria-label="Direction"><option value="1">Bullish</option><option value="-1">Bearish</option></select><input placeholder="Filter symbol" aria-label="Filter symbol"></div><div data-results></div>'
 const [days,side]=host.querySelectorAll('select'),query=host.querySelector('input')
 function draw(){
  const rows=data.rows.filter(r=>r.days===+days.value&&r.score*side.value>0&&r.symbol.includes(query.value.toUpperCase().trim()))
  const a=review(rows),list=fail?a.failures:a.usable
  const cases=list.slice().sort((x,y)=>x.net-y.net).slice(0,40)
  host.querySelector('[data-results]').innerHTML='<p>Published Conviction signals · '+e(data.start)+' – '+e(data.end)+' · '+e(data.model)+(data.calendarPending?' · Calendar verification pending':'')+'</p>'+
   stats(a)+'<p>'+a.pending+' pending · '+a.missing+' missing paths · '+a.overlap+' overlapping calls excluded. '+(a.n?'':'No matured estimates.')+'</p>'+
   (fail?'<h3>'+a.failures.length+' non-positive outcomes</h3><p>Top metrics include every closed call. The breakdown below covers losses and flat outcomes only. These are associations, not causes.</p>'+breakdown(list,r=>r.flip?'Score reversed':r.incomplete?'Score gaps':'No reversal observed')+'<h3>Entry sensitivity</h3>'+breakdown(list,r=>r.later>0?'Positive one open later':'Still non-positive one open later'):
   '<h3>Score strength</h3>'+breakdown(list,r=>Math.abs(r.score)>=80?'80–100':'60–79')+'<h3>Market balance</h3>'+breakdown(list,r=>r.regime))+
   '<h3>Lowest net results · up to 40</h3>'+table(['Symbol','Signal','Score','Exit','Net','Adverse','Delayed','Flip'],cases.map(r=>[link(r.symbol),e(r.date),signed(r.score,''),e(r.exit),signed(r.net),number(r.adverse,'%'),signed(r.later),e(r.flip||'—')]))+
   '<p>Entry at next open, adjusted close at horizon, 0.50 percentage point round-trip drag. Delayed uses the second open with the same exit. Each call needs ₹10 Cr turnover and |score| ≥60. Bearish outcomes are directional scenarios. Counts are not independent or portfolio returns.</p><a href="#conviction?review=depth">Publication audit ↗</a>'
 }
 days.onchange=side.onchange=query.oninput=draw;draw()
}
export function horizons(host){
 host.innerHTML='<div class="sg-tools"><select aria-label="Market cap">'+Object.keys(study).map(k=>'<option>'+k+'</option>').join('')+'</select><select aria-label="Return metric"><option value="mean">Mean return</option><option value="median">Median</option><option value="win">Win rate</option><option value="excess">Mean excess</option><option value="tail">10th percentile</option><option value="trim">Trimmed mean</option></select></div><div data-heat></div><div data-cell></div><details><summary>Study design & limitations</summary><p>29 Nov 2021 – 27 Nov 2026. Each window is a separate historical simulation. Entry next open, exit at the selected session close, 15 bps each side. Suppress repeat signals until exit per stock, rule and cap. Require 61 clean bars, ₹1 Cr average 20-day traded value and a historical AMFI rank. Missing or flagged paths and single-price fills excluded. Excess uses the equal-weight same-date, same-cap observable universe. Overlapping names and incomplete history can bias these results. Trim removes the top 1% rounded up where possible.</p><p>Breakout = prior 20-session high broken on ≥1.5× volume. Pullback = above SMA50, positive 20-day momentum and five-day fall over 3%. VCP uses three shrinking ranges. Dry means a five-day volume ratio below 0.65× (0.8× for pullbacks). Flow requires CMF20 above zero. Price-volume accumulation requires close above SMA50 and previous close, CMF20 above 0.05 and relative volume above 1.5×. It cannot identify institutions. RS + macro follows the walk-forward lab definition. Historical earnings, delivery, ownership and sector membership are unavailable for these tests. No fitted weights, no forecast.</p></details>'+rollingReport()
 const [cap,metric]=host.querySelectorAll('select'),box=host.querySelector('[data-heat]')
 function draw(){
  const grid=Object.entries(study[cap.value])
  box.innerHTML='<p>Five-year archive · choose a cell for the underlying sample. Columns are holding sessions.</p>'+table(['Screen',...windows],grid.map(([name,cells],i)=>[e(name),...cells.map((r,j)=>{
   const v=r[metric.value],dir=metric.value==='win'?v-50:v
   return '<button class="sg-cell" data-key="'+i+'-'+j+'" style="--hue:var(--ab-'+(dir<0?'bear':'bull')+');--mix:'+Math.min(44,6+Math.abs(dir||0)*2)+'%">'+number(v,'%')+'</button>'
  })]))
  const choose=btn=>{
   const [i,j]=btn.dataset.key.split('-'),[name,cells]=grid[i],r=cells[j]
   for(const cell of box.querySelectorAll('button'))cell.setAttribute('aria-pressed',String(cell===btn))
   host.querySelector('[data-cell]').innerHTML='<h3>'+e(name)+' · '+windows[j]+' sessions · '+r.lost+' excluded</h3>'+tiles([['Observed',r.n],['Mean',signed(r.mean)],['Median',signed(r.median)],['Excess',signed(r.excess,' pp')],['Profit factor',number(r.pf)],['P10',signed(r.tail)]])
  }
  box.onclick=ev=>{const btn=ev.target.closest('button');if(btn)choose(btn)}
  choose(box.querySelector('[data-key="0-3"]'))
 }
 cap.onchange=metric.onchange=draw;draw()
}
async function local(host){
 const all=await entries()
 host.innerHTML='<p>First observation per method, symbol, session and horizon on this browser. Original inputs are retained. Export before clearing site storage. Results use the current exchange archive, separate from the original record.</p><div class="sg-tools"><select aria-label="Method"><option>Radar</option><option>Conviction</option></select><select aria-label="Sessions">'+windows.map(n=>'<option '+(n===30?'selected':'')+'>'+n+'</option>').join('')+'</select><input placeholder="Filter ticker" aria-label="Filter ticker"><button>Export JSON</button></div><div data-output></div>'
 host.querySelector('button').onclick=()=>U.download('samatva-observations.json',{records:all})
 const [method,days]=host.querySelectorAll('select'),query=host.querySelector('input'),out=host.querySelector('[data-output]')
 let seq=0,timer
 async function draw(){
  const rev=++seq
  const rows=all.filter(x=>x.method===method.value&&x.symbol.includes(query.value.toUpperCase().trim()))
  const candidates=rows.filter(x=>x.candidate&&/^[-A-Z0-9&.]{1,30}$/.test(x.symbol))
  const symbols=[...new Set(candidates.map(r=>r.symbol))].slice(0,60)
  out.innerHTML='<p>'+rows.length+' records · '+candidates.length+' qualifying observations. Checking up to 60 most recently seen qualifying symbols. Search to narrow the selection.</p><section></section><h3>Original observations · latest 60</h3>'+rows.slice(0,60).map(r=>'<details><summary>'+e(r.date+' · '+r.symbol+' · '+r.label)+'</summary><p>'+e(new Date(r.at).toISOString())+' · '+e(r.id)+'</p><pre>'+e(JSON.stringify(r.inputs,null,2))+'</pre></details>').join('')
  const area=out.querySelector('section')
  if(!symbols.length){area.textContent='Open the scanners to record observations.';return}
  area.textContent='Checking exchange closes…'
  try{
   const {prices,dates}=await D.api('journal-prices?'+new URLSearchParams({symbols:symbols.join(',')}))
   if(rev!==seq||!host.isConnected)return
   const used=new Map()
   const scored=candidates.filter(x=>symbols.includes(x.symbol)).sort((a,b)=>a.at-b.at).map(r=>{
    const result=outcome(r,+days.value,dates,prices)
    const i=dates.indexOf(r.date),overlap=i>=0&&i<(used.get(r.symbol)??0)
    if(!overlap&&i>=0&&result.state!=='Late or partial')used.set(r.symbol,i+Number(days.value))
    return {...r,...result,overlap}
   })
   area.innerHTML=stats(review(scored))+'<p>Long-only observation test. Confirmed INR setups or dual bullish scores ≥60 with ₹10 Cr turnover. Requires recording after the close and before the next open. Repeats suppressed for the selected horizon. Next open to adjusted exit close, less 0.5 pp. No trigger-fill assumption. Last 126 exchange dates only.</p>'+table(['Symbol','Date','State','Exit','Net'],scored.reverse().slice(0,60).map(r=>[link(r.symbol),r.date,r.overlap?'Overlap':r.state,e(r.exit||'—'),r.overlap?'—':signed(r.net)]))
  }catch{area.textContent='Official outcome data unavailable. No estimated fills.'}
 }
 method.onchange=days.onchange=draw;query.oninput=()=>{clearTimeout(timer);timer=setTimeout(draw,240)};await draw()
}
export function journal(ctx){
 ctx.root.innerHTML=U.head('Research journal','Separate published results from historical tests and observations saved on this device.')+'<section class="sg-panel"><div class="sg-tabs">'+['Reliability','Failure analysis','On device','Horizon lab','Engine audit'].map((k,i)=>'<button data-review="'+i+'">'+k+'</button>').join('')+'</div><div data-journal></div></section>'
 const host=ctx.root.querySelector('[data-journal]')
 let revision=0
 async function open(i){
  const id=++revision
  for(const b of ctx.root.querySelectorAll('[data-review]'))b.setAttribute('aria-pressed',String(+b.dataset.review===i))
  const page=document.createElement('div');host.replaceChildren(page)
  page.innerHTML=U.loading()
  if(i===4)return pairedView(page)
  if(i===3)return horizons(page)
  if(i===2)return local(page).catch(()=>page.textContent='Browser storage unavailable.')
  const data=await loadReview().catch(()=>null)
  if(id===revision&&ctx.valid())archive(page,data,i===1)
 }
 for(const b of ctx.root.querySelectorAll('[data-review]'))b.onclick=()=>open(+b.dataset.review)
 open(ctx.params.has('audit')?4:ctx.params.has('lab')?3:ctx.params.has('local')?2:0)
}
