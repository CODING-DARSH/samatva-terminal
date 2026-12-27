from pathlib import Path
def edit(file,*pairs):
 p=Path('hosted-assets')/file
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')
edit('leading-trial.js',
('let current,request','let current,request,linkedFolder'),
('export async function trialContext',"""export async function trialBaskets(){
 const data=current||await getTrial()
 return [
  ['le-p7','P7 research basket',r=>r.slot],
  ['le-vcp','VCP watch',r=>r.vcp],
  ['le-swing','Confirmed swing',r=>r.risk||r.logistic||r.confirmed]
 ].map(([id,label,test])=>({id,label:label+' · '+data.date,symbols:data.rows.filter(test).sort((a,b)=>a.slot-b.slot).map(r=>r.symbol)}))
}
export async function trialContext"""),
("selected='',folder,busy=false","selected='',folder=linkedFolder,busy=false"),
('if(!files){show(await getTrial());return}',"""if(!files){show(await getTrial());return}"""),
('current={...next,local:true}', 'linkedFolder=folder;current={...next,local:true}'),
('folder=null;refresh([...input.files])','linkedFolder=folder=null;refresh([...input.files])'),
(' refresh()\n return render',""" if(current)show(current)
 refresh()
 return render"""),
('<div data-le-rows>', '<div class="le-scan-links"><a href="#breakout-radar?trial=le-p7">Scan P7 basket ↗</a><a href="#breakout-radar?trial=le-vcp">Scan VCP watch ↗</a></div><div data-le-rows>'),
("get('[data-le-date]').textContent=(data.local?'Local':'Hosted')","get('[data-le-date]').textContent=(data.local?(folder?'Folder connected':'Local'):'Hosted')"))
edit('breakout-workspace.js',
('import {trialContext}', 'import {trialContext,trialBaskets}'),
('  let serverBaskets = { ...BASKETS };',"""  const requestedTrial=params.get('trial')
  const trialIds=['le-p7','le-vcp','le-swing']
  if(trialIds.includes(requestedTrial)){cfg.basket=requestedTrial;cfg.lens='all'}
  let trialSets=[]
  let serverBaskets = { ...BASKETS };"""),
('  function renderBasketOptions() {',"""  function addTrialOptions(){
    basketSelect.querySelector('[data-trial-sets]')?.remove()
    const group=document.createElement('optgroup')
    group.label='Leading Edge'
    group.dataset.trialSets=''
    for(const id of trialIds){
      const set=trialSets.find(x=>x.id===id)
      const opt=new Option(set?set.label+' ('+set.symbols.length+')':id+' · awaiting data',id)
      group.append(opt)
    }
    basketSelect.prepend(group)
    if(trialIds.includes(cfg.basket))basketSelect.value=cfg.basket
  }
  addTrialOptions()
  const trialReady=trialBaskets().then(sets=>{
    if(!ctx.valid())return
    trialSets=sets
    addTrialOptions()
  }).catch(()=>{})
  function renderBasketOptions() {"""),
('    basketSelect.innerHTML = html;', '    basketSelect.innerHTML = html;\n    addTrialOptions()'),
('    const symbols = getSelectedSymbols();',"""    const trial=trialIds.includes(cfg.basket)
    if(trial){
      scanMeta.textContent='Reading Leading Edge report…'
      await trialReady
      if(!ctx.valid()||myRev!==scanRevision)return
    }
    const symbols = trial?trialSets.find(x=>x.id===cfg.basket)?.symbols:getSelectedSymbols()
    if(trial&&!symbols?.length){
      scanning=false
      scanRows=[]
      stopBtn.hidden=true
      exportCsvBtn.disabled=true
      scanMeta.textContent=symbols?'No qualifying names in the selected trial report.':'Leading Edge report unavailable.'
      scanWrap.innerHTML=U.empty(scanMeta.textContent)
      return
    }"""),
('  loadDeepAnalysis(cfg.symbol);\n  runScan();',"""  if(trialIds.includes(cfg.basket)){
    await trialReady
    if(!ctx.valid())return
    cfg.symbol=trialSets.find(x=>x.id===cfg.basket)?.symbols[0]||cfg.symbol
  }
  loadDeepAnalysis(cfg.symbol);
  runScan();"""))

