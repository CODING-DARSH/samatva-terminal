from pathlib import Path
def edit(name,*pairs):
 p=Path('hosted-assets')/name
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')
edit('data.js',("import{toast}","import {recordFeed} from '/feed-status.js';\nimport{toast}"),("throw e}return d}catch(err){if(timedOut)","throw e}recordFeed(path,d);return d}catch(err){if(!controller.signal.aborted||timedOut)recordFeed(path,null);if(timedOut)"))
edit('market-desk.js',('const toolsList = [',"""import {attachStatus} from '/feed-status.js'
const toolsList = ["""),("  const timer=setInterval(()=>{if(D.isNseMarketWindow())resume()},45000);","""  attachStatus(ctx.root.querySelector('.folio-title'),ctx,()=>{resume();loadPulseCards()})
  const pulseTimer=setInterval(()=>{if(!document.hidden&&ctx.valid()&&D.isNseMarketWindow())loadPulseCards()},180000)
  ctx.cleanup(()=>clearInterval(pulseTimer))
  const timer=setInterval(()=>{if(D.isNseMarketWindow())resume()},45000);"""))
edit('rotation.js',('  if(refreshing||!ctx.valid()',"""  const cursor=output.querySelector('.rr-replay input')
  if(cursor&&cursor.value!==cursor.max)return
  if(refreshing||!ctx.valid()"""))

