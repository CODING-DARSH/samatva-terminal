from pathlib import Path
def edit(name,*pairs):
 p=Path('hosted-assets')/name
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')

p=Path('hosted-assets/desk-navigation.js')
s=p.read_text(encoding='utf8')
start=s.index(" document.addEventListener('click',ev=>{\n  const el=ev.target.closest('button,summary")
s=s[:start]+s[s.index('\n}',start):]
p.write_text("import './interaction.js'\n"+s,encoding='utf8')
edit('samatva-surface.js',("const reveal=new IntersectionObserver(entries=>{","""const reveal=new IntersectionObserver(entries=>{
  let order=0"""),("""const up=boundingClientRect.top<innerHeight*.3
   active.set(target,target.animate([{opacity:.32,translate:up?'0 -16px':'0 16px',scale:'.992'},{opacity:1,translate:'0 0',scale:'1'}],
    {duration:530,easing:'cubic-bezier(.2,.8,.2,1)'}))""","""const up=boundingClientRect.top<0
   const distance=(up?-1:1)*(boundingClientRect.width<500?25:18)
   const delay=Math.min(order++,3)*38
   active.set(target,target.animate([
    {opacity:.22,translate:'0 '+distance+'px',scale:'.982',easing:'cubic-bezier(.18,.77,.28,1)'},
    {opacity:1,translate:'0 '+(-distance*.06)+'px',scale:'1',offset:.72,easing:'ease-in-out'},
    {opacity:1,translate:'0 0',scale:'1'}
   ],{duration:510,delay,fill:'backwards'}))"""))
p=Path('hosted-assets/samatva-surface.css')
with p.open('a') as f:f.write("""
/* Follow the scroll position continuously, independently of the canvas draw loop. */
@media(prefers-reduced-motion:no-preference){
 @supports(animation-timeline:view()){
  @keyframes sv-drift{from{translate:0 -7%}to{translate:0 8%}}
  html[data-motion=normal]:not([data-art-paused]) main#main .sv-landscape{view-timeline:--landscape block;overflow:clip}
  html[data-motion=normal]:not([data-art-paused]) main#main .sv-on .sv-landscape canvas{
   animation:sv-fade .65s ease-out,sv-drift linear both;
   animation-timeline:auto,--landscape;
   animation-range:normal,cover 0% cover 100%
  }
 }
}
""")
edit('wave-canvas.js',("cancelAnimationFrame(frame)\n  if(button)", "cancelAnimationFrame(frame)\n  root.toggleAttribute('data-art-paused',paused)\n  if(button)"))
site=Path('C:/Users/HP/Documents/Codex/2026-11-30/the-above-banner-like-sensex-bank/samatva-site/public')
p=site/'motion.js'
s=p.read_text(encoding='utf8').replace(" b.animate([{transform:'scale(.96)'},{transform:'scale(1.015)'},{transform:'scale(1)'}],{duration:260,easing:'ease-out'})","")
s=s.replace("entry.target.classList.toggle('arrived',entry.isIntersecting)","""entry.target.classList.toggle('arrived',entry.isIntersecting)
  if(entry.isIntersecting&&!reduced.matches&&entry.target.matches('.rules,.lower section>div:first-child')){
   const items=[...entry.target.children]
   const upward=entry.boundingClientRect.top<0
   if(upward)items.reverse()
   items.forEach((item,i)=>item.animate([
    {opacity:.12,translate:upward?'0 -18px':'0 18px',scale:'.987'},
    {opacity:1,translate:'0 0',scale:'1'}
   ],{duration:560,delay:i*62,fill:'backwards',easing:'cubic-bezier(.16,.8,.22,1)'}))
  }""")
s=s.replace("if(!reduced.matches&&y<innerHeight)$('#surface').style.transform='translateY('+y*.085+'px)'","""if(y<innerHeight)$('#surface').style.transform=reduced.matches||paused?'none':'translateY('+y*.11+'px)'""")
p.write_text(s+'\\n'.replace('\\\\n','\\n') if False else s+'\n'+Path('hosted-assets/interaction.js').read_text(encoding='utf-8-sig'),encoding='utf8')

