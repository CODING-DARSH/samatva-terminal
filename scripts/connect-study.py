from pathlib import Path
def edit(file,*pairs):
 p=Path('hosted-assets')/file
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')
edit('compute-worker.js',('return ConvictionMath.analyzeConvictionDossier(packet);',"""const result=ConvictionMath.analyzeConvictionDossier(packet);
    const bars=ConvictionMath.cleanCompletedDailyBars(packet.dailyBars,Date.now(),true).filter(b=>b.d<=result.asOfDate).slice(-60);
    if(bars.length<60||bars.some(b=>!(b.v>0))||bars.at(-1).d!==result.asOfDate)return result;
    const avg=(a,k)=>a.reduce((s,b)=>s+b[k],0)/a.length;
    const c=bars.at(-1).c, prior=bars.slice(-21,-1);
    const dry=avg(bars.slice(-5),'v')/avg(bars.slice(-25,-5),'v');
    const vcp=BreakoutMath.parametricVcpAt([bars[0],...bars],60);
    return {...result,study30:[c/avg(bars.slice(-50),'c')-1,c/bars.at(-21).c-1,c/Math.max(...prior.map(b=>b.h))-1,
      Math.min(5,bars.at(-1).v/avg(prior,'v')),Math.min(4,dry),vcp.legs[2].depthPct/100,Number(vcp.isVcpContracting),c/bars.at(-6).c-1]};"""))
edit('conviction-workspace.js',("import {modelSettings}", "import {study,stockStudy} from '/conviction-study.js';\nimport {modelSettings}"),
('<div data-tracked hidden','<div data-study-board>${study()}</div><div data-tracked hidden'),
('<div data-conv-model>', '<div data-study-now></div><div data-conv-model>'),
('    const requestId = ++dossierRequest;',"""    el('[data-study-now]').replaceChildren();
    const requestId = ++dossierRequest;"""),
('      auditEvidence = result;',"""      auditEvidence = result;
      el('[data-study-now]').innerHTML=stockStudy(result,scanRows.get(result.symbol),scanData?.date);"""),
('      scanError = null;',"""      if(auditEvidence?.symbol===currentSymbol)el('[data-study-now]').innerHTML=stockStudy(auditEvidence,scanRows.get(currentSymbol),next.date);
      scanError = null;"""))

