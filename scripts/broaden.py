from pathlib import Path
def edit(name,*pairs):
 p=Path('hosted-assets')/name
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')

edit('quote-desk.js',('import {verifiedQuote}',"import {watchTraces} from './watch-traces.js'\nimport {verifiedQuote}"),(" function paint(){"," const trace=watchTraces(ctx,out)\n function paint(){"),("""U.esc(symbol)+'</strong><small>'""","""U.esc(symbol)+'</strong><span data-trace="'+U.esc(symbol)+'"></span><small>'"""),("U.empty('No symbols match this filter.');\n   return;","U.empty('No symbols match this filter.');\n   trace();return;"))
edit('evidence-view.js',("const panels={review:", "const panels={factors:'Eight research factors',review:"),("fill('review',review(d,f));","fill('factors','Checking dated inputs…');fill('review',review(d,f));"),("  fill('trial',r?", """  const snap=b.at(-1),date=snap?.date,aligned=date&&date===data?.date&&r?.as_of===date&&Math.abs(snap.c-r.close)<.01
  const recent=b.slice(-64),valid=recent.length===64&&recent.slice(1).every((x,i)=>x.t-recent[i].t<=604800000&&Math.abs(x.c/recent[i].c-1)<=.35)
  const draw=valid?growth(snap.c,Math.max(...recent.map(x=>x.c))):null
  const ema=aligned&&[r.ema50,r.ema200].every(finite)?(r.close>r.ema50&&r.ema50>r.ema200?'Above aligned EMAs':'Trend unconfirmed'):'—'
  const dims=[
   ['Quality · '+(f.y?.year||'—'),f.bank?fmt(d.bankMetrics?.nim,'% NIM'):fmt(f.conversion,'× cash / profit')],
   ['Profit YoY · '+(f.q?.period||'—'),signed(growth(f.q?.profit,f.pq?.profit))],
   ['63-session excess',aligned?signed(r.rs63_tri,' pp'):'—'],
   ['Trend · 50 / 200',ema],
   ['Institutional Δ · quarter',finite(diff(f.h?.fii,f.ph?.fii))&&finite(diff(f.h?.dii,f.ph?.dii))?signed(diff(f.h.fii,f.ph.fii)+diff(f.h.dii,f.ph.dii),' pp'):'—'],
   ['Valuation · P/E',d.metrics?.pe>0?fmt(d.metrics.pe,'×'):'—'],
   ['Trial macro gate',aligned&&typeof data.macro==='boolean'?(data.macro?'Open':'Closed'):'—'],
   ['Below 64-close high',signed(draw)]]
  const count=dims.filter(([,v])=>!v.includes('—')).length
  fill('factors',note(count+' / 8 available · coverage only')+dims.map(([k,v])=>line(k,v)).join('')+note('Daily close '+(date||'unavailable')+' · Trial '+(data?.date||'unavailable')+' · Ownership '+(f.h?.period||'unavailable')+'. Relative strength, trend and macro require a matching session and price. No aggregate rating without validated weights.')+'<a href="#conviction?symbol='+encodeURIComponent(d.symbol)+'">Open conviction audit ↗</a>')
  fill('trial',r?"""))
edit('leading-trial.js',('''<div class="actions"><a href="#conviction?symbol=''','''<div class="actions"><a href="#fundamentals?panel=evidence&symbol=${sym}">Evidence lab ↗</a><a href="#conviction?symbol='''.replace('\\$','$')))
edit('audit.css',('html[data-motion=normal] :is(.ev-spark,.bt-charts) svg path,html[data-motion=normal] .ev-spark path','html[data-motion=normal] .ev-spark path'))
p=Path('hosted-assets/audit.css')
with p.open('a') as f:f.write("""
main#main .watch-row [data-trace]{display:block;line-height:0;width:min(70px,100%);overflow:hidden}
main#main .watch-row [data-trace] svg{max-width:100%}
@media(prefers-reduced-motion:no-preference){html[data-motion=normal] .bt-charts svg{animation:sv-arrival .48s ease-out}}
""")

