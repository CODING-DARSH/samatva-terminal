from pathlib import Path
def edit(name,*pairs):
 p=Path('hosted-assets')/name
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')

edit('evidence-view.js',('const events=rows.slice(0,40)',"""const events=rows.slice().sort((a,b)=>String(b.disclosed||b.date).localeCompare(String(a.disclosed||a.date))).slice(0,40)
 const prices=b.slice(-126)
 const markers=events.map((r,i)=>{
  const j=prices.findIndex(x=>x.date>=r.disclosed)
  if(j<0||prices.length<2||prices[0].date>r.disclosed||events.slice(0,i).some(x=>x.disclosed===r.disclosed))return ''
  return '<button type="button" title="'+e(r.disclosed)+'" aria-label="Events on '+e(r.disclosed)+'" data-event="'+i+'" style="left:'+100*j/(prices.length-1)+'%"></button>'
 }).join('')"""),("""return note('NSE disclosures · up to 40 returned events. Only disclosed dates receive a price comparison.')+""","""return note('NSE · up to 40 returned events. Gold markers use disclosure dates. Select one to inspect the event.')+
 (prices.length>1?'<div class="ev-prices">'+spark(prices.map(x=>x.c))+markers+'</div>'+note(prices[0].date+' → '+prices.at(-1).date+' · daily closes'):'')+"""),
 ("(events.length?events.map(r=>{","(events.length?events.map((r,index)=>{"),
 ("return '<details><summary>'+e((day","return '<details data-row=\"'+index+'\"><summary>'+e((day"),
 ("line('Reported quantity',fmt(r.qty))","(finite(r.qty)?line('Reported quantity',fmt(r.qty)):'')"),
 ("  if(btn.hasAttribute('data-focus'))","""  if(btn.hasAttribute('data-event')){
   const row=host.querySelector('[data-row="'+btn.dataset.event+'"]')
   if(row){row.open=true;row.querySelector('summary').focus();row.scrollIntoView({block:'center'})}
   return
  }
  if(btn.hasAttribute('data-focus'))"""),
 ("  const trial=D.api","""  const filings=D.api('disclosures?'+q).catch(()=>null)
  const trial=D.api"""),
 ("""  fill('events',timeline((report?.rows||[]).filter(r=>r.symbol===d.symbol),b)+""",r"""  const notices=await filings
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
  fill('events',note(docs.length+' dated announcements · '+transactions.length+' ownership records. '+(!report?'Ownership feed unavailable. ':'')+(!notices?'Filing feed unavailable.':''))+timeline(activity,b)+"""))
p=Path('hosted-assets/audit.css')
with p.open('a') as f:f.write("""
.ev-prices{position:relative;margin:8px 12px}
main#main .ev-prices button{position:absolute;bottom:0;width:15px;min-width:0;padding:0;min-height:0;height:100%;transform:translateX(-50%);border:none;background:linear-gradient(to right,transparent 45%,var(--sv-gold) 46% 54%,transparent 55%)}
.ev-prices button:after{content:'';position:absolute;bottom:0;left:3px;width:9px;height:9px;border-radius:50%;background:var(--sv-gold)}
.ev-prices svg{width:100%;height:auto;display:block}
""")
edit('evidence-view.js',('class="ev-spark" viewBox="0 0 300 68"','class="ev-spark" viewBox="0 0 300 68" preserveAspectRatio="none"'))

