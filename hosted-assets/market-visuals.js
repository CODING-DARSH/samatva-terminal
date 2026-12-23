import {esc,num} from '/ui.js'
const ok=Number.isFinite,fmt=v=>ok(v)?num(v,2):'—',e=v=>esc(String(v??'—'))
export function bars(rows,title,unit=''){
 const max=Math.max(.01,...rows.map(x=>ok(x[1])?Math.abs(x[1]):0))
 if(!rows.some(x=>ok(x[1])))return ''
 return '<section class="sv-bars"><h4>'+e(title)+'</h4>'+rows.map(([name,value])=>{
  const w=ok(value)?Math.min(50,Math.abs(value)*50/max):0
  return '<div><span>'+e(name)+'</span><span class="sv-axis"><i style="width:'+w+'%;left:'+(value<0?50-w:50)+'%;background:var(--ab-'+(value<0?'bear':'bull')+')"></i></span><b class="'+(value>0?'positive':value<0?'negative':'')+'">'+fmt(value)+(ok(value)?unit:'')+'</b></div>'
 }).join('')+'</section>'
}
export function statementCharts(f){
 const q=f.quarters.slice(0,8).reverse()
 return '<div class="sv-comparisons">'+[['revenue','Quarterly sales · ₹ Cr'],['pat','Net profit · ₹ Cr'],['opm','Operating margin · %']].map(([key,title])=>bars(q.map(r=>[r.period,r[key]]),title)).join('')+'</div>'
}
export function peerCharts(rows){
 return '<div class="sv-comparisons">'+[['pe','Price / earnings'],['ev','EV / EBITDA'],['roe','Return on equity · %']].map(([k,t])=>bars(rows.map(r=>[r.symbol,r.market?.[k]]),t)).join('')+'</div>'
}
export function flowMap(host,d){
 const flows=d.sectors.filter(r=>ok(r.netLatestHalfCr)&&r.netLatestHalfCr!==0).sort((a,b)=>Math.abs(b.netLatestHalfCr)-Math.abs(a.netLatestHalfCr)).slice(0,8)
 if(flows.length){
  const scale=Math.max(...flows.map(r=>Math.abs(r.netLatestHalfCr)))
  const ribbon=flows.map((r,i)=>{
   const y=22+i*35,v=r.netLatestHalfCr,x=v>0?85:217,end=v>0?217:85
   return '<g><title>'+e(r.sector)+' · '+fmt(v)+' Cr</title><path d="M'+x+' '+y+' C145 '+y+' 145 '+(y+12)+' '+end+' '+(y+12)+'" stroke="var(--ab-'+(v>0?'bull':'bear')+')" opacity=".68" stroke-width="'+(17*Math.abs(v)/scale)+'" fill="none"/><text x="4" y="'+(y+4)+'">'+(v>0?'FPI':e(r.sector.slice(0,12)))+'</text><text x="223" y="'+(y+16)+'">'+(v>0?e(r.sector.slice(0,12)):'FPI')+'</text><text x="408" text-anchor="end" y="'+(y+12)+'">'+fmt(v)+'</text></g>'
  }).join('')
  host.querySelector('.flow-tables-split')?.insertAdjacentHTML('beforebegin','<details class="ev-desk"><summary>FPI net flows · '+e(d.period2Label)+' · ₹ Cr</summary><svg style="width:100%;max-width:690px;display:block;margin:auto;fill:currentColor;font-size:10px" viewBox="0 0 412 '+(flows.length*35+28)+'">'+ribbon+'</svg>Read left to right. Width is proportional to absolute net value. This does not trace transfers between sectors.</details>')
 }
 const a=d.sectors.filter(r=>ok(r.netLatestHalfCr)&&ok(r.netPrevHalfCr))
 if(!a.length)return
 const block=document.createElement('div')
 block.className='sv-flow'
 block.innerHTML='<h3>FPI sector flows · ₹ Cr</h3><div class="actions"><button>Change</button><button>Latest</button><button>Prior</button></div><div class="sv-tiles"></div><p role="status"></p>'
 const draw=mode=>{
  const scored=a.map(r=>({r,v:[r.netLatestHalfCr-r.netPrevHalfCr,r.netLatestHalfCr,r.netPrevHalfCr][mode]})).sort((a,b)=>b.v-a.v)
  const limit=Math.max(1,...scored.map(x=>Math.abs(x.v)))
  const tiles=block.querySelector('.sv-tiles')
  tiles.innerHTML=scored.map(({r,v})=>'<button style="--shade:'+Math.round(6+Math.abs(v)*28/limit)+'%;--hue:var(--ab-'+(v<0?'bear':'bull')+')">'+e(r.sector)+'<b class="'+(v>0?'positive':v<0?'negative':'')+'">'+fmt(v)+'</b></button>').join('')
  const explain=i=>{
   const x=scored[i].r
   block.lastChild.textContent=x.sector+' · '+d.period1Label+' ₹'+fmt(x.netPrevHalfCr)+' Cr → '+d.period2Label+' ₹'+fmt(x.netLatestHalfCr)+' Cr · Change ₹'+fmt(x.netLatestHalfCr-x.netPrevHalfCr)+' Cr'
   Array.from(tiles.children).forEach((b,j)=>b.setAttribute('aria-pressed',i===j))
  }
  Array.from(tiles.children).forEach((b,i)=>b.onclick=()=>explain(i))
  explain(0)
  block.querySelectorAll('.actions button').forEach((b,i)=>{b.onclick=()=>draw(i);b.setAttribute('aria-pressed',i===mode)})
 }
 host.querySelector('.flow-tables-split')?.before(block)
 draw(0)
}
export function timeline(days){
 if(!days?.length)return ''
 const rows=days.slice(-20)
 return '<details class="sv-timeline" open><summary>Inferred institutions · last '+rows.length+' reported dates</summary><div class="sv-comparisons">'+bars(rows.map(x=>[x.date,x.net]),'Net disclosed deals · ₹ Cr')+bars(rows.map(x=>[x.date,x.total]),'Gross disclosed activity · ₹ Cr')+'</div><small>Bulk and block records matching the filters. Categories are inferred from participant names. Unreported trades and missing dates are excluded.</small></details>'
}
