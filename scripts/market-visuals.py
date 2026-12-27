from pathlib import Path
def edit(name,*pairs):
 p=Path('hosted-assets')/name
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')
edit('../worker-src/lib/ownership-breakdown.mjs',(' const groups=new Map()', ' const groups=new Map(),days=new Map()'),('   market++',"""   market++
   if(Number.isFinite(r.value)&&/Mutual|Insurance|FII|AIF/.test(r.category)){
    const item=days.get(r.date)||{date:r.date,net:0,total:0}
    item.net+=r.side==='BUY'?r.value:-r.value
    item.total+=r.value
    days.set(r.date,item)
   }"""),('summary:{buys,sells','summary:{days:[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)),buys,sells'))
edit('research-lab.js',("import * as U", "import {timeline,statementCharts,peerCharts} from '/market-visuals.js'\nimport * as U"),
(" (s.leaders.length?box", " timeline(s.days)+\n (s.leaders.length?box"),
(" (f?box('Annual filings", " (f?statementCharts(f)+box('Annual filings"),
("dest.innerHTML=table(['Company','CMP", "dest.innerHTML=peerCharts(rows)+table(['Company','CMP"),
("'Ask Equora'","'Samatva Intelligence'"),
("['Are promoters walking the talk?'","['Quarterly sales and profit from filings','Are promoters walking the talk?'"))
edit('index.html',('Ask Equora','Samatva Intelligence'))
edit('../worker-src/lib/research-service.mjs',("  for(const a of fin?.data?.annual||[])", """  for(const q of fin?.data?.quarters?.slice(0,4)||[]){
   if(q.source&&Number.isFinite(q.revenue)&&Number.isFinite(q.pat))add('results',q.source,q.period,'Quarterly sales ₹'+num(q.revenue)+' Cr · PAT ₹'+num(q.pat)+' Cr'+(Number.isFinite(q.opm)?' · OPM '+num(q.opm)+'%':''))
  }
  for(const a of fin?.data?.annual||[])"""),
("if(symbols.length===1&&list.has(symbols[0])&&/talk|sales|revenue|profit|guidance|earnings|business|management|promot|result/i.test(question)){\n  const target=symbols[0]\n  await maybe(()=>dossier(s,target,false))","""if(/filing|quarter|talk|sales|revenue|profit|guidance|earnings|business|management|promot|result/i.test(question)){
  await Promise.all(symbols.filter(x=>list.has(x)).map(target=>maybe(()=>accounts(s,target))))"""),
("const matching=/promot", "const matching=/quarter|filing/i.test(text)?/results|guidance/i:/promot"))
edit('money-flow.js',("import {flowDate","import {flowMap} from '/market-visuals.js';\nimport {flowDate"),
("  lastFpi.set(host,JSON.stringify([d,perfRows]));","  flowMap(host,d);\n  lastFpi.set(host,JSON.stringify([d,perfRows]));"))

