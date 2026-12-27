from pathlib import Path
def edit(file,*pairs):
 p=Path('hosted-assets')/file
 s=p.read_text(encoding='utf-8')
 for a,b in pairs:
  assert a in s,a
  s=s.replace(a,b)
 p.write_text(s,encoding='utf-8')
edit('compute-worker.js',('    const vcp=BreakoutMath.parametricVcpAt([bars[0],...bars],60);',"""    const depth=a=>1-Math.min(...a.map(b=>b.l))/Math.max(...a.map(b=>b.h));
    const first=depth(bars.slice(-56,-28)),second=depth(bars.slice(-28,-11)),third=depth(bars.slice(-11,-1));"""),('vcp.legs[2].depthPct/100,Number(vcp.isVcpContracting)','third,Number(second<first*.9&&third<second*.9&&third<.105)'))
edit('conviction-workspace.js',('<div data-study-board>${study()}</div>','<details data-study-board class="card pad" ${activeTab==="screener"?"open":""}><summary>Five-year strategy test · 30 sessions</summary>${study()}</details>'),('    activeTab = next;',"""    activeTab = next;
    if(next==='dossier')el('[data-study-board]').open=false;"""))
edit('research-lab.css',('.model-strip{padding:14px',""".mf-desk,.mf-content,.mf-content [data-flow-panel],.study-board,[data-study-board]{min-width:0;max-width:100%}
.mf-head{display:flex;align-items:center;gap:14px;margin-bottom:16px}
main#main .mf-head h1{font:650 clamp(21px,2vw,28px)/1.2 Inter,sans-serif;letter-spacing:-.04em;margin:0 auto 0 0}
.mf-head a{color:var(--t-accent);font-size:13px;text-decoration:none}
.mf-head button{min-width:80px}
.mf-switch{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));padding:4px;border:1px solid var(--ab-hairline);border-radius:12px;background:var(--ab-bg-surface);gap:4px}
main#main .mf-switch button{display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:550;min-width:0;padding:0 3px;height:39px;background:transparent;box-shadow:none;border:0;border-radius:8px;color:var(--ab-ink-secondary);transition:background .14s}
main#main .mf-switch button:hover{background:var(--ab-bg-interactive)}
main#main .mf-switch button[aria-pressed=true]{background:var(--t-selected);color:var(--t-accent);box-shadow:inset 0 -2px currentColor}
.mf-caption{margin:13px 2px;font-size:13px;color:var(--ab-ink-secondary)}
.mf-desk [data-flow-panel][hidden]{display:none!important}
.mf-content [data-flow-panel]:not([hidden]){display:grid;gap:16px;grid-template-columns:minmax(0,1fr);align-items:start}
.mf-content [data-flow-panel]>*{min-width:0;margin:0}
.mf-content .card{min-width:0;margin:0;overflow-wrap:anywhere}
.mf-content :is(.table-wrap,.flow-subpanel){min-width:0;max-width:100%;overflow-x:auto}
.mf-content .flow-subpanel h3{line-height:1.45}
.mf-content .flow-movers{padding:14px;gap:18px}
.mf-content .flow-movers li{padding:7px 0}
.own-filters{display:grid;grid-template-columns:150px 150px minmax(140px,1fr) 90px auto;align-items:center;gap:10px;margin-bottom:16px}
.own-filters>*{min-width:0}
.own-ratio{background:var(--ab-bear);height:5px;overflow:hidden;border-radius:4px;margin:10px 0}
.own-ratio i{display:block;background:var(--ab-bull);height:100%}
.rx details summary,[data-study-board]>summary{cursor:pointer;padding:10px 0;font-weight:600}
.study-board p{font-size:13px;line-height:1.6;margin:10px 0}
.study-board h4{margin:16px 0 4px}
@media(min-width:1190px){.mf-content .flow-dashboard:not([hidden]){grid-template-columns:minmax(0,1fr) minmax(0,1.1fr)}}
@media(max-width:1100px){.mf-switch{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media(max-width:820px){
.own-filters{grid-template-columns:1fr 1fr}.own-filters input{grid-column:1/-1}
.mf-content .flow-tables-split{grid-template-columns:minmax(0,1fr);gap:18px}
.mf-content .flow-4kpi{grid-template-columns:repeat(2,minmax(0,1fr))!important}
.mf-content .flow-movers{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:10px}
.mf-content .flow-movers li{grid-template-columns:minmax(0,1fr)}
.mf-content .flow-movers li b{grid-area:auto;text-align:left}
}
@media(max-width:520px){
.mf-head{gap:8px;flex-wrap:wrap;margin-bottom:12px}
.mf-head a{font-size:12px}
main#main .mf-switch button{font-size:clamp(10px,3vw,12px);padding:0;min-height:41px}
.mf-switch{gap:2px;padding:3px}
.mf-caption{font-size:12px}
.mf-content [data-flow-panel]:not([hidden]){gap:12px}
.rx .rx-table td:first-child,.rx .rx-table th:first-child{max-width:124px;white-space:normal;overflow-wrap:anywhere}
}
.model-strip{padding:14px"""))

