import{k as Mt}from"./chunk-Z3WM67QD.js";import{a as Et}from"./chunk-KHMKBCON.js";import{c as ct,d as ot}from"./chunk-X3A74FKZ.js";import{c as Ct,n as ft}from"./chunk-SNNICGFB.js";import{a as Ot,s as mt,t as dt,u as St,w as Pt,y as kt}from"./chunk-CQRBFROP.js";import"./chunk-DCANE7XH.js";var r=Ot,l=a=>typeof a=="number"&&Number.isFinite(a),Q=a=>l(a)?Math.round(a).toLocaleString("en-IN"):"\u2014",pt=(a,g=2)=>l(a)?a.toLocaleString("en-IN",{minimumFractionDigits:g,maximumFractionDigits:g}):"\u2014",h=(a,g=0,u="")=>l(a)?`${a>0?"+":""}${g===0?Math.round(a).toLocaleString("en-IN"):a.toFixed(g)}${u}`:"\u2014",K=a=>{if(!l(a))return"\u2014";let g=Math.abs(a);return g>=1e5?`${a<0?"\u2212":""}${(g/1e5).toFixed(2)}L`:g>=1e3?`${a<0?"\u2212":""}${(g/1e3).toFixed(1)}K`:Math.round(a).toLocaleString("en-IN")},T=a=>!l(a)||Math.abs(a)<1e-6?"":a>0?'<span class="t-arr up">\u25B2</span>':'<span class="t-arr down">\u25BC</span>',Rt=["NIFTY","BANKNIFTY","FINNIFTY","MIDCPNIFTY"];function At(a,g){if(!a||!l(a.changeOI)||!l(a.price)||!l(a.prevPrice))return"";let u=a.price-a.prevPrice,y=a.changeOI;return Math.abs(y)<1||Math.abs(u)<.05?"":u>0&&y>0?g==="call"?'<span class="oc-act-tag bull" title="Inferred Call Long Build (LTP\u2191 OI\u2191)">LB</span>':'<span class="oc-act-tag bear" title="Inferred Put Long Build (LTP\u2191 OI\u2191)">LB</span>':u<0&&y>0?g==="call"?'<span class="oc-act-tag bear" title="Inferred Call Writing / Short Build (LTP\u2193 OI\u2191)">CW</span>':'<span class="oc-act-tag bull" title="Inferred Put Writing / Short Build (LTP\u2193 OI\u2191)">PW</span>':u>0&&y<0?'<span class="oc-act-tag bull" title="Inferred Short Covering (LTP\u2191 OI\u2193)">SC</span>':'<span class="oc-act-tag bear" title="Inferred Long Unwinding (LTP\u2193 OI\u2193)">LU</span>'}function Bt(a){let g=a.summary||{},u=a.spot,y=a.ceWalls?.[0]||null,A=(a.peWalls?.[0]||null)?.strike??null,n=y?.strike??null,v=50,m="Major walls not yet separated.";l(A)&&l(n)&&n>A&&(v=Math.max(0,Math.min(100,(u-A)/(n-A)*100)),m=v>=80?"Spot pressed near resistance ceiling \u2014 breakout or rejection test.":v<=20?"Spot near put-wall floor \u2014 support defense or breakdown test.":"Spot trading mid-range between option walls.");let $=g.totalCallChgOI||0,L=g.totalPutChgOI||0,j=$>0?L/$:null,J=L>$*1.25?"Put writers leading":$>L*1.25?"Call writers leading":L<0&&$<0?"Both sides unwinding":"Balanced writing",D=`CE \u0394OI ${K($)} vs PE \u0394OI ${K(L)}${j?` (PCR \u0394 ${j.toFixed(2)})`:""} \u2014 ${L>$*1.25?"support being defended below spot.":$>L*1.25?"upside supply capping rallies.":"no decisive intraday OI tilt."}`,q=l(g.atmIV)?g.atmIV/Math.sqrt(252):null,O=g.skew25d,G=l(O)?O>=4?"Elevated downside fear":O>=1.5?"Normal put hedge bid":O<=-1?"Call-skew / chase bid":"Flat symmetric skew":"Skew unavailable",Z=l(O)?`25\u0394 Put\u2212Call IV spread: ${h(O,1," pp")}. ${O>=4?"Institutions paying up for crash protection.":O<=-1?"Unusual upside call demand / FOMO.":"Option surface priced normally."}`:"Need liquid 25\u0394 wings to measure skew.",k=g.netGexCr,tt=l(k)?k>0?"Positive GEX (Stabilizing)":"Negative GEX (Amplifying)":"GEX unavailable",Y=l(k)?`Est. Net GEX \u20B9${h(k,0)} Cr \xB7 Flip ~${Q(g.gammaFlip)}. ${k>0?"Dealer hedging tends to dampen swings / pin near walls.":"Moves can accelerate sharply if levels break."}`:"Dealer gamma estimate unavailable.",b=a.futures,U=b&&l(b.basisPct)&&l(a.dte)&&a.dte>0?b.basisPct*365/a.dte:null,w=b?.regime||"No active futures row",H=b?`Basis ${h(b.basisPct,2,"%")}${l(U)?` (~${h(U,1,"%")} ann. carry)`:""} \xB7 OI \u0394 ${h(b.oiChgPct,1,"%")}${a.ban?.listed?" \xB7 IN F&O BAN":""}.`:"Cash-level index / futures snapshot unavailable.";return{support:A,resist:n,posPct:v,rangeMsg:m,writerHead:J,writerMsg:D,dailyMovePct:q,skewHead:G,skewMsg:Z,gammaHead:tt,gammaMsg:Y,futHead:w,futMsg:H}}function qt(a,g){if(!a||!g?.rows?.length)return;let u=a.getBoundingClientRect(),y=Math.max(280,Math.round(u.width||460)),R=210,A=Math.min(window.devicePixelRatio||1,2);a.width=y*A,a.height=R*A,a.style.height=R+"px";let n=a.getContext("2d");n.scale(A,A);let v=getComputedStyle(document.documentElement),m=v.getPropertyValue("--ab-bull").trim()||"#16a34a",$=v.getPropertyValue("--ab-bear").trim()||"#dc2626",L=v.getPropertyValue("--ab-accent").trim()||"#f59e0b",j=v.getPropertyValue("--ab-ink-muted").trim()||"#8b98a5",J=v.getPropertyValue("--ab-hairline").trim()||"rgba(148,163,184,0.22)",D=g.spot,q=[...g.rows].sort((S,C)=>Math.abs(S.strike-D)-Math.abs(C.strike-D)).slice(0,23).sort((S,C)=>S.strike-C.strike),O=Math.max(1,...q.map(S=>Math.max(S.call?.oi||0,S.put?.oi||0))),G=42,Z=10,k=18,tt=30,Y=y-G-Z,b=R-k-tt;n.clearRect(0,0,y,R),n.strokeStyle=J,n.font="10px system-ui, sans-serif",n.fillStyle=j,n.textAlign="right";for(let S=0;S<=3;S++){let C=k+b-S/3*b;n.beginPath(),n.moveTo(G,C),n.lineTo(y-Z,C),n.stroke(),n.fillText(K(O*S/3),G-4,C+3)}let U=Y/Math.max(1,q.length),w=Math.max(2,Math.min(11,U*.38)),H=null;q.forEach((S,C)=>{let _=G+C*U+U/2;n.globalAlpha=.85,n.fillStyle=$,n.fillRect(_-w-.5,k+b-(S.call?.oi||0)/O*b,w,(S.call?.oi||0)/O*b),n.fillStyle=m,n.fillRect(_+.5,k+b-(S.put?.oi||0)/O*b,w,(S.put?.oi||0)/O*b),n.globalAlpha=1,H==null&&S.strike>=D&&(H=_);let et=Math.max(1,Math.ceil(q.length/6));(C%et===0||C===q.length-1)&&(n.fillStyle=j,n.textAlign="center",n.fillText(String(S.strike),_,R-10))}),H!=null&&(n.save(),n.strokeStyle=L,n.setLineDash([4,3]),n.lineWidth=1.4,n.beginPath(),n.moveTo(H,k),n.lineTo(H,k+b),n.stroke(),n.restore(),n.fillStyle=L,n.textAlign="center",n.fillText(`Spot ${Math.round(D)}`,Math.max(G+30,Math.min(y-Z-30,H)),k-5))}function Gt(a,g){if(!a||!g?.rows?.length)return;let u=a.getBoundingClientRect(),y=Math.max(280,Math.round(u.width||460)),R=210,A=Math.min(window.devicePixelRatio||1,2);a.width=y*A,a.height=R*A,a.style.height=R+"px";let n=a.getContext("2d");n.scale(A,A);let v=getComputedStyle(document.documentElement),m=v.getPropertyValue("--ab-bull").trim()||"#16a34a",$=v.getPropertyValue("--ab-bear").trim()||"#dc2626",L=v.getPropertyValue("--ab-accent").trim()||"#f59e0b",j=v.getPropertyValue("--ab-ink-muted").trim()||"#8b98a5",J=v.getPropertyValue("--ab-hairline").trim()||"rgba(148,163,184,0.22)",D=g.spot,q=[...g.rows].sort((C,_)=>Math.abs(C.strike-D)-Math.abs(_.strike-D)).slice(0,23).sort((C,_)=>C.strike-_.strike),O=Math.max(1,...q.map(C=>Math.abs(C.netGexCr||0))),G=42,Z=10,k=18,tt=30,Y=y-G-Z,b=R-k-tt,U=k+b/2;n.clearRect(0,0,y,R),n.strokeStyle=J,n.beginPath(),n.moveTo(G,U),n.lineTo(y-Z,U),n.stroke(),n.font="10px system-ui, sans-serif",n.fillStyle=j,n.textAlign="right",n.fillText("+"+Math.round(O),G-4,k+8),n.fillText("0",G-4,U+3),n.fillText("\u2212"+Math.round(O),G-4,k+b);let w=Y/Math.max(1,q.length),H=Math.max(3,Math.min(16,w*.62)),S=null;q.forEach((C,_)=>{let et=G+_*w+w/2,nt=C.netGexCr||0,it=Math.abs(nt)/O*(b/2-2);n.fillStyle=nt>=0?m:$,n.globalAlpha=.85,n.fillRect(et-H/2,nt>=0?U-it:U,H,it),n.globalAlpha=1,S==null&&C.strike>=D&&(S=et);let lt=Math.max(1,Math.ceil(q.length/6));(_%lt===0||_===q.length-1)&&(n.fillStyle=j,n.textAlign="center",n.fillText(String(C.strike),et,R-10))}),S!=null&&(n.save(),n.strokeStyle=L,n.setLineDash([4,3]),n.lineWidth=1.4,n.beginPath(),n.moveTo(S,k),n.lineTo(S,k+b),n.stroke(),n.restore(),n.fillStyle=L,n.textAlign="center",n.fillText(`Spot ${Math.round(D)}`,Math.max(G+30,Math.min(y-Z-30,S)),k-5))}function _t(a){if(!Et()){a.root.innerHTML=St("Derivatives Desk","Owner-only workspace.","","Restricted")+'<div class="s2p-panel"><p><strong>This options &amp; CE/PE buyers feature is restricted to the owner Google account.</strong> Sign in with the authorized owner account to view the strike chain, Greeks, and intraday buyer levels.</p></div>';return}let g=new URLSearchParams(location.hash.split("?")[1]||""),u=["positioning","participants","futures","guide"].includes(g.get("view"))?g.get("view"):"chain",y=(g.get("symbol")||"NIFTY").toUpperCase(),R=g.get("expiry")||"",A="all",n="full",v=null,m=null,$=null,L="all",j={key:"oiChgPct",dir:-1},J=0,D=Ct(),q=null,O=null,G=window.innerWidth,Z=()=>{Math.abs(window.innerWidth-G)>1&&(G=window.innerWidth,u==="chain"&&O&&requestAnimationFrame(O))},k=()=>{q&&(clearInterval(q),q=null)},tt=()=>{k(),D&&(q=setInterval(()=>{!a.valid()||document.hidden||u!=="chain"||!Ct()||st(y,R,{silent:!0,fresh:!0})},15e3))};window.addEventListener("resize",Z),a.cleanup?.(()=>{k(),window.removeEventListener("resize",Z)}),a.root.innerHTML=St("Derivatives Desk","Actionable derivatives intelligence \u2014 live Option Chain & Greeks, FII/DII/Pro/Client Long-Short positioning, Net GEX & F&O Futures scanner.",`<div class="actions"><button type="button" data-dx-live aria-pressed="${D}">${D?"\u25CF Live 15s: ON":"Live 15s: OFF"}</button><button type="button" data-dx-refresh>Refresh</button><a class="button" href="#money-flow">Money Flow \u2197</a></div>`,"Research Only \xB7 No Execution")+`
  <section class="s2p-shell">
    <div class="s2p-bar">
      <div class="s2p-tabs" role="tablist" aria-label="Derivatives Desk views">
        <button type="button" role="tab" data-dx-tab="chain" aria-selected="${u==="chain"}">Option Chain &amp; Greeks</button>
        <button type="button" role="tab" data-dx-tab="positioning" aria-selected="${u==="positioning"}">FII / DII Long-Short</button>
        <button type="button" role="tab" data-dx-tab="participants" aria-selected="${u==="participants"}">Participant OI (Detail)</button>
        <button type="button" role="tab" data-dx-tab="futures" aria-selected="${u==="futures"}">F&amp;O Futures Scanner</button>
        <button type="button" role="tab" data-dx-tab="guide" aria-selected="${u==="guide"}">Guide &amp; Assumptions</button>
      </div>
      <form class="s2p-search" data-dx-search>
        <input type="search" name="symbol" value="${r(y)}" placeholder="NIFTY, BANKNIFTY, RELIANCE\u2026" aria-label="F&O symbol" maxlength="28" required>
        <button type="submit" class="primary">Load Chain</button>
      </form>
    </div>

    <div data-dx-view="chain" ${u==="chain"?"":"hidden"}>
      <div class="s2p-panel">
        <div class="oc-controls" style="justify-content:space-between">
          <div class="s2p-chips">
            ${Rt.map(t=>`<button type="button" data-dx-quick="${t}">${t}</button>`).join("")}
          </div>
          <div class="oc-controls">
            <select data-oc-expiry aria-label="Expiry date"><option value="">Nearest expiry</option></select>
            <select data-oc-range aria-label="Strike range">
              <option value="all" selected>All Strikes</option>
              <option value="15">\xB115% from Spot</option>
              <option value="8">Near ATM (\xB18%)</option>
            </select>
            <select data-oc-cols aria-label="Visible columns">
              <option value="full" selected>Full Greeks + GEX</option>
              <option value="core">Core OI + IV + \u0394</option>
              <option value="quotes">Quotes + Bid/Ask + Spread</option>
            </select>
            <button type="button" data-oc-csv disabled>Export CSV</button>
          </div>
        </div>
      </div>
      <div data-dx-chain-out></div>
    </div>

    <div data-dx-view="positioning" ${u==="positioning"?"":"hidden"}>
      <div data-dx-pos-out></div>
    </div>

    <div data-dx-view="participants" ${u==="participants"?"":"hidden"}>
      <div data-dx-poi-out></div>
    </div>

    <div data-dx-view="futures" ${u==="futures"?"":"hidden"}>
      <div data-dx-fut-out></div>
    </div>

    <div data-dx-view="guide" ${u==="guide"?"":"hidden"}>
      <div class="s2p-panel">
        <div class="s2p-panel-head"><h2>How to Derive Real Edge From Derivatives (Without Trading F&amp;O)</h2></div>
        <div class="cp-mini-grid">
          <div class="cp-note-box"><h4>Start With the Equity (TMD Principle)</h4><ul><li>Options are derived from the underlying equity \u2014 never buy/reject a stock solely from an option chain.</li><li>Only <strong>~180\u2013220 NSE stocks</strong> trade in F&amp;O. Cash-only stocks are <strong>never penalized</strong>.</li></ul></div>
          <div class="cp-note-box"><h4>Strike Activity Tags (Inferred)</h4><ul><li><strong>LB:</strong> LTP \u2191 &amp; OI \u2191 (fresh long build).</li><li><strong>CW / PW:</strong> LTP \u2193 &amp; OI \u2191 (call/put writing defending strike).</li><li><strong>SC:</strong> LTP \u2191 &amp; OI \u2193 (short covering).</li><li><strong>LU:</strong> LTP \u2193 &amp; OI \u2193 (long unwinding).</li><li><em>Inferred strictly from \u0394LTP &amp; \u0394OI \u2014 NOT disclosed buyer identity.</em></li></ul></div>
          <div class="cp-note-box"><h4>Greeks &amp; Implied Move</h4><ul><li><strong>Daily 1\u03C3 move \u2248 ATM IV \xF7 \u221A252</strong> (shows what a normal day is priced at before earnings!).</li><li><strong>25\u0394 Skew:</strong> High positive = institutions paying up for downside puts.</li><li><strong>Delta / Gamma / Theta / Vega / Rho:</strong> B = Broker Live (Upstox) \xB7 BS = Black-Scholes est. (r = 6.5%).</li></ul></div>
          <div class="cp-note-box"><h4>GEX &amp; Gamma Flip Assumption</h4><ul><li>Assumes standard dealer positioning (net short puts / long calls). <strong>NOT</strong> exchange-verified inventory.</li><li>Positive GEX dampens moves; negative GEX amplifies breakouts/selloffs.</li></ul></div>
          <div class="cp-note-box"><h4>Intraday CE/PE Ladder \xB7 60d Empirical Audit</h4><ul><li>Tested on <strong>5 instruments</strong> (NIFTY, BANKNIFTY, RELIANCE, HDFCBANK, TCS), strict next-bar-open, 4 bp RT cost.</li><li><strong>Raw ladder:</strong> IS 44.4% / \u22120.204R (PF 0.60) \xB7 OOS 60.3% / +0.107R (PF 1.31).</li><li><strong>+ Wait 30m ORB breakout:</strong> IS <strong>54.8%</strong> / \u22120.030R (PF 0.92) \xB7 OOS <strong>62.1%</strong> / <strong>+0.227R</strong> (PF <strong>1.72</strong>).</li><li><em>Use ORB confirmation + SL ~ Anchor + 50% @ level 2 / 50% @ level 3. Never trade blindly inside opening noise.</em></li></ul></div>
        </div>
      </div>
    </div>
  </section>`;let Y=a.root.querySelector("[data-dx-chain-out]"),b=a.root.querySelector("[data-dx-pos-out]"),U=a.root.querySelector("[data-dx-poi-out]"),w=a.root.querySelector("[data-dx-fut-out]"),H=a.root.querySelector("[data-dx-live]"),S=a.root.querySelector("[data-oc-expiry]"),C=a.root.querySelector("[data-oc-range]"),_=a.root.querySelector("[data-oc-cols]"),et=a.root.querySelector("[data-oc-csv]"),nt=a.root.querySelector("[data-dx-search]");function it(t){u=t,a.root.querySelectorAll("[data-dx-tab]").forEach(d=>d.setAttribute("aria-selected",String(d.dataset.dxTab===t))),a.root.querySelectorAll("[data-dx-view]").forEach(d=>{d.hidden=d.dataset.dxView!==t}),t==="chain"?(v||st(y,R),tt()):k(),(t==="positioning"||t==="participants")&&(m?(Ft(),Lt()):bt()),t==="futures"&&!$&&$t()}function lt(){if(!v?.available){et.disabled=!0;let e=v?.futures;Y.innerHTML=`<div class="s2p-panel">
        <div class="s2p-verdict tone-warn">
          <div>
            <div class="s2p-verdict-title"><h2>${r(v?.symbol||y)}</h2><span class="pill warn">${v?.isFnO===!1?"CASH-ONLY":"UNAVAILABLE"}</span>${v?.ban?.listed?'<span class="oc-ban-pill">F&amp;O BAN</span>':""}</div>
            <p>${r(v?.reason||"Option chain unavailable right now.")}</p>
          </div>
          <div class="actions"><a class="button" href="#connections">Connect Upstox \u2197</a><a class="button" href="#conviction?symbol=${encodeURIComponent(y)}">Check Stock \u2197</a></div>
        </div>
        ${e?`<div class="s2p-kpis" style="margin-top:12px">
          <div class="s2p-kpi"><small>Futures Close</small><strong>\u20B9${pt(e.futClose)}</strong><span>Expiry ${r(e.expiry)}</span></div>
          <div class="s2p-kpi"><small>Regime</small><strong>${r(e.regime)}</strong><span>OI \u0394 ${h(e.oiChgPct,1,"%")}${T(e.oiChgPct)}</span></div>
          <div class="s2p-kpi"><small>Delivery %</small><strong>${l(e.deliveryPct)?e.deliveryPct.toFixed(1)+"%":"\u2014"}</strong><span>Z ${h(e.deliveryZScore,1,"\u03C3")}</span></div>
        </div>`:""}
      </div>`;return}et.disabled=!1;let t=v,d=t.summary||{},p=Bt(t);S.innerHTML=(t.expiries||[]).map(e=>`<option value="${r(e)}" ${e===t.expiry?"selected":""}>${r(e)}</option>`).join("")||`<option value="">${r(t.expiry||"\u2014")}</option>`;let f=new Map((t.ceWalls||[]).map((e,P)=>[e.strike,P+1])),x=new Map((t.peWalls||[]).map((e,P)=>[e.strike,P+1])),E=l(t.futures?.price)&&t.futures.price>0?t.futures.price:t.spot,F=l(d.atmIV)&&d.atmIV>2?E*(d.atmIV/100)/Math.sqrt(252):E*.0085,at=[...(t.ceWalls||[]).map((e,P)=>({value:e.strike+(l(t.futures?.basisPts)?t.futures.basisPts:0),weight:P===0?2.4:1.8,source:`Call OI Wall ${e.strike}`,kind:"oi"})),...(t.peWalls||[]).map((e,P)=>({value:e.strike+(l(t.futures?.basisPts)?t.futures.basisPts:0),weight:P===0?2.4:1.8,source:`Put OI Wall ${e.strike}`,kind:"oi"})),...l(d.maxPain)?[{value:d.maxPain+(l(t.futures?.basisPts)?t.futures.basisPts:0),weight:1.8,source:"Max Pain",kind:"oi"}]:[]],X=Mt({anchor:E,dailySigma:F,confluences:at,side:l(t.futures?.price)&&t.futures.price>0?"futures":"spot",futuresBasis:l(t.futures?.basisPts)?t.futures.basisPts:0,sigmaSource:l(d.atmIV)?`ATM IV ${d.atmIV.toFixed(1)}%`:"Est. 0.85% \u03C3"}),M=e=>e.map(P=>Math.round(P.price)).join("-"),I=t.rows.filter(e=>{if(A==="all")return!0;let P=Number(A)/100;return e.strike>=t.spot*(1-P)&&e.strike<=t.spot*(1+P)}),N=Math.max(1,...I.map(e=>Math.max(e.call?.oi||0,e.put?.oi||0))),c=e=>e?.greekSource==="broker"?'<span class="oc-g-tag" title="Broker live Greek">B</span>':e?.greekSource==="bs"?'<span class="oc-g-tag" title="Black-Scholes est.">BS</span>':"",i=(e,P)=>P>0?`<span class="oc-oi-bar ${e}" style="width:${Math.min(100,100*P/N).toFixed(1)}%"></span>`:"",s=n==="core"?["IV","\u0394","OI","\u0394OI","LTP"]:n==="quotes"?["Spread%","Bid","Ask","Vol","OI","LTP"]:["GEX Cr","\u03C1","\u03BD","\u0398","\u0393","\u0394","IV","Vol","\u0394OI","OI","LTP"],o=[...s].reverse(),V=(e,P,ut,xt="")=>{let B=(vt,ht)=>{let gt=[xt,vt].filter(Boolean).join(" ");return`<td${gt?` class="${gt}"`:""}>${ht}</td>`};if(!e)return B("","\u2014");switch(P){case"LTP":return B("",`<strong>${l(e.price)?e.price.toFixed(2):"\u2014"}</strong>${At(e,ut)}`);case"OI":return B("oc-oi-cell",`${i(ut,e.oi)}${K(e.oi)}`);case"\u0394OI":return B(l(e.changeOI)?e.changeOI>0?"positive":e.changeOI<0?"negative":"":"",`${h(e.changeOI,0)}${T(e.changeOI)}`);case"Vol":return B("",K(e.volume));case"IV":return B("",`${l(e.iv)?e.iv.toFixed(1)+"%":"\u2014"}${e.ivSource==="bs"?'<span class="oc-g-tag">BS</span>':""}`);case"\u0394":return B("",`${l(e.delta)?e.delta.toFixed(3):"\u2014"}${c(e)}`);case"\u0393":return B("",l(e.gamma)?e.gamma.toFixed(5):"\u2014");case"\u0398":return B("negative",l(e.theta)?e.theta.toFixed(2):"\u2014");case"\u03BD":return B("",l(e.vega)?e.vega.toFixed(2):"\u2014");case"\u03C1":return B("",l(e.rho)?e.rho.toFixed(3):"\u2014");case"GEX Cr":return B(l(e.gexCr)?e.gexCr>0?"positive":e.gexCr<0?"negative":"":"",h(e.gexCr,1));case"Bid":return B("",l(e.bid)?e.bid.toFixed(2):"\u2014");case"Ask":return B("",l(e.ask)?e.ask.toFixed(2):"\u2014");case"Spread%":return B("",l(e.spreadPct)?e.spreadPct.toFixed(1)+"%":"\u2014");default:return B("","\u2014")}},z=!1,W=I.map(e=>{let P=e.strike===d.atmStrike,ut=e.strike<t.spot,xt=e.strike>t.spot,B="";!z&&e.strike>t.spot&&(z=!0,B=`<tr class="oc-spot-line"><td colspan="${s.length+1+o.length}">\u2014 SPOT \u20B9${pt(t.spot)} ${t.futures?.price?`\xB7 FUT \u20B9${pt(t.futures.price)} (${h(t.futures.basisPts,1)} pts / ${h(t.futures.basisPct,2,"%")})`:""} \u2014</td></tr>`);let vt=f.get(e.strike),ht=x.get(e.strike),gt=(P?' <span class="oc-g-tag">ATM</span>':"")+(vt?` <span class="oc-wall-badge res">R${vt}</span>`:"")+(ht?` <span class="oc-wall-badge sup">S${ht}</span>`:""),Nt=(e.strike-t.spot)/t.spot*100,Tt=s.map(yt=>V(e.call,yt,"call",ut?"itm-call":"")).join(""),Dt=o.map(yt=>V(e.put,yt,"put",xt?"itm-put":"")).join("");return`${B}<tr class="${P?"oc-atm":""}">${Tt}<td class="oc-strike" title="${h(Nt,1,"%")} from spot">${e.strike}${gt}</td>${Dt}</tr>`}).join("");Y.innerHTML=`
      <div class="s2p-panel">
        <div class="s2p-panel-head">
          <h2>Actionable Derivatives Briefing \xB7 ${r(t.symbol)} (${r(t.expiry)}${l(t.dte)?` \xB7 ${t.dte}d`:""}) ${t.ban?.listed?'<span class="oc-ban-pill">F&amp;O BAN</span>':""}</h2>
          <span class="s2p-meta"><span class="pill ${/Upstox/i.test(t.source||"")&&t.marketOpen?"good":""}">${/Upstox/i.test(t.source||"")?t.marketOpen?"LIVE \xB7 Upstox":"Upstox \xB7 Closed":"NSE Public"}</span> \xB7 Greeks: <strong>${t.greekMode==="broker"?"Broker Live":t.greekMode==="mixed"?"Broker + BS":"BS est. (r="+t.riskFreeRatePct+"%)"}</strong> \xB7 ${r(t.timestamp||t.retrievedAt)}</span>
        </div>
        <div class="dx-brief-grid">
          <div class="dx-brief-card">
            <small>1 \xB7 Wall-Defended Range</small>
            <strong>${Q(p.support)} \u2013 ${Q(p.resist)}</strong>
            <div class="dx-range-meter"><i style="left:${p.posPct.toFixed(1)}%"></i></div>
            <p>${r(p.rangeMsg)}</p>
          </div>
          <div class="dx-brief-card">
            <small>2 \xB7 Writer Aggression (\u0394OI)</small>
            <strong>${r(p.writerHead)}</strong>
            <p>${r(p.writerMsg)}</p>
          </div>
          <div class="dx-brief-card">
            <small>3 \xB7 Options-Implied Move</small>
            <strong>${l(d.impliedMovePct)?`\xB1${d.impliedMovePct}% (\u20B9${pt(d.straddlePts,1)})`:"\u2014"}</strong>
            <p>Range ${Q(d.impliedLower)}\u2013${Q(d.impliedUpper)}${l(p.dailyMovePct)?` \xB7 1\u03C3 daily \u2248 \xB1${p.dailyMovePct.toFixed(2)}%`:""}</p>
          </div>
          <div class="dx-brief-card">
            <small>4 \xB7 Fear Skew &amp; IV Surface</small>
            <strong>${r(p.skewHead)}</strong>
            <p>ATM IV ${l(d.atmIV)?d.atmIV.toFixed(1)+"%":"\u2014"} \xB7 ${r(p.skewMsg)}</p>
          </div>
          <div class="dx-brief-card">
            <small>5 \xB7 Gamma &amp; Futures Carry</small>
            <strong>${r(p.gammaHead)}</strong>
            <p>${r(p.gammaMsg)} <br>Futures: <strong>${r(p.futHead)}</strong> \u2014 ${r(p.futMsg)}</p>
          </div>
          <div class="dx-brief-card">
            <small>6 \xB7 Intraday CE / PE Buyers Ladder</small>
            <strong class="positive">CE ${r(M(X.ce))}</strong>
            <strong class="negative" style="display:block;margin-top:2px">PE ${r(M(X.pe))}</strong>
            <p>Anchor/SL ~${Q(X.anchor)} (${l(t.futures?.price)?"FUT":"SPOT"}) \xB7 1\u03C3 \xB1${Q(X.dailySigma)} \xB7 Wait 30m ORB + 50% T1 / 50% T2</p>
            <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">
              <button type="button" data-dx-copy-ladder style="min-height:28px;font-size:11.5px;padding:3px 9px">Copy Levels</button>
              <a class="button" href="#technicals?symbol=${encodeURIComponent(t.symbol)}&frame=15m" style="min-height:28px;font-size:11.5px;padding:3px 9px">15m Chart \u2197</a>
            </div>
          </div>
        </div>
        <div class="dx-dual-canvas">
          <div><h4>Call OI (Red) vs Put OI (Green) Walls</h4><canvas class="oc-wall-canvas" data-oc-canvas></canvas></div>
          <div><h4>Est. Net Dealer GEX by Strike (\u20B9 Cr \xB7 +Pin / \u2212Accel)</h4><canvas class="oc-wall-canvas" data-gex-canvas></canvas></div>
        </div>
      </div>

      <div class="s2p-panel">
        <div class="s2p-panel-head">
          <h3>Full Strike-by-Strike Option Chain (Call | Strike | Put)</h3>
          <span class="s2p-meta">PCR OI <strong>${l(d.pcrOI)?d.pcrOI.toFixed(2):"\u2014"}</strong> \xB7 Max Pain <strong>${Q(d.maxPain)}</strong> \xB7 R1/S1 = Wall Rank \xB7 LB/CW/PW/SC/LU = Inferred from \u0394LTP &amp; \u0394OI</span>
        </div>
        <div class="s2p-scroll-shell">
          ${ot("Drag / swipe sideways for all Greeks (\u0394, \u0393, \u0398, \u03BD, \u03C1, GEX)")}
          <div class="table-wrap oc-wrap s2p-table-wrap"><table>
            <thead>
              <tr class="oc-group"><th class="call-hdr" colspan="${s.length}">CALLS (CE)</th><th class="oc-strike">STRIKE</th><th class="put-hdr" colspan="${o.length}">PUTS (PE)</th></tr>
              <tr>${s.map(e=>`<th>${r(e)}</th>`).join("")}<th class="oc-strike">Strike</th>${o.map(e=>`<th>${r(e)}</th>`).join("")}</tr>
            </thead>
            <tbody>${W}</tbody>
          </table></div>
        </div>
        <div class="s2p-caveat" style="margin-top:8px">${r(t.gexAssumption)}</div>
      </div>`,ct(Y),Y.querySelector("[data-dx-copy-ladder]")?.addEventListener("click",async()=>{let e=[`${t.symbol}${l(t.futures?.price)?` futures (~${Math.round(t.futures.price)})`:" spot"}`,"","CE buyers",M(X.ce),"","PE buyers",M(X.pe),"",`SL ~ Anchor ${Math.round(X.anchor)} \xB7 Wait 30m ORB breakout`].join(`
`);try{await navigator.clipboard.writeText(e),Pt("Copied CE / PE buyers ladder")}catch{Pt(`CE ${M(X.ce)} | PE ${M(X.pe)}`)}});let rt=()=>{qt(Y.querySelector("[data-oc-canvas]"),t),Gt(Y.querySelector("[data-gex-canvas]"),t)};requestAnimationFrame(rt),O=rt}async function st(t,d="",p={}){let f=String(t||"NIFTY").trim().toUpperCase();y=f,R=d,nt.elements.symbol.value=f;let x=++J;p.silent||(Y.innerHTML=mt(`Loading live option chain, Greeks & GEX for ${f}\u2026`));try{let E=new URLSearchParams({view:"chain",symbol:f});d&&E.set("expiry",d),p.fresh&&E.set("fresh","1");let F=await ft("derivatives-desk?"+E.toString());if(!a.valid()||x!==J||p.silent&&!F?.available&&v?.available)return;v=F,lt()}catch(E){if(!a.valid()||x!==J||p.silent&&v?.available)return;v={available:!1,symbol:f,reason:E?.message||"Option chain request failed."},lt()}}function wt(t,d){let p=d?.net??0,f=l(d?.lsRatioPct)?d.lsRatioPct:50,x=t==="futIndex"||t==="futStock",E=t==="optIdxCall"||t==="optStkCall";return!d||!d.long&&!d.short?{label:"NO DATA",cls:"",bias:"flat"}:Math.abs(f-50)<1.5&&Math.abs(p)<500?{label:x?"BALANCED":"FLAT",cls:"",bias:"flat"}:x?p>0?{label:"NET LONG",cls:"good",bias:"bull"}:{label:"NET SHORT",cls:"bad",bias:"bear"}:E?p>0?{label:"LONG CALLS",cls:"good",bias:"bull"}:{label:"CALL WRITING",cls:"bad",bias:"bear"}:p>0?{label:"LONG PUTS",cls:"bad",bias:"bear"}:{label:"PUT WRITING",cls:"good",bias:"bull"}}function Ft(){if(!b)return;if(!m?.available){b.innerHTML=dt(m?.error||"NSE Participant Long-Short data is temporarily unavailable.");return}let t=Object.fromEntries(m.parties.map(I=>[I.party,I])),d=t.FII,p=t.DII,f=t.Pro,x=t.Client,E=[["FII \xB7 Index Futures",d?.futIndex,"futIndex"],["FII \xB7 Stock Futures",d?.futStock,"futStock"],["DII \xB7 Index Futures",p?.futIndex,"futIndex"],["Pro \xB7 Index Options",f?.optIdxPut,"optIdxPut"],["Client \xB7 Index Futures",x?.futIndex,"futIndex"]].map(([I,N,c])=>{let i=wt(c,N),s=l(N?.lsRatioPct)?N.lsRatioPct:null;return`<div class="dx-pos-card ${i.bias}">
        <div class="dx-pos-card-top"><small>${r(I)}</small><span class="pill ${i.cls}">${r(i.label)}</span></div>
        <strong class="${(N?.net||0)>0?"positive":(N?.net||0)<0?"negative":""}">${h(N?.net,0)} ${T(N?.chg1d)}</strong>
        <div class="dx-ls-bar" aria-label="Long ${s!=null?s.toFixed(1):"\u2014"}% vs Short"><span class="l" style="width:${s!=null?Math.max(2,Math.min(98,s)).toFixed(1):50}%"></span></div>
        <div class="dx-pos-meta"><span>Long ${s!=null?s.toFixed(1)+"%":"\u2014"}</span><span>1D ${h(N?.chg1d,0)}</span></div>
      </div>`}).join(""),F=[["futIndex","Index Futures"],["futStock","Stock Futures"],["optIdxCall","Index Calls (CE)"],["optIdxPut","Index Puts (PE)"],["optStkCall","Stock Calls (CE)"],["optStkPut","Stock Puts (PE)"]],X=["FII","DII","Pro","Client"].map(I=>{let N=t[I];if(!N)return"";let c=F.map(([i])=>{let s=N[i]||{},o=wt(i,s),V=l(s.lsRatioPct)?s.lsRatioPct:null;return`<td class="dx-pos-cell">
          <div class="dx-pos-cell-head"><span class="pill ${o.cls}">${r(o.label)}</span></div>
          <div class="dx-pos-net ${s.net>0?"positive":s.net<0?"negative":""}">${h(s.net,0)} ${T(s.chg1d)}</div>
          <div class="dx-ls-bar"><span class="l" style="width:${V!=null?Math.max(2,Math.min(98,V)).toFixed(1):50}%"></span></div>
          <div class="dx-pos-sub">L ${V!=null?V.toFixed(0)+"%":"\u2014"} \xB7 1D ${K(s.chg1d)} \xB7 5D ${K(s.chg5d)}</div>
        </td>`}).join("");return`<tr><td class="dx-party-col"><strong>${r(I)}</strong><small>${I==="FII"?"Foreign Inst.":I==="DII"?"Domestic Inst.":I==="Pro"?"Prop Desks":"Retail / HNI"}</small></td>${c}</tr>`}).join(""),M=(m.history||[]).slice().reverse().map((I,N,c)=>{let i=c[N+1],s=I.FII?.futIndexNet,o=i?.FII?.futIndexNet,V=I.FII?.futStockNet,z=i?.FII?.futStockNet,W=I.DII?.futIndexNet,rt=i?.DII?.futIndexNet,e=I.Client?.futIndexNet,P=i?.Client?.futIndexNet;return`<tr>
        <td><strong>${r(I.date)}</strong></td>
        <td class="num ${s>0?"positive":"negative"}">${h(s,0)}${T(i?s-o:null)}</td>
        <td class="num">${l(I.FII?.futIndexLS)?I.FII.futIndexLS.toFixed(1)+"%":"\u2014"}</td>
        <td class="num ${V>0?"positive":"negative"}">${h(V,0)}${T(i?V-z:null)}</td>
        <td class="num ${I.FII?.optIdxCallNet>0?"positive":"negative"}">${h(I.FII?.optIdxCallNet,0)}</td>
        <td class="num ${I.FII?.optIdxPutNet>0?"negative":"positive"}">${h(I.FII?.optIdxPutNet,0)}</td>
        <td class="num ${W>0?"positive":"negative"}">${h(W,0)}${T(i?W-rt:null)}</td>
        <td class="num ${e>0?"positive":"negative"}">${h(e,0)}${T(i?e-P:null)}</td>
      </tr>`}).join("");b.innerHTML=`
      <div class="s2p-panel">
        <div class="s2p-panel-head">
          <h2>Who Is Sitting Long vs Short? \xB7 As of ${r(m.date)}</h2>
          <span class="s2p-meta">${r(m.source)} \xB7 Green bar = Long % \xB7 Red = Short %</span>
        </div>
        <div class="dx-pos-headlines">${E}</div>
      </div>

      <div class="s2p-panel">
        <div class="s2p-panel-head">
          <h3>Party \xD7 Contract Positioning Matrix (Futures &amp; Options)</h3>
          <span class="s2p-meta">1D vs ${r(m.compare1dDate||"\u2014")} \xB7 5D vs ${r(m.compare5dDate||"\u2014")}</span>
        </div>
        <div class="s2p-scroll-shell">
          ${ot("Swipe / drag sideways to view Index & Stock contracts")}
          <div class="table-wrap keep-key s2p-table-wrap">
            <table class="dx-pos-table">
              <thead><tr><th>Party</th>${F.map(([,I])=>`<th>${r(I)}</th>`).join("")}</tr></thead>
              <tbody>${X}</tbody>
            </table>
          </div>
        </div>
        <div class="dx-pos-note">
          <span><strong>Important data scope:</strong> NSE Clearing officially publishes <em>aggregate exchange-wide</em> FII / DII / Pro / Client contracts split by <strong>Index vs Stock</strong> (not individual stock-by-stock FII/DII contracts). For individual stock Futures buildup (Long Buildup, Short Buildup, Short Covering, Long Unwinding), open the scanner.</span>
          <button type="button" data-jump-fut>F&amp;O Futures Scanner \u2197</button>
        </div>
      </div>

      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3>8-Session Positioning Shift (Newest First)</h3></div>
        <div class="s2p-scroll-shell">
          ${ot("Swipe / drag sideways")}
          <div class="table-wrap keep-key s2p-table-wrap">
            <table>
              <thead><tr><th>Date</th><th class="num">FII Idx Fut</th><th class="num">FII L%</th><th class="num">FII Stk Fut</th><th class="num">FII Idx CE</th><th class="num">FII Idx PE</th><th class="num">DII Idx Fut</th><th class="num">Client Idx Fut</th></tr></thead>
              <tbody>${M}</tbody>
            </table>
          </div>
        </div>
      </div>`,ct(b),b.querySelector("[data-jump-fut]")?.addEventListener("click",()=>it("futures"))}function Lt(){if(!m?.available){U.innerHTML=dt(m?.error||"NSE Participant OI is unavailable.");return}let t=[["futIndex","Idx Fut"],["futStock","Stk Fut"],["optIdxCall","Idx CE"],["optIdxPut","Idx PE"],["optStkCall","Stk CE"],["optStkPut","Stk PE"]],d=Math.max(1,...m.parties.flatMap(c=>t.map(([i])=>Math.abs(c[i]?.net||0)))),p=Object.fromEntries(m.parties.map(c=>[c.party,c])),f=p.FII,x=p.Client,E=p.Pro,F=f?.futIndex?.lsRatioPct,at=l(F)?F<=25?`FII Index Futures heavily net short (${F.toFixed(1)}% long) \u2014 crowded short positioning carries sharp short-covering squeeze risk on positive triggers.`:F>=70?`FII Index Futures heavily net long (${F.toFixed(1)}% long) \u2014 crowded long exposure raises pullback risk on negative surprises.`:`FII Index Futures balanced (${F.toFixed(1)}% long).`:"FII L/S ratio unavailable.",X=f&&x&&f.futIndex?.net*x.futIndex?.net<0?`Smart vs Retail split: FII is net ${f.futIndex.net>0?"LONG":"SHORT"} index futures while Clients are net ${x.futIndex.net>0?"LONG":"SHORT"}.`:"FII and Client index futures currently aligned in direction.",M=m.parties.map(c=>{let i=c.futIndex?.lsRatioPct,s=t.map(([o,V])=>{let z=c[o]?.net||0,W=Math.min(50,50*Math.abs(z)/d);return`<div class="poi-bar-row"><span>${V}</span><div class="poi-track"><span class="mid"></span><span class="fill ${z>=0?"pos":"neg"}" style="width:${W.toFixed(1)}%"></span></div><span class="${z>0?"positive":z<0?"negative":""}" style="text-align:right;font-weight:600">${K(z)}${T(c[o]?.chg1d)}</span></div>`}).join("");return`<div class="poi-card"><header><h4>${r(c.party)}</h4><span class="pill ${l(i)?i>=55?"good":i<=35?"bad":"":""}">Idx L/S ${l(i)?i.toFixed(1)+"%":"\u2014"}</span></header>${s}</div>`}).join(""),I=[];for(let c of m.parties)for(let[i,s]of[...t,["total","Total"]]){let o=c[i]||{};I.push(`<tr><td><strong>${r(c.party)}</strong></td><td>${s}</td><td class="num">${Q(o.long)}</td><td class="num">${Q(o.short)}</td><td class="num ${o.net>0?"positive":o.net<0?"negative":""}"><strong>${h(o.net,0)}</strong>${T(o.chg1d)}</td><td class="num ${o.chg1d>0?"positive":o.chg1d<0?"negative":""}">${h(o.chg1d,0)}${T(o.chg1d)}</td><td class="num ${o.chg5d>0?"positive":o.chg5d<0?"negative":""}">${h(o.chg5d,0)}${T(o.chg5d)}</td><td class="num">${l(o.lsRatioPct)?o.lsRatioPct.toFixed(1)+"%":"\u2014"}</td></tr>`)}let N=(m.history||[]).map((c,i,s)=>{let o=s[i-1];return`<tr><td><strong>${r(c.date)}</strong></td>
        <td class="num ${c.FII?.futIndexNet>0?"positive":"negative"}">${h(c.FII?.futIndexNet,0)}${T(o?c.FII?.futIndexNet-o.FII?.futIndexNet:null)}</td>
        <td class="num">${l(c.FII?.futIndexLS)?c.FII.futIndexLS.toFixed(1)+"%":"\u2014"}${T(o?c.FII?.futIndexLS-o.FII?.futIndexLS:null)}</td>
        <td class="num ${c.DII?.futIndexNet>0?"positive":"negative"}">${h(c.DII?.futIndexNet,0)}${T(o?c.DII?.futIndexNet-o.DII?.futIndexNet:null)}</td>
        <td class="num ${c.Pro?.futIndexNet>0?"positive":"negative"}">${h(c.Pro?.futIndexNet,0)}${T(o?c.Pro?.futIndexNet-o.Pro?.futIndexNet:null)}</td>
        <td class="num ${c.Client?.futIndexNet>0?"positive":"negative"}">${h(c.Client?.futIndexNet,0)}${T(o?c.Client?.futIndexNet-o.Client?.futIndexNet:null)}</td>
        <td class="num ${c.FII?.futStockNet>0?"positive":"negative"}">${h(c.FII?.futStockNet,0)}${T(o?c.FII?.futStockNet-o.FII?.futStockNet:null)}</td></tr>`}).join("");U.innerHTML=`
      <div class="s2p-panel">
        <div class="s2p-panel-head"><h2>Participant Positioning Read \xB7 ${r(m.date)}</h2><span class="s2p-meta">${r(m.source)} \xB7 ${m.sessionsLoaded} sessions</span></div>
        <div class="dx-brief-grid" style="margin-bottom:10px">
          <div class="dx-brief-card"><small>FII Crowding Check</small><strong>Idx Fut L/S ${l(F)?F.toFixed(1)+"%":"\u2014"}</strong><p>${r(at)}</p></div>
          <div class="dx-brief-card"><small>Institutional vs Retail</small><strong>${f&&x&&f.futIndex?.net*x.futIndex?.net<0?"Diverging":"Aligned"}</strong><p>${r(X)}</p></div>
          <div class="dx-brief-card"><small>Pro Desk Options Bias</small><strong>CE ${K(E?.optIdxCall?.net)} \xB7 PE ${K(E?.optIdxPut?.net)}</strong><p>Negative PE net = pros writing puts (floor support); negative CE net = capping upside.</p></div>
        </div>
        <div class="poi-party-grid">${M}</div>
      </div>
      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3>Complete Long / Short / Net Matrix (\u25B2/\u25BC vs prior session)</h3><span class="s2p-meta">1D vs ${r(m.compare1dDate||"\u2014")} \xB7 5D vs ${r(m.compare5dDate||"\u2014")}</span></div>
        <div class="s2p-scroll-shell">${ot("Swipe / drag sideways")}<div class="table-wrap keep-key s2p-table-wrap"><table><thead><tr><th>Party</th><th>Segment</th><th class="num">Long</th><th class="num">Short</th><th class="num">Net</th><th class="num">1D \u0394</th><th class="num">5D \u0394</th><th class="num">Long %</th></tr></thead><tbody>${I.join("")}</tbody></table></div></div>
      </div>
      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3>Recent Sessions Net Trend</h3></div>
        <div class="s2p-scroll-shell">${ot("Swipe / drag sideways")}<div class="table-wrap keep-key s2p-table-wrap"><table><thead><tr><th>Date</th><th class="num">FII Idx Net</th><th class="num">FII L/S %</th><th class="num">DII Idx Net</th><th class="num">Pro Idx Net</th><th class="num">Client Idx Net</th><th class="num">FII Stk Net</th></tr></thead><tbody>${N}</tbody></table></div></div>
      </div>
      <div class="s2p-panel"><div class="s2p-panel-head"><h3>NSE F&amp;O Ban List (${r(m.ban?.date||"\u2014")})</h3></div><div style="display:flex;flex-wrap:wrap;gap:6px">${m.ban?.symbols?.length?m.ban.symbols.map(c=>`<span class="oc-ban-pill">${r(c)}</span>`).join(" "):'<span class="s2p-meta">No securities in ban.</span>'}</div></div>`,ct(U)}async function bt(){let t=mt("Loading NSE Participant OI across FII, DII, Pro & Client\u2026");b&&(b.innerHTML=t),U.innerHTML=t;try{if(m=await ft("derivatives-desk?view=participants"),!a.valid())return;Ft(),Lt()}catch(d){let p=dt(d?.message||"Participant OI unavailable.");b&&(b.innerHTML=p),U.innerHTML=p}}function It(){if(!$?.available){w.innerHTML=dt($?.error||"F&O Futures Scanner unavailable.");return}let t=$.rows.filter(i=>!i.isIndex&&!i.banned&&i.regime==="Long buildup"&&(i.basisPct??0)>=0).sort((i,s)=>(s.oiChgPct||0)-(i.oiChgPct||0)).slice(0,6),d=$.rows.filter(i=>!i.isIndex&&(i.regime==="Short covering"||i.regime==="Short buildup")&&(i.deliveryZScore??-9)>=.6).sort((i,s)=>(s.deliveryZScore||0)-(i.deliveryZScore||0)).slice(0,6),p=$.rows.filter(i=>i.divergence).slice(0,6),f=(w.querySelector("[data-fut-q]")?.value||"").trim().toUpperCase(),x=i=>{let s=String(i||"").trim().toUpperCase(),o=$.rows.filter(W=>s&&!(W.symbol.includes(s)||String(W.sector||"").toUpperCase().includes(s))?!1:L==="div"?!!W.divergence:L==="roll"?!!W.rollFlag:L==="ban"?!!W.banned:L!=="all"?W.regime===L:!0),{key:V,dir:z}=j;return[...o].sort((W,rt)=>{let e=W[V],P=rt[V];return typeof e=="string"||typeof P=="string"?String(e||"").localeCompare(String(P||""))*z:((l(e)?e:-1e12)-(l(P)?P:-1e12))*z})},E=i=>i.map(s=>`<tr>
      <td><strong>${r(s.symbol)}</strong>${s.banned?' <span class="oc-ban-pill">BAN</span>':""}${s.rollFlag?' <span class="pill warn">ROLL</span>':""}</td>
      <td>${r(s.sector||"\u2014")}</td>
      <td><span class="pill ${s.regime==="Long buildup"?"good":s.regime==="Short buildup"?"bad":s.regime==="Short covering"?"warn":""}">${r(s.regime)}</span></td>
      <td class="num">\u20B9${pt(s.futClose)}</td>
      <td class="num ${l(s.basisPct)?s.basisPct>0?"positive":"negative":""}">${h(s.basisPct,2,"%")}</td>
      <td class="num ${l(s.priceChgPct)?s.priceChgPct>0?"positive":"negative":""}">${h(s.priceChgPct,2,"%")}${T(s.priceChgPct)}</td>
      <td class="num">${K(s.oi)}</td>
      <td class="num ${l(s.oiChgPct)?s.oiChgPct>0?"positive":"negative":""}">${h(s.oiChgPct,1,"%")}${T(s.oiChgPct)}</td>
      <td class="num">${h(s.oi3ChgPct,1,"%")}${T(s.oi3ChgPct)}</td>
      <td class="num">${l(s.deliveryPct)?s.deliveryPct.toFixed(1)+"%":"\u2014"}</td>
      <td>${s.divergence?`<span class="pill warn">${r(s.divergence)}</span>`:"\u2014"}</td>
      <td><button type="button" data-open-chain="${r(s.symbol)}">Chain \u2197</button></td>
    </tr>`).join(""),F=x(f),at=$.counts||{},X=[["all",`All (${$.total})`],["Long buildup",`Long buildup (${at["Long buildup"]||0})`],["Short covering",`Short covering (${at["Short covering"]||0})`],["Short buildup",`Short buildup (${at["Short buildup"]||0})`],["Long unwinding",`Long unwinding (${at["Long unwinding"]||0})`],["div","Divergence"],["roll","Rollover"],["ban",`Ban (${$.banList?.length||0})`]],M=(i,s,o=!1)=>`<th data-fsort="${s}" class="${o?"num":""}">${i}<span class="s2p-sort-ind">${j.key===s?j.dir>0?"\u25B2":"\u25BC":""}</span></th>`,I=E(F),N=(i,s)=>i.length?i.map(o=>`<button type="button" class="pill" data-open-chain="${r(o.symbol)}" style="cursor:pointer">${r(o.symbol)} \xB7 ${s(o)}</button>`).join(" "):'<span class="s2p-meta">None today</span>';w.innerHTML=`
      <div class="s2p-panel">
        <div class="s2p-panel-head"><h2>Actionable F&amp;O Highlights \xB7 ${r($.date)}</h2><span class="s2p-meta">Click any stock pill to open its full strike-by-strike chain</span></div>
        <div class="dx-brief-grid">
          <div class="dx-brief-card"><small>Fresh Long Accumulation</small><div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px">${N(t,i=>h(i.oiChgPct,1,"% OI"))}</div></div>
          <div class="dx-brief-card"><small>Squeeze / High-Deliv vs Short OI</small><div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px">${N(d,i=>`Z ${h(i.deliveryZScore,1,"\u03C3")}`)}</div></div>
          <div class="dx-brief-card"><small>Cash vs Futures Divergence</small><div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px">${N(p,i=>i.oiChgPct<0?"Deliv\u2191 OI\u2193":"Deliv\u2193 OI\u2191")}</div></div>
        </div>
      </div>
      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3 data-fut-count>All NSE F&amp;O Futures Scanner (${F.length}/${$.total})</h3><span class="s2p-meta">${r($.source)} \xB7 Cash ${r($.cashDate||"\u2014")}</span></div>
        <div class="s2p-chips" style="margin-bottom:10px">${X.map(([i,s])=>`<button type="button" data-ff="${r(i)}" aria-pressed="${L===i}" class="${L===i?"primary":""}">${r(s)}</button>`).join("")}</div>
        <div class="oc-controls"><input type="search" data-fut-q value="${r(f)}" placeholder="Filter symbol / sector\u2026" style="height:34px;max-width:260px"><button type="button" data-fut-csv>Export CSV</button></div>
      </div>
      <div class="s2p-panel"><div class="s2p-scroll-shell">${ot("Swipe / drag sideways \xB7 Click header to sort")}<div class="table-wrap keep-key s2p-table-wrap"><table><thead><tr>${M("Symbol","symbol")}${M("Sector","sector")}${M("Regime","regime")}${M("Fut Close","futClose",!0)}${M("Basis %","basisPct",!0)}${M("Price \u0394%","priceChgPct",!0)}${M("OI","oi",!0)}${M("OI 1D%","oiChgPct",!0)}${M("OI 3D%","oi3ChgPct",!0)}${M("Deliv %","deliveryPct",!0)}<th>Divergence</th><th>Options</th></tr></thead><tbody data-fut-tbody>${I}</tbody></table></div></div></div>`,ct(w);let c=()=>w.querySelectorAll("[data-open-chain]").forEach(i=>{i.onclick=()=>{it("chain"),st(i.dataset.openChain,"")}});c(),w.querySelectorAll("[data-ff]").forEach(i=>{i.onclick=()=>{L=i.dataset.ff,It()}}),w.querySelector("[data-fut-q]")?.addEventListener("input",i=>{F=x(i.target.value);let s=w.querySelector("[data-fut-tbody]"),o=w.querySelector("[data-fut-count]");s&&(s.innerHTML=E(F)),o&&(o.textContent=`All NSE F&O Futures Scanner (${F.length}/${$.total})`),c()}),w.querySelectorAll("[data-fsort]").forEach(i=>{i.onclick=()=>{let s=i.dataset.fsort;j=j.key===s?{key:s,dir:-j.dir}:{key:s,dir:s==="symbol"||s==="sector"?1:-1},It()}}),w.querySelector("[data-fut-csv]").onclick=()=>{let i=["Symbol","Sector","Expiry","Regime","FutClose","BasisPct","PriceChgPct","OI","OIChgPct","OI3ChgPct","DeliveryPct","Divergence","Banned"],s=F.map(o=>[o.symbol,o.sector||"",o.expiry,o.regime,o.futClose??"",o.basisPct??"",o.priceChgPct??"",o.oi??"",o.oiChgPct??"",o.oi3ChgPct??"",o.deliveryPct??"",o.divergence||"",o.banned?"YES":"NO"].map(V=>`"${String(V).replace(/"/g,'""')}"`).join(","));kt("samatva-fo-futures.csv",[i.join(","),...s].join(`\r
`),"text/csv;charset=utf-8")}}async function $t(){w.innerHTML=mt("Loading NSE F&O Bhavcopy across all futures contracts\u2026");try{if($=await ft("derivatives-desk?view=futures"),!a.valid())return;It()}catch(t){w.innerHTML=dt(t?.message||"Futures scanner unavailable.")}}a.root.querySelectorAll("[data-dx-tab]").forEach(t=>{t.onclick=()=>it(t.dataset.dxTab)}),a.root.querySelectorAll("[data-dx-quick]").forEach(t=>{t.onclick=()=>{it("chain"),st(t.dataset.dxQuick,"")}}),nt.onsubmit=t=>{t.preventDefault(),it("chain"),st(nt.elements.symbol.value,"")},S.onchange=()=>{st(y,S.value)},C.onchange=()=>{A=C.value,v&&lt()},_.onchange=()=>{n=_.value,v&&lt()},a.root.querySelector("[data-dx-refresh]").onclick=()=>{u==="chain"?st(y,R,{fresh:!0}):u==="positioning"||u==="participants"?(m=null,bt()):u==="futures"&&($=null,$t())},H&&(H.onclick=()=>{D=!D,H.setAttribute("aria-pressed",String(D)),H.textContent=D?"\u25CF Live 15s: ON":"Live 15s: OFF",D?(tt(),u==="chain"&&st(y,R,{silent:!0,fresh:!0})):k()}),et.onclick=()=>{if(!v?.rows?.length)return;let t=["Strike","CE_LTP","CE_OI","CE_ChgOI","CE_Vol","CE_IV","CE_Delta","CE_Gamma","CE_Theta","CE_Vega","CE_Rho","CE_GEX_Cr","PE_LTP","PE_OI","PE_ChgOI","PE_Vol","PE_IV","PE_Delta","PE_Gamma","PE_Theta","PE_Vega","PE_Rho","PE_GEX_Cr","Net_GEX_Cr"],d=v.rows.map(p=>{let f=p.call||{},x=p.put||{};return[p.strike,f.price,f.oi,f.changeOI,f.volume,f.iv,f.delta,f.gamma,f.theta,f.vega,f.rho,f.gexCr,x.price,x.oi,x.changeOI,x.volume,x.iv,x.delta,x.gamma,x.theta,x.vega,x.rho,x.gexCr,p.netGexCr].map(E=>E??"").join(",")});kt(`samatva-chain-${v.symbol}-${v.expiry}.csv`,[t.join(","),...d].join(`\r
`),"text/csv;charset=utf-8")},u==="chain"?(st(y,R),tt()):u==="positioning"||u==="participants"?bt():u==="futures"&&$t()}export{_t as derivativesDesk};
