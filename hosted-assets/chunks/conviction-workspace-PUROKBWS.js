import{a as w,b as i,d as pt,e as G}from"./chunk-MRI5XCLP.js";import{a as Q,c as M,d as O}from"./chunk-X3A74FKZ.js";import{b as ct,j as dt,n as R}from"./chunk-SNNICGFB.js";import{a as it,r as X,s as x,t as K,u as rt,w as lt,y as J}from"./chunk-CQRBFROP.js";import"./chunk-DCANE7XH.js";var u=it,E=(t,a=2)=>i(t)?"\u20B9"+t.toLocaleString("en-IN",{minimumFractionDigits:a,maximumFractionDigits:a}):"\u2014",et=(t,a=2)=>i(t)?t.toLocaleString("en-IN",{minimumFractionDigits:a,maximumFractionDigits:a}):"\u2014",D=(t,a="",k=2)=>i(t)?`${t>0?"+":""}${t.toFixed(k)}${a}`:"\u2014",tt={core:["RELIANCE","HDFCBANK","ICICIBANK","SBIN","INFY","TCS","BHARTIARTL","LT","AXISBANK","BAJFINANCE","MARUTI","TITAN","SUNPHARMA","M&M"],momentum:["HAL","BEL","TRENT","DIXON","PERSISTENT","COFORGE","INDIGO","TVSMOTOR","CUMMINSIND","POLYCAB","MCX","CDSL"]},ft={PASS:"good",FAIL:"bad",WARN:"warn",UNKNOWN:""},St={PASS:"PASS",FAIL:"FAIL",WARN:"WATCH",UNKNOWN:"N/A"};function ut(t,a=40){return[...new Set(String(t||"").toUpperCase().split(/[\s,;]+/).filter(k=>/^[A-Z0-9&.\-:]{1,28}$/.test(k)))].slice(0,a)}async function Ct(t,a,k){let m=new Array(t.length),c=0,S=Array.from({length:Math.min(a,t.length)},async()=>{for(;c<t.length;){let v=c++;m[v]=await k(t[v],v)}});return await Promise.all(S),m}function kt(t,a,k){let m=[],c=t?.levels||null,S=t?.metrics||{};if(a?.upcomingEvent){let r=Number(a.upcomingEvent.daysUntil),d=i(r)&&r<=3?"high":"watch";m.push({n:1,title:"Earnings / Event Proximity",status:d,badge:d==="high"?"HIGH RISK":"WATCH",value:`${a.upcomingEvent.purpose||"Board Meeting"} \xB7 ${a.upcomingEvent.date||""}`,note:i(r)?`${r<=0?"Today / imminent":`In ${r} day(s)`} \u2014 overnight gap risk outside technical stops.`:"Check exchange filing timing before entering."})}else a?m.push({n:1,title:"Earnings / Event Proximity",status:"clear",badge:"CLEAR",value:"No imminent board event flagged",note:"Based on NSE event calendar snapshot. Still verify company announcements for sudden news."}):m.push({n:1,title:"Earnings / Event Proximity",status:"na",badge:"N/A",value:"Event feed unavailable",note:"Not penalized \u2014 verify upcoming results date manually."});if(a?.futuresRegime){let r=a.futuresRegime,d=i(a.futuresOiDelta)?D(a.futuresOiDelta,"%",1):null,b=r==="Short buildup"?"high":r==="Long unwinding"?"watch":"clear",g=r==="Short buildup"?"SHORT OI":r==="Long unwinding"?"UNWIND":r==="Long buildup"?"ALIGNED":"COVERING",A=i(a.deliveryZScore)&&i(a.futuresOiDelta)?a.deliveryZScore>=1.2&&a.futuresOiDelta<-1?" \xB7 Divergence: high delivery + falling OI.":a.deliveryZScore<=-.8&&a.futuresOiDelta>2?" \xB7 Caution: low delivery + rising OI.":"":"";m.push({n:2,title:"Cash vs F&O Positioning",status:b,badge:g,value:`${r}${d?` (OI ${d})`:""}`,note:`NSE EOD futures context${A} Open Derivatives tab for full strike-by-strike option chain & Greeks.`})}else m.push({n:2,title:"Cash vs F&O Positioning",status:"na",badge:"CASH ONLY",value:"Not in NSE F&O segment",note:"90%+ of NSE stocks are cash-only. Never penalized \u2014 many top swing & multibagger winners lack F&O."});let v=i(a?.turnoverCr)?a.turnoverCr:i(S.turnoverCr)?S.turnoverCr:null,f=i(a?.deliveryPct)?a.deliveryPct:null,C=i(a?.deliveryZScore)?a.deliveryZScore:null;if(i(v)){let r=v<2?"high":v<10?"watch":"clear",d=v<2?"THIN LIQ":v<10?"MODERATE":"LIQUID",b=f!=null?` \xB7 Deliv ${f.toFixed(1)}%${C!=null?` (${D(C,"\u03C3",1)})`:""}`:"",g=a?` Streak: ${a.accumulationStreak||0}D accum / ${a.distributionStreak||0}D dist.`:"";m.push({n:3,title:"Liquidity & Delivery Sanity",status:r,badge:d,value:`\u20B9${et(v,1)} Cr / day${b}`,note:`${v<2?"High slippage risk for \u20B910L+ portfolio positions.":v<10?"Manage position size carefully.":"Adequate daily liquidity for standard swing sizes."}${g} (High delivery \u2260 automatic bullishness.)`})}else m.push({n:3,title:"Liquidity & Delivery Sanity",status:"na",badge:"N/A",value:"Turnover data unavailable",note:"Not penalized \u2014 check live bid/ask depth before sizing."});if(k?.available){let r=k.metrics||{},d=k.nicheSignals||{},b=k.bankMetrics||{},g=[];k.bank?(i(b.gnpa)&&b.gnpa>4&&g.push(`High GNPA ${b.gnpa.toFixed(1)}%`),i(b.nnpa)&&b.nnpa>1.5&&g.push(`Elevated NNPA ${b.nnpa.toFixed(1)}%`),i(b.roa)&&b.roa<.7&&g.push(`Low ROA ${b.roa.toFixed(2)}%`)):(i(r.de)&&r.de>1.8&&g.push(`High D/E ${r.de.toFixed(2)}\xD7`),i(d.cfoToPat3Y)&&d.cfoToPat3Y<.5&&g.push(`Weak 3Y CFO/PAT ${d.cfoToPat3Y.toFixed(2)}\xD7`)),i(r.epsTtm)&&r.epsTtm<0&&g.push(`Loss-making (EPS \u20B9${r.epsTtm.toFixed(1)})`),i(d.pledgedPct)&&d.pledgedPct>10&&g.push(`Promoter pledge ${d.pledgedPct.toFixed(1)}%`),i(d.promoterYoyDelta)&&d.promoterYoyDelta<-3&&g.push(`Promoter YoY ${D(d.promoterYoyDelta," pp",1)}`),i(r.revenueGrowth)&&r.revenueGrowth<-10&&g.push(`Rev YoY ${D(r.revenueGrowth,"%",1)}`);let A=g.length>=2||i(r.epsTtm)&&r.epsTtm<0||i(d.pledgedPct)&&d.pledgedPct>25?"high":g.length===1?"watch":"clear",N=[k.bank?i(b.nim)?`NIM ${b.nim.toFixed(2)}%`:"Bank":i(r.roce)?`ROCE ${r.roce.toFixed(1)}%`:null,!k.bank&&i(r.de)?`D/E ${r.de.toFixed(2)}\xD7`:null,i(r.pe)?`P/E ${r.pe.toFixed(1)}`:null,i(d.pledgedPct)?`Pledge ${d.pledgedPct.toFixed(1)}%`:null].filter(Boolean).join(" \xB7 ");m.push({n:4,title:"Fundamental & Ownership Red Flags",status:A,badge:A==="high"?`${g.length} FLAG(S)`:A==="watch"?"1 WATCH":"CLEAN",value:g.length?g.slice(0,2).join(" \xB7 "):N||"No major quantitative flags",note:g.length?`${g.join(" \xB7 ")}. Open Compounder Dossier for full multi-year cash flow & disclosures.`:`Checked ${k.scope||"TTM"} financials & shareholding. Open Compounder Dossier for full niche data.`})}else m.push({n:4,title:"Fundamental & Ownership Red Flags",status:"na",badge:"N/A",value:"Financial profile unavailable",note:"Not penalized \u2014 open Companies or Compounder Dossier to retry."});if(c&&i(S.extAtr)){let r=S.extAtr,d=i(c.stopRiskPct)?c.stopRiskPct:null,b=r>3.2||d!=null&&d>11?"high":r>2.2||d!=null&&d>8?"watch":"clear",g=r>3.2?"EXTENDED":r>2.2?"STRETCHED":r<-2?"BELOW EMA20":"CONTAINED";m.push({n:5,title:"Extension & Stop-Distance Risk",status:b,badge:g,value:`${D(r,"\xD7 ATR",2)} from EMA20${d!=null?` \xB7 Stop ${d.toFixed(1)}%`:""}`,note:r>3?"Extended far above EMA20 \u2014 higher pullback/mean-reversion risk if chased.":`Close ${E(c.close)} vs EMA20 ${E(c.ema20)} \xB7 Hard Stop Ref ${E(c.hardStop)}.`})}else m.push({n:5,title:"Extension & Stop-Distance Risk",status:"na",badge:"N/A",value:"Insufficient bars for ATR/EMA20",note:"Not penalized \u2014 wait for completed history."});return m}function At(t,a,k,m){if(!t)return x("Running 5-Point Blind-Spot Risk Check\u2026");let c=t.levels,S=i(t.metrics?.dayChgPct)?t.metrics.dayChgPct>0?"positive":t.metrics.dayChgPct<0?"negative":"muted":"muted",v=kt(t,a,k),f=v.filter(h=>h.status==="high").length,C=v.filter(h=>h.status==="watch").length,r=v.filter(h=>h.status==="na").length,d="tone-good",b="good",g="NO MAJOR BLIND SPOTS",A="No critical event, liquidity, fundamental, or extension red flags detected. Proceed to sizing & runner plan.";f>0?(d="tone-bad",b="bad",g=`${f} HIGH-RISK FLAG${f>1?"S":""}`,A="Review the highlighted blind spot(s) below before acting on a screener signal \u2014 never ignore event, debt, or extension risk."):C>0&&(d="tone-warn",b="warn",g=`${C} WATCH ITEM${C>1?"S":""}`,A="No hard blocker flagged, but one or more areas deserve extra caution before sizing.");let N=!!a?.futuresRegime,L=v.map(h=>{let I=h.status==="high"?"bad":h.status==="watch"?"warn":h.status==="clear"?"good":"";return`<div class="dx-risk-card ${h.status}">
      <header><span>${h.n} \xB7 ${u(h.title)}</span><span class="pill ${I}">${u(h.badge)}</span></header>
      <strong>${u(h.value)}</strong>
      <small>${u(h.note)}</small>
    </div>`}).join(""),T=w.primary;return`
    <div class="s2p-verdict ${d}">
      <div>
        <div class="s2p-verdict-title">
          <h2>${u(t.symbol)}</h2>
          ${c?`<span class="s2p-verdict-px">${E(c.close)}</span><span class="${S}" style="font-weight:600">${D(c.dayChgPct,"%")}</span>`:""}
          <span class="pill ${b}">${u(g)}</span>
          <span class="pill">${N?"F&O":"Cash-only"}</span>
          ${a?.cap&&a.cap!=="unclassified"?`<span class="pill">${u(a.cap.toUpperCase())}${a.capRank?` #${a.capRank}`:""}</span>`:""}
        </div>
        <p>${u(A)}</p>
        <div class="s2p-meta" style="margin-top:4px">Completed close: <strong>${u(t.asOf||"Unavailable")}</strong> \xB7 ${r?`${r} N/A (not penalized) \xB7 `:""}${u(m||"Breadth 1.1 stays primary entry engine")}</div>
      </div>
      <div class="actions">
        <a class="button primary" href="#breakout-radar?view=plan&symbol=${encodeURIComponent(t.symbol)}">Plan 75/25 &amp; Chart \u2197</a>
        ${N?`<a class="button" href="#derivatives?symbol=${encodeURIComponent(t.symbol)}">Option Chain &amp; Greeks \u2197</a>`:""}
        <a class="button" href="#compounders?view=dossier&symbol=${encodeURIComponent(t.symbol)}">Compounder Dossier \u2197</a>
        <a class="button" href="#technicals?symbol=${encodeURIComponent(t.symbol)}">Full Chart \u2197</a>
      </div>
    </div>

    <div class="s2p-panel">
      <div class="s2p-panel-head">
        <h3>1 \xB7 5-Point Blind-Spot Risk Check (Complements Breadth 1.1 Demand)</h3>
        <span class="s2p-meta">Non-duplicate checks \xB7 Missing / cash-only data is never penalized</span>
      </div>
      <div class="dx-grid-5">${L}</div>
    </div>

    <div class="s2p-panel">
      <div class="s2p-panel-head">
        <h3>2 \xB7 S2P E1_TrendRS | R25 | L10 Runner Rule (Exit Reference Only)</h3>
        <span class="pill">${u(t.e1Pass===!0?"RUNNER ELIGIBLE":t.e1Pass===!1?"EXIT 100%":"N/A")}</span>
      </div>
      <p class="s2p-meta" style="margin:0 0 10px">Not an independent entry confirmation (98.7% of Breadth 1.1 entries already have RS63 &gt; 0). Use strictly to decide whether to hold a 25% runner past an ordinary exit.</p>
      <div class="s2p-gates">
        ${t.e1Checks.map(h=>`<div class="s2p-gate ${h.status==="PASS"?"pass":h.status==="FAIL"?"fail":""}">
          <header><span>${u(h.label)}</span><span class="pill ${ft[h.status]||""}">${St[h.status]||"N/A"}</span></header>
          <strong>${u(h.value)}</strong><small>${u(h.detail)}</small>
        </div>`).join("")}
      </div>
      ${c?`<div class="s2p-kpis" style="margin-top:10px">
        <div class="s2p-kpi"><small>20D Pivot</small><strong>${E(c.pivot20)}</strong><span>EMA20 ${E(c.ema20)}</span></div>
        <div class="s2p-kpi"><small>Hard Stop Ref</small><strong class="negative">${E(c.hardStop)}</strong><span>Risk ${et(c.stopRiskPct,1)}% \xB7 exit 100%</span></div>
        <div class="s2p-kpi"><small>10D Low Trail (L10)</small><strong class="positive">${E(c.l10Trail)}</strong><span>Today break &lt; ${E(c.l10Prev)}</span></div>
        <div class="s2p-kpi"><small>3\xD7ATR14 Trail (Alt)</small><strong>${E(c.atr3Trail)}</strong><span>ATR14 ${E(c.atr14)}</span></div>
      </div>`:""}
    </div>

    <div class="s2p-caveat">
      <strong>S2P Exit Reference Stats</strong> (${u(w.window)}, \u20B910L start, 40 bp RT):
      <strong>${T.cagr}% CAGR</strong> \xB7 Max DD <strong>${T.maxDd}%</strong> (${T.ddDays}d) \xB7 Calmar <strong>${T.calmar}</strong> \xB7 PF <strong>${T.pf}</strong> \xB7 Sharpe <strong>${T.sharpe}</strong>.
      Live screener stays on <strong>Breadth 1.1 Demand</strong>. Zero fake win-probability score shown.
    </div>`}function Et(){let t=[w.primary,w.atr3,w.demandBase,w.l3p90],a=w.nifty500Tri,k=t.map(f=>`<tr>
    <td><strong>${u(f.name)}</strong></td>
    <td class="num ${f.cagr>=34?"positive":""}"><strong>${f.cagr.toFixed(2)}%</strong></td>
    <td class="num">${f.win.toFixed(2)}% (${f.wins}/${f.closed})</td>
    <td class="num">${f.maxDd.toFixed(2)}%</td>
    <td class="num">${f.ddDays} d</td>
    <td class="num">${f.calmar.toFixed(2)}</td>
    <td class="num">${f.pf.toFixed(2)}</td>
    <td class="num">${f.sharpe.toFixed(2)}</td>
    <td class="num">\u20B9${(f.endNav/1e5).toFixed(2)}L</td>
  </tr>`).join("")+`<tr>
    <td>${u(a.name)}</td>
    <td class="num">${a.cagr.toFixed(2)}%</td><td class="num">\u2014</td>
    <td class="num negative">${a.maxDd.toFixed(2)}%</td><td class="num">${a.ddDays} d</td>
    <td class="num">0.63</td><td class="num">\u2014</td><td class="num">${a.sharpe.toFixed(2)}</td>
    <td class="num">\u20B9${(a.endNav/1e5).toFixed(2)}L</td>
  </tr>`,m=w.primary,c=w.demandBase,S=w.atr3,v=w.l3p90;return`
    <div class="s2p-panel">
      <div class="s2p-panel-head"><h2>Verified Strategy Scorecard (Standard, 40 bp, lag=0)</h2><span class="s2p-meta">${u(w.window)} \xB7 \u20B910,00,000 start</span></div>
      <div class="s2p-scroll-shell">
        ${O("Swipe / drag sideways")}
        <div class="table-wrap keep-key s2p-table-wrap"><table>
          <thead><tr><th>Strategy</th><th class="num">CAGR</th><th class="num">Win (W/Closed)</th><th class="num">Max DD</th><th class="num">Recovery</th><th class="num">Calmar</th><th class="num">PF</th><th class="num">Sharpe</th><th class="num">End NAV</th></tr></thead>
          <tbody>${k}</tbody>
        </table></div>
      </div>
    </div>

    <div class="s2p-panel">
      <div class="s2p-panel-head"><h3>270-Scenario Stress &amp; Friction Comparison (3 Engines \xD7 3 Costs \xD7 30 Lags)</h3></div>
      <div class="s2p-scroll-shell">
        ${O("Swipe / drag sideways")}
        <div class="table-wrap keep-key s2p-table-wrap"><table>
          <thead><tr><th>Strategy</th><th class="num">Med CAGR (40 bp)</th><th class="num">Worst DD (40 bp)</th><th class="num">Med CAGR (80 bp)</th><th class="num">Med CAGR (120 bp)</th><th class="num">Worst DD (120 bp)</th><th class="num">Extreme Slip CAGR / Win</th></tr></thead>
          <tbody>
            <tr><td><strong>${u(m.name)}</strong></td><td class="num positive">${m.medCagr40}%</td><td class="num">${m.worstDd40}%</td><td class="num">${m.medCagr80}%</td><td class="num">${m.medCagr120}%</td><td class="num">${m.worstDd120}%</td><td class="num">${m.extremeSlipCagr}% / ${m.extremeSlipWin}%</td></tr>
            <tr><td><strong>${u(S.name)}</strong></td><td class="num">${S.medCagr40}%</td><td class="num">${S.worstDd40}%</td><td class="num">${S.medCagr80}%</td><td class="num">${S.medCagr120}%</td><td class="num">${S.worstDd120}%</td><td class="num">\u2014</td></tr>
            <tr><td>${u(c.name)}</td><td class="num">${c.medCagr40}%</td><td class="num">${c.worstDd40}%</td><td class="num">${c.medCagr80}%</td><td class="num">${c.medCagr120}%</td><td class="num">${c.worstDd120}%</td><td class="num">${c.extremeSlipCagr}% / ${c.extremeSlipWin}%</td></tr>
            <tr><td>${u(v.name)}</td><td class="num">${v.medCagr40}%</td><td class="num">${v.worstDd40}%</td><td class="num">\u2014</td><td class="num">\u2014</td><td class="num">\u2014</td><td class="num negative">${v.extremeSlipCagr}% / ${v.extremeSlipWin}%</td></tr>
          </tbody>
        </table></div>
      </div>
    </div>

    <div class="s2p-panel">
      <div class="s2p-panel-head"><h3>What Was Removed &amp; Honest Limits</h3></div>
      <div class="s2p-caveat"><ul>${w.caveats.map(f=>`<li>${u(f)}</li>`).join("")}</ul></div>
    </div>`}function Dt(t){let a=new URLSearchParams(location.hash.split("?")[1]||""),k=(a.get("symbol")||dt()||"RELIANCE").toUpperCase(),m=a.get("view"),c=m==="all"||m==="screener"?"all":m==="compare"||m==="leading"?"compare":m==="stats"||m==="studies"?"stats":"check",S=k,v=null,f="",C=null,r=new Map,d=1,b={key:"turnoverCr",dir:-1},g=[],A={key:"rank",dir:1},N=0,L=50;t.root.innerHTML=rt("Conviction Engine","5-Point Blind-Spot Risk Check complementing Breadth 1.1 Demand \u2014 plus ~2,350+ NSE directory, basket ranking, and S2P runner proof.",`<div class="actions"><a class="button" href="#derivatives?symbol=${encodeURIComponent(S)}" data-conv-deriv-link>Derivatives \u2197</a><a class="button" href="#compounders?view=dossier&symbol=${encodeURIComponent(S)}" data-conv-comp-link>Compounder Dossier \u2197</a><a class="button" href="#breakout-radar?view=plan&symbol=${encodeURIComponent(S)}" data-conv-plan-link>Plan &amp; Chart \u2197</a></div>`,"Blind-Spot Risk Check")+`
  <section class="s2p-shell">
    <div class="s2p-bar">
      <div class="s2p-tabs" role="tablist" aria-label="Conviction Engine views">
        <button type="button" role="tab" data-s2p-tab="check" aria-selected="${c==="check"}">Check Stock</button>
        <button type="button" role="tab" data-s2p-tab="all" aria-selected="${c==="all"}">All NSE (~2,350)</button>
        <button type="button" role="tab" data-s2p-tab="compare" aria-selected="${c==="compare"}">Compare List</button>
        <button type="button" role="tab" data-s2p-tab="stats" aria-selected="${c==="stats"}">Stats &amp; Proof</button>
      </div>
      <form class="s2p-search" data-s2p-search>
        <input type="search" name="symbol" value="${u(S)}" placeholder="NSE symbol (e.g. RELIANCE)\u2026" aria-label="Inspect NSE symbol" maxlength="30" required>
        <button type="submit" class="primary">Check</button>
      </form>
    </div>

    <div data-s2p-view="check" ${c==="check"?"":"hidden"}></div>

    <div data-s2p-view="all" ${c==="all"?"":"hidden"}>
      <div class="s2p-panel">
        <div class="s2p-panel-head">
          <h2>All NSE Official Equities Snapshot</h2>
          <span class="s2p-meta" data-mkt-meta>Loading full NSE directory\u2026</span>
        </div>
        <div class="s2p-form-grid">
          <label>Search Symbol / Sector<input type="search" data-mf="q" placeholder="e.g. TATA, Auto, HAL\u2026"></label>
          <label>Market Cap
            <select data-mf="cap">
              <option value="all">All NSE Equities</option>
              <option value="large">Large Cap (1\u2013100)</option>
              <option value="mid">Mid Cap (101\u2013250)</option>
              <option value="small">Small Cap (251+)</option>
            </select>
          </label>
          <label>Min Turnover
            <select data-mf="turn">
              <option value="0">All</option>
              <option value="2">\u20B92 Cr+</option>
              <option value="10" selected>\u20B910 Cr+</option>
              <option value="50">\u20B950 Cr+</option>
              <option value="200">\u20B9200 Cr+</option>
            </select>
          </label>
          <label>52W High Proximity
            <select data-mf="hi52">
              <option value="all">Any</option>
              <option value="-10">Within 10%</option>
              <option value="-20">Within 20%</option>
            </select>
          </label>
          <label>Scope
            <select data-mf="scope">
              <option value="all">Cash + F&amp;O</option>
              <option value="fo">F&amp;O Stocks Only</option>
              <option value="accum">Accum Streak \u22652D</option>
              <option value="event">Upcoming Event</option>
            </select>
          </label>
        </div>
        <div class="actions" style="margin-top:10px;justify-content:space-between;flex-wrap:wrap">
          <div class="actions">
            <button type="button" class="primary" data-mkt-run-s2p>Run S2P on Top 30 Filtered</button>
            <button type="button" data-mkt-refresh>Refresh Snapshot</button>
            <button type="button" data-mkt-csv>Export CSV</button>
          </div>
          <span class="s2p-meta" data-mkt-count></span>
        </div>
      </div>
      <div data-mkt-out></div>
    </div>

    <div data-s2p-view="compare" ${c==="compare"?"":"hidden"}>
      <div class="s2p-panel">
        <div class="s2p-panel-head">
          <h2>Compare Stock List (S2P E1_TrendRS Ranking)</h2>
          <div class="s2p-chips">
            <button type="button" data-preset="watchlist">My Watchlist</button>
            <button type="button" data-preset="core">Nifty Core (14)</button>
            <button type="button" data-preset="momentum">Momentum (12)</button>
          </div>
        </div>
        <div class="s2p-paste">
          <textarea data-compare-input placeholder="Paste up to 40 NSE symbols (comma, space, or newline separated)\u2026">${u(tt.core.slice(0,10).join(", "))}</textarea>
        </div>
        <div class="actions" style="margin-top:8px;justify-content:space-between;flex-wrap:wrap">
          <div class="actions">
            <button type="button" class="primary" data-compare-run>Compare Stocks</button>
            <button type="button" data-compare-csv disabled>Export CSV</button>
          </div>
          <span class="s2p-meta" data-compare-status>Cross-sectional Demand* percentile ranks inside the loaded list.</span>
        </div>
      </div>
      <div data-compare-out></div>
    </div>

    <div data-s2p-view="stats" ${c==="stats"?"":"hidden"}>${Et()}</div>
  </section>`;let T=t.root.querySelector('[data-s2p-view="check"]'),h=t.root.querySelector("[data-mkt-out]"),I=t.root.querySelector("[data-mkt-meta]"),mt=t.root.querySelector("[data-mkt-count]"),F=t.root.querySelector("[data-compare-out]"),at=t.root.querySelector("[data-compare-status]"),st=t.root.querySelector("[data-compare-input]"),j=t.root.querySelector("[data-compare-csv]"),_=t.root.querySelector("[data-s2p-search]");function ht(e){let s=t.root.querySelector("[data-conv-plan-link]"),p=t.root.querySelector("[data-conv-deriv-link]"),y=t.root.querySelector("[data-conv-comp-link]");s&&(s.href=`#breakout-radar?view=plan&symbol=${encodeURIComponent(e)}`),p&&(p.href=`#derivatives?symbol=${encodeURIComponent(e)}`),y&&(y.href=`#compounders?view=dossier&symbol=${encodeURIComponent(e)}`)}function Y(e){c=e,t.root.querySelectorAll("[data-s2p-tab]").forEach(s=>s.setAttribute("aria-selected",String(s.dataset.s2pTab===e))),t.root.querySelectorAll("[data-s2p-view]").forEach(s=>{s.hidden=s.dataset.s2pView!==e}),e==="all"&&!C&&z(),e==="stats"&&M(t.root.querySelector('[data-s2p-view="stats"]'))}async function nt(){if(Array.isArray(v)&&v.length>=70)return v;try{let e=await R("history?symbol=NIFTY500&range=1y");if(Array.isArray(e?.bars)&&e.bars.length>=70)return v=e.bars,v}catch{}try{let e=await R("history?symbol=NIFTY&range=1y");if(Array.isArray(e?.bars)&&e.bars.length>=70)return v=e.bars,v}catch{}return[]}async function vt(){if(C?.rows?.length)return C;try{C=await Q(!1),r=new Map((C?.rows||[]).map(e=>[e.symbol,e]))}catch{}return C}async function gt(){try{let e=await R("market-breadth?view=statistics");if(e?.regimeLabel){let s=i(e.advRatio5dPct)?` \xB7 5D up ${e.advRatio5dPct.toFixed(1)}%`:"",p=i(e.advRatio10dPct)?` \xB7 10D up ${e.advRatio10dPct.toFixed(1)}%`:"";f=`Market regime: ${e.regimeLabel}${s}${p}`}}catch{}}async function U(e){let s=ut(e,1)[0];if(!s)return;S=s,_.elements.symbol.value=s,ht(s),Y("check");let p=++N;T.innerHTML=x(`Running 5-Point Blind-Spot Risk Check for ${s}\u2026`);let[y,n,,,l]=await Promise.all([R("history?"+new URLSearchParams({symbol:s,range:"1y"})).catch($=>({error:$?.message||"Failed to load history"})),nt(),vt(),gt(),R("company-profile?"+new URLSearchParams({symbol:s})).catch(()=>null)]);if(!t.valid()||p!==N)return;if(y?.error||!Array.isArray(y?.bars)){T.innerHTML=K(y?.error||`No daily history available for ${s}.`);return}let o=G({symbol:s,dailyBars:y.bars,benchBars:n});T.innerHTML=At(o,r.get(s)||null,l,f)}function V(){let e=C?.rows||[],s=(t.root.querySelector('[data-mf="q"]')?.value||"").trim().toUpperCase(),p=t.root.querySelector('[data-mf="cap"]')?.value||"all",y=Number(t.root.querySelector('[data-mf="turn"]')?.value||0),n=t.root.querySelector('[data-mf="hi52"]')?.value||"all",l=t.root.querySelector('[data-mf="scope"]')?.value||"all",o=e.filter(P=>!(s&&!(P.symbol.includes(s)||String(P.sector||"").toUpperCase().includes(s))||p!=="all"&&P.cap!==p||(P.turnoverCr||0)<y||n!=="all"&&(!i(P.from52wHighPct)||P.from52wHighPct<Number(n))||l==="fo"&&!P.futuresRegime||l==="accum"&&(P.accumulationStreak||0)<2||l==="event"&&!P.upcomingEvent)),{key:$,dir:H}=b;return o.sort((P,yt)=>{let B=P[$],W=yt[$];if(typeof B=="string"||typeof W=="string")return String(B||"").localeCompare(String(W||""))*H;let bt=i(B)?B:-1e12,$t=i(W)?W:-1e12;return(bt-$t)*H}),o}function q(){let e=V(),s=C?.rows?.length||0,p=Math.max(1,Math.ceil(e.length/L));d=Math.max(1,Math.min(p,d));let y=e.slice((d-1)*L,d*L);if(mt.textContent=`${e.length.toLocaleString("en-IN")} shown of ${s.toLocaleString("en-IN")} NSE stocks \xB7 Page ${d}/${p}`,!y.length){h.innerHTML=X("No NSE stocks match the current filters.");return}let n=(o,$,H=!1)=>`<th data-msort="${$}" class="${H?"num":""}">${o}<span class="s2p-sort-ind">${b.key===$?b.dir>0?"\u25B2":"\u25BC":""}</span></th>`,l=y.map(o=>{let $=i(o.change)?o.change>0?"positive":o.change<0?"negative":"":"";return`<tr data-pick="${u(o.symbol)}">
        <td><strong>${u(o.symbol)}</strong></td>
        <td>${u(o.sector||"\u2014")}</td>
        <td class="num">${i(o.capRank)?"#"+o.capRank:"\u2014"}</td>
        <td class="num">${E(o.close)}</td>
        <td class="num ${$}">${D(o.change,"%")}</td>
        <td class="num">\u20B9${et(o.turnoverCr,1)}</td>
        <td class="num">${i(o.from52wHighPct)?D(o.from52wHighPct,"%",1):"\u2014"}</td>
        <td class="num">${i(o.relativeTurnover)?o.relativeTurnover.toFixed(2)+"\xD7":"\u2014"}</td>
        <td class="num">${i(o.deliveryPct)?o.deliveryPct.toFixed(1)+"%":"\u2014"}</td>
        <td>${u(o.futuresRegime||"\u2014")}</td>
        <td>${o.upcomingEvent?`<span class="pill warn">${u(o.upcomingEvent.daysUntil+"d")}</span>`:"\u2014"}</td>
        <td><button type="button" data-check-sym="${u(o.symbol)}">Check</button></td>
      </tr>`}).join("");h.innerHTML=`<div class="s2p-panel">
      <div class="s2p-scroll-shell">
        ${O("Swipe / drag sideways \xB7 Click column to sort")}
        <div class="table-wrap keep-key s2p-table-wrap"><table>
          <thead><tr>
            ${n("Stock","symbol")}
            ${n("Sector","sector")}
            ${n("Rank","capRank",!0)}
            ${n("Close","close",!0)}
            ${n("1D %","change",!0)}
            ${n("Turnover Cr","turnoverCr",!0)}
            ${n("vs 52W Hi","from52wHighPct",!0)}
            ${n("Rel Turn","relativeTurnover",!0)}
            ${n("Deliv %","deliveryPct",!0)}
            ${n("Futures OI","futuresRegime")}
            <th>Event</th>
            <th>Open</th>
          </tr></thead>
          <tbody>${l}</tbody>
        </table></div>
      </div>
      <div class="s2p-pager">
        <span>Showing ${(d-1)*L+1}\u2013${Math.min(d*L,e.length)} of ${e.length.toLocaleString("en-IN")}</span>
        <div class="actions">
          <button type="button" data-mp="-1" ${d<=1?"disabled":""}>\u2039 Prev</button>
          <button type="button" data-mp="1" ${d>=p?"disabled":""}>Next \u203A</button>
        </div>
      </div>
    </div>`,M(h),h.querySelectorAll("[data-msort]").forEach(o=>{o.onclick=()=>{let $=o.dataset.msort;b=b.key===$?{key:$,dir:-b.dir}:{key:$,dir:$==="symbol"||$==="sector"||$==="capRank"?1:-1},q()}}),h.querySelectorAll("[data-mp]").forEach(o=>{o.onclick=()=>{d+=Number(o.dataset.mp),q()}}),h.querySelectorAll("[data-pick]").forEach(o=>{o.onclick=()=>{U(o.dataset.pick)}})}async function z(e=!1){I.textContent="Fetching full NSE closing scan (~2,350+ equities)\u2026",h.innerHTML=x("Loading full NSE equity snapshot\u2026");try{C=await Q(e),r=new Map((C?.rows||[]).map(s=>[s.symbol,s])),I.textContent=`${(C?.rows?.length||0).toLocaleString("en-IN")} NSE stocks \xB7 Close ${C?.date||"\u2014"} \xB7 ${C?.futuresCount||0} F&O \xB7 ${C?.week52Count||0} 52W ranges`,q()}catch(s){I.textContent="Unavailable",h.innerHTML=K(s?.message||"Unable to load NSE market snapshot.")}}function ot(){if(!g.length)return;let e={S2P_READY:0,EXTENDED:1,DEVELOPING:2,PARTIAL_DATA:3,NO_RETAIN:4,EXIT_RUNNER:5,INSUFFICIENT_DATA:6},s=[...g].sort((n,l)=>{let{key:o,dir:$}=A;return o==="symbol"?n.symbol.localeCompare(l.symbol)*$:o==="rs63"?((i(n.metrics?.rs63)?n.metrics.rs63:-999)-(i(l.metrics?.rs63)?l.metrics.rs63:-999))*$:o==="rvol20"?((n.metrics?.rvol20??-1)-(l.metrics?.rvol20??-1))*$:o==="demand"?((n.metrics?.demandListPct??-1)-(l.metrics?.demandListPct??-1))*$:o==="ext"?(Math.abs(n.metrics?.extAtr??99)-Math.abs(l.metrics?.extAtr??99))*$:((e[n.status]??9)-(e[l.status]??9))*$||(l.metrics?.rs63??-999)-(n.metrics?.rs63??-999)}),p=(n,l,o=!1)=>`<th data-csort="${l}" class="${o?"num":""}">${n}<span class="s2p-sort-ind">${A.key===l?A.dir>0?"\u25B2":"\u25BC":""}</span></th>`,y=s.map(n=>{let l=n.metrics||{},o=n.levels||{},$=n.e1Pass===!0?'<span class="pill good">PASS</span>':n.e1Pass===!1?'<span class="pill bad">FAIL</span>':'<span class="pill">N/A</span>';return`<tr data-pick="${u(n.symbol)}">
        <td><strong>${u(n.symbol)}</strong></td>
        <td><span class="pill ${u(n.statusTone||"")}">${u(n.statusLabel)}</span></td>
        <td>${u(n.setupLabel)}</td>
        <td>${$}</td>
        <td class="num">${E(o.close)}</td>
        <td class="num ${i(l.rs63)?l.rs63>0?"positive":"negative":""}">${D(l.rs63," pp",1)}</td>
        <td class="num">${i(l.rvol20)?l.rvol20.toFixed(2)+"\xD7":"\u2014"}</td>
        <td class="num">${i(l.cmf20)?l.cmf20.toFixed(2):"\u2014"}</td>
        <td class="num">${i(l.demandListPct)?l.demandListPct.toFixed(0):"\u2014"}</td>
        <td class="num">${i(l.extAtr)?l.extAtr.toFixed(1)+"\xD7":"\u2014"}</td>
        <td class="num positive">${E(o.l10Trail)}</td>
        <td class="num negative">${E(o.hardStop)}</td>
        <td><a class="button" href="#breakout-radar?view=plan&symbol=${encodeURIComponent(n.symbol)}" data-stop-row>Plan</a></td>
      </tr>`}).join("");F.innerHTML=`<div class="s2p-panel">
      <div class="s2p-panel-head"><h3>S2P Ranking (${s.length} stocks)</h3><span class="s2p-meta">Click any row to open 5-Point Risk Check</span></div>
      <div class="s2p-scroll-shell">
        ${O("Swipe / drag sideways \xB7 Click header to sort")}
        <div class="table-wrap keep-key s2p-table-wrap"><table>
          <thead><tr>
            ${p("Stock","symbol")}
            ${p("Status","rank")}
            <th>Setup</th><th>E1</th>
            <th class="num">Close</th>
            ${p("RS63","rs63",!0)}
            ${p("RVOL20","rvol20",!0)}
            <th class="num">CMF20</th>
            ${p("Demand*","demand",!0)}
            ${p("Ext/ATR","ext",!0)}
            <th class="num">10D Trail</th>
            <th class="num">Hard Stop</th>
            <th>Action</th>
          </tr></thead>
          <tbody>${y}</tbody>
        </table></div>
      </div>
    </div>`,M(F),F.querySelectorAll("[data-csort]").forEach(n=>{n.onclick=()=>{let l=n.dataset.csort;A=A.key===l?{key:l,dir:-A.dir}:{key:l,dir:l==="rank"||l==="symbol"||l==="ext"?1:-1},ot()}}),F.querySelectorAll("[data-pick]").forEach(n=>{n.onclick=l=>{l.target.closest("[data-stop-row]")||U(n.dataset.pick)}})}async function Z(e=null){let s=e||ut(st.value,40);if(!s.length){F.innerHTML=X("Paste at least one valid NSE symbol.");return}st.value=s.join(", ");let p=++N;j.disabled=!0,at.textContent=`Scanning ${s.length} stocks (max 5 concurrent)\u2026`,F.innerHTML=x(`Evaluating ${s.length} stocks\u2026`);let y=await nt();if(!t.valid()||p!==N)return;let n=await Ct(s,5,async l=>{try{let o=await R("history?"+new URLSearchParams({symbol:l,range:"1y"}));return G({symbol:l,dailyBars:o?.bars||[],benchBars:y})}catch{return G({symbol:l,dailyBars:[],benchBars:y})}});!t.valid()||p!==N||(pt(n),g=n,j.disabled=!n.length,at.textContent=`${n.length} checked \xB7 ${n.filter(l=>l.e1Pass===!0).length} pass E1_TrendRS`,ot())}t.root.querySelectorAll("[data-s2p-tab]").forEach(e=>{e.onclick=()=>Y(e.dataset.s2pTab)}),_.onsubmit=e=>{e.preventDefault(),U(_.elements.symbol.value)},t.root.querySelectorAll("[data-mf]").forEach(e=>{let s=e.tagName==="INPUT"?"input":"change";e.addEventListener(s,()=>{d=1,C&&q()})}),t.root.querySelector("[data-mkt-refresh]").onclick=()=>{z(!0)},t.root.querySelector("[data-mkt-run-s2p]").onclick=()=>{let e=V().slice(0,30).map(s=>s.symbol);if(!e.length){lt("No filtered stocks to scan.");return}Y("compare"),Z(e)},t.root.querySelector("[data-mkt-csv]").onclick=()=>{let e=V(),s=["Symbol","Sector","Cap","CapRank","Close","ChangePct","TurnoverCr","From52wHighPct","RelTurnover","DeliveryPct","FuturesRegime"],p=e.map(y=>[y.symbol,y.sector||"",y.cap||"",y.capRank??"",y.close??"",y.change??"",y.turnoverCr??"",y.from52wHighPct??"",y.relativeTurnover??"",y.deliveryPct??"",y.futuresRegime||""].map(n=>`"${String(n).replace(/"/g,'""')}"`).join(","));J("samatva-nse-all.csv",[s.join(","),...p].join(`\r
`),"text/csv;charset=utf-8")},t.root.querySelectorAll("[data-preset]").forEach(e=>{e.onclick=()=>{let s=e.dataset.preset==="watchlist"?ct?.watchlist||tt.core:tt[e.dataset.preset];Z(s.slice(0,40))}}),t.root.querySelector("[data-compare-run]").onclick=()=>{Z()},j.onclick=()=>{let e=["Symbol","AsOf","Status","Setup","E1_Pass","Close","RS63_pp","RVOL20","CMF20","Demand_ListPct","Ext_ATR","HardStop","L10_Trail","ATR3_Trail"],s=g.map(p=>[p.symbol,p.asOf||"",p.statusLabel,p.setupLabel,p.e1Pass===null?"NA":p.e1Pass?"PASS":"FAIL",p.levels?.close??"",p.metrics?.rs63??"",p.metrics?.rvol20??"",p.metrics?.cmf20??"",p.metrics?.demandListPct??"",p.metrics?.extAtr??"",p.levels?.hardStop??"",p.levels?.l10Trail??"",p.levels?.atr3Trail??""].map(y=>`"${String(y).replace(/"/g,'""')}"`).join(","));J("samatva-s2p-compare.csv",[e.join(","),...s].join(`\r
`),"text/csv;charset=utf-8")},c==="check"?U(S):c==="all"?z():c==="stats"&&M(t.root.querySelector('[data-s2p-view="stats"]'))}export{kt as buildBlindSpotChecks,Dt as convictionDesk};
