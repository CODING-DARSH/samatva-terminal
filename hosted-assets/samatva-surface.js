import {tabArt} from './tab-art.js'
import {paintWave} from './wave-canvas.js'

const headers='.folio-title,.page-head,.rx-top,.mf-head,.pro-heading,.lens-heading'
const panels=headers+',.ev-card,.ev-map,.ev-report,.folio-tools h2,.fund-group,.fv-box,.dr-review,.flow-wide,.price-study,.desk-rail-panel,.desk-pulse-card,.folio-tools>div>a,.card,.rx-box,.le-panel,.sv-flow,.sv-bars,.rx-feed article,.study-board,.sv-tiles,.em-detail'
export function mountSurface(ctx,route){
 if(route==='technicals'){
  const badge=ctx.root.querySelector('.chart-exch-badge')
  try{if(badge&&localStorage.getItem('samatva:wave')!=='paused')badge.classList.add('sv-sweep')}catch{}
  return
 }
 const {root}=ctx
 let hero, dispose
 function decorate(head){
  if(!head||head===hero&&hero.querySelector('.sv-landscape'))return
  dispose?.()
  hero=head
  head.classList.add('sv-mast')
  const title=head.querySelector('h1')
  if(title&&!title.children.length&&title.textContent.trim().includes(' ')){
   const label=title.textContent.trim(),index=label.lastIndexOf(' ')+1
   const em=document.createElement('em')
   em.textContent=label.slice(index)
   title.replaceChildren(label.slice(0,index),em)
  }
  const art=document.createElement('div')
  art.className='sv-landscape'
  art.innerHTML='<canvas aria-hidden="true"></canvas><button type="button" aria-label="Pause landscape animation"></button>'
  if(route!=='desk')head.classList.add('sv-illustrated')
  head.append(art)
  dispose=paintWave(art.firstChild,art.querySelector('button'),route==='desk'?null:tabArt(route,root))
 }
 // An entering panel moves a few pixels beyond the viewport. Let the
 // animation finish across that boundary instead of cancelling on exit.
 const active=new WeakMap()
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 const reveal=new IntersectionObserver(entries=>{
  let order=0
  for(const {target,isIntersecting,boundingClientRect} of entries){
   if(target.matches(headers)){
    target.classList.toggle('sv-on',isIntersecting)
    continue
   }
   if(!isIntersecting||active.get(target)?.playState==='running'||reduced.matches||document.documentElement.dataset.motion==='reduced')continue
   const up=boundingClientRect.top<0
   const distance=(up?-1:1)*(boundingClientRect.width<500?25:18)
   const delay=Math.min(order++,3)*38
   active.set(target,target.animate([
    {opacity:.22,translate:'0 '+distance+'px',scale:'.982',easing:'cubic-bezier(.18,.77,.28,1)'},
    {opacity:1,translate:'0 '+(-distance*.06)+'px',scale:'1',offset:.72,easing:'ease-in-out'},
    {opacity:1,translate:'0 0',scale:'1'}
   ],{duration:510,delay,fill:'backwards'}))
  }
 })
 function watch(node,add){
  const register=el=>add?reveal.observe(el):reveal.unobserve(el)
  if(node.matches(panels))register(node)
  node.querySelectorAll(panels).forEach(register)
 }
 decorate(root.querySelector(headers))
 watch(root,true)
 const changes=new MutationObserver(records=>{
  if(!ctx.valid())return
  if(!hero?.isConnected||!hero.querySelector('.sv-landscape'))decorate(root.querySelector(headers))
  for(const record of records){
   if(record.target.closest('tbody,svg,.sv-landscape'))continue
   for(const n of record.removedNodes)if(n.nodeType===1)watch(n,false)
   for(const n of record.addedNodes)if(n.nodeType===1)watch(n,true)
  }
 })
 changes.observe(root,{subtree:true,childList:true})
 ctx.cleanup(()=>{changes.disconnect();reveal.disconnect();dispose?.()})
}
