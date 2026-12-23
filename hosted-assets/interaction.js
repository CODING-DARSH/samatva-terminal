// Capture before a tab updates its selected state or replaces its contents.
function installPressMotion(){
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 const quiet=()=>reduced.matches||document.documentElement.dataset.motion==='reduced'
 const pressable='button,summary,a[href],[role=tab],[role=button]'
 let effect,bar,held,press
 const release=()=>{
  if(!held)return
  const el=held
  held=null
  press.cancel()
  if(el.isConnected&&!quiet())el.animate([{scale:'.974'},{scale:'1.012',offset:.52},{scale:'1'}],{duration:290,easing:'cubic-bezier(.19,.78,.28,1)'})
 }
 document.addEventListener('pointerdown',ev=>{
  const el=ev.target.closest(pressable)
  if(!el||el.disabled||ev.button!==0||!ev.isPrimary||quiet())return
  release()
  held=el
  press=el.animate([{scale:'1'},{scale:'.974'}],{duration:95,fill:'forwards',easing:'ease-out'})
 },true)
 for(const type of ['pointerup','pointercancel','blur'])window.addEventListener(type,release,true)
 function clear(){effect?.remove();bar?.remove()}
 window.addEventListener('scroll',clear,{capture:true,passive:true})
 document.addEventListener('click',ev=>{
  const el=ev.target.closest(pressable)
  if(!el||el.disabled||quiet())return
  const rect=el.getBoundingClientRect()
  if(!rect.width||!rect.height)return
  clear()
  if(!ev.detail)el.animate([{scale:'.97'},{scale:'1.01'},{scale:'1'}],{duration:270})
  const host=el.closest('dialog[open]')||document.body
  if(host!==document.body)return
  const color='var(--sv-mint,var(--green,#55e1b3))'
  function overlay(x,y,w,h){
   const node=document.createElement('span')
   node.setAttribute('aria-hidden','true')
   node.style.cssText='position:fixed;pointer-events:none;z-index:2147483646;overflow:hidden;left:'+x+'px;top:'+y+'px;width:'+w+'px;height:'+h+'px;'
   host.append(node)
   return node
  }
  const wrap=effect=overlay(rect.left,rect.top,rect.width,rect.height)
  wrap.className='sv-feedback'
  wrap.style.opacity=1
  wrap.style.borderRadius=getComputedStyle(el).borderRadius
  const x=ev.detail?ev.clientX-rect.left:rect.width/2,y=ev.detail?ev.clientY-rect.top:rect.height/2
  const radius=Math.min(215,Math.hypot(Math.max(x,rect.width-x),Math.max(y,rect.height-y)))
  const disk=document.createElement('span')
  disk.style.cssText='position:absolute;border-radius:50%;background:radial-gradient(transparent 10%,'+color+' 87%,transparent 100%);left:'+(x-radius)+'px;top:'+(y-radius)+'px;width:'+2*radius+'px;height:'+2*radius+'px'
  wrap.append(disk)
  const wave=disk.animate([{transform:'scale(.04)',opacity:.42},{transform:'scale(1.12)',opacity:0}],{duration:450,easing:'cubic-bezier(.18,.65,.32,1)'})
  wave.onfinish=wave.oncancel=()=>wrap.remove()
  if(!el.matches('[role=tab],[aria-pressed],.tabs button,#ranges button,[data-flow-view]'))return
  const prev=el.parentElement.querySelector(':scope > [aria-selected=true],:scope > [aria-pressed=true]')
  if(!prev||prev===el)return
  const from=prev.getBoundingClientRect()
  if(!from.width||Math.abs(from.bottom-rect.bottom)>6)return
  const line=bar=overlay(rect.left,rect.bottom-2,rect.width,2)
  line.style.background='linear-gradient(90deg,'+color+',var(--sv-gold,var(--gold,#e7c17e)))'
  const dx=from.left+from.width/2-rect.left-rect.width/2
  const slide=line.animate([{transform:'translateX('+dx+'px) scaleX('+from.width/rect.width+')'},
   {transform:'translateX('+dx*.35+'px) scaleX(1.22)',offset:.36},{transform:'none',opacity:1,offset:.8},{opacity:0}],
   {duration:410,easing:'cubic-bezier(.22,.78,.28,1)'})
  slide.onfinish=slide.oncancel=()=>line.remove()
 },true)
}
installPressMotion()
