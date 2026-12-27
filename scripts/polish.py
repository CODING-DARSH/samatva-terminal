from pathlib import Path
def edit(name,*pairs):
 p=Path('hosted-assets')/name
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')

edit('samatva-surface.css',('--ab-bg-floor:#070d10;', '--ab-accent:var(--sv-mint);--ab-accent-ink:#061612;--ab-accent-soft:#13332e;--ab-accent-line:#296854;--t-focus:var(--sv-gold);\n --ab-bg-floor:#070d10;'),
('html[data-motion=normal] main#main .sv-mast h1','html[data-motion=normal] main#main .sv-mast.sv-on h1'),
('html[data-motion=normal] main#main .sv-landscape canvas','html[data-motion=normal] main#main .sv-on .sv-landscape canvas'),
(' .sv-landscape{opacity:.23}', ''' .sv-mast:not(.folio-title) .sv-landscape{opacity:.32;max-height:76px;mask-image:linear-gradient(90deg,transparent,#000 85%);width:38%}
 main#main .mf-head.sv-mast{display:grid;grid-template-columns:1fr auto;gap:10px 15px}
 main#main .mf-head.sv-mast h1{grid-column:1/-1}
 main#main .mf-head.sv-mast a{justify-self:start}
 main#main .mf-head.sv-mast .sv-landscape{max-height:52px;width:53%;opacity:.64}
 main#main .page-head.sv-mast .subtitle{background:var(--ab-bg-floor)}
'''),(' .sv-launch{margin-top:12px}',' .sv-launch{margin-top:12px;gap:14px}'),
('main#main .sv-mast:not(.folio-title) :is(.actions,a,button,select)','main#main .sv-mast:not(.folio-title) :is(.actions,a:not(.btn),button:not(.primary),select)'))
edit('samatva-surface.js',("const panels='.price-study", "const panels=headers+',.price-study"),("target.classList.toggle('sv-visible',isIntersecting)","target.classList.toggle(target.matches(headers)?'sv-on':'sv-visible',isIntersecting)"))
edit('desk-navigation.js',("ev.target.closest('button,summary,a[data-destination]')","ev.target.closest('button,summary,a[data-destination],.sv-launch a,.folio-tools a')"),("if(!el||el.disabled||matchMedia","if(!el||el.disabled||document.documentElement.dataset.motion==='reduced'||matchMedia"))
edit('research-lab.css',("""@supports(animation-timeline:view()){
main#main :is(.sv-bars,.sv-flow,.study-board,.rx-feed article,.mf-content .card){animation:sv-reveal linear both;animation-timeline:view();animation-range:entry 0% entry 20%}
}}""","}"))
edit('samatva-surface.js',(".sv-flow,.rx-feed", ".sv-flow,.sv-bars,.rx-feed"))
edit('wave-canvas.js',("entries.at(-1)","entries[entries.length-1]"),("if(now-last>62)","if(now-last>62)"))
p=Path('worker-src/public/signin-visual.js')
p.write_text(p.read_text(encoding='utf8').replace("document.querySelector('main:has(#button)')","document.getElementById('button')?.closest('main')").replace("main [data-install],main a{","main [data-install]{margin-inline:0}main [data-install],main a{"))

