from pathlib import Path
def edit(file,*pairs):
 p=Path('hosted-assets')/file
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')
edit('research-lab.js',('export async function exchange(ctx){',"""function ownershipView(d){
 const s=d.summary
 if(!s)return ''
 const board=list=>table(['Company','Participant','Source','Days','Bought','Sold','Net shares','Gross ₹ Cr'],list.map(r=>[
 link('exchange-of-hands',r.symbol,r.symbol),'<a href="#exchange-of-hands?'+e(new URLSearchParams({party:r.name}))+'">'+e(r.name)+'</a>',r.insider?'Insider':'Bulk / block',r.days,U.num(r.buy,0),U.num(r.sell,0),tone(r.buy-r.sell,''),r.missing?'—':num(r.gross)]))
 const gross=s.buys+s.sells
 return metrics([['Reported buys',s.market?'₹'+num(s.buys)+' Cr':'—'],['Reported sells',s.market?'₹'+num(s.sells)+' Cr':'—'],['Insider buys / sales',s.pit],['Pledges',s.pledges],['SAST notices',s.notices]])+
 (gross?'<div class="own-ratio"><i style="width:'+100*s.buys/gross+'%"></i></div>':'')+
 note('Amounts cover matching bulk and block disclosures across all pages. Both sides may be reported. Insider filings and pledges are counted separately.')+
 (s.leaders.length?box('Largest disclosed activity',board(s.leaders)+note('Top ten by reported gross value. Net shares reflect the filters above. Select a participant to trace their other disclosures.')+
 (s.repeat.length?'<details><summary>Repeat participants · multiple dates in the same stock</summary>'+board(s.repeat)+'</details>':'')):'')
}
export async function exchange(ctx){"""),
(' let page=0,busy=false',""" const filters=Object.fromEntries(['kind','side','party'].map(k=>[k,ctx.params.get(k)||'']))
 const options=(k,label,values)=>'<select name="'+k+'" aria-label="'+label+'"><option value="">'+label+'</option>'+values.map(v=>'<option '+(filters[k]===v?'selected':'')+'>'+v+'</option>').join('')+'</select>'
 out.insertAdjacentHTML('beforebegin','<form class="own-filters">'+options('kind','All reports',['Bulk','Block','PIT','SAST'])+options('side','All actions',['BUY','SELL','PLEDGE','Notice'])+'<input name="party" aria-label="Participant, role or category" maxlength="80" placeholder="Participant, role or category" value="'+e(filters.party)+'"><button>Apply</button><a href="#exchange-of-hands">Reset</a></form>')
 const form=ctx.root.querySelector('.own-filters')
 form.onsubmit=ev=>{
  ev.preventDefault()
  const p=new URLSearchParams(new FormData(form))
  if(symbol)p.set('symbol',symbol)
  if(id)p.set('sector',id)
  location.hash='exchange-of-hands?'+p
 }
 let page=0,busy=false"""),
("new URLSearchParams({symbol,sector:id,page})","new URLSearchParams({symbol,sector:id,page,...filters})"),
("const html=nav(page,d.total)+ledger(d)+nav(page,d.total)","const html=ownershipView(d)+nav(page,d.total)+ledger(d)+nav(page,d.total)"),
("if(out.dataset.at===d.retrieved&&quiet)return","if(quiet&&(out.dataset.at===d.retrieved||out.querySelector('details[open]')||out.contains(document.activeElement)))return"),
("link('business',r.symbol,r.symbol)","link(compact?'business':'exchange-of-hands',r.symbol,r.symbol)"))

