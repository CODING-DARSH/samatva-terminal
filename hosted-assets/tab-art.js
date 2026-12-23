// Decorative procedural artwork. All coordinates are independent of market data.
export function tabArt(route,root){
 let offset
 const {sin,cos,PI}=Math,tau=2*PI
 return (c,w,h,t,mint,gold)=>{
  const r=Math.min(h*.41,w*.22),cx=w*.55,cy=h/2
  const ink='rgb('+mint+')'
  const key=(route==='money-flow'||route==='conviction')&&root.querySelector('[data-flow-view][aria-pressed=true],[data-conv-tab][aria-selected=true]') 
  const seed=key?Array.from(key.dataset.flowView||key.dataset.convTab).reduce((a,v)=>a+v.charCodeAt(0),0):0
  const target=seed%37*.17
  offset=offset===undefined?target:offset+(target-offset)*.17
  const clock=t+offset
  function path(points,color=ink,alpha=.5,width=1){
   c.beginPath();c.globalAlpha=alpha;c.strokeStyle=color;c.lineWidth=width
   for(const [x,y] of points)c.lineTo(x,y)
   c.stroke()
  }
  function dot([x,y],size=2,color=gold){
   c.fillStyle=color
   for(const [a,k] of [[.09,3],[.2,1.75],[1,1]]){
    c.globalAlpha=a;c.beginPath();c.arc(x,y,k*size,0,tau);c.fill()
   }
  }
  function curve(fn,n=84,color=ink,a=.5,width=1){
   path(Array.from({length:n+1},(_,i)=>fn(i/n)),color,a,width)
  }
  c.save()
  const glow=c.createRadialGradient(cx,cy,0,cx,cy,r*2.1)
  glow.addColorStop(0,'rgba('+mint+',.15)');glow.addColorStop(1,'rgba('+mint+',0)')
  c.fillStyle=glow;c.fillRect(0,0,w,h)
  c.globalAlpha=.22;c.fillStyle=ink
  for(let x=4;x<w;x+=16)for(let y=6;y<h;y+=16)c.fillRect(x,y,1,1)
  if(route==='rotation'||route==='watch-quotes'||route==='legal'){
   const radar=route==='watch-quotes'
   const count=radar?5:9
   for(let i=0;i<count;i++){
    const k=(i+1)/count,angle=radar?0:.22*sin(clock*.3+i*.5)
    const orbit=u=>{
     const a=tau*u,x=w*.42*k*cos(a),y=r*(radar?k:.9)*sin(a)
     return [cx+x,cy+y+angle*x*h/w*2]
    }
    curve(orbit,90,ink,.24+.45*k)
    if(!radar||i%2)dot(orbit((clock*(i%2?1:-1)*.055+i*.62)%1),1.9,i%3?gold:ink)
   }
   if(radar)for(let i=0;i<22;i++){
    const a=clock-i*.021
    path([[cx,cy],[cx+w*.42*cos(a),cy+r*sin(a)]],ink,i===0?1:.22-i*.01,1.4)
   }
   dot([cx,cy],3)
  }else if(route==='exchange-of-hands'||route==='connections'||route==='business'){
   const hubs=route==='connections'?2:route==='business'?4:3
   const points=Array.from({length:24},(_,i)=>{
    const a=i*2.4+clock*.29,k=i%hubs
    return [w*(.19+.64*k/(hubs-1))+.135*w*cos(a),cy+r*.89*sin(a*1.67)]
   })
   points.forEach((p,i)=>{
    for(const q of points.slice(i+1)){
     const d=Math.hypot((p[0]-q[0])/w,(p[1]-q[1])/h*.32)
     if(d<.34)path([p,q],ink,.65*(1-d/.34))
    }
   })
   points.forEach((p,i)=>dot(p,i%5?1.45:2.7,i%5?ink:gold))
  }else if(route==='market-breadth'||route==='fundamentals'){
   const breadth=route==='market-breadth',n=breadth?48:22
   for(let i=0;i<n;i++){
    const x=(.05+.9*i/n)*w,y=breadth?cy:h*.85
    const a=sin(i*.29+clock)+.44*cos(clock*.67-i*1.5)
    const top=y-r*(breadth?.65*a:.92+.52*a)
    path([[x,y],[x,top]],breadth&&top>y?gold:ink,.62,w*.52/n)
    path([[x-w*.22/n,top],[x+w*.22/n,top]],gold,.95,1.6)
   }
  }else{
   const flow=route==='money-flow',focus=route==='conviction',fan=route==='strategy-backtest'
   for(let i=0;i<24;i++){
    const z=i/23-.5
    const fn=u=>{
     let y
     if(flow)y=.57*sin(u*8+clock+z*2)+.64*z+.19*sin(13*u-clock)
     else if(focus)y=z*1.75*Math.sin((u-.55)*4.4)+.16*sin(9*u+clock)
     else if(fan)y=u*(1.35*z+.32*sin(10*u+clock+z*8))+.06*cos(u*30+clock)
     else y=(.9-u)*(.58*cos(20*u+clock+z)+z)-Math.max(0,u-.67)*2.65+.14
     return [u*w,cy+r*y]
    }
    curve(fn,76,i===12?gold:ink,i===12?1:.23+.4*(.5-Math.abs(z)),i===12?1.6:.9)
    if(i%5===2)dot(fn((clock*(.08+i*.001)+i*.31)%1),2.1,i%2?ink:gold)
    if(focus&&i===12)dot(fn(.55),3.6)
   }
  }
  c.restore()
 }
}
