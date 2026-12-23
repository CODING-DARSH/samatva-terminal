import report from './paired-audit.json'
import {entries} from './journal-store.js'
import {pairedStats} from './paired-core.mjs'
import {outcome} from './signal-core.mjs'
import {number,signed} from './signal-board.js'
import {esc} from './ui.js'
import * as D from './data.js'
function render(rows){
 return '<div class="rx-table" tabindex="0"><table><thead><tr>'+['Filter','Picks','Dates','Mean','Δ vs all','Median','Win rate','Worst','Winners missed','Losses avoided'].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+x.n+'</td><td>'+x.dates+'</td><td>'+signed(x.mean)+'</td><td>'+signed(x.lift,' pp')+'</td><td>'+signed(x.median)+'</td><td>'+number(x.win,'%')+'</td><td>'+signed(x.worst)+'</td><td>'+x.missed+'</td><td>'+x.avoided+'</td></tr>').join('')+'</tbody></table></div>'
}
export function pairedView(host){
 const choices=(label,values)=>'<label>'+label+' <select>'+values.map(x=>'<option>'+esc(String(x))+'</option>').join('')+'</select></label>'
 host.innerHTML='<h3>Did confirmation help?</h3><div class="sg-tools">'+choices('Sample',['Historical reconstruction','My forward checks'])+choices('Sessions',[30,7,42])+choices('Group',Object.keys(report[30].groups))+choices('Source',['All','Report','Latest','Manual'])+'</div><div data-pair></div><p>Compare the same stocks from the next open through the selected close with a flat 0.50 percentage point cost. No trigger, stop or position sizing simulation. Δ shows the difference from all comparable picks. A zero sample has no estimated return. Dates and trades overlap across stocks. Small groups are exploratory.</p><a href="#conviction?view=leading">Check a shortlist ↗</a>'
 const [sample,days,group,source]=host.querySelectorAll('select'),box=host.querySelector('[data-pair]')
 let rev=0
 async function draw(){
  const id=++rev,live=sample.selectedIndex===1
  group.parentElement.hidden=live;source.parentElement.hidden=!live
  if(!live){
   const x=report[days.value],rows=x.groups[group.value]
   box.innerHTML='<p>Historical approximation · '+x.comparable+' of '+x.total+' trial records matched across all groups. '+(x.total-x.comparable)+' excluded for missing history, benchmark, delivery, or outcomes.</p>'+render(rows)+'<details open><summary>What was reconstructed?</summary><p>Risk First and positional trade files plus VCP replay. Signals in the matched set span February 2023 to September 2026. Positional signals use the session before entry. These selected records exclude many screened candidates. Stock prices use an adjusted archive and the Nifty 50 benchmark uses Yahoo Finance daily history. The setup engine uses a 15-session model with up to 700 bars. Conviction uses cash activity, a seven-session delivery baseline, 52-week highs and reconstructed smoothing. Historical futures, order book, deals, events, sector and macro overlays were unavailable for Conviction. Missing overlays can materially reduce scores. These are descriptive tests, not published historical calls or independent validation.</p></details>'
   return
  }
  box.textContent='Reading paired observations…'
  try{
   const all=(await entries()).filter(r=>r.method==='Pair'&&(!source.selectedIndex||source.value===r.source))
   if(id!==rev)return
   const rows=all.filter(r=>r.usable).sort((a,b)=>a.at-b.at)
   if(!rows.length){box.textContent=all.length+' recorded · No comparable observations yet. Run both engines and keep this browser storage.';return}
   const symbols=[...new Set(rows.map(r=>r.symbol))]
   const prices={};let dates
   for(let i=0;i<symbols.length;i+=60){
    const data=await D.api('journal-prices?'+new URLSearchParams({symbols:symbols.slice(i,i+60).join(',')}))
    if(id!==rev||!host.isConnected)return
    if(dates&&dates.join()!==data.dates.join())throw Error()
    dates=data.dates
    for(const [d,values] of Object.entries(data.prices))Object.assign(prices[d]??={},values)
   }
   const used=new Map(),counts={}
   const scored=rows.map(r=>{
    const n=+days.value,i=dates.indexOf(r.date),result=outcome(r,n,dates,prices)
    const overlap=i>=0&&i<(used.get(r.symbol)??0)
    if(i>=0&&!overlap&&result.state!=='Late or partial')used.set(r.symbol,i+n)
    const key=overlap?'Overlap':result.state
    counts[key]=(counts[key]||0)+1
    return {...r,...result,overlap}
   })
   box.innerHTML='<p>'+all.length+' recorded · '+(all.length-rows.length)+' unverified · '+Object.entries(counts).map(([k,v])=>k+' '+v).join(' · ')+'</p>'+render(pairedStats(scored,true))+'<p>First check per symbol, date and model horizon in this browser. Repeats within each outcome window are excluded before applying filters. Observations must precede the next open. Includes both passed and rejected stocks. Outcomes use the last 126 exchange dates in the verified 2026 calendar.</p>'
  }catch{if(id===rev)box.textContent='Outcome archive or browser storage unavailable. No estimates substituted.'}
 }
 for(const s of host.querySelectorAll('select'))s.onchange=draw
 draw()
}
