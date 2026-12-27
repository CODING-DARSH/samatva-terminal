from pathlib import Path
def edit(file,*pairs):
 p=Path('hosted-assets')/file
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')
p=Path('hosted-assets/breakout-workspace.js')
s=p.read_text()
i=s.index("    chartSec.querySelector('#bo-kite-buy')")
j=s.index("    chartSec.querySelector('#bo-export-json')",i)
s=s[:i]+s[j:]
s=''.join(line if 'BULLISH PROB EDGE' not in line else '              <td>${evidence(d)}</td>\n' for line in s.splitlines(True) if 'id="bo-kite-' not in line)
i=s.index('  async function loadDeepAnalysis')
s=s[:i]+'  let detailRequest=0;\n'+s[i:].replace('    let sym = String(symInput)', '    const id=++detailRequest;\n    let sym = String(symInput)').replace('if (!ctx.valid()', 'if (id!==detailRequest || !ctx.valid()',3)
p.write_text(s)
edit('breakout-workspace.js',
("import { openKiteOrderTicket } from '/zerodha-trade.js';","import { evidence, modelPanel } from '/model-evidence.js';"),
('              <option value="actionable"','''              <option value="aligned" ${cfg.lens==='aligned'?'selected':''}>VCP + logistic aligned</option>
              <option value="actionable"'''),
('        <div class="bo-lens-strip actions" role="group" aria-label="Quick setup filter">','''        <div class="bo-lens-strip actions" role="group" aria-label="Quick setup filter">
          <button type="button" data-bo-quick-lens="aligned" aria-pressed="${cfg.lens==='aligned'}">VCP + logistic</button>'''),
("    if (cfg.lens === 'breakout')", "    if (cfg.lens==='aligned') rows=rows.filter(r=>evidence(r)==='Aligned');\n    else if (cfg.lens === 'breakout')"),
('<th>Setup State</th>','<th>Setup State</th><th>VCP + logistic</th>'),
('<td>${U.esc(setupShortLabel(r.setupClass))}</td>','''<td>${U.esc(setupShortLabel(r.setupClass))}</td>
        <td class="${evidence(r)==='Aligned'?'positive':''}">${evidence(r)} · ${fmtProb(r.pLogistic)}</td>'''),
('    chartSec.innerHTML = `\n','    chartSec.innerHTML = `\n      ${modelPanel(d)}\n'),
('Purged causal online binary logistic regression','Ridge logistic regression with VCP'),
('${fmtNum(d.modelTournament?.pLogisticPct, 1)}%', '${fmtProb(d.modelTournament?.pLogistic)}'))
edit('conviction-workspace.js',('import { convictionDossierOffload',"""import {modelPanel} from '/model-evidence.js';
import { breakoutAnalyzeOffload, convictionDossierOffload"""),
('<a href="#emerging">Emerging Opportunities</a>','<a href="#breakout-radar">Breakout &amp; pullback ↗</a>'),
('Deep Audit →</button>', 'Deep Audit →</button> <a href="#breakout-radar?symbol=${encodeURIComponent(r.symbol)}">VCP + logistic ↗</a>'),
('<div data-conv-dossier-host>', '<div data-conv-model></div><div data-conv-dossier-host>'),
('    const requestId = ++dossierRequest;',"""    const requestId = ++dossierRequest;
    const panel=el('[data-conv-model]');
    panel.textContent='Checking VCP and logistic probability…';
    let model=null, audit=null, horizon=15;
    try{
      const saved=Number(JSON.parse(localStorage.getItem('equora:breakout-engine:v1'))?.horizon);
      if([5,10,15,20,25].includes(saved))horizon=saved;
    }catch{}
    const current=()=>ctx.valid() && requestId===dossierRequest;
    const drawModel=()=>{if(current()&&model)panel.innerHTML=modelPanel(model,audit)};
    breakoutAnalyzeOffload({symbol:sym,horizon}).then(d=>{
      if(!current())return;
      if(d?.status!=='OK')throw Error();
      model=d;
      drawModel();
    }).catch(()=>{if(current())panel.textContent='VCP + logistic check unavailable for this history.'});"""),
('      renderDossier(result);','      renderDossier(result);\n      audit=result; drawModel();'))
edit('market-desk.js',('const toolsList = [',"""const toolsList = [
  ['conviction','Conviction Engine','Swing scores and setup evidence'],
  ['breakout-radar','Breakout &amp; pullback','VCP and logistic probability'],
  ['strategy-backtest','Strategy backtest','Historical rule comparisons'],"""))

