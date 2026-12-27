from pathlib import Path
def edit(file,*pairs):
 p=Path('hosted-assets')/file
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')
edit('trial-engine.mjs',("'WALK_FORWARD_MODELS.csv']","'WALK_FORWARD_MODELS.csv','PULLBACK_WATCHLIST.csv']"),
("watch,history]","watch,history,pullbacks]"),
("     if(index.includes(-1))throw Error('Missing report field '+columns[index.indexOf(-1)])\n    }else{","    }else{\n     if(index.includes(-1))throw Error('Missing report field '+columns[index.indexOf(-1)])"),
(" const pos=readRows", " const watchlist=readRows(pullbacks,'symbol as_of pullback_zone_low pullback_zone_high')\n const pos=readRows"),
(" const by=new Map", " const by=new Map"),
("by.size!==rows.length","watchlist.length!==meta.pullback_watch_count||by.size!==rows.length"),
("for(const [key,list] of [['pos',pos],['vcp',vcp]])","for(const [key,list] of [['pos',pos],['vcp',vcp],['pullback',watchlist]])"),
(" return {date,macro:meta.positional_meta.macro_ok,training:meta.training_cutoff,rows,results}", """ const data={date,macro:meta.positional_meta.macro_ok,rows,results}
 const checks=evaluateTrial(data).rows
 for(const [method,key] of [['Risk First','risk'],['Logistic','logistic'],['VCP','confirmed']]){
  if(checks.filter(r=>r[key]).length!==meta.method_counts?.[method])throw Error('Method count mismatch for '+method)
 }
 return data"""))
edit('leading-trial.js',("the five files","the six files"),("all five trial files","all six trial files"),
("'Pullbacks':r=>r.setup_type==='PULLBACK_RECLAIM'","'Pullbacks':r=>r.pullback"),
("Pullbacks include unconfirmed setups.","Pullbacks include the trial’s unconfirmed coils."),
(" <p>${e(r.setup_type)", """ ${r.pullback?'<p>Pullback watch · '+n(r.pullback.pullback_zone_low)+' – '+n(r.pullback.pullback_zone_high)+'</p>':''}
 <p>${e(r.setup_type)"""),
("if(!files){show(await getTrial());return}", "if(!files){show(await getTrial());return}"),
("const data=current||await getTrial()","const data=current||await getTrial()"))
edit('breakout-workspace.js',
("  function addTrialOptions(){","  function addTrialOptions(){\n    const selected=basketSelect.value"),
("    if(trialIds.includes(cfg.basket))basketSelect.value=cfg.basket","    basketSelect.value=trialIds.includes(cfg.basket)?cfg.basket:selected"),
("    cfg.symbol=trialSets.find(x=>x.id===cfg.basket)?.symbols[0]||cfg.symbol","""    const first=trialSets.find(x=>x.id===cfg.basket)?.symbols[0]
    if(first&&!params.get('symbol'))cfg.symbol=first
    if(!first&&!params.get('symbol')){
      chartSec.innerHTML=U.empty('Choose a focus stock to inspect its setup.')
      runScan()
      return
    }"""))

