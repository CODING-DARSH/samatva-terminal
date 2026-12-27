from pathlib import Path
def edit(name,*pairs):
 p=Path('hosted-assets')/name
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')
edit('app.js',("  await routes[route](ctx);","""  const pending=routes[route](ctx)
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
   root.animate([{opacity:.58,translate:'0 5px'},{opacity:1,translate:'0 0'}],{duration:195,easing:'ease-out'})
  }
  await pending;"""))
edit('desk-navigation.js',(" dock.hidden=false;", """ dock.hidden=false;
 let touch=null
 dock.addEventListener('touchstart',ev=>{touch=ev.touches.length===1?ev.touches[0]:null},{passive:true})
 dock.addEventListener('touchend',ev=>{
  if(!touch)return
  const point=ev.changedTouches[0],dx=point.clientX-touch.clientX,dy=point.clientY-touch.clientY
  touch=null
  if(Math.abs(dx)<55||Math.abs(dx)<2*Math.abs(dy))return
  const keys=groups[0][1].map(([k])=>k),i=keys.indexOf(document.body.dataset.route)
  const next=keys[i-Math.sign(dx)]
  if(i>=0&&next){ev.preventDefault();location.hash=next}
 },{passive:false})
 document.addEventListener('click',ev=>{
  const el=ev.target.closest('button,summary,a[data-destination]')
  if(!el||el.disabled||matchMedia('(prefers-reduced-motion: reduce)').matches)return
  el.animate([{scale:'.962'},{scale:'1'}],{duration:180,easing:'ease-out'})
 },true)"""))
edit('chart-drawing-tools.js',('<button type="button" data-drawing-list>', '<button type="button" data-redo-drawing disabled>Redo drawing</button><button type="button" data-drawing-list>'),
(" const undo=menu.querySelector", " const redo=menu.querySelector('[data-redo-drawing]'),undone=[];\n const undo=menu.querySelector"),
(" function save(next){"," function save(next,history=false){\n  if(!history){undone.length=0;redo.disabled=true}"),
("if(last&&save(rows.filter(row=>row.id!==last.id))){menu.open=false;redraw();}","""if(last&&save(rows.filter(row=>row.id!==last.id),true)){undone.push(last);redo.disabled=false;menu.open=false;redraw();}
 };
 redo.onclick=()=>{
  const item=undone.at(-1)
  if(item&&!rows.some(r=>r.id===item.id)&&save([...rows,item],true)){undone.pop();redo.disabled=!undone.length;menu.open=false;redraw()}"""))
edit('quant-chart.js',('   span=next.span;end=next.end;wheelDelta=0;',"""   span=next.span;end=next.end;
   wheelDelta=0;"""),
("const next=zoomWindow(span,end,bars.length,wheelDelta,wheelAnchor,speed());","""const smooth=!matchMedia('(prefers-reduced-motion: reduce)').matches&&Math.abs(wheelDelta)>3
   const remaining=smooth?wheelDelta*.48:0
   const next=zoomWindow(span,end,bars.length,wheelDelta-remaining,wheelAnchor,speed());"""),
("   wheelDelta=0;\n  }\n  draw();","   wheelDelta=remaining;if(remaining)queueDraw();\n  }\n  draw();"))
edit('pro.js',("const linkGroup=new Set();panel.innerHTML='<div class=\"pro-multichart\">'","""const linkGroup=new Set();panel.innerHTML='<div class="actions mc-view"><button data-layout="grid" aria-pressed="true">Grid</button><button data-layout="stack" aria-pressed="false">Stack</button><button data-layout="focus" aria-pressed="false">Large daily</button></div><div class="pro-multichart" data-layout-mode="grid">'"""),
("await Promise.all(['daily','weekly','monthly'].map(async f=>","""const multi=panel.querySelector('.pro-multichart')
  for(const btn of panel.querySelectorAll('[data-layout]'))btn.onclick=()=>{
    multi.dataset.layoutMode=btn.dataset.layout
    for(const b of panel.querySelectorAll('[data-layout]'))b.setAttribute('aria-pressed',String(b===btn))
    window.dispatchEvent(new Event('resize'))
  }
  await Promise.all(['daily','weekly','monthly'].map(async f=>"""))
edit('rotation.js',(" const draw=()=>{\n  const g=host.querySelector('#rotation-graph');", """ const dates=[...new Set(rows.flatMap(r=>r.points.map(p=>p?.date).filter(Boolean)))].sort()
 const rail=document.createElement('div')
 rail.className='rr-replay'
 rail.innerHTML='<button type="button">Play</button><input type="range" aria-label="Rotation history" min="0" max="'+(dates.length-1)+'" value="'+(dates.length-1)+'"><output></output><button type="button">Latest</button>'
 if(dates.length>1)host.querySelector('#rotation-graph').before(rail)
 const range=rail.querySelector('input'),play=rail.firstChild
 let timer
 function stop(){clearInterval(timer);timer=null;play.textContent='Play'}
 range.oninput=()=>{stop();draw()}
 rail.lastChild.onclick=()=>{stop();range.value=range.max;draw()}
 play.onclick=()=>{
  if(timer)return stop()
  if(range.value===range.max)range.value='0'
  play.textContent='Pause';draw()
  timer=setInterval(()=>{
    if(!rail.isConnected||document.hidden||range.value===range.max)return stop()
    range.stepUp();draw()
    if(range.value===range.max)stop()
  },800)
 }
 const draw=()=>{
  const g=host.querySelector('#rotation-graph');
  const at=dates[Number(range.value)],live=range.value===range.max
  rail.querySelector('output').textContent=at||''
  const frame=live?rows:rows.map(r=>{
    const points=r.points.filter(p=>p&&p.date<=at)
    return {...r,points,latest:points.at(-1)?.date===at?points.at(-1):null}
  })
  host.querySelector('.rotation-rank h2').textContent=live?'Sector RS Ranking':'Latest ranking · graph in replay'
  host.querySelector('.rotation-summary p').textContent=live?basis+' · '+data.benchmark:'Chart replay · '+at+' · Counts and tables show the latest snapshot'"""),
("g.innerHTML=graph(rows,Number(tail.value)","g.innerHTML=graph(frame,Number(tail.value)"))
edit('conviction-study.js',("import report from", "import regimes from './regime-results.json';\nimport report from"),
(" '<details><summary>Compare seven strategies", """ '<details><summary>Market regime breakdown · final test year</summary><p>Nifty 500 TRI above its 200-session average with a positive 63-session return defines an uptrend. Below both thresholds defines a downtrend. Other sessions are mixed. These are descriptive slices of the same held-out trades. Small samples and overlapping holdings limit conclusions.</p>'+
 Object.entries(regimes).map(([cap,states])=>'<h4>'+name[cap]+'</h4>'+table(['Method','Uptrend · mean / n','Mixed · mean / n','Downtrend · mean / n'],Object.keys(states.Uptrend).map(k=>[k,...['Uptrend','Mixed','Downtrend'].map(state=>signed(states[state][k].mean)+' / '+states[state][k].n)]))).join('')+'</details>'+
 '<details><summary>Compare seven strategies"""))

