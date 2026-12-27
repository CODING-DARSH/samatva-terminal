from pathlib import Path
def edit(name,*pairs):
 p=Path('hosted-assets')/name
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')

edit('tab-art.js',(' const {sin,cos,PI}', ' let offset\n const {sin,cos,PI}'),('const key=root.querySelector(',"""const key=(route==='money-flow'||route==='conviction')&&root.querySelector("""),('const clock=t+seed*.31',"""const target=seed%37*.17
  offset=offset===undefined?target:offset+(target-offset)*.17
  const clock=t+offset"""),('sin(a*1.3)','sin(a*1.67)'),('r*(radar?k:.93)','r*(radar?k:.9)'))
edit('samatva-surface.css',('top:50%;right:0;translate:0 -50%;font-size:11px;opacity:.84','top:50%;right:0;translate:0 -50%;font-size:11px;opacity:.84;min-width:32px;border-radius:50%'))
edit('samatva-surface.js',("""if(badge&&!document.documentElement.hasAttribute('data-art-paused'))badge.classList.add('sv-sweep')""","""try{if(badge&&localStorage.getItem('samatva:wave')!=='paused')badge.classList.add('sv-sweep')}catch{}"""),("""</canvas>'+'<button""","""</canvas><button"""))
edit('wave-canvas.js',('  root.toggleAttribute("data-art-paused",paused)\n',''))

