import states from './regime-strip.json'
import {esc} from './ui.js'
function tile(label,move,href){
 const tag=href?'a':'span',pct=Math.min(47,7+Math.abs(move)*9)
 return '<'+tag+(href?' href="'+esc(href)+'"':'')+' style="--shade:'+(move>0?'var(--ab-bull)':move<0?'var(--ab-bear)':'var(--t-soft)')+';--pct:'+pct+'%">'+esc(label)+' <b>'+(move>0?'+':'')+move.toFixed(2)+'%</b></'+tag+'>'
}
export function sectorMap(host,d){
 const counts=new Map()
 for(const r of d.rows||[])if(r?.name)counts.set(r.name,(counts.get(r.name)||0)+1)
 const rows=(d.rows||[]).filter(r=>r?.name&&counts.get(r.name)===1&&Number.isFinite(r.move)).sort((a,b)=>b.move-a.move)
 host.hidden=!rows.length
 host.innerHTML='<summary>Sector heatmap · '+rows.length+' indices</summary><div class="ev-map">'+rows.map(r=>tile(r.name,r.move,'#rotation')).join('')+'</div><small>Sector snapshot · '+esc(d.asOf||d.date||'session unverified')+' · Equal tile sizes. Colour intensity reflects absolute percentage move. Open a tile for the rotation map.</small>'
}
export function monthly(series){
 const by=new Map()
 let last=0
 for(const row of series||[]){
  if(!Number.isFinite(row.t)||row.t<=last||!Number.isFinite(row.value)||row.value<=0)return ''
  last=row.t
  const date=new Date(last+19800000)
  by.set(date.getUTCFullYear()*12+date.getUTCMonth(),row.value)
 }
 const tiles=[]
 for(const [k,v] of by)if(by.has(k-1))tiles.push(tile(Math.floor(k/12)+' · '+String(1+k%12).padStart(2,'0'),100*(v/by.get(k-1)-1)))
 return tiles.length?'<details class="ev-desk"><summary>Monthly equity returns</summary><div class="ev-map">'+tiles.join('')+'</div><small>Last observed equity divided by the prior month’s last equity, minus one. First and missing comparisons omitted. Latest month may be partial.</small></details>':''
}

export function regimes(){
 return '<details class="ev-desk"><summary>Archived market regime · Nifty 500 TRI through '+states.at(-1)[0]+'</summary><div class="ev-strip">'+states.map(([date,s])=>'<i title="'+date+' · '+['Down','Mixed','Up'][s+1]+'" style="background:var(--'+['ab-bear','sv-gold','ab-bull'][s+1]+')"></i>').join('')+'</div><small>'+states[0][0]+' → '+states.at(-1)[0]+' · Green above the 200-day mean and rising over 63 sessions. Red below and falling. Gold mixed. Historical context only.</small></details>'
}
