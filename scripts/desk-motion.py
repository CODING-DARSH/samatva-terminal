from pathlib import Path
def edit(name,*pairs):
 p=Path('hosted-assets')/name
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')

edit('market-desk.js',('const indices =',"""function transitionPanel(node){
 if(document.documentElement.dataset.motion!=='reduced'&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
  node.animate([{opacity:.3,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:330,easing:'cubic-bezier(.2,.8,.2,1)'})
 }
}

const indices ="""),("canvas.style.visibility = 'visible';\n      dotPlot();","canvas.style.visibility = 'visible';\n      dotPlot();\n      transitionPanel(canvas);"),("for(const tab of listTabs)tab.onclick=()=>{","for(const tab of listTabs)tab.onclick=()=>{\n    transitionPanel(out)"))
p=Path('hosted-assets/samatva-surface.css')
with p.open('a') as f:f.write("""
main#main .price-study.has-index-picker .study-index-tabs button{border:0;border-radius:0;background:none;color:var(--ab-ink-muted);font-family:var(--ab-font-sans);min-height:32px}
main#main .price-study.has-index-picker .study-index-tabs button[aria-selected=true]{color:var(--sv-mint);box-shadow:inset 0 -2px currentColor}
main#main .price-study .study-ranges button{min-height:27px;font-size:12px}
@media(max-width:760px){
 main#main .price-study.has-index-picker .study-index-tabs button{min-height:38px;padding-inline:0;white-space:nowrap;font-size:clamp(10px,3.1vw,13px)}
 main#main .price-study .study-ranges button{min-height:32px}
}
html[data-motion=reduced] main#main *{transition:none!important;animation:none!important;scroll-behavior:auto!important}
""")

