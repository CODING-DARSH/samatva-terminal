from pathlib import Path
def edit(name,*pairs):
 p=Path('hosted-assets')/name
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')

edit('wave-canvas.js',('paintWave(canvas,button)','paintWave(canvas,button,art)'),('let phase=0','let phase=0,elapsed=0'),(' function line(x,y,u,v)',""" if(art){
  if(w&&h)art(c,w,h,elapsed,mint,gold)
  return
 }
 function line(x,y,u,v)"""),('if(now-last>62){phase=.62*sin(now*.00049);draw();last=now}',"""if(now-last>(art?38:62)){
   elapsed+=Math.min(100,now-last)*.001
   phase=.62*sin(elapsed*.49);draw();last=now
  }"""),("button.setAttribute('aria-label',(paused?'Play':'Pause')+' landscape animation')","button.setAttribute('aria-label',(paused?'Play':'Pause')+(art?' workspace animation':' landscape animation'))"))
edit('samatva-surface.js',("import {paintWave}", "import {tabArt} from './tab-art.js'\nimport {paintWave}"),("if(route==='technicals')return","""if(route==='technicals'){
  const badge=ctx.root.querySelector('.chart-exch-badge')
  if(badge&&localStorage.getItem('samatva:wave')!=='paused')badge.classList.add('sv-sweep')
  return
 }""".replace("localStorage.getItem('samatva:wave')!=='paused'","!document.documentElement.hasAttribute('data-art-paused')")),("+(route==='desk'?'<button type=\"button\" aria-label=\"Pause landscape animation\"></button>':'')","+'<button type=\"button\" aria-label=\"Pause landscape animation\"></button>'"),("head.append(art)","""if(route!=='desk')head.classList.add('sv-illustrated')
  head.append(art)"""),("paintWave(art.firstChild,art.querySelector('button'))","paintWave(art.firstChild,art.querySelector('button'),route==='desk'?null:tabArt(route,root))"),("for(const {target,isIntersecting} of entries)","for(const {target,isIntersecting,boundingClientRect} of entries)"),("active.set(target,target.animate([{opacity:.25,translate:'0 14px'},{opacity:1,translate:'0 0'}],","""const up=boundingClientRect.top<innerHeight*.3
   active.set(target,target.animate([{opacity:.32,translate:up?'0 -16px':'0 16px',scale:'.992'},{opacity:1,translate:'0 0',scale:'1'}],"""),("const panels=headers+',.price-study","const panels=headers+',.folio-tools h2,.fund-group,.fv-box,.dr-review,.flow-wide,.price-study"))
edit('wave-canvas.js',('if(button){','root.toggleAttribute("data-art-paused",paused)\n  if(button){'))
edit('desk-navigation.js',("button,summary,a[data-destination],.sv-launch a,.folio-tools a","button,summary,a[href],[role=tab],[role=button]"),("el.animate([{scale:'.962'},{scale:'1'}],{duration:180,easing:'ease-out'})","""const rect=el.getBoundingClientRect()
  if(!rect.width||!rect.height)return
  const motion={duration:310,easing:'cubic-bezier(.18,.72,.24,1)'}
  el.animate([{scale:rect.width>230?'.988':'.955'},{scale:'1.009',offset:.64},{scale:'1'}],motion)
  const flash=document.createElement('span')
  flash.className='sv-feedback'
  flash.setAttribute('aria-hidden','true')
  const x=ev.detail?ev.clientX-rect.left:rect.width/2,y=ev.detail?ev.clientY-rect.top:rect.height/2
  Object.assign(flash.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',
   borderRadius:getComputedStyle(el).borderRadius,background:'radial-gradient(circle at '+x+'px '+y+'px,var(--sv-mint),transparent 80px)'})
  document.body.append(flash)
  const pulse=flash.animate([{opacity:.24},{opacity:0}],{duration:340,easing:'ease-out'})
  pulse.onfinish=pulse.oncancel=()=>flash.remove()"""))

