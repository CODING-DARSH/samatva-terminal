from pathlib import Path
def edit(name,*pairs):
 p=Path('hosted-assets')/name
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')

edit('samatva-surface.js',(""" const reveal=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries)target.classList.toggle(target.matches(headers)?'sv-on':'sv-visible',isIntersecting)
 })""",""" // An entering panel moves a few pixels beyond the viewport. Let the
 // animation finish across that boundary instead of cancelling on exit.
 const active=new WeakMap()
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 const reveal=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
   if(target.matches(headers)){
    target.classList.toggle('sv-on',isIntersecting)
    continue
   }
   if(!isIntersecting||active.get(target)?.playState==='running'||reduced.matches||document.documentElement.dataset.motion==='reduced')continue
   active.set(target,target.animate([{opacity:.25,translate:'0 14px'},{opacity:1,translate:'0 0'}],
    {duration:530,easing:'cubic-bezier(.2,.8,.2,1)'}))
  }
 })"""))
edit('samatva-surface.css',(' html[data-motion=normal] main#main .sv-visible{animation:sv-arrival .53s cubic-bezier(.2,.8,.2,1);animation-timeline:auto}\n',''))

