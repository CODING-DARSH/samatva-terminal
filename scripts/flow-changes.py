from pathlib import Path
def edit(name,*pairs):
 p=Path('hosted-assets')/name
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')

p=Path('hosted-assets/money-flow.js')
s=p.read_text(encoding='utf8')
s="import {flowReading,ranks} from './flow-evidence.mjs'\n"+s[:s.index('  const topBuy=d.topBuying')]+'  const [topBuy,topSell]=ranks(d.sectors)\n'+s[s.index('  const maxAbs=Math.max(1,...d.sectors'):]
s=s[:s.index('     const reading=fpiPos')]+'     const reading=flowReading(s.netLatestHalfCr,r1m);\n'+s[s.index('     const rTone=fpiPos'):]
s=s.replace('Domestic Mutual Fund / DII sector-wise monthly split is proprietary to AMCs; live daily domestic sector strength is cross-referenced against NSE Sector Index 1W/1M returns.', 'Ribbon widths show the largest absolute sector nets. Monthly index returns are separate observations over a different window. They do not identify the counterparty. ₹250 Cr is a display threshold, not a signal.').replace("d.totals?.netLatestHalfCr>=0?'positive':'negative'","U.tone(d.totals?.netLatestHalfCr)")
p.write_text(s,encoding='utf8')
edit('market-visuals.js',(" const a=d.sectors.filter", """ const flows=d.sectors.filter(r=>ok(r.netLatestHalfCr)&&r.netLatestHalfCr!==0).sort((a,b)=>Math.abs(b.netLatestHalfCr)-Math.abs(a.netLatestHalfCr)).slice(0,8)
 if(flows.length){
  const scale=Math.max(...flows.map(r=>Math.abs(r.netLatestHalfCr)))
  const ribbon=flows.map((r,i)=>{
   const y=22+i*35,v=r.netLatestHalfCr,x=v>0?85:217,end=v>0?217:85
   return '<g><title>'+e(r.sector)+' · '+fmt(v)+' Cr</title><path d="M'+x+' '+y+' C145 '+y+' 145 '+(y+12)+' '+end+' '+(y+12)+'" stroke="var(--ab-'+(v>0?'bull':'bear')+')" opacity=".68" stroke-width="'+(17*Math.abs(v)/scale)+'" fill="none"/><text x="4" y="'+(y+4)+'">'+(v>0?'FPI':e(r.sector.slice(0,12)))+'</text><text x="223" y="'+(y+16)+'">'+(v>0?e(r.sector.slice(0,12)):'FPI')+'</text><text x="408" text-anchor="end" y="'+(y+12)+'">'+fmt(v)+'</text></g>'
  }).join('')
  host.querySelector('.flow-tables-split')?.insertAdjacentHTML('beforebegin','<details class="ev-desk"><summary>FPI net flows · '+e(d.period2Label)+' · ₹ Cr</summary><svg style="width:100%;max-width:690px;display:block;margin:auto;fill:currentColor;font-size:10px" viewBox="0 0 412 '+(flows.length*35+28)+'">'+ribbon+'</svg>Read left to right. Width is proportional to absolute net value. This does not trace transfers between sectors.</details>')
 }
 const a=d.sectors.filter"""),("Institutional activity · last ","Inferred institutions · last "))
p=Path('worker-src/lib/ownership-breakdown.mjs')
s=p.read_text().replace('let buys=0','let missing=0,buys=0').replace("   market++","""   if(!['BUY','SELL'].includes(r.side)||!Number.isFinite(r.value)||r.value<0){missing++;continue}
   market++""").replace(" return {rows,summary:{days:",""" const common=new Map()
 for(const g of leaders){
  const key=g.name.toUpperCase().trim()
  if(!common.has(key))common.set(key,new Set())
  common.get(key).add(g.symbol)
 }
 const overlap=[...common].filter(([,set])=>set.size>1).sort((a,b)=>b[1].size-a[1].size).slice(0,15).map(([name,set])=>({name,symbols:[...set]}))
 return {rows,summary:{missing,overlap,days:""")
p.write_text(s)
edit('research-lab.js',(" timeline(s.days)+",""" (s.missing?note(s.missing+' records with unknown direction or value excluded from totals.'):'')+
 (s.overlap?.length?'<details class="ev-desk"><summary>Participants across companies · matching disclosures</summary>'+note('Names matched exactly after case normalization. This identifies shared activity, not beneficial ownership.')+s.overlap.map(x=>'<p><b>'+e(x.name)+'</b> · '+x.symbols.map(k=>link('exchange-of-hands',k,k)).join(' · ')+'</p>').join('')+'</details>':'')+
 timeline(s.days)+"""))
edit('evidence-view.js',('y?.equity>0?fmt(y.de,','y?.equity>0&&finite(y.debt)?fmt(y.debt/y.equity,'),("return note('No dated snapshot available.')","return note('No dated snapshot available.')"))

