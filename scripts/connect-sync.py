from pathlib import Path
def edit(name,*pairs):
 p=Path('hosted-assets')/name
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')
edit('../worker-src/review-entry.mjs',("import {forwardReview}", "import {receive} from './lib/trial-sync.mjs'\nimport {forwardReview}"),(" if(path.startsWith('/api/v2/')"," if(path==='/api/v2/trial-sync')return receive(request,env).catch(()=>new Response(null,{status:503}))\n if(path.startsWith('/api/v2/')"))
edit('../worker-src/lib/research-service.mjs',("import trialMarket", "import {readTrial} from './trial-sync.mjs'\nimport trialMarket"),("return response(trialMarket)","return response(await readTrial(env.SAMATVA_DB,trialMarket))"))
edit('leading-trial.js',("if(folder&&!document.hidden&&host.getClientRects().length)refresh()", "if((folder||!current?.local)&&!document.hidden&&host.getClientRects().length)refresh()"),
("const data=current||await getTrial()", "const data=await getTrial()"),
("let current,request,linkedFolder","let current,request,linkedFolder,checked=0"),
("async function getTrial(){","async function getTrial(force=false){\n if(!force&&current&&Date.now()-checked<90000)return current"),
(".then(x=>current?.local?current:(current=evaluateTrial(x)))",""".then(x=>{
   checked=Date.now()
   if(current?.local)return current
   if(current&&current.date>x.date)throw Error('Older report withheld')
   if(current&&current.date===x.date&&current.synced===x.synced)return current
   return current=evaluateTrial(x)
  })"""),
("if(!files){show(await getTrial());return}", "if(!files){const next=await getTrial(true);if(next!==data||note.textContent.startsWith('Report update failed'))show(next);return}"),
(":'Hosted')+"," :data.synced?'Cloud sync':'Backup copy')+"),
("The hosted report is a dated snapshot.", "Completed reports sync from the desktop. The date shown is the report session. For a local override, use the files below."),
("note.textContent='Cap groups use the terminal directory. Pullbacks include the trial’s unconfirmed coils.'","""note.textContent=(data.synced?'Last upload '+new Date(data.synced).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST · ':'')+(data.date!==dateNow()?'Check the session before using historical signals. ':'')+'Caps use the terminal directory. Pullbacks include unconfirmed coils.'"""))

