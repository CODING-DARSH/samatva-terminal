from pathlib import Path
import re
base=Path('hosted-assets')
def read(name):return (base/name).read_text(encoding='utf-8-sig')
def save(name,body):(base/name).write_text(body,encoding='utf8')
def cut(t,a,b,r=''):
 i=t.index(a);return t[:i]+r+t[t.index(b,i+len(a)):]
s=read('app.js')
for key in ['portfolio','strategy-backtest','horizons','trade-intelligence','client-deals','emerging','conviction','breakout-radar','bullish-confirmation','singularity']:
 s=re.sub(r"^ '?"+key+r"'?:lazyRoute.*\n",'',s,flags=re.M)
s=cut(s,'const titles=', 'function legalDesk',"""const titles={business:'Filings & peers','exchange-of-hands':'Ownership changes',pulse:'Indices & derivatives',fundamentals:'Company research',desk:'Market desk','watch-quotes':'Watchlist','market-breadth':'Market breadth',legal:'Terms & privacy',technicals:'Charts',rotation:'Sector rotation',connections:'Data sources','money-flow':'Money flow'}
const aliases={portfolio:'watch-quotes','client-deals':'exchange-of-hands',conviction:'fundamentals',emerging:'market-breadth',horizons:'fundamentals','breakout-radar':'technicals','bullish-confirmation':'technicals','strategy-backtest':'technicals',terms:'legal',privacy:'legal',disclaimer:'legal',benchmark:'market-breadth','smart-money':'exchange-of-hands',insider:'exchange-of-hands',internals:'money-flow',settings:'connections',data:'connections'}

""")
s=cut(s,'  if(memberRoutes.has(route))','  await routes[route]')
s=s.replace("const memberRoutes=new Set(['strategy-backtest']);","")
s=cut(s," {id:'r-client-deals'"," {id:'r-flow'", """ {id:'r-changes',label:'Ownership changes and exchange disclosures',run:()=>location.hash='#exchange-of-hands'},
 {id:'r-pulse',label:'Indices and derivatives',run:()=>location.hash='#pulse'},
 {id:'r-business',label:'Filings and peer comparison',hint:'4',run:()=>location.hash='#business'},
""")
s=re.sub(".*id:'r-strategy'.*\n","",s)
s=s.replace("'4':'#conviction'","'4':'#business'").replace("'7':'#strategy-backtest'","'7':'#fundamentals'")
s=s.replace("try{D.go('technicals',await D.resolveSymbol(symbolField.value))}","try{const symbol=await D.resolveSymbol(symbolField.value);location.hash=(document.body.dataset.route==='technicals'?'technicals':'fundamentals')+'?'+new URLSearchParams({symbol})}")
s=s.replace("Business &amp; exchange activity","Filings &amp; peers")
s=s.replace("const ctx={root,params:new URLSearchParams(query),", """const selected=new URLSearchParams(query)
 if(['technicals','fundamentals','business'].includes(route)){
  if(!selected.has('symbol')&&symbolField.value.trim()&&route!=='technicals')selected.set('symbol',symbolField.value.trim())
  if(selected.get('symbol'))symbolField.value=selected.get('symbol')
 }
 const ctx={root,params:selected,""")
save('app.js',s)
s=read('desk-navigation.js')
s="""const groups=[
 ['Workspace',[['desk','Market desk'],['fundamentals','Companies'],['technicals','Charts'],['watch-quotes','Watchlist']]],
 ['Markets',[['market-breadth','Breadth'],['rotation','Sector rotation'],['money-flow','Money flow'],['pulse','Indices & F&O']]],
 ['Disclosures',[['exchange-of-hands','Ownership changes']]]
];
"""+s[s.index('const destinations'):]
s=s.replace("key==='desk'?'Desk':name","key==='desk'?'Desk':key==='fundamentals'?'Research':name").replace("const group=['breakout-radar','bullish-confirmation'].includes(route)?groups[2]:groups.find","if(route==='business')route='fundamentals';const group=groups.find")
save('desk-navigation.js',s)
s=read('index.html')
s=re.sub('<meta name="description".*','<meta name="description" content="Samatva Terminal · Company filings, financial statements and market research.">',s)
s=re.sub('<li><a href="#conviction".*','<li><a href="#fundamentals">Research a company</a><p>Review statements, ownership and official filings, then compare peers.</p></li>',s)
s=s.replace('saved strategies &amp; account workspaces','your research workspace').replace('Chart a symbol','Search companies')
icons=dict(re.findall(r'<a href="#([\w-]+)" data-destination="[\w-]+">\s*(<svg.*?</svg>)',s,re.S))
nav=''
for title,items in [('Workspace',[('desk','Market desk'),('fundamentals','Companies'),('technicals','Charts'),('watch-quotes','Watchlist')]),('Markets',[('market-breadth','Breadth'),('rotation','Sector rotation'),('money-flow','Money flow'),('pulse','Indices &amp; F&amp;O')]),('Disclosures',[('exchange-of-hands','Ownership changes'),('connections','Data sources')])]:
 nav+='<div class="nav-group" data-nav-group="'+title+'"><div class="nav-group-label">'+title+'</div>\n'
 for k,label in items:nav+=f'<a href="#{k}" data-destination="{k}">{icons.get(k,"")}<span class="nav-label">{label}</span></a>\n'
 nav+='</div>\n'
