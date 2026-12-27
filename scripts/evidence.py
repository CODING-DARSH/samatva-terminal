from pathlib import Path
def edit(name,*pairs):
 p=Path('hosted-assets')/name
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')

edit('company-profile.js',('import {estimate,',"import {installEvidence} from './evidence-view.js';\nimport {estimate,"),('''          '<button type="button" data-fund-tab="overview"''','''          '<button type="button" data-fund-tab="evidence" aria-pressed="false">Evidence lab</button>'+
          '<button type="button" data-fund-tab="overview"'''),('''        '<section data-fund-panel="overview">''','''        '<section data-fund-panel="evidence" hidden></section>'+
        '<section data-fund-panel="overview">'''),('for (const tabBtn of out.querySelectorAll','const loadEvidence=installEvidence(out,d)\n      for (const tabBtn of out.querySelectorAll'),('const target = tabBtn.dataset.fundTab;',"""const target = tabBtn.dataset.fundTab;
          if(target==='evidence')void loadEvidence();"""),('''        };
      }
    } catch (error)''','''        };
      }
      if(ctx.params.get('panel')==='evidence')out.querySelector('[data-fund-tab=evidence]').click()
    } catch (error)'''))
edit('conviction-study.js',('import regimes',"import {rollingReport} from './audit-report.js'\nimport regimes"),(" table(['Selected rule'", " rollingReport()+\n table(['Selected rule'"),("'Baseline'","'Unmatched baseline'"),("if(!x)return","if(!Array.isArray(x)||x.length!==8||!x.every(Number.isFinite))return"),("const z=r?r.w.slice(1).reduce((s,w,i)=>s+w*(x[i]-r.mu[i])/r.sd[i],r.w[0]):null\n const p=r?1/(1+Math.exp(-z)):null",""),(",'Logistic':r&&p>=.55",""),("Model estimate of positive net return '+(r?pct(100*p):'unavailable')+'","Forecast withheld · no validated probability"))
edit('strategy-backtest.js',('import * as D',"import {monthly} from './research-map.js'\nimport {rollingReport} from './audit-report.js'\nimport * as D"),('''</form></section><div id="bt-output"></div>';''','''</form></section>'+rollingReport()+'<div id="bt-output"></div>';'''),("    suiteHtml+","    monthly(d.equity)+suiteHtml+"),("U.card('Equity curve vs Buy & Hold'","U.card(d.comparison?'Equity curve vs saved strategy':'Equity curve vs Buy & Hold'"))
edit('leading-trial.js',('import * as D',"import {inspectTrial} from './evidence-view.js'\nimport * as D"),(" <div class=\"le-grid\">\n ${cell('Swing filters'".replace('\\$','$'),""" ${inspectTrial(r,data.date)}
 <div class="le-grid">
 ${cell('Swing filters'""".replace('\\$','$')),("Logistic / Risk First cutoff","Uncalibrated score / cutoff"),("The displayed probability","The displayed model score"),("'Setup','Logistic','Cutoff'","'Setup','Model score','Cutoff'"),("const rows=data.results.filter(r=>r.window==='Full_OOS')","const rows=data.results.filter(r=>r.window==='Full_OOS')\n if(!rows.length)return '<p>No out-of-sample report available.</p>'"))
edit('market-desk.js',('import {validFlows',"import {sectorMap} from './research-map.js'\nimport {validFlows"),("""    '<section class="folio-tools">""","""    '<details class="ev-desk" data-ev-map hidden></details>'+
    '<section class="folio-tools">"""),("const ranked=sectorExtremes(d.rows);","sectorMap(ctx.root.querySelector('[data-ev-map]'),d)\n      const ranked=sectorExtremes(d.rows);"),("if (ctx.valid()) secBox.innerHTML = U.empty('Sector snapshot unavailable.');","if (ctx.valid()){ctx.root.querySelector('[data-ev-map]').hidden=true;secBox.innerHTML = U.empty('Sector snapshot unavailable.')}"))
edit('samatva-surface.js',("headers+',.folio-tools","headers+',.ev-card,.ev-map,.ev-report,.folio-tools"))
p=Path('build-research-client.mjs')
p.write_text(p.read_text().replace("'samatva-surface.css'];","'samatva-surface.css','audit.css'];"))

