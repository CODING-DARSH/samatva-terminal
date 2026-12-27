from pathlib import Path
def edit(file,*pairs):
 p=Path('hosted-assets')/file
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')
p=Path('hosted-assets/research-lab.js')
s=p.read_text()
s=s[:s.index('export async function pulse(ctx)')]+s[s.index("const missing='Not disclosed"):]
i=s.index(" (d.ownership?.length?")
j=s.index(" '<div class=\"rx-feed",i)
s=s[:i]+" shareholding(d.ownership)+\n"+s[j:]
s=s.replace("function ledger(d,compact=false){","""function shareholding(rows){
 if(!rows?.length)return ''
 const quarters=[...new Map(rows.map(r=>[r.period,r])).values()].sort((a,b)=>b.period.localeCompare(a.period))
 const change=(r,prior,key,days,gap)=>{
  const delta=(Date.parse(r.period)-Date.parse(prior?.period))/86400000
  return Math.abs(delta-days)<gap&&ok(r[key])&&ok(prior?.[key])?tone(r[key]-prior[key],' pp'):'—'
 }
 return box('Quarterly shareholding',note('Bars show the promoter stake as a share of outstanding equity. Changes are in percentage points.')+
  table(['Period','Promoter','Quarter Δ','Year Δ','Public','Quarter Δ','Employee trust','Filed','Notes'],quarters.map((r,i)=>{
   const prior=quarters[i+1],year=quarters.find(x=>Math.abs((Date.parse(r.period)-Date.parse(x.period))/86400000-365)<15)
   const bar=ok(r.promoter)&&r.promoter>=0&&r.promoter<=100?'<meter min="0" max="100" value="'+r.promoter+'" aria-label="Promoter stake"></meter> ':''
   return [source(r.sourceURL,r.period),bar+num(r.promoter,'%'),change(r,prior,'promoter',91,15),change(r,year,'promoter',365,15),num(r.public,'%'),change(r,prior,'public',91,15),num(r.employeeTrust,'%'),e(r.published),e(r.notes)]
  })))
}
function ledger(d,compact=false){""")
p.write_text(s)
edit('money-flow.js',("FII & DII Cash Flow Pulse","FII & DII cash flow"),("Institutional Delivery Pulse","Delivery and turnover"),("FII / FPI Sector-Wise Buying & Selling (NSDL)","FPI flows by sector · NSDL"))

