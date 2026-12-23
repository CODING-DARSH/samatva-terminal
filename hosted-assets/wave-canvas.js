// Samatva's landscape. Decorative layer only, independent of market data.
export function paintWave(canvas,button,art){
 const root=document.documentElement
 let phase=0,elapsed=0
const {sin,cos,exp,PI}=Math
function size(canvas){
 const w=canvas.clientWidth,h=canvas.clientHeight,d=w<700?1:Math.min(1.5,devicePixelRatio||1)
 if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)}
 const c=canvas.getContext('2d');c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h)
 return [c,w,h]
}
function draw(){
 const [c,w,h]=size(canvas),light=['light','paper'].includes(root.dataset.theme)
 const mint=light?'0,113,87':'66,232,185',gold=light?'#a77922':'#ffdb92',tone=(opacity)=>'rgba('+mint+','+opacity+')'
 if(art){
  if(w&&h)art(c,w,h,elapsed,mint,gold)
  return
 }
 function line(x,y,u,v){c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke()}
 c.lineWidth=.6;c.strokeStyle=tone(.13)
 for(let i=0;i<12;i++)line(w*i/11,.12*h,w*i/11,.9*h)
 for(let j=0;j<8;j++)line(0,(.15+j*.1)*h,w,(.15+j*.1)*h)
 const point=(x,z)=>{
  const peak=(a,b,dx,dz)=>exp(-(((x-a)/dx)**2+((z-b)/dz)**2))
  const y=.59+z*.26-.14*x-.26*peak(.405,.48,.147,.27)-.39*peak(.696,.34,.135,.32)-.18*peak(.94,.65,.14,.35)-.112*peak(.225,.8,.13,.32)+.057*sin(14*x-6*z+phase)*cos(6*z+.2*phase)+.019*sin(x*33+z*6+phase)
  return y*h
 }
 const steps=w<650?52:108,rows=w<650?22:42
 const haze=c.createRadialGradient(.63*w,.49*h,0,.63*w,.49*h,.6*h);haze.addColorStop(0,tone(.12));haze.addColorStop(1,tone(0));c.fillStyle=haze;c.fillRect(0,0,w,h)
 for(let j=0;j<rows;j++){
  const z=j/rows,alpha=(.25+.56*sin(PI*z))*(1-z**4)
  c.strokeStyle=tone(alpha*.72);c.lineWidth=.75;c.beginPath()
  for(let i=0;i<=steps;i++){
   const x=i/steps-.125+z*.25,y=point(x,z)
   c.lineTo(x*w,y)
  }
  c.stroke()
  if(j%2===0){
   c.fillStyle=tone(alpha)
   for(let i=0;i<=steps;i++){const x=i/steps-.125+z*.25;c.fillRect(x*w,point(x,z),1.5,1.5)}
  }
 }
 for(let i=0;i<=steps;i+=2){
  c.strokeStyle=tone(.24);c.lineWidth=.65;c.beginPath()
  for(let j=0;j<rows-2;j++){const z=j/rows,x=i/steps-.125+z*.25;c.lineTo(x*w,point(x,z))}c.stroke()
 }
 const y=x=>point(x,.39)-.04*h
 c.beginPath();for(let i=0;i<=280;i++){const x=i/280;c.lineTo(x*w,y(x))}
 c.strokeStyle=gold;c.lineWidth=2;c.stroke()
 for(const x of [.19,.4,.556,.696,.87]){
  c.strokeStyle=gold;c.setLineDash([2,5]);c.globalAlpha=.45;line(x*w,y(x),x*w,.86*h);c.globalAlpha=1;c.setLineDash([])
  c.beginPath();c.arc(x*w,y(x),4,0,7);c.fillStyle=gold;c.fill();c.beginPath();c.arc(x*w,y(x),9,0,7);c.globalAlpha=.45;c.stroke();c.globalAlpha=1
 }
}

 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 let paused=false, visible=false, frame=0, last=0
 try{paused=localStorage.getItem('samatva:wave')==='paused'}catch{}
 const still=()=>reduced.matches||root.dataset.motion==='reduced'
 function animate(now){
  if(!visible||!canvas.isConnected||document.hidden||paused||still())return
  if(now-last>((canvas.clientWidth||900)<700?125:art?50:78)){
   elapsed+=Math.min(100,now-last)*.001
   phase=.62*sin(elapsed*.49);draw();last=now
  }
  frame=requestAnimationFrame(animate)
 }
 function sync(){
  cancelAnimationFrame(frame)
  root.toggleAttribute('data-art-paused',paused)
  if(button){
   button.hidden=still()
   button.setAttribute('aria-label',(paused?'Play':'Pause')+(art?' workspace animation':' landscape animation'))
   button.textContent=paused?'▷':'Ⅱ'
  }
  if(visible&&canvas.isConnected&&!document.hidden){draw();if(!still()&&!paused){last=performance.now();animate(last)}}
 }
 if(button)button.onclick=()=>{
  paused=!paused
  try{localStorage.setItem('samatva:wave',paused?'paused':'running')}catch{}
  sync()
 }
 const view=new IntersectionObserver(entries=>{visible=entries[entries.length-1].isIntersecting;sync()})
 const resizer=new ResizeObserver(sync),theme=new MutationObserver(sync)
 view.observe(canvas);resizer.observe(canvas)
 theme.observe(root,{attributes:true,attributeFilter:['data-theme','data-motion']})
 document.addEventListener('visibilitychange',sync)
 reduced.addEventListener('change',sync)
 return ()=>{
  view.disconnect();resizer.disconnect();theme.disconnect();cancelAnimationFrame(frame)
  document.removeEventListener('visibilitychange',sync)
  reduced.removeEventListener('change',sync)
  if(button)button.onclick=null
 }
}
