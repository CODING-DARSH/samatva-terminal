import{c as H,d as q}from"./chunk-X3A74FKZ.js";import{j as yt,n as B}from"./chunk-SNNICGFB.js";import{a as mt,r as ht,s as tt,t as vt,u as gt,y as bt}from"./chunk-CQRBFROP.js";import"./chunk-DCANE7XH.js";var ft={dataset:"452 NSE equities (2023-10-13 to 2026-12-17)",costAssumption:"40 bp round-trip, next-open causal execution, non-overlapping per symbol",caveat:"Does NOT backtest fundamental/forensic ratios (CFO/PAT, CWIP, Debtor Days) or PIT insider buying \u2014 no 5\u201310Y point-in-time historical fundamental archive exists across 2,200+ NSE stocks.",q9_vcp_contraction:{"All Stage-2 20D Breakouts (Control)":{"10d":{n:3831,mean:.31,median:-.28,winPct:48.3,excessMean:-.11,pf:1.11,mfe:6.42,mae:-5.91},"20d":{n:3777,mean:1.42,median:.22,winPct:51,excessMean:.32,pf:1.41,mfe:9.61,mae:-7.78},"40d":{n:3684,mean:3.05,median:.88,winPct:52.7,excessMean:1.03,pf:1.66,mfe:14.4,mae:-10.38}},"Prior Single-Candle >=60% Contraction":{"10d":{n:286,mean:.32,median:-.77,winPct:46.5,excessMean:-.02,pf:1.11,mfe:6.65,mae:-6.07},"20d":{n:283,mean:2.34,median:-.12,winPct:49.5,excessMean:1.1,pf:1.68,mfe:10.58,mae:-8.26},"40d":{n:273,mean:4.62,median:3.11,winPct:55.7,excessMean:2.22,pf:2.04,mfe:16.58,mae:-10.79}},"Prior Tight ATR (<=0.90x 20D avg)":{"10d":{n:1365,mean:-.25,median:-.74,winPct:46.4,excessMean:-.41,pf:.92,mfe:6.21,mae:-6.19},"20d":{n:1335,mean:.99,median:-.25,winPct:49.4,excessMean:.23,pf:1.28,mfe:9.44,mae:-8.18},"40d":{n:1324,mean:3.08,median:.11,winPct:50.4,excessMean:1.22,pf:1.61,mfe:14.94,mae:-11.08}},"Prior 5D Volume Dry-Up (<=0.85x)":{"10d":{n:1825,mean:.21,median:-.19,winPct:48.6,excessMean:-.17,pf:1.07,mfe:6.42,mae:-5.88},"20d":{n:1792,mean:1.62,median:.28,winPct:51.3,excessMean:.58,pf:1.46,mfe:9.73,mae:-7.81},"40d":{n:1753,mean:3.47,median:1.03,winPct:53.6,excessMean:1.34,pf:1.79,mfe:14.59,mae:-10.25}},"Full Multi-Leg VCP (Range+ATR+Vol+HL)":{"10d":{n:416,mean:-.22,median:-.95,winPct:44.7,excessMean:-.47,pf:.93,mfe:6.09,mae:-6.2},"20d":{n:409,mean:1.23,median:-.33,winPct:49.1,excessMean:.22,pf:1.33,mfe:9.62,mae:-8.13},"40d":{n:401,mean:3.44,median:.32,winPct:50.9,excessMean:1.04,pf:1.75,mfe:14.55,mae:-10.78}}},q2_tight_range_absorption:{"Any High RVOL >=1.5x (Control)":{"10d":{n:12059,mean:.21,median:-.4,winPct:47.4,excessMean:-.29,pf:1.08,mfe:6.13,mae:-5.63},"20d":{n:11904,mean:1.2,median:.21,winPct:50.8,excessMean:.12,pf:1.36,mfe:9.14,mae:-7.49},"40d":{n:11534,mean:2.55,median:.6,winPct:52,excessMean:.69,pf:1.57,mfe:13.6,mae:-10.11}},"Tight-Range Absorption (High CL >=0.55)":{"10d":{n:524,mean:.03,median:-.21,winPct:48.3,excessMean:-.61,pf:1.01,mfe:5.79,mae:-5.15},"20d":{n:514,mean:1.22,median:.58,winPct:53.5,excessMean:-.01,pf:1.39,mfe:8.65,mae:-6.96},"40d":{n:494,mean:3.27,median:1.44,winPct:54.5,excessMean:1.14,pf:1.88,mfe:13.17,mae:-9.15}},"Tight-Range Weak Close (CL <0.45)":{"10d":{n:1319,mean:.56,median:0,winPct:50,excessMean:-.06,pf:1.24,mfe:5.82,mae:-5.06},"20d":{n:1303,mean:2.1,median:.81,winPct:54.7,excessMean:.68,pf:1.76,mfe:9.14,mae:-6.61},"40d":{n:1257,mean:3.85,median:1.98,winPct:56.8,excessMean:1.61,pf:2.1,mfe:13.96,mae:-8.78}},"Wide-Range High-Vol Breakout Candle":{"10d":{n:6106,mean:.16,median:-.52,winPct:47.1,excessMean:-.37,pf:1.05,mfe:6.45,mae:-5.89},"20d":{n:6017,mean:1.04,median:-.1,winPct:49.4,excessMean:-.08,pf:1.29,mfe:9.45,mae:-7.83},"40d":{n:5789,mean:2.48,median:.62,winPct:51.9,excessMean:.64,pf:1.52,mfe:14,mae:-10.56}}},q10_staggered_vs_breakout:{totalApproachSetups:2825,breakoutTriggeredPct:58.4,stoppedBefore40dPct:70.7,staggered_25_25_50_capitalWeighted:{n:2820,mean:.29,median:-1.39,winPct:24.9,pf:1.11,worst:-16.82,best:75.15},breakoutOnly_100pct_whenTriggered:{n:1649,mean:.7,median:-5.8,winPct:39.2,pf:1.15,worst:-23,best:77.99}},q11_tmd_exit_rules_on_breadth_trades:{"Baseline Breadth 1.1 Exits (Control)":{n:220,mean:5.53,median:3.02,winPct:63.6,pf:3.82,worst:-14.3,best:52.63},"TMD Book 30% at +30% Gain":{n:220,mean:5.65,median:3.02,winPct:63.6,pf:3.88,worst:-14.3,best:48.09},"TMD Book 25% Near 52W High":{n:220,mean:4.59,median:3.04,winPct:63.6,pf:3.65,worst:-14.3,best:41.93},"TMD Full Exit Below EMA 20":{n:220,mean:3.27,median:-.85,winPct:45.9,pf:2.56,worst:-13.31,best:52.63}}};var i=mt,a=e=>typeof e=="number"&&Number.isFinite(e),d=(e,b=1)=>a(e)?e.toLocaleString("en-IN",{minimumFractionDigits:b,maximumFractionDigits:b}):"\u2014",Ct=e=>a(e)?"\u20B9"+e.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2}):"\u2014",w=(e,b=1,c="")=>a(e)?`${e>0?"+":""}${e.toFixed(b)}${c}`:"\u2014",et="samatva:compounder-notes:v1",G="samatva:mgmt-claims:v1";function g(e,b,c=""){if(!a(e)||!a(b))return"";let m=e-b;if(Math.abs(m)<1e-6)return'<span class="t-arr flat" title="Unchanged vs prior period">\u2013</span>';let p=m>0?"+":"",n=`${c?c+": ":""}${b.toFixed(2)} \u2192 ${e.toFixed(2)} (${p}${m.toFixed(2)})`;return m>0?`<span class="t-arr up" aria-label="up" title="${i(n)}">\u25B2</span>`:`<span class="t-arr down" aria-label="down" title="${i(n)}">\u25BC</span>`}var $t={cash_growth:"Cash-Backed Growth",smart_trail:"Delivery Trail*",capex_runway:"Capex / Small-Mid Runway",turnaround_vcp:"Recovery & Tight Base",all:"All NSE"},kt=[["business","Business model understood (products, customers, moat, competitors)"],["concall","Listened/read latest concall & annual report (management candor)"],["cash","Profits convert to real bank cash (CFO \u2265 PAT, no receivable/inv bloat)"],["capital","Capital allocation clean (no serial dilution, low related-party risk)"],["owners","Ownership change route checked (market buy vs preferential/inter-se/OFS)"],["exit","Exact thesis-breaker & max allocation written before investing"]];function V(e){try{let b=JSON.parse(localStorage.getItem(e)||"{}");return b&&typeof b=="object"?b:{}}catch{return{}}}function at(e,b){try{localStorage.setItem(e,JSON.stringify(b))}catch{}}function Dt(e){if(!Array.isArray(e)||e.length<20)return'<p class="s2p-meta">Insufficient 5Y history.</p>';let b=680,c=112,m=6,p=e.map(f=>f.c).filter(a);if(p.length<20)return"";let n=Math.min(...p),h=Math.max(...p),S=Math.max(1e-6,h-n),D=[],F=2/201,E=p[0];for(let f=0;f<p.length;f++)E=f===0?p[0]:p[f]*F+E*(1-F),D.push(E);let v=f=>m+f/(p.length-1)*(b-m*2),C=f=>m+(1-(f-n)/S)*(c-m*2),P=p.map((f,T)=>`${T===0?"M":"L"}${v(T).toFixed(1)},${C(f).toFixed(1)}`).join(" "),Q=D.map((f,T)=>`${T===0?"M":"L"}${v(T).toFixed(1)},${C(f).toFixed(1)}`).join(" "),U=(p.at(-1)/p[0]-1)*100,A=p[0],L=0;for(let f of p){f>A&&(A=f);let T=100*(f-A)/A;T<L&&(L=T)}let z=100*(p.at(-1)-A)/A;return`<svg class="cp-spark-svg" viewBox="0 0 ${b} ${c}" preserveAspectRatio="none" aria-label="5-year price vs EMA 200">
    <path d="${Q}" fill="none" stroke="var(--ab-accent)" stroke-width="1.3" stroke-dasharray="4 3" opacity="0.85"/>
    <path d="${P}" fill="none" stroke="${U>=0?"var(--ab-bull)":"var(--ab-bear)"}" stroke-width="1.8"/>
  </svg>
  <div class="s2p-meta" style="display:flex;flex-wrap:wrap;gap:12px;margin-top:4px">
    <span>Loaded return: <strong class="${U>=0?"positive":"negative"}">${w(U,1,"%")}</strong></span>
    <span>Max DD: <strong class="negative">${L.toFixed(1)}%</strong></span>
    <span>Off Period High: <strong>${z.toFixed(1)}%</strong></span>
    <span>Dashed = EMA 200 (timing layer LAST)</span>
  </div>`}function xt(e,b,c){let m=[];if(!e?.available)return m;let p=e.metrics||{},n=e.nicheSignals||{},h=e.history||[],S=h.at(-1)||{},D=h.length>=2?h.at(-2):null;if(e.bank){let v=e.bankMetrics||{};m.push({label:"Bank Asset Quality (GNPA / NNPA)",status:a(v.gnpa)&&v.gnpa>4||a(v.nnpa)&&v.nnpa>1.5?"high":"clear",val:`GNPA ${a(v.gnpa)?v.gnpa.toFixed(2)+"%":"\u2014"} \xB7 NNPA ${a(v.nnpa)?v.nnpa.toFixed(2)+"%":"\u2014"}`,note:"Banks are audited on credit quality, NIM & ROA \u2014 NOT D/E or CFO/PAT."})}else{if(a(n.cfoToPat3Y)&&m.push({label:"3Y Cash Conversion (CFO / PAT)",status:n.cfoToPat3Y>=.75?"clear":n.cfoToPat3Y>=.45?"watch":"high",val:`${n.cfoToPat3Y.toFixed(2)}\xD7${g(n.cfoToPatLatest,n.cfoToPat3Y,"Latest vs 3Y CFO/PAT")}`,note:n.cfoToPat3Y>=.75?"Profits backed by real bank cash.":"Accounting profits outrunning operating cash \u2014 check receivables/inventory."}),a(S.debtorDays)&&a(D?.debtorDays)){let v=S.debtorDays-D.debtorDays;m.push({label:"Receivables / Debtor Days Trend",status:v>18?"high":v>7?"watch":"clear",val:`${Math.round(S.debtorDays)}d${g(S.debtorDays,D.debtorDays,"Debtor days YoY")}`,note:v>18?`Jumped +${Math.round(v)} days YoY \u2014 inspect for aggressive revenue booking / slow collections.`:`Change ${w(v,0,"d")} YoY (${Math.round(D.debtorDays)}d \u2192 ${Math.round(S.debtorDays)}d).`})}if(a(S.inventoryDays)&&a(D?.inventoryDays)){let v=S.inventoryDays-D.inventoryDays;m.push({label:"Inventory Days Trend",status:v>25?"high":v>10?"watch":"clear",val:`${Math.round(S.inventoryDays)}d${g(S.inventoryDays,D.inventoryDays,"Inventory days YoY")}`,note:v>25?`Swelled +${Math.round(v)} days YoY \u2014 check unsold stock vs raw-material stocking.`:`Change ${w(v,0,"d")} YoY.`})}a(n.cwipCr)&&m.push({label:"CWIP Capex Pipeline",status:a(n.cwipToFixedPct)&&n.cwipToFixedPct>=15?"clear":"na",val:`\u20B9${d(n.cwipCr,0)} Cr${a(n.cwipToFixedPct)?` (${n.cwipToFixedPct.toFixed(1)}% of FA)`:""}${g(S.cwip,D?.cwip,"CWIP YoY")}`,note:a(n.cwipToFixedPct)&&n.cwipToFixedPct>=15?"Meaningful expansion underway \u2014 track commissioning timeline in concalls!":"Check maintenance vs growth capex."})}if(a(n.equityDilution3Y)&&m.push({label:"3Y Equity Capital Dilution",status:n.equityDilution3Y>15?"high":n.equityDilution3Y>5?"watch":"clear",val:`${w(n.equityDilution3Y,1,"%")}`,note:n.equityDilution3Y>15?"Heavy equity dilution over 3Y \u2014 check if QIP/warrants/preferential funded high-ROCE growth.":"Minimal/self-funded share capital expansion."}),a(n.pledgedPct)||a(n.promoterYoyDelta)){let v=n.pledgedPct,C=n.promoterYoyDelta;m.push({label:"Promoter Stake (pp) & Pledging",status:a(v)&&v>15||a(C)&&C<-4?"high":a(v)&&v>2||a(C)&&C<-1?"watch":"clear",val:`${a(p.promoters)?p.promoters.toFixed(2)+"%":"\u2014"} (${w(C,2," pp YoY")}) \xB7 Pledge ${a(v)?v.toFixed(1)+"%":"0/N/A"}`,note:"Check route (open-market buy vs OFS, warrant, inter-se transfer or denominator dilution) \u2014 stake change \u2260 automatic verdict."})}a(n.shareholderDeltaPct)&&m.push({label:"Retail Crowding (Shareholders YoY)",status:n.shareholderDeltaPct>45?"watch":"clear",val:`${w(n.shareholderDeltaPct,1,"%")}`,note:n.shareholderDeltaPct<-5?"Fewer holders = potential consolidation into stronger hands.":n.shareholderDeltaPct>45?"Sharp retail inflow \u2014 check if euphoria/distribution is underway.":"Steady holder base."});let F=(b?.rows||b?.items||[]).length,E=(c?.rows||c?.deals||[]).length;return m.push({label:"Identity-Disclosed Activity",status:F>0||E>0?"clear":"na",val:`${F} PIT filing(s) \xB7 ${E} Bulk/Block`,note:"IDENTITY DISCLOSED layer \u2014 separate from inferred delivery behaviour."}),m}function Mt(){let e=ft,b=p=>Object.entries(p||{}).map(([n,h])=>`
    <tr>
      <td><strong>${i(n)}</strong></td>
      <td class="num">${h["10d"]?.n??"\u2014"}</td>
      <td class="num ${a(h["10d"]?.mean)?h["10d"].mean>0?"positive":"negative":""}">${w(h["10d"]?.mean,2,"%")}</td>
      <td class="num">${d(h["10d"]?.winPct,1)}%</td>
      <td class="num ${a(h["20d"]?.mean)?h["20d"].mean>0?"positive":"negative":""}">${w(h["20d"]?.mean,2,"%")}</td>
      <td class="num">${d(h["20d"]?.winPct,1)}%</td>
      <td class="num ${a(h["40d"]?.mean)?h["40d"].mean>0?"positive":"negative":""}"><strong>${w(h["40d"]?.mean,2,"%")}</strong></td>
      <td class="num">${d(h["40d"]?.winPct,1)}%</td>
      <td class="num">${w(h["40d"]?.excessMean,2," pp")}</td>
      <td class="num"><strong>${d(h["40d"]?.pf,2)}</strong></td>
    </tr>`).join(""),c=e.q10_staggered_vs_breakout||{},m=Object.entries(e.q11_tmd_exit_rules_on_breadth_trades||{}).map(([p,n])=>`
    <tr>
      <td><strong>${i(p)}</strong></td>
      <td class="num">${n.n}</td>
      <td class="num ${n.mean>0?"positive":"negative"}"><strong>${w(n.mean,2,"%")}</strong></td>
      <td class="num">${w(n.median,2,"%")}</td>
      <td class="num">${d(n.winPct,1)}%</td>
      <td class="num"><strong>${d(n.pf,2)}</strong></td>
      <td class="num negative">${w(n.worst,2,"%")}</td>
      <td class="num positive">${w(n.best,2,"%")}</td>
    </tr>`).join("");return`
    <div class="s2p-caveat"><strong>Dataset &amp; Method:</strong> ${i(e.dataset)} \xB7 ${i(e.costAssumption)}.<br><strong>Honest Limit:</strong> ${i(e.caveat)}</div>

    <div class="s2p-panel">
      <div class="s2p-panel-head"><h3>TMD Q9 \xB7 Does VCP Range/ATR/Volume Contraction Improve Breakouts?</h3><span class="s2p-meta">vs Nifty 500 TRI</span></div>
      <div class="s2p-scroll-shell">${q("Swipe / drag sideways")}<div class="table-wrap keep-key s2p-table-wrap"><table>
        <thead><tr><th>Setup</th><th class="num">n (10D)</th><th class="num">10D Mean</th><th class="num">10D Win</th><th class="num">20D Mean</th><th class="num">20D Win</th><th class="num">40D Mean</th><th class="num">40D Win</th><th class="num">40D vs TRI</th><th class="num">40D PF</th></tr></thead>
        <tbody>${b(e.q9_vcp_contraction)}</tbody>
      </table></div></div>
      <p class="s2p-meta" style="margin-top:8px"><strong>Takeaway:</strong> Single-candle \u226560% contraction beat control at 40D (+4.62% / PF 2.04 vs +3.05% / PF 1.66, modest n=273). Full multi-leg VCP improved 40D slightly (PF 1.75) but lagged on 10D/20D (\u22120.22% / +1.23%).</p>
    </div>

    <div class="s2p-panel">
      <div class="s2p-panel-head"><h3>TMD Q2 \xB7 Tight-Range High-Volume Absorption (Behaviour Inferred)</h3></div>
      <div class="s2p-scroll-shell">${q("Swipe / drag sideways")}<div class="table-wrap keep-key s2p-table-wrap"><table>
        <thead><tr><th>High-Volume Type (RVOL \u2265 1.5\xD7)</th><th class="num">n (10D)</th><th class="num">10D Mean</th><th class="num">10D Win</th><th class="num">20D Mean</th><th class="num">20D Win</th><th class="num">40D Mean</th><th class="num">40D Win</th><th class="num">40D vs TRI</th><th class="num">40D PF</th></tr></thead>
        <tbody>${b(e.q2_tight_range_absorption)}</tbody>
      </table></div></div>
      <p class="s2p-meta" style="margin-top:8px"><strong>Key Finding:</strong> Quiet tight-range high-volume pullbacks/absorptions beat wide-range breakout chases cleanly at 40D (PF 1.88\u20132.10 vs PF 1.52) with tighter MAE (\u22128.8% vs \u221210.6%)!</p>
    </div>

    <div class="s2p-panel">
      <div class="s2p-panel-head"><h3>TMD Q10 \xB7 Staggered Pre-Breakout (25/25/50) vs 100% Breakout-Only</h3><span class="s2p-meta">${c.totalApproachSetups} tight pivot approaches \xB7 ${c.breakoutTriggeredPct}% broke out \xB7 ${c.stoppedBefore40dPct}% hit tight stop</span></div>
      <div class="s2p-scroll-shell">${q("Swipe / drag sideways")}<div class="table-wrap keep-key s2p-table-wrap"><table>
        <thead><tr><th>Entry Style</th><th class="num">n</th><th class="num">Mean</th><th class="num">Median</th><th class="num">Win %</th><th class="num">PF</th><th class="num">Worst</th><th class="num">Best</th></tr></thead>
        <tbody>
          <tr><td><strong>Staggered 25/25/50 (All approaches)</strong></td><td class="num">${c.staggered_25_25_50_capitalWeighted?.n}</td><td class="num">${w(c.staggered_25_25_50_capitalWeighted?.mean,2,"%")}</td><td class="num negative">${w(c.staggered_25_25_50_capitalWeighted?.median,2,"%")}</td><td class="num">${c.staggered_25_25_50_capitalWeighted?.winPct}%</td><td class="num">${c.staggered_25_25_50_capitalWeighted?.pf}</td><td class="num negative">${c.staggered_25_25_50_capitalWeighted?.worst}%</td><td class="num positive">${c.staggered_25_25_50_capitalWeighted?.best}%</td></tr>
          <tr><td><strong>100% Breakout-Only (When triggered)</strong></td><td class="num">${c.breakoutOnly_100pct_whenTriggered?.n}</td><td class="num">${w(c.breakoutOnly_100pct_whenTriggered?.mean,2,"%")}</td><td class="num negative">${w(c.breakoutOnly_100pct_whenTriggered?.median,2,"%")}</td><td class="num">${c.breakoutOnly_100pct_whenTriggered?.winPct}%</td><td class="num">${c.breakoutOnly_100pct_whenTriggered?.pf}</td><td class="num negative">${c.breakoutOnly_100pct_whenTriggered?.worst}%</td><td class="num positive">${c.breakoutOnly_100pct_whenTriggered?.best}%</td></tr>
        </tbody>
      </table></div></div>
      <p class="s2p-meta" style="margin-top:8px"><strong>Honest Verdict:</strong> Early 25% entries cut worst loss (\u221216.8% vs \u221223.0%) because position wasn't full on failures, <em>but</em> taking early tranches on the 41.6% of bases that never broke out lowered win rate (24.9% vs 39.2%) and expectancy (+0.29% vs +0.70%).</p>
    </div>

    <div class="s2p-panel">
      <div class="s2p-panel-head"><h3>TMD Q11 \xB7 Partial Exits Tested on 220 Live Breadth 1.1 Demand Trades</h3></div>
      <div class="s2p-scroll-shell">${q("Swipe / drag sideways")}<div class="table-wrap keep-key s2p-table-wrap"><table>
        <thead><tr><th>Exit Rule (Matched 220 Trades)</th><th class="num">n</th><th class="num">Mean</th><th class="num">Median</th><th class="num">Win %</th><th class="num">PF</th><th class="num">Worst</th><th class="num">Best</th></tr></thead>
        <tbody>${m}</tbody>
      </table></div></div>
      <p class="s2p-meta" style="margin-top:8px"><strong>Honest Verdict:</strong> <strong>Booking 30% at +30%</strong> slightly improved PF (3.82 \u2192 3.88) &amp; mean (+5.53% \u2192 +5.65%). <strong>Selling 25% near 52W high</strong> hurt (\u22120.94 pp). <strong>Exiting 100% below EMA 20</strong> whipsawed badly (win 63.6% \u2192 45.9%, PF 3.82 \u2192 2.56) \u2014 do NOT replace Breadth 1.1's exit with EMA 20!</p>
    </div>`}function Rt(e){let b=new URLSearchParams(location.hash.split("?")[1]||""),c=b.get("view")==="dossier"?"dossier":b.get("view")==="backtest"?"backtest":b.get("view")==="limits"?"limits":"screener",m=(b.get("symbol")||yt()||"TRENT").toUpperCase(),p=null,n="cash_growth",h=1,S={key:"cfoToPat",dir:-1},D=0,F=50;e.root.innerHTML=gt("Multibagger & Compounders (>1Y)","TMD Forensic Framework \u2014 real cash vs profit, capex/CWIP, ownership pp deltas, PIT/deals, delivery absorption, concall ledger & honest backtest.",`<div class="actions"><a class="button" href="#conviction?symbol=${encodeURIComponent(m)}" data-cp-conv>Risk Check \u2197</a><a class="button" href="#technicals?symbol=${encodeURIComponent(m)}" data-cp-chart>Full Chart \u2197</a></div>`,"Non-Ratio Forensic Research")+`
  <section class="s2p-shell">
    <div class="tmd-chain">
      <span class="step">1 \xB7 What changed</span><span class="step">2 \xB7 Who benefited</span><span class="step">3 \xB7 Who invested</span><span class="step">4 \xB7 How (Route)</span><span class="step">5 \xB7 Cash delivered</span><span class="step">6 \xB7 Priced in &amp; Exit</span>
    </div>
    <div class="s2p-bar">
      <div class="s2p-tabs" role="tablist" aria-label="Compounders views">
        <button type="button" role="tab" data-cp-tab="screener" aria-selected="${c==="screener"}">Forensic Screener</button>
        <button type="button" role="tab" data-cp-tab="dossier" aria-selected="${c==="dossier"}">Master Dossier</button>
        <button type="button" role="tab" data-cp-tab="backtest" aria-selected="${c==="backtest"}">TMD Backtest Proof</button>
        <button type="button" role="tab" data-cp-tab="limits" aria-selected="${c==="limits"}">Framework &amp; Limits</button>
      </div>
      <form class="s2p-search" data-cp-search>
        <input type="search" name="symbol" value="${i(m)}" placeholder="Open dossier (e.g. DIXON)\u2026" aria-label="NSE symbol" maxlength="28" required>
        <button type="submit" class="primary">Open Dossier</button>
      </form>
    </div>

    <div data-cp-view="screener" ${c==="screener"?"":"hidden"}>
      <div class="s2p-panel">
        <div class="s2p-panel-head"><h2>Non-Ratio Discovery Lenses (~2,200+ NSE &gt; \u20B9150 Cr)</h2><span class="s2p-meta" data-cp-meta>Loading\u2026</span></div>
        <div class="cp-lens-chips" style="margin-bottom:10px" data-cp-lenses>
          ${Object.entries($t).map(([u,o])=>`<button type="button" data-lens="${u}" aria-pressed="${n===u}">${i(o)}</button>`).join("")}
        </div>
        <div class="s2p-form-grid">
          <label>Search Symbol / Name / Sector<input type="search" data-cf="q" placeholder="e.g. Textile, Dixon, Infra\u2026"></label>
          <label>Cap Bucket<select data-cf="cap"><option value="all">All Caps</option><option value="small">Small / Micro</option><option value="mid">Mid Cap (101\u2013250)</option><option value="large">Large Cap (1\u2013100)</option></select></label>
          <label>Sector<select data-cf="sector"><option value="all">All Sectors</option></select></label>
          <label>Min CFO / PAT<input type="number" data-cf="minCfo" value="" placeholder="e.g. 0.7" step="0.1"></label>
          <label>Min Capex / Rev %<input type="number" data-cf="minCapex" value="" placeholder="e.g. 4" step="1"></label>
          <label>Hide Red Flags<select data-cf="clean"><option value="all">Show All</option><option value="yes">Zero Quant Flags Only</option></select></label>
          <label>Structure<select data-cf="stage2"><option value="all">Any</option><option value="yes">Stage-2 (&gt; EMA200)</option></select></label>
        </div>
        <div class="actions" style="margin-top:10px;justify-content:space-between;flex-wrap:wrap">
          <div class="actions"><button type="button" data-cp-refresh>Refresh Live Scan</button><button type="button" data-cp-csv disabled>Export CSV</button></div>
          <span class="s2p-meta" data-cp-count></span>
        </div>
      </div>
      <div class="s2p-caveat">*<strong>Delivery Trail</strong> is tagged <span class="tmd-ev-tag inferred">BEHAVIOUR INFERRED</span> \u2014 unusual delivery NEVER proves mutual-fund or promoter identity. Always open the <strong>Master Dossier</strong> to verify actual cash flows, debtor/inventory days, PIT filings, and concalls.</div>
      <div data-cp-table></div>
    </div>

    <div data-cp-view="dossier" ${c==="dossier"?"":"hidden"}><div data-cp-dossier-out></div></div>
    <div data-cp-view="backtest" ${c==="backtest"?"":"hidden"}>${Mt()}</div>
    <div data-cp-view="limits" ${c==="limits"?"":"hidden"}>
      <div class="s2p-panel">
        <div class="s2p-panel-head"><h2>3 Strict Evidence Levels (From TMD Equity Group Notes)</h2></div>
        <div class="cp-mini-grid">
          <div class="cp-note-box"><h4><span class="tmd-ev-tag identity">Identity Disclosed</span></h4><ul><li>PIT insider filings naming promoter/director/KMP + trade date vs filing date.</li><li>Bulk/block deal disclosures naming executing client.</li><li>Route matters: open-market buy \u2260 preferential allotment \u2260 inter-se transfer.</li></ul></div>
          <div class="cp-note-box"><h4><span class="tmd-ev-tag ownership">Ownership Disclosed</span></h4><ul><li>Quarterly shareholding pattern &amp; MF scheme holdings.</li><li>Always tracked in <strong>percentage points (pp)</strong> \u2014 e.g. 29.80% \u2192 29.97% = <strong>+0.17 pp</strong>, NOT +0.17% growth!</li><li>Denominator changes (dilution/buyback) can shift % with zero selling.</li></ul></div>
          <div class="cp-note-box"><h4><span class="tmd-ev-tag inferred">Behaviour Inferred</span></h4><ul><li>Delivery %, delivery Z-score, accumulation streaks, tight-range volume absorption, VCP contraction.</li><li><strong>Never</strong> proves WHO bought. Treat purely as investigation prompts.</li></ul></div>
          <div class="cp-note-box"><h4>Why Ratios Alone Fail</h4><ul><li>P/E, ROE, and EPS can be boosted by leverage, working-capital stretching, or one-off accounting gains.</li><li>Forensic checks in the Master Dossier test <strong>3Y CFO/PAT</strong>, <strong>Debtor Days</strong>, <strong>Inventory Days</strong>, <strong>Equity Dilution</strong>, <strong>CWIP</strong>, and <strong>Concall Execution</strong>.</li></ul></div>
        </div>
      </div>
    </div>
  </section>`;let E=e.root.querySelector("[data-cp-meta]"),v=e.root.querySelector("[data-cp-count]"),C=e.root.querySelector("[data-cp-table]"),P=e.root.querySelector("[data-cp-dossier-out]"),Q=e.root.querySelector('[data-cf="sector"]'),U=e.root.querySelector("[data-cp-csv]"),A=e.root.querySelector("[data-cp-search]");function L(u){c=u,e.root.querySelectorAll("[data-cp-tab]").forEach(o=>o.setAttribute("aria-selected",String(o.dataset.cpTab===u))),e.root.querySelectorAll("[data-cp-view]").forEach(o=>{o.hidden=o.dataset.cpView!==u}),u==="screener"&&!p&&T(),u==="dossier"&&st(m),u==="backtest"&&H(e.root.querySelector('[data-cp-view="backtest"]'))}function z(){let u=p?.rows||[],o=(e.root.querySelector('[data-cf="q"]')?.value||"").trim().toUpperCase(),x=e.root.querySelector('[data-cf="cap"]')?.value||"all",r=Q.value||"all",$=e.root.querySelector('[data-cf="minCfo"]')?.value,I=e.root.querySelector('[data-cf="minCapex"]')?.value,s=e.root.querySelector('[data-cf="clean"]')?.value||"all",M=e.root.querySelector('[data-cf="stage2"]')?.value||"all",W=u.filter(k=>!(n!=="all"&&!k.lenses?.includes(n)||o&&!(k.symbol.includes(o)||String(k.name||"").toUpperCase().includes(o)||String(k.sector||"").toUpperCase().includes(o))||x!=="all"&&k.cap!==x||r!=="all"&&k.sector!==r||$!==""&&(!a(k.cfoToPat)||k.cfoToPat<Number($))||I!==""&&(!a(k.capexToRevPct)||k.capexToRevPct<Number(I))||s==="yes"&&k.redFlags?.length||M==="yes"&&!k.stage2)),{key:Z,dir:j}=S;return W.sort((k,N)=>{let O=k[Z],Y=N[Z];return typeof O=="string"||typeof Y=="string"?String(O||"").localeCompare(String(Y||""))*j:((a(O)?O:-1e12)-(a(Y)?Y:-1e12))*j}),W}function f(){let u=z(),o=p?.rows?.length||0,x=Math.max(1,Math.ceil(u.length/F));h=Math.max(1,Math.min(x,h));let r=u.slice((h-1)*F,h*F);if(v.textContent=`${u.length.toLocaleString("en-IN")} shown of ${o.toLocaleString("en-IN")} \xB7 Page ${h}/${x}`,U.disabled=!u.length,!r.length){C.innerHTML=ht("No companies match these filters. Try widening filters or choosing All NSE.");return}let $=(s,M,W=!1)=>`<th data-cs="${M}" class="${W?"num":""}">${s}<span class="s2p-sort-ind">${S.key===M?S.dir>0?"\u25B2":"\u25BC":""}</span></th>`,I=r.map(s=>`<tr>
      <td><strong>${i(s.symbol)}</strong><br><small class="s2p-meta">${i((s.name||"").slice(0,26))}</small></td>
      <td>${i(s.cap?.toUpperCase()||"\u2014")}${s.capRank?` #${s.capRank}`:""}</td>
      <td>${s.redFlags?.length?`<span class="pill bad">${i(s.redFlags.join(", "))}</span>`:'<span class="pill good">Clean</span>'}</td>
      <td class="num ${a(s.cfoToPat)?s.cfoToPat>=.7?"positive":s.cfoToPat<.45?"negative":"":""}"><strong>${a(s.cfoToPat)?s.cfoToPat.toFixed(2)+"\xD7":s.isBank?"Bank":"\u2014"}</strong></td>
      <td class="num">${a(s.cfoCr)?"\u20B9"+d(s.cfoCr,0):"\u2014"}</td>
      <td class="num">${a(s.capexToRevPct)?s.capexToRevPct.toFixed(1)+"%":"\u2014"}</td>
      <td class="num ${a(s.netCashCr)?s.netCashCr>=0?"positive":"negative":""}">${a(s.netCashCr)?"\u20B9"+d(s.netCashCr,0):"\u2014"}</td>
      <td class="num ${a(s.revGrowth)?s.revGrowth>0?"positive":"negative":""}">${w(s.revGrowth,1,"%")}</td>
      <td class="num ${a(s.epsGrowth)?s.epsGrowth>0?"positive":"negative":""}">${w(s.epsGrowth,1,"%")}</td>
      <td class="num">${a(s.fcfCr)?"\u20B9"+d(s.fcfCr,0):"\u2014"}</td>
      <td class="num">${a(s.marketCapCr)?d(s.marketCapCr,0):"\u2014"}</td>
      <td class="num">${a(s.deliveryPct)?s.deliveryPct.toFixed(1)+"%":"\u2014"}</td>
      <td class="num">${a(s.deliveryZScore)?w(s.deliveryZScore,1,"\u03C3"):"\u2014"}</td>
      <td>${s.accumStreak?`<span class="pill good">${s.accumStreak}D+</span>`:"\u2014"}</td>
      <td class="num">${a(s.vsEma200Pct)?w(s.vsEma200Pct,1,"%"):"\u2014"}</td>
      <td class="num">${a(s.volM)?s.volM.toFixed(1)+"%":"\u2014"}</td>
      <td><button type="button" data-open-dos="${i(s.symbol)}">Dossier \u2197</button></td>
    </tr>`).join("");C.innerHTML=`<div class="s2p-panel">
      <div class="s2p-scroll-shell">${q("Swipe / drag sideways \xB7 Real Cash, Capex, Delivery & Flags first")}<div class="table-wrap keep-key s2p-table-wrap"><table>
        <thead><tr>
          ${$("Stock","symbol")}${$("Cap","capRank",!0)}<th>Audit Flags</th>
          ${$("CFO/PAT","cfoToPat",!0)}${$("CFO Cr","cfoCr",!0)}${$("Capex/Rev","capexToRevPct",!0)}${$("NetCash Cr","netCashCr",!0)}
          ${$("Rev YoY","revGrowth",!0)}${$("EPS YoY","epsGrowth",!0)}${$("FCF Cr","fcfCr",!0)}${$("Mcap Cr","marketCapCr",!0)}
          ${$("Deliv %","deliveryPct",!0)}${$("Del Z","deliveryZScore",!0)}<th>Accum*</th>${$("vs EMA200","vsEma200Pct",!0)}${$("Vol M%","volM",!0)}<th>Open</th>
        </tr></thead>
        <tbody>${I}</tbody>
      </table></div></div>
      <div class="s2p-pager"><span>Showing ${(h-1)*F+1}\u2013${Math.min(h*F,u.length)} of ${u.length.toLocaleString("en-IN")}</span><div class="actions"><button type="button" data-cp-p="-1" ${h<=1?"disabled":""}>\u2039 Prev</button><button type="button" data-cp-p="1" ${h>=x?"disabled":""}>Next \u203A</button></div></div>
    </div>`,H(C),C.querySelectorAll("[data-cs]").forEach(s=>{s.onclick=()=>{let M=s.dataset.cs;S=S.key===M?{key:M,dir:-S.dir}:{key:M,dir:M==="symbol"||M==="capRank"||M==="volM"?1:-1},f()}}),C.querySelectorAll("[data-cp-p]").forEach(s=>{s.onclick=()=>{h+=Number(s.dataset.cpP),f()}}),C.querySelectorAll("[data-open-dos]").forEach(s=>{s.onclick=()=>{m=s.dataset.openDos,A.elements.symbol.value=m,L("dossier")}})}async function T(u=!1){E.textContent="Scanning ~2,200+ NSE stocks\u2026",C.innerHTML=tt("Loading forensic cash, capex & delivery universe\u2026");try{if(p=await B("compounders"+(u?"?refresh=1":"")),!e.valid())return;if(!p?.available)throw Error(p?.error||"Screener unavailable.");E.textContent=`${p.counts.all.toLocaleString("en-IN")} NSE stocks \xB7 Delivery ${p.cashDate||"\u2014"}`,Q.innerHTML='<option value="all">All Sectors</option>'+(p.sectors||[]).map(o=>`<option value="${i(o)}">${i(o)}</option>`).join(""),e.root.querySelectorAll("[data-lens]").forEach(o=>{let x=o.dataset.lens;o.textContent=`${$t[x]} (${p.counts[x]??0})`}),f()}catch(o){E.textContent="Unavailable",C.innerHTML=vt(o?.message||"Unable to load screener.")}}async function st(u){let o=String(u||m||"").trim().toUpperCase().replace(/[^A-Z0-9&.-]/g,"");if(!o)return;m=o,A.elements.symbol.value=o,e.root.querySelector("[data-cp-conv]").href=`#conviction?symbol=${encodeURIComponent(o)}`,e.root.querySelector("[data-cp-chart]").href=`#technicals?symbol=${encodeURIComponent(o)}`;let x=++D;P.innerHTML=tt(`Assembling TMD Master Dossier for ${o}\u2026`);let[r,$,I,s,M]=await Promise.all([B("company-profile?"+new URLSearchParams({symbol:o})).catch(()=>null),B("insiders?"+new URLSearchParams({symbol:o})).catch(()=>null),B("money-flow?"+new URLSearchParams({view:"deals",symbol:o})).catch(()=>null),B("disclosures?"+new URLSearchParams({symbol:o})).catch(()=>null),B("history?"+new URLSearchParams({symbol:o,range:"5y"})).catch(()=>null)]);if(!e.valid()||x!==D)return;let W=xt(r,$,I),Z=V(et),j=Z[o]||{checks:{},text:""},k=V(G),N=Array.isArray(k[o])?k[o]:[],O=[...r?.history||[]].reverse(),Y=O.map((t,y)=>{let l=O[y+1];return`<tr>
        <td><strong>${i(t.year)}</strong></td>
        <td class="num">${d(t.sales,0)}${g(t.sales,l?.sales,"Sales")}</td>
        <td class="num">${d(t.opm,1)}%${g(t.opm,l?.opm,"OPM %")}</td>
        <td class="num">${d(t.profit,0)}${g(t.profit,l?.profit,"Profit")}</td>
        <td class="num">${d(t.eps,2)}${g(t.eps,l?.eps,"EPS")}</td>
        <td class="num">${d(t.roce,1)}%${g(t.roce,l?.roce,"ROCE %")}</td>
        <td class="num ${a(t.cfo)?t.cfo>0?"positive":"negative":""}">${d(t.cfo,0)}${g(t.cfo,l?.cfo,"CFO")}</td>
        <td class="num ${a(t.fcf)?t.fcf>0?"positive":"negative":""}">${d(t.fcf,0)}${g(t.fcf,l?.fcf,"FCF")}</td>
        <td class="num">${d(t.cwip,0)}${g(t.cwip,l?.cwip,"CWIP")}</td>
        <td class="num">${d(t.fixedAssets,0)}${g(t.fixedAssets,l?.fixedAssets,"Fixed Assets")}</td>
        <td class="num">${d(t.debt,0)}${g(t.debt,l?.debt,"Debt")}</td>
        <td class="num">${d(t.de,2)}${g(t.de,l?.de,"D/E")}</td>
        <td class="num">${d(t.equityCap,1)}${g(t.equityCap,l?.equityCap,"Equity Cap")}</td>
        <td class="num">${d(t.debtorDays,0)}${g(t.debtorDays,l?.debtorDays,"Debtor Days")}</td>
        <td class="num">${d(t.inventoryDays,0)}${g(t.inventoryDays,l?.inventoryDays,"Inventory Days")}</td>
        <td class="num">${d(t.ccc,0)}${g(t.ccc,l?.ccc,"CCC")}</td>
      </tr>`}).join(""),nt=[...r?.quarters||[]].reverse(),ot=nt.map((t,y)=>{let l=nt[y+1];return`<tr>
        <td><strong>${i(t.period)}</strong></td>
        <td class="num">${d(t.sales,0)}${g(t.sales,l?.sales,"Sales")}</td>
        <td class="num">${a(t.salesGrowth)?w(t.salesGrowth,1,"%"):"\u2014"}${g(t.salesGrowth,l?.salesGrowth,"YoY Sales %")}</td>
        <td class="num">${d(t.operatingProfit,0)}${g(t.operatingProfit,l?.operatingProfit,"Op. Profit")}</td>
        <td class="num">${d(t.opm,1)}%${g(t.opm,l?.opm,"OPM %")}</td>
        <td class="num">${d(t.profit,0)}${g(t.profit,l?.profit,"Net Profit")}</td>
        <td class="num">${d(t.eps,2)}${g(t.eps,l?.eps,"EPS")}</td>
      </tr>`}).join(""),it=[...r?.shareholding||[]].reverse(),lt=it.map((t,y)=>{let l=it[y+1];return`<tr>
        <td><strong>${i(t.period)}</strong></td>
        <td class="num">${d(t.promoters,2)}%${g(t.promoters,l?.promoters,"Promoters pp")}</td>
        <td class="num">${d(t.fii,2)}%${g(t.fii,l?.fii,"FII pp")}</td>
        <td class="num">${d(t.dii,2)}%${g(t.dii,l?.dii,"DII pp")}</td>
        <td class="num">${d(t.government,2)}%${g(t.government,l?.government,"Govt pp")}</td>
        <td class="num">${d(t.public,2)}%${g(t.public,l?.public,"Public pp")}</td>
        <td class="num">${a(t.shareholders)?Math.round(t.shareholders).toLocaleString("en-IN"):"\u2014"}${g(t.shareholders,l?.shareholders,"Shareholders")}</td>
      </tr>`}).join(""),rt=($?.rows||$?.items||[]).slice(0,15).map(t=>`<tr><td>${i(t.sortDate||"\u2014")}</td><td>${i(t.published||"\u2014")}</td><td>${i(t.person||t.name||"\u2014")}</td><td>${i(t.category||"\u2014")}</td><td class="num positive">${a(t.bought)&&t.bought>0?Math.round(t.bought).toLocaleString("en-IN"):"\u2014"}</td><td class="num negative">${a(t.sold)&&t.sold>0?Math.round(t.sold).toLocaleString("en-IN"):"\u2014"}</td><td class="num">${a(t.pledged)&&t.pledged>0?Math.round(t.pledged).toLocaleString("en-IN"):"\u2014"}</td></tr>`).join(""),ct=I?.rows||I?.deals||[],dt=(Array.isArray(ct)?ct:[]).slice(0,12).map(t=>`<tr><td>${i(t.date||"\u2014")}</td><td>${i(t.type||t.dealType||"\u2014")}</td><td>${i(t.client||t.clientName||"\u2014")}</td><td><span class="pill ${/buy/i.test(t.side||t.buySell||"")?"good":"bad"}">${i(t.side||t.buySell||"\u2014")}</span></td><td class="num">${a(t.qty||t.quantity)?Math.round(t.qty||t.quantity).toLocaleString("en-IN"):"\u2014"}</td><td class="num">${d(t.price,2)}</td></tr>`).join(""),wt=(s?.items||[]).slice(0,10).map(t=>`<a href="${i(t.url||"#")}" target="_blank" rel="noopener noreferrer">${i(t.date||"")} \xB7 ${i((t.subject||t.title||t.desc||"Filing").slice(0,120))}</a>`).join(""),Pt=(r?.documents||[]).slice(0,12).map(t=>`<a href="${i(t.url)}" target="_blank" rel="noopener noreferrer">${i(t.title)}</a>`).join(""),pt=Object.entries(r?.growthRanges||{}).map(([t,y])=>{let l=Object.entries(y||{}).map(([_,R])=>`<span>${i(_)}: <strong class="${a(R)?R>0?"positive":"negative":""}">${a(R)?R.toFixed(1)+"%":"\u2014"}</strong></span>`).join(" \xB7 ");return`<div class="s2p-kpi"><small>${i(t)}</small><span style="font-size:12px;line-height:1.5;color:var(--ab-ink-primary)">${l||"\u2014"}</span></div>`}).join(""),K=r?.priceContext?.close??0;P.innerHTML=`
      <div class="s2p-verdict tone-good">
        <div>
          <div class="s2p-verdict-title"><h2>${i(o)}</h2><span class="s2p-verdict-px">${Ct(K||null)}</span>${r?.cap?`<span class="pill">${i(r.cap.type.toUpperCase())} #${r.cap.rank}</span>`:""}${r?.scope?`<span class="pill">${i(r.scope)}</span>`:""}${r?.bank?'<span class="pill warn">BANK METRICS</span>':""}</div>
          <p>${i(r?.name||"")}${r?.priceContext?.sector?` \xB7 ${i(r.priceContext.sector)}`:""}${r?.priceContext?.industry?` \xB7 ${i(r.priceContext.industry)}`:""}</p>
        </div>
        <div class="actions"><a class="button" href="#conviction?symbol=${encodeURIComponent(o)}">Risk Check \u2197</a><a class="button" href="#derivatives?symbol=${encodeURIComponent(o)}">Derivatives \u2197</a><a class="button primary" href="#technicals?symbol=${encodeURIComponent(o)}">Full Chart \u2197</a></div>
      </div>

      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3>1 \xB7 Anti-Manipulation Forensic Audit (Beyond Ratios)</h3><span class="s2p-meta">Green \u25B2 up / Red \u25BC down vs prior period</span></div>
        <div class="dx-grid-5">${W.map(t=>`<div class="dx-risk-card ${t.status}"><header><span>${i(t.label)}</span><span class="pill ${t.status==="high"?"bad":t.status==="watch"?"warn":t.status==="clear"?"good":""}">${t.status==="high"?"FLAG":t.status==="watch"?"WATCH":t.status==="clear"?"OK":"INFO"}</span></header><strong>${t.val}</strong><small>${i(t.note)}</small></div>`).join("")}</div>
        ${pt?`<div class="s2p-kpis" style="margin-top:10px">${pt}</div>`:""}
      </div>

      ${Y?`<div class="s2p-panel">
        <div class="s2p-panel-head"><h3>2 \xB7 Yearly Forensic &amp; Business Trajectory (\u20B9 Cr \xB7 \u25B2 up / \u25BC down vs prior year)</h3></div>
        <div class="s2p-scroll-shell">${q("Swipe / drag sideways \xB7 Newest year first")}<div class="table-wrap keep-key s2p-table-wrap"><table>
          <thead><tr><th>Year</th><th class="num">Sales</th><th class="num">OPM%</th><th class="num">Profit</th><th class="num">EPS</th><th class="num">ROCE%</th><th class="num">CFO</th><th class="num">FCF</th><th class="num">CWIP</th><th class="num">Fixed</th><th class="num">Debt</th><th class="num">D/E</th><th class="num">Eq Cap</th><th class="num">Debt D</th><th class="num">Inv D</th><th class="num">CCC</th></tr></thead>
          <tbody>${Y}</tbody>
        </table></div></div>
      </div>`:""}

      ${ot?`<div class="s2p-panel">
        <div class="s2p-panel-head"><h3>3 \xB7 Quarterly Operating Acceleration (\u20B9 Cr \xB7 \u25B2 up / \u25BC down vs prior quarter)</h3></div>
        <div class="s2p-scroll-shell">${q("Swipe / drag sideways \xB7 Newest quarter first")}<div class="table-wrap keep-key s2p-table-wrap"><table>
          <thead><tr><th>Quarter</th><th class="num">Sales</th><th class="num">YoY%</th><th class="num">Op Profit</th><th class="num">OPM%</th><th class="num">Net Profit</th><th class="num">EPS</th></tr></thead>
          <tbody>${ot}</tbody>
        </table></div></div>
      </div>`:""}

      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3>4 \xB7 Ownership &amp; Identity Trail</h3><div><span class="tmd-ev-tag identity">Identity Disclosed</span> <span class="tmd-ev-tag ownership">Ownership (pp \u0394)</span></div></div>
        ${lt?`<div class="s2p-scroll-shell" style="margin-bottom:12px">${q("Quarterly Shareholding (pp arrows)")}<div class="table-wrap keep-key s2p-table-wrap"><table><thead><tr><th>Quarter</th><th class="num">Promoters</th><th class="num">FIIs</th><th class="num">DIIs</th><th class="num">Govt</th><th class="num">Public</th><th class="num">Shareholders</th></tr></thead><tbody>${lt}</tbody></table></div></div>`:""}
        <div class="cp-mini-grid">
          <div class="cp-note-box"><h4>PIT Insider Timeline (Trade vs Filing Date)</h4>${rt?`<div class="table-wrap"><table><thead><tr><th>Trade</th><th>Filed</th><th>Person</th><th>Cat</th><th class="num">Buy</th><th class="num">Sell</th><th class="num">Pledge</th></tr></thead><tbody>${rt}</tbody></table></div>`:'<p class="s2p-meta">No recent PIT filings returned.</p>'}</div>
          <div class="cp-note-box"><h4>Bulk &amp; Block Deals</h4>${dt?`<div class="table-wrap"><table><thead><tr><th>Date</th><th>Type</th><th>Client</th><th>Side</th><th class="num">Qty</th><th class="num">Px</th></tr></thead><tbody>${dt}</tbody></table></div>`:'<p class="s2p-meta">No recent bulk/block deals returned.</p>'}</div>
        </div>
      </div>

      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3>5 \xB7 Concall-First Management Claims Ledger (Cloud-Synced)</h3><span class="s2p-meta">Track promises vs actual delivery across quarters</span></div>
        <div class="s2p-form-grid" style="margin-bottom:8px">
          <label>Quarter<input type="text" data-cl-q placeholder="e.g. Q2 FY27"></label>
          <label>Claim / Guidance<input type="text" data-cl-txt placeholder="e.g. Margin to reach 18%"></label>
          <label>Metric<input type="text" data-cl-met placeholder="e.g. OPM / Utilization"></label>
          <label>Outcome<select data-cl-st><option>Pending</option><option>Met</option><option>Missed</option><option>Delayed</option></select></label>
        </div>
        <button type="button" class="primary" data-cl-add style="margin-bottom:8px">+ Log Management Claim</button>
        <div data-cl-list></div>
      </div>

      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3>6 \xB7 Documents, Filings &amp; 5Y Structure (Timing Layer Last)</h3></div>
        ${Dt(M?.bars)}
        <div class="cp-mini-grid" style="margin-top:10px">
          <div class="cp-note-box"><h4>Annual Reports, Concalls &amp; Announcements</h4><div class="cp-doc-list">${Pt||'<span class="s2p-meta">No documents parsed.</span>'}</div></div>
          <div class="cp-note-box"><h4>Recent Exchange Disclosures</h4><div class="cp-doc-list">${wt||'<span class="s2p-meta">No recent filings returned.</span>'}</div></div>
        </div>
      </div>

      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3>7 \xB7 Qualitative Moat Checklist &amp; 4-Tranche Sizing (CDSL Example)</h3><span class="s2p-meta" data-note-status>Auto-saved &amp; cloud-synced</span></div>
        <div class="cp-checklist-grid">${kt.map(([t,y])=>`<label class="cp-chk-item"><input type="checkbox" data-moat-chk="${t}" ${j.checks?.[t]?"checked":""}><span>${i(y)}</span></label>`).join("")}</div>
        <textarea class="cp-notes-area" data-moat-text placeholder="Write business thesis, order-book durability, capex ramp, and exact thesis-breaker for ${i(o)}\u2026">${i(j.text||"")}</textarea>
        <div class="s2p-form-grid" style="margin-top:10px">
          <label>Total Allocation (\u20B9)<input type="number" data-sz-cap value="100000" step="10000"></label>
          <label>Planned Entry Price (\u20B9)<input type="number" data-sz-px value="${K?K.toFixed(2):""}" step="0.5"></label>
        </div>
        <div class="s2p-meta" data-sz-out style="margin-top:6px"></div>
      </div>`,H(P);let J=()=>{let t=P.querySelector("[data-cl-list]");if(!N.length){t.innerHTML='<p class="s2p-meta">No claims logged for '+i(o)+" yet.</p>";return}t.innerHTML=`<div class="table-wrap"><table><thead><tr><th>Quarter</th><th>Management Statement</th><th>Metric</th><th>Status</th><th></th></tr></thead><tbody>${N.map((y,l)=>`<tr><td>${i(y.q)}</td><td>${i(y.txt)}</td><td>${i(y.met)}</td><td><span class="pill ${y.st==="Met"?"good":y.st==="Missed"?"bad":"warn"}">${i(y.st)}</span></td><td><button type="button" data-cl-del="${l}">\xD7</button></td></tr>`).join("")}</tbody></table></div>`,t.querySelectorAll("[data-cl-del]").forEach(y=>{y.onclick=()=>{N.splice(Number(y.dataset.clDel),1);let l=V(G);l[o]=N,at(G,l),J()}})};J(),P.querySelector("[data-cl-add]").onclick=()=>{let t=P.querySelector("[data-cl-q]").value.trim()||"Latest",y=P.querySelector("[data-cl-txt]").value.trim(),l=P.querySelector("[data-cl-met]").value.trim()||"\u2014",_=P.querySelector("[data-cl-st]").value;if(!y)return;N.unshift({q:t,txt:y,met:l,st:_,at:new Date().toISOString().slice(0,10)});let R=V(G);R[o]=N,at(G,R),P.querySelector("[data-cl-txt]").value="",J()};let ut=()=>{let t=V(et),y={};P.querySelectorAll("[data-moat-chk]").forEach(_=>{y[_.dataset.moatChk]=_.checked}),t[o]={checks:y,text:P.querySelector("[data-moat-text]").value,updatedAt:new Date().toISOString()},at(et,t);let l=P.querySelector("[data-note-status]");l&&(l.textContent="Saved "+new Date().toLocaleTimeString("en-IN"))};P.querySelectorAll("[data-moat-chk]").forEach(t=>{t.onchange=ut}),P.querySelector("[data-moat-text]").addEventListener("input",ut);let X=()=>{let t=Number(P.querySelector("[data-sz-cap]").value||0),y=Number(P.querySelector("[data-sz-px]").value||0),l=P.querySelector("[data-sz-out]");if(!(t>0&&y>0)){l.textContent="Enter allocation and price to calculate 25/25/25/25 tranches.";return}let _=Math.round(t*.25),R=Math.floor(_/y);l.innerHTML=`Each 25% tranche = <strong>\u20B9${_.toLocaleString("en-IN")} (~${R} shares)</strong>: 1) Initial base \xB7 2) Strength add \xB7 3) Breakout \xB7 4) Reserve cash. <em>(Note: See Backtest tab \u2014 pre-breakout early tranches cut worst loss \u221216.8% vs \u221223.0% but lowered win rate vs breakout-only!)</em>`};X(),P.querySelector("[data-sz-cap]").addEventListener("input",X),P.querySelector("[data-sz-px]").addEventListener("input",X)}e.root.querySelectorAll("[data-cp-tab]").forEach(u=>{u.onclick=()=>L(u.dataset.cpTab)}),e.root.querySelectorAll("[data-lens]").forEach(u=>{u.onclick=()=>{n=u.dataset.lens,h=1,e.root.querySelectorAll("[data-lens]").forEach(o=>o.setAttribute("aria-pressed",String(o.dataset.lens===n))),p&&f()}}),e.root.querySelectorAll("[data-cf]").forEach(u=>{u.addEventListener(u.tagName==="INPUT"?"input":"change",()=>{h=1,p&&f()})}),A.onsubmit=u=>{u.preventDefault(),m=A.elements.symbol.value.trim().toUpperCase(),L("dossier")},e.root.querySelector("[data-cp-refresh]").onclick=()=>{T(!0)},e.root.querySelector("[data-cp-csv]").onclick=()=>{let u=z(),o=["Symbol","Name","Cap","Flags","CFO_PAT","CFO_Cr","Capex_Rev_Pct","NetCash_Cr","RevYoY","EPSYoY","FCF_Cr","McapCr","DeliveryPct","DeliveryZ","AccumStreak","VsEMA200","VolM"],x=u.map(r=>[r.symbol,r.name,r.cap,(r.redFlags||[]).join("|"),r.cfoToPat??"",r.cfoCr??"",r.capexToRevPct??"",r.netCashCr??"",r.revGrowth??"",r.epsGrowth??"",r.fcfCr??"",r.marketCapCr??"",r.deliveryPct??"",r.deliveryZScore??"",r.accumStreak??0,r.vsEma200Pct??"",r.volM??""].map($=>`"${String($).replace(/"/g,'""')}"`).join(","));bt(`samatva-forensic-compounders-${n}.csv`,[o.join(","),...x].join(`\r
`),"text/csv;charset=utf-8")},c==="screener"?T():c==="dossier"?st(m):c==="backtest"&&H(e.root.querySelector('[data-cp-view="backtest"]'))}export{Rt as compoundersWorkspace};
