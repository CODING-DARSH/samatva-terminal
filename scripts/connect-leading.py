from pathlib import Path
def edit(file,*pairs):
 p=Path('hosted-assets')/file
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')
edit('../worker-src/lib/research-service.mjs',("import {store,", "import trialMarket from './trial-market.json' with {type:'json'};\nimport {store,"),("new Set(['exchange-of-hands'", "new Set(['leading-edge','exchange-of-hands'"),(' const s=store(env,request,base)'," if(path==='leading-edge')return response(trialMarket)\n const s=store(env,request,base)"))
edit('conviction-workspace.js',('import {study,stockStudy}',"import {mountTrial,trialContext} from '/leading-trial.js';\nimport {study,stockStudy}"),
("let activeTab = initialSym ?", "let activeTab = params.get('view')==='leading'?'leading':initialSym ?"),
('          <button type="button" role="tab" data-conv-tab="dossier"',"""          <button type="button" role="tab" data-conv-tab="leading" aria-selected="${activeTab==='leading'}">Leading Edge</button>
          <button type="button" role="tab" data-conv-tab="dossier\""""),
('      <div class="actions research-links">','''      <div data-conv-view="leading" ${activeTab==='leading'?'':'hidden'}></div>
      <div data-conv-extra ${activeTab==='leading'?'hidden':''}>
      <div class="actions research-links">'''),
('      <div data-conv-view="screener"', '      </div>\n      <div data-conv-view="screener"'),
('<div data-decision>', '<div data-le-audit></div><div data-decision>'),
('  function switchTab(next) {',"""  const leading=el('[data-conv-view=leading]');
  let drawTrial;
  const startTrial=()=>drawTrial??=mountTrial(leading,ctx,s=>scanRows.get(s)?.cap||'unclassified');
  if(activeTab==='leading')startTrial();
  function switchTab(next) {
    leading.hidden=next!=='leading';
    el('[data-conv-extra]').hidden=next==='leading';
    if(next==='leading')startTrial();
    history.replaceState(history.state,'',next==='leading'?'#conviction?view=leading':next==='dossier'?'#conviction?symbol='+encodeURIComponent(currentSymbol):'#conviction');"""),
('  for (const b of tabBtns) b.onclick = () => switchTab(b.dataset.convTab);',"""  for(const b of tabBtns)b.onclick=()=>{
    if(b.dataset.convTab==='dossier'&&activeTab!=='dossier')openDossier(currentSymbol)
    else switchTab(b.dataset.convTab)
  };"""),
('      scanRows = new Map(next.rows.map((row) => [row.symbol, row]));','      scanRows = new Map(next.rows.map((row) => [row.symbol, row]));\n      drawTrial?.();'),
('    const requestId = ++dossierRequest;',"""    const requestId = ++dossierRequest;
    el('[data-le-audit]').replaceChildren();
    void trialContext(el('[data-le-audit]'),sym,null);"""),
('      auditEvidence = result;',"""      auditEvidence = result;
      void trialContext(el('[data-le-audit]'),result.symbol,result.asOfDate);"""))
edit('breakout-workspace.js',("import { evidence, modelPanel }","import {trialContext} from '/leading-trial.js';\nimport { evidence, modelPanel }"),
('      ${modelPanel(d)}','      <div data-le-breakout></div>\n      ${modelPanel(d)}'),
("    const canvasHost = chartSec.querySelector", "    void trialContext(chartSec.querySelector('[data-le-breakout]'),d.symbol,d.asOfDate);\n    const canvasHost = chartSec.querySelector"))
edit('app.js',('const cmdActions=[',"""const cmdActions=[
 {id:'r-leading',label:'Leading Edge · P7, Risk First, VCP and Logistic',run:()=>location.hash='#conviction?view=leading'},"""))
edit('market-desk.js',("  ['conviction','Conviction Engine'", "  ['conviction?view=leading','Leading Edge','P7 basket, VCP and swing signals'],\n  ['conviction','Conviction Engine'"))

