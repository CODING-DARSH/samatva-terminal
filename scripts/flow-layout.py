from pathlib import Path
def edit(file,*pairs):
 p=Path('hosted-assets')/file
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')
import re
for name in ['app.js','index.html']:
 p=Path('hosted-assets')/name
 s=p.read_text()
 s=''.join(x for x in s.splitlines(True) if not any(k in x for k in ['pulse:lazyRoute','r-pulse','href="#pulse"']))
 p.write_text(s.replace("pulse:'Indices & derivatives',","").replace("const aliases={","const aliases={pulse:'desk',"))
edit('desk-navigation.js',(",['pulse','Indices & F&O']",""))
edit('market-desk.js',('<a href="#pulse" class="rx-link">Index &amp; F&amp;O overview →</a>',''))
p=Path('hosted-assets/money-flow.js')
s=p.read_text()
i=s.index(' const views=')
j=s.index("  '<section data-flow-panel",i)
s=s[:i]+""" const views=[
  ['overview','Overview','Institutional cash flows and intraday turnover'],
  ['sector','Sectors','Sector leadership and foreign investment'],
  ['scanner','Delivery','Delivery volume and participation'],
  ['compare','Compare','Stock activity side by side'],
  ['deals','Deals','Bulk trades and company events'],
  ['insiders','Insiders','Reported insider transactions'],
  ['orders','Order book','Bid and ask imbalance'],
  ['research','Derivatives','Futures and open interest']
 ];
 ctx.root.innerHTML='<div class="mf-desk"><header class="mf-head"><h1>Money flow</h1><a href="#exchange-of-hands">Ownership ↗</a><button type="button" data-flow-refresh>Refresh</button></header>'+
  '<nav class="mf-switch" aria-label="Money flow reports">'+views.map(([key,label,desc])=>'<button type="button" data-flow-view="'+key+'" title="'+desc+'" aria-pressed="false">'+label+'</button>').join('')+'</nav>'+
  '<div class="mf-caption"></div><div class="mf-content">'+
"""+s[j:]
s=s.replace(" const reportSelect=ctx.root.querySelector('.report-select select');","").replace("  reportSelect.value=view;","  ctx.root.querySelector('.mf-caption').textContent=views.find(x=>x[0]===view)[2];").replace(" reportSelect.onchange=()=>selectReport(reportSelect.value);","")
s=s.replace('FII & DII Institutional Cash Flow · ','FII & DII cash flow · ').replace('Institutional Delivery vs Speculation Pulse · ','Delivery and turnover · ').replace('Intraday Traded-Value Leaders','Intraday turnover leaders')
p.write_text(s)

