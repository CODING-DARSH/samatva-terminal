from pathlib import Path
def edit(file,*pairs):
 p=Path('hosted-assets')/file
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')
edit('../worker-src/breakout/breakout-core.cjs',
("'21D Momentum'];","'21D Momentum', 'VCP contraction'];"),
('        mom21,','        mom21,\n        BMath.parametricVcpAt(bars, idx)?.isVcpContracting ? 1 : 0,'),
('samples.push({ x, y });','samples.push({ x, y, idx:i });'),
('const k = 6;', 'const k = featNames.length;'),
("""    if (samples.length >= 25) {
      const cut = Math.floor(samples.length * 0.65);
      const tr = samples.slice(0, cut), te = samples.slice(cut);""","""    const cut = Math.floor(samples.length * 0.65);
    const te = samples.slice(cut);
    // No training label may include a price from the holdout period.
    const tr = samples.slice(0, cut).filter(row => row.idx + horizon < te[0].idx);
    const diverse = rows => rows.some(r=>r.y===1) && rows.some(r=>r.y===0);
    const evaluated = tr.length >= 20 && te.length >= 10 && diverse(tr) && diverse(te);
    if (evaluated) {"""),
('liveVec ? fullModel.predict(liveVec) : { prob: 0.4, contrib: Array(6).fill(0) }','liveVec && samples.length >= 20 && diverse(samples) ? fullModel.predict(liveVec) : { prob: null, contrib: [] }'),
('const drivers = featNames.map','const drivers = pred.prob == null ? [] : featNames.map'),
("status: samples.length >= 20 ? 'CALIBRATED' : 'LOW_SAMPLE',","""status: evaluated ? 'EVALUATED' : 'LOW_SAMPLE',
      modelVersion: 'vcp-logit-v1',
      trainCount: tr.length, holdoutCount: te.length, purgeCount: cut - tr.length,"""),
('baseRatePct: fullModel.posRate * 100','baseRatePct: samples.length ? fullModel.posRate * 100 : null'),
('pLogisticPct: pLogit * 100','pLogisticPct: pLogit == null ? null : pLogit * 100'),
('    pLogistic: res.modelTournament?',"""    modelVersion: res.modelTournament?.modelVersion,
    brierSkillPct: res.modelTournament?.brierSkillPct,
    trainCount: res.modelTournament?.trainCount,
    holdoutCount: res.modelTournament?.holdoutCount,
    pLogistic: res.modelTournament?"""))
edit('app.js',(' desk:marketDesk,',""" desk:marketDesk,
 conviction:lazyRoute(()=>import('/conviction-workspace.js'),'convictionDesk'),
 'breakout-radar':lazyRoute(()=>import('/breakout-workspace.js'),'breakoutLab'),
 'strategy-backtest':lazyRoute(()=>import('/strategy-backtest.js'),'strategyBacktest'),"""),
('const titles={',"""const titles={conviction:'Conviction Engine','breakout-radar':'Breakout & pullback','strategy-backtest':'Strategy backtest',"""),
("conviction:'fundamentals',","'conviction-engine':'conviction',"),
("'breakout-radar':'technicals',","breakouts:'breakout-radar',pullback:'breakout-radar',"),
("'strategy-backtest':'technicals',",""),
("const cmdActions=[","""const cmdActions=[
 {id:'r-conv',label:'Conviction Engine',run:()=>location.hash='#conviction'},
 {id:'r-bo',label:'Breakout & pullback · VCP + logistic probability',run:()=>location.hash='#breakout-radar'},
 {id:'r-test',label:'Strategy backtest',run:()=>location.hash='#strategy-backtest'},"""))
edit('desk-navigation.js',(" ['Markets',",""" ['Trading tools',[['conviction','Conviction Engine'],['breakout-radar','Breakout & pullback'],['strategy-backtest','Strategy backtest']]],
 ['Markets',"""))
nav='<div class="nav-group" data-nav-group="Markets">'
links=''
for k,label,path in [('conviction','Conviction Engine','M3 19V9m6 10V5m6 14v-6m6 6V3'),('breakout-radar','Breakout &amp; pullback','M2 18l7-8 5 4 8-11m-7 0h7v7'),('strategy-backtest','Strategy backtest','M3 3v18h18M6 14l4-6 5 7 6-9')]:
 links+=f'<a href="#{k}" data-destination="{k}"><svg class="nav-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="{path}"/></svg><span class="nav-label">{label}</span></a>\n'
edit('index.html',(nav,'<div class="nav-group" data-nav-group="Trading tools"><div class="nav-group-label">Trading tools</div>'+links+'</div>\n'+nav))
edit('compute-client.js',("'2y'","'5y'"))
edit('chart-coach.js',('button hidden data-check','button data-check'),('button hidden data-risk','button data-risk'))
edit('money-flow.js',("['research','Derivatives']","['orders','Order book'],['research','Derivatives']"))
edit('pro.js',("  '<a href=\"#fundamentals?", """  '<a href="#conviction?'+new URLSearchParams({symbol})+'">Conviction Engine</a>'+
  '<a href="#breakout-radar?'+new URLSearchParams({symbol})+'">Breakout &amp; pullback</a>'+
  '<a href="#fundamentals?"""))

