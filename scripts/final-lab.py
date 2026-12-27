from pathlib import Path
def edit(name,*pairs):
 p=Path('hosted-assets')/name
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')

edit('audit-report.js',('9 rules ×','10 rules ×'),(' of 9 cleared all windows</summary>',""" of 10 cleared all windows</summary>"""),(" rules.map(k=>{",""" '<details><summary>Forecast error · Brier score</summary><p>Mean squared error against a positive net outcome on every 30th exchange date. Lower is better. Baseline uses the training positive rate. Similar scores do not prove calibration.</p>'+
 '<div class="rx-table"><table><tr><th>Year</th><th>n</th><th>Baseline</th><th>Logistic</th><th>Boosted</th></tr>'+years.map(f=>'<tr><td>'+f.year+'</td>'+Object.values(f.calibration).map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</table></div></details>'+
 rules.map(k=>{"""),("['Signal months',r=>r.months]","""['Signal months',r=>r.months],['If excluded trades lost 100%',r=>r.n?cell((r.avg*r.n-100*r.missing)/(r.n+r.missing)):'—']"""),("'<details><summary>How to reproduce", """'<p>RS + macro was added after inspecting the other nine rules. Its small-cap result is exploratory. It is not an independent test of Leading Edge. The missing-exit stress assumes a total loss on every omitted path, including potentially unfilled trades. It is a sensitivity bound, not an estimate.</p>'+
 '<details><summary>How to reproduce"""),("Expanding training window", """RS + macro uses positive excess versus Nifty 500 TRI at 63/126/252 sessions, close above EMA50 above EMA200 and at least 85% of the prior yearly high, 50-day median turnover ≥ ₹10 Cr, annualised volatility above 5% through 55%, CMF20 above 0.03 and 253 clean sessions. Index EMA20 must exceed EMA50 and TRI exceed EMA200. Take the six strongest ranks per cap and day including ties by average 126/252 excess divided by volatility floored at 15%. No historical sector gate, consistency adjustment, quality, earnings veto or portfolio limits. Stock price returns versus a total-return index are not dividend matched.</p><p>Expanding training window"""))
edit('conviction-study.js',('No selected rule passed the final test.', 'No rule selected in the original study passed its final test.'),('No strategy passed validation.', 'No independent validation for this stock.'))
edit('research-map.js',("import {esc}","import states from './regime-strip.json'\nimport {esc}"))
p=Path('hosted-assets/research-map.js')
with p.open('a',encoding='utf8') as f:f.write("""
export function regimes(){
 return '<details class="ev-desk"><summary>Archived market regime · Nifty 500 TRI through '+states.at(-1)[0]+'</summary><div class="ev-strip">'+states.map(([date,s])=>'<i title="'+date+' · '+['Down','Mixed','Up'][s+1]+'" style="background:var(--'+['ab-bear','sv-gold','ab-bull'][s+1]+')"></i>').join('')+'</div><small>'+states[0][0]+' → '+states.at(-1)[0]+' · Green above the 200-day mean and rising over 63 sessions. Red below and falling. Gold mixed. Historical context only.</small></details>'
}
""")
edit('market-desk.js',('import {sectorMap}', 'import {sectorMap,regimes}'),('''    '<details class="ev-desk" data-ev-map''','''    regimes()+
    '<details class="ev-desk" data-ev-map'''))
edit('evidence-view.js',('const fields={','const fields={'),("const prev=JSON.parse(localStorage.getItem(key)||'null'),items=[]","const prev=JSON.parse(localStorage.getItem(key)||'null'),items=[]"),("if(!f.y&&!f.h&&!f.q)","if(!f.y&&!f.h&&!f.q)"))
p=Path('hosted-assets/audit.css')
with p.open('a') as f:f.write("""
.ev-strip{display:flex;gap:1px;margin:16px 0;height:34px}
.ev-strip i{flex:1}
.ev-strip i:hover{outline:1px solid var(--ab-ink-primary)}
""")
p=Path('C:/Users/HP/Documents/Codex/2026-11-30/the-above-banner-like-sensex-bank/work/interface-qa/evidence.cjs')
p.write_text(p.read_text(encoding='utf-8-sig').replace('SMALL CAP · 0 of 9','SMALL CAP · 1 of 10'),encoding='utf8')

