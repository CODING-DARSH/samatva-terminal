from pathlib import Path
def edit(name,*pairs):
 p=Path('hosted-assets')/name
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')

site=Path('C:/Users/HP/Documents/Codex/2026-11-30/the-above-banner-like-sensex-bank/samatva-site/public/site.js').read_text(encoding='utf8')
wave=site[site.index('const {sin,cos,exp,PI}'):site.index('function loop(now)')].replace("size($('#surface'))","size(canvas)").replace("root.classList.contains('light')","['light','paper'].includes(root.dataset.theme)")
p=Path('hosted-assets/wave-canvas.js')
p.write_text("""// Samatva's landscape. Decorative layer only, independent of market data.
export function paintWave(canvas,button){
 const root=document.documentElement
 let phase=0
"""+wave+"""
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 let paused=false, visible=false, frame=0, last=0
 try{paused=localStorage.getItem('samatva:wave')==='paused'}catch{}
 const still=()=>reduced.matches||root.dataset.motion==='reduced'
 function animate(now){
  if(!visible||!canvas.isConnected||document.hidden||paused||still())return
  if(now-last>62){phase=.62*sin(now*.00049);draw();last=now}
  frame=requestAnimationFrame(animate)
 }
 function sync(){
  cancelAnimationFrame(frame)
  if(button){
   button.hidden=still()
   button.setAttribute('aria-label',(paused?'Play':'Pause')+' landscape animation')
   button.textContent=paused?'▷':'Ⅱ'
  }
  if(visible&&canvas.isConnected&&!document.hidden){draw();last=performance.now();animate(last)}
 }
 if(button)button.onclick=()=>{
  paused=!paused
  try{localStorage.setItem('samatva:wave',paused?'paused':'running')}catch{}
  sync()
 }
 const view=new IntersectionObserver(entries=>{visible=entries.at(-1).isIntersecting;sync()})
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
""",encoding='utf8')
edit('app.js',("import './table-focus.js';","import './table-focus.js';\nimport {mountSurface} from './samatva-surface.js';"),("const pending=routes[route](ctx)\n  if(!matchMedia","const pending=routes[route](ctx)\n  if(ctx.valid())mountSurface(ctx,route)\n  if(document.documentElement.dataset.motion!=='reduced'&&!matchMedia"),("dark:'#090B0F'","dark:'#070d10'"))
edit('market-desk.js',('Equity research</div><h1>Market Desk</h1></div><time>', 'Indian equity research</div><h1>Market <em>Desk</em></h1><time>'),(' · IST</time></header>', ' · IST</time><div class="sv-launch"><a href="#technicals">Open charts <span aria-hidden="true">↗</span></a><a href="#conviction?view=leading">Leading Edge <span aria-hidden="true">↗</span></a></div></div></header>'))
p=Path('build-research-client.mjs')
s=p.read_text().replace("'research-lab.css'];","'research-lab.css','samatva-surface.css'];").replace("const terminalStyles =", """// Only the decorative sign-in layer is public. The workspace remains behind the session check.
const welcome = await esbuild.build({entryPoints:[path.join(workerSrc,'public','signin-visual.js')],bundle:true,format:'iife',minify:true,write:false,target:'es2021'});
fs.writeFileSync(path.join(workerSrc,'lib','signin-visual.json'),JSON.stringify(welcome.outputFiles[0].text));
const terminalStyles =""")
p.write_text(s)
p=Path('worker-src/review-entry.mjs')
s=p.read_text().replace("import base,", "import welcome from './lib/signin-visual.json' with {type:'json'}\nimport base,")
s=s.replace('  return new Response(result.body',"""  if(path==='/signin.js'&&request.method==='GET'&&result.status===200&&h.get('Content-Type')?.includes('javascript')){
   h.delete('Content-Length')
   h.delete('ETag')
   return new Response(await result.text()+'\\n;'+welcome,{headers:h})
  }
  return new Response(result.body""")
p.write_text(s)

