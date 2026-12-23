const feeds=new Map()
const names={'leading-edge':'Leading Edge','rotation-tri':'Rotation','money-flow?view=fii-dii':'FII / DII','money-flow?view=scan':'Delivery','sector-snapshot':'Sector quotes','conviction-scan':'Conviction','fpi-sector-flows':'FPI sectors','index-ticker':'Ticker','market-overview':'Indices','exchange-of-hands':'Ownership'}
export function recordFeed(path,d){
 const name=names[path]||names[path.split('?')[0]]
 if(!name)return
 const failed=!d||d.available===false||d.status==='ERROR'||Array.isArray(d.rows)&&!d.rows.length
 const date=d?.date||d?.asOf||d?.reportDateIso||d?.coverage?.bulk||d?.sessionDate
 feeds.set(name,{name,failed,date:typeof date==='string'?date.slice(0,22):'',at:Date.now(),archive:d?.archive})
 document.dispatchEvent(new Event('samatva-feed'))
}
export function attachStatus(host,ctx,retry){
 const fmt=d=>new Date(d).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'})
 const panel=document.createElement('details')
 panel.className='sv-status'
 panel.innerHTML='<summary></summary><section><p>Session dates are provided by the source. Check times are IST and do not indicate quote freshness.</p><div></div><button type="button">Refresh desk</button></section>'
 host.after(panel)
 const title=panel.firstChild
 const draw=()=>{
  const rows=Array.from(feeds.values())
  const issues=rows.filter(r=>r.failed||r.archive)
  title.textContent=(!navigator.onLine?'Offline · ':issues.length?issues.length+' feeds need attention · ':'')+'Data status · '+rows.length+' checked'
  title.classList.toggle('amber',!navigator.onLine||!!issues.length)
  panel.querySelector('div').replaceChildren(...rows.map(r=>{
   const el=document.createElement('p')
   el.textContent=[r.name,r.failed?'Unavailable':r.archive?'Archived':'Received',r.date||'No session date','Checked '+fmt(r.at)].join(' · ')
   if(r.failed||r.archive)el.className='amber'
   return el
  }))
 }
 const resume=()=>{draw();if(ctx.valid()&&!document.hidden)retry()}
 panel.querySelector('button').onclick=resume
 document.addEventListener('samatva-feed',draw)
 window.addEventListener('online',resume)
 window.addEventListener('offline',draw)
 ctx.cleanup(()=>{document.removeEventListener('samatva-feed',draw);window.removeEventListener('online',resume);window.removeEventListener('offline',draw)})
 draw()
}
