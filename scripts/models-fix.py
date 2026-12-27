from pathlib import Path
def edit(file,*pairs):
 p=Path('hosted-assets')/file
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')
edit('breakout-workspace.js',('  async function loadDeepAnalysis(symInput) {','  async function loadDeepAnalysis(symInput) {\n    const id=++detailRequest;\n    auditHost.replaceChildren();'),('  form.elements.basket.onchange', '''  form.elements.horizon.onchange = () => {
    syncFormToCfg();
    loadDeepAnalysis(cfg.symbol);
    runScan();
  };
  form.elements.basket.onchange'''))