s=cut(s,'<div class="nav-group" data-nav-group="Desk">','<div class="nav-mobile-tools">',nav)
save('index.html',s)
s=read('market-desk.js')
s=cut(s,'const toolsList = [','];',"""const toolsList = [
 ['fundamentals','Company research','Financial statements and ratios'],
 ['business','Filings & peers','Company disclosures and comparisons'],
 ['exchange-of-hands','Ownership changes','Bulk deals and insider filings'],
 ['technicals','Charts','Price, volume and relative strength'],
""").replace('Indian Equities Terminal','Equity research').replace('RRG Map','Rotation map')
save('market-desk.js',s)
s=read('pro.js')
s=cut(s,' const bpStrip=','mountedChart=mounted;')
s=re.sub(r"^.*(?:openKiteOrderTicket|pro-kite-trade|pro-blueprint-toggle).*\n",'',s,flags=re.M)
s=s.replace('<div id="pro-blueprint-strip" class="bo-pro-strip" hidden></div>','')
s=re.sub(r"""^  '<a href="#strategy-backtest.*\n""",'',s,flags=re.M)
s=s.replace('#breakout-radar?', '#business?').replace('Breakout &amp; Pullback Radar','Filings &amp; peers').replace('Open Logistic &amp; Breakout Engine','Company filings')
s=re.sub(r'<a class="button" href="#strategy-backtest.*?</a>','',s)
save('pro.js',s)
s=read('chart-coach.js').replace('<button data-risk>','<button hidden data-risk>').replace('<button data-check>','<button hidden data-check>')
save('chart-coach.js',s)
s=read('sources.js').replace(' <a class="button primary" href="#portfolio">Open Portfolio &amp; Kite Connect ↗</a>','')
save('sources.js',s)
s=read('company-profile.js').replace('Own this business ↗','Filings &amp; peers ↗').replace('Exchange of hands</a>','Ownership changes</a>').replace("U.head('Company Fundamentals'","U.head('Company research'")
s=re.sub('<a class="button" href="#breakout-radar.*?</a><a class="button" href="#strategy-backtest.*?</a>', '',s)
save('company-profile.js',s)
s=read('market-breadth.js').replace('<a class="button" href="#breakout-radar">Breakout &amp; Pullback Engine</a>','<a class="button" href="#rotation">Sector rotation</a>')
save('market-breadth.js',s)
s=read('money-flow.js').replace('#breakout-radar?', '#fundamentals?').replace('Open in Breakout & Pullback Engine','Company research').replace('>BP</a>','>Research</a>').replace('#client-deals">Client deals','#exchange-of-hands">Ownership changes').replace("['orders','Order book'],","")
save('money-flow.js',s)
s=read('rotation.js').replace('#breakout-radar?', '#fundamentals?').replace('>Levels</a>','>Financials</a>')
s=re.sub('<a href="#horizons.*?</a> · ', '',s)
save('rotation.js',s)
save('filing-watch.js',read('filing-watch.js').replace('#conviction?','#business?').replace('Deep audit','Filings'))
s=read('research-lab.js').replace("wrap(ctx,'Own this business'","wrap(ctx,'Filings & peers'").replace("'Business X-ray'","'Filings'").replace(",levels:'Price levels'","").replace("deals:'Exchange of hands'","deals:'Ownership'").replace("wrap(ctx,'Exchange of hands'","wrap(ctx,'Ownership changes'")
s=cut(s,'function chart(t)',"const missing=")
s=re.sub(".*if\\(k==='levels'\\).*\n",'',s)
s=s.replace(",'Relative strength','Quality'",",'Relative strength'").replace("num(rs?.risk),e(gate)","num(rs?.risk)").replace("Inside the zone or stretched?","Revenue and profits")
s=s.replace("e(r.impact)","e(r.role||r.kind)").replace('Impact is a rule-based interpretation. ','')
s=s.replace("note(d.status)+","(d.status==='Gemini key unavailable'?note('PDF summaries unavailable · Open source documents below.'):note(d.status))+")
s=s.replace("box('Walking the talk',","(d.review.tests.length?box('Guidance vs results',").replace(".join(''))+'</div>'+\\n", ".join(''))+'</div>'+\\n")
s=s.replace("t.risks.map(r=>'<div class=\"rx-down\">'+e(r.date+' '+r.client+' '+r.qty)", "t.risks.map(r=>'<div class=\"rx-down\">'+e(r.date+' '+r.client+' '+r.qty)")
s=s.replace(".join('')).join(''))+'</div>'+"," .join('')).join('')):'')+'</div>'+")
s=s.replace("if(!chat){","if(!chat){")
save('research-lab.js',s)

