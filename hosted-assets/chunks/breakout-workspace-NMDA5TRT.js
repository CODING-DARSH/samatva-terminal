import{b as m,c as Qt,e as qt,f as jt,g as te,h as ee,i as bt,j as Mt}from"./chunk-MRI5XCLP.js";import{a as ae,b as se,c as Wt,d as Kt}from"./chunk-X3A74FKZ.js";import{b as Jt,j as Zt,n as Pt}from"./chunk-SNNICGFB.js";import{a as Xt,r as Dt,s as Ft,t as Yt,u as zt,w as Q,x as Gt,y as _t}from"./chunk-CQRBFROP.js";import"./chunk-DCANE7XH.js";var It=r=>m(r)?"\u20B9"+r.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2}):"\u2014";function ne(r,I,{symbol:it="",levels:ot=null,trailMode:Y="L10"}={}){let f=(I||[]).filter(i=>i&&m(i.o)&&m(i.h)&&m(i.l)&&m(i.c)&&i.c>0&&i.h>=i.l);if(f.length<2)return r.innerHTML='<div class="empty">Not enough daily candles to draw chart.</div>',()=>{};let ct=f.map(i=>i.c),z=Qt(ct,20),G=Y||"L10",A=Math.min(120,f.length),M=f.length-1,H=null,E=null,O=!1;r.innerHTML=`
    <div class="s2pc-wrap">
      <div class="s2pc-head">
        <div class="s2pc-ohlc" data-ohlc>Hover or touch chart for OHLCV &amp; date</div>
        <div class="s2pc-zoom" role="group" aria-label="Chart range">
          <button type="button" data-span="40">40D</button>
          <button type="button" data-span="80">80D</button>
          <button type="button" data-span="120" aria-pressed="true">120D</button>
          <button type="button" data-span="250">1Y</button>
          <button type="button" data-span="fit">All</button>
        </div>
      </div>
      <div class="s2pc-stage">
        <canvas class="s2pc-canvas" aria-label="${it} S2P daily candle chart"></canvas>
      </div>
      <div class="s2pc-foot">
        <button type="button" data-pan="-20" aria-label="Pan earlier">\u2039 Earlier</button>
        <input type="range" min="0" max="${Math.max(0,f.length-1)}" value="${M}" data-pos aria-label="Chart window position">
        <button type="button" data-pan="20" aria-label="Pan later">Later \u203A</button>
      </div>
    </div>`;let y=r.querySelector(".s2pc-canvas"),tt=r.querySelector(".s2pc-stage"),Ct=r.querySelector("[data-ohlc]"),et=r.querySelector("[data-pos]"),o=y.getContext("2d");function vt(){let i=getComputedStyle(document.documentElement),h=(L,N)=>i.getPropertyValue(L).trim()||N;return{bg:h("--chart-bg","#11161f"),grid:h("--chart-grid","rgba(148,163,184,0.10)"),text:h("--chart-text","#94a3b8"),bull:h("--ab-bull","#22c55e"),bear:h("--ab-bear","#ef4444"),accent:h("--ab-accent","#38bdf8"),warn:h("--ab-warn","#f59e0b"),ink:h("--ab-ink-primary","#f1f5f9"),ema:"#a78bfa"}}function K(i){let h=f[i??f.length-1];if(!h)return;let L=i>0?(h.c/f[i-1].c-1)*100:f.length>1&&h===f[f.length-1]?(h.c/f[f.length-2].c-1)*100:0,N=L>0?"positive":L<0?"negative":"",D=h.day||new Date(h.t+198e5).toISOString().slice(0,10),Z=z[i??f.length-1],at=m(h.v)&&h.v>0?` \xB7 Vol ${Math.round(h.v).toLocaleString("en-IN")}`:"";Ct.innerHTML=`<strong>${D}</strong> \xB7 O ${It(h.o)} H ${It(h.h)} L ${It(h.l)} C <strong class="${N}">${It(h.c)} (${L>0?"+":""}${L.toFixed(2)}%)</strong>${m(Z)?` \xB7 EMA20 ${It(Z)}`:""}${at}`}function U(){if(O||!o)return;let i=vt(),h=Math.max(260,Math.floor(tt.clientWidth||r.clientWidth||640)),L=window.innerWidth<=640?310:390,N=Math.min(2,window.devicePixelRatio||1);(y.width!==Math.round(h*N)||y.height!==Math.round(L*N))&&(y.width=Math.round(h*N),y.height=Math.round(L*N),y.style.width=h+"px",y.style.height=L+"px"),o.setTransform(N,0,0,N,0,0),o.fillStyle=i.bg,o.fillRect(0,0,h,L);let D=8,Z=76,at=18,lt=24,dt=52,j=Math.max(100,h-D-Z),Rt=Math.max(120,L-at-lt-dt-12),_=at+Rt+10;A=Math.max(15,Math.min(f.length,A)),M=Math.max(A-1,Math.min(f.length-1,Math.round(M)));let B=Math.max(0,M-A+1),x=f.slice(B,M+1);et.value=String(M);let w=1/0,T=-1/0,F=0;for(let p=0;p<x.length;p++){let c=x[p];c.l<w&&(w=c.l),c.h>T&&(T=c.h);let b=z[B+p];m(b)&&(w=Math.min(w,b),T=Math.max(T,b)),m(c.v)&&c.v>F&&(F=c.v)}let Ht=[];if(ot&&M>=f.length-6){let p=x[x.length-1].c,c=[{price:ot.pivot20,color:i.accent,label:"Pivot",dash:[5,4]},{price:ot.l10Trail,color:i.bull,label:"L10 Trail",dash:[]},{price:ot.hardStop,color:i.bear,label:"Stop",dash:[]}];G==="ATR3"&&m(ot.atr3Trail)&&c.push({price:ot.atr3Trail,color:i.warn,label:"3\xD7ATR",dash:[3,3]});for(let b of c)m(b.price)&&b.price>0&&(Ht.push(b),Math.abs(b.price-p)/p<.35&&(w=Math.min(w,b.price),T=Math.max(T,b.price)))}let Et=(T-w)*.08||Math.max(1,w*.02);w-=Et,T+=Et;let pt=p=>D+(p+.5)/x.length*j,V=p=>at+(T-p)/Math.max(1e-9,T-w)*Rt;o.strokeStyle=i.grid,o.lineWidth=1,o.fillStyle=i.text,o.font="11px InterVar, PlexSans, system-ui, sans-serif",o.textAlign="left";for(let p=0;p<=5;p++){let c=w+(T-w)*p/5,b=Math.round(V(c))+.5;o.beginPath(),o.moveTo(D,b),o.lineTo(D+j,b),o.stroke(),o.fillText(c.toLocaleString("en-IN",{maximumFractionDigits:c>=1e3?0:1}),D+j+6,b+3.5)}o.textAlign="center";let xt=Math.min(5,Math.max(2,Math.floor(j/110)));for(let p=0;p<xt;p++){let c=Math.min(x.length-1,Math.round(p/(xt-1)*(x.length-1))),b=(x[c].day||"").slice(2);o.fillText(b,pt(c),L-7)}let Ut=[];for(let p of Ht){if(p.price<w||p.price>T)continue;let c=Math.round(V(p.price))+.5;o.save(),o.strokeStyle=p.color,o.lineWidth=p.dash.length?1.2:1.5,o.setLineDash(p.dash),o.globalAlpha=.85,o.beginPath(),o.moveTo(D,c),o.lineTo(D+j,c),o.stroke(),o.restore();let b=c;for(let q of Ut)Math.abs(b-q)<16&&(b=q+16);Ut.push(b),o.fillStyle=p.color,o.fillRect(D+j+2,b-8,Z-4,15),o.fillStyle="#071018",o.font="bold 10px InterVar, system-ui, sans-serif",o.textAlign="left",o.fillText(p.price>=1e3?p.price.toFixed(0):p.price.toFixed(1),D+j+6,b+3.5)}if(F>0){let p=Math.max(1.5,Math.min(10,j/x.length*.65));for(let c=0;c<x.length;c++){let b=x[c];if(!m(b.v)||b.v<=0)continue;let q=Math.max(1,b.v/F*dt),mt=pt(c)-p/2;o.fillStyle=b.c>=b.o?i.bull:i.bear,o.globalAlpha=.35,o.fillRect(mt,_+dt-q,p,q)}o.globalAlpha=1}let ut=Math.max(2,Math.min(11,j/x.length*.68));for(let p=0;p<x.length;p++){let c=x[p],b=Math.round(pt(p))+.5,q=c.c>=c.o?i.bull:i.bear,mt=V(c.h),rt=V(c.l),e=V(c.o),s=V(c.c),d=Math.min(e,s),a=Math.max(e,s),u=Math.max(1.5,a-d);o.strokeStyle=q,o.lineWidth=1.25,o.beginPath(),o.moveTo(b,mt),o.lineTo(b,d),o.stroke(),o.beginPath(),o.moveTo(b,a),o.lineTo(b,rt),o.stroke(),o.fillStyle=i.bg,o.fillRect(b-ut/2,d,ut,u),o.strokeRect(b-ut/2,d,ut,u)}o.save(),o.strokeStyle=i.ema,o.lineWidth=1.5,o.beginPath();let gt=!1;for(let p=0;p<x.length;p++){let c=z[B+p];if(!m(c))continue;let b=pt(p),q=V(c);gt?o.lineTo(b,q):(o.moveTo(b,q),gt=!0)}if(o.stroke(),o.restore(),H!==null&&H>=B&&H<=M){let p=H-B,c=Math.round(pt(p))+.5;o.save(),o.strokeStyle=i.text,o.lineWidth=1,o.setLineDash([3,3]),o.globalAlpha=.7,o.beginPath(),o.moveTo(c,at),o.lineTo(c,_+dt),o.stroke(),o.restore()}K(H)}function J(i){let h=y.getBoundingClientRect(),L=8,D=Math.max(100,h.width-L-76),Z=Math.max(0,M-A+1),at=(i-h.left-L)/D,lt=Math.max(0,Math.min(M-Z,Math.floor(at*(M-Z+1))));return Z+lt}y.addEventListener("pointerdown",i=>{E={x:i.clientX,end0:M},H=J(i.clientX),U()}),y.addEventListener("pointermove",i=>{if(E&&i.buttons){let h=y.getBoundingClientRect(),L=Math.max(100,h.width-84),N=Math.round((E.x-i.clientX)/L*A);M=Math.max(A-1,Math.min(f.length-1,E.end0+N))}H=J(i.clientX),U()}),window.addEventListener("pointerup",()=>{E=null}),y.addEventListener("pointerleave",()=>{H=null,U()}),y.addEventListener("wheel",i=>{i.preventDefault();let h=i.deltaY>0?1.18:.85;A=Math.max(20,Math.min(f.length,Math.round(A*h))),U()},{passive:!1}),et.oninput=()=>{M=Number(et.value),U()},r.querySelectorAll("[data-pan]").forEach(i=>{i.onclick=()=>{M=Math.max(A-1,Math.min(f.length-1,M+Number(i.dataset.pan))),U()}}),r.querySelectorAll("[data-span]").forEach(i=>{i.onclick=()=>{A=i.dataset.span==="fit"?f.length:Math.min(f.length,Number(i.dataset.span)),M=f.length-1,r.querySelectorAll("[data-span]").forEach(h=>h.setAttribute("aria-pressed",String(h===i))),U()}});let ft=new ResizeObserver(()=>U());ft.observe(tt);let At=()=>U();window.addEventListener("aether-theme",At),U();let wt=()=>{O=!0,ft.disconnect(),window.removeEventListener("aether-theme",At)};return wt.setTrailMode=i=>{G=i||"L10",U()},wt}var S=Xt,$=(r,I=2)=>m(r)?"\u20B9"+r.toLocaleString("en-IN",{minimumFractionDigits:I,maximumFractionDigits:I}):"\u2014",re=(r,I=2)=>m(r)?r.toLocaleString("en-IN",{minimumFractionDigits:I,maximumFractionDigits:I}):"\u2014",Tt=(r,I="",it=2)=>m(r)?`${r>0?"+":""}${r.toFixed(it)}${I}`:"\u2014",Lt=()=>new Date(Date.now()+198e5).toISOString().slice(0,10),nt=50,oe={watchlist:{label:"My Saved Watchlist",symbols:null},nifty_leaders:{label:"Nifty 50 Core Leaders (16)",symbols:["RELIANCE","HDFCBANK","ICICIBANK","SBIN","INFY","TCS","BHARTIARTL","LT","AXISBANK","BAJFINANCE","MARUTI","TITAN","SUNPHARMA","M&M","NTPC","KOTAKBANK"]},momentum_leaders:{label:"Momentum Leaders (14)",symbols:["HAL","BEL","TRENT","DIXON","PERSISTENT","COFORGE","INDIGO","TVSMOTOR","CUMMINSIND","POLYCAB","MCX","CDSL","PFC","RECLTD"]},custom:{label:"Custom / Paste Symbols",symbols:[]}};function Vt(r,I=2500){return[...new Set(String(r||"").toUpperCase().split(/[\s,;]+/).filter(it=>/^[A-Z0-9&.\-:]{1,28}$/.test(it)))].slice(0,I)}async function be(r){let I=new URLSearchParams(location.hash.split("?")[1]||""),it=(I.get("symbol")||"").toUpperCase(),ot=I.get("view"),Y=ot==="tracker"?"tracker":ot==="plan"||it&&I.get("check")==="1"?"plan":"setups",f=it||Zt()||"RELIANCE",ct=null,z=null,G="snapshot",A=[],M=!1,H=!1,E="all",O={key:"turnoverCr",dir:-1},y=1,tt=null,Ct=null,et=null,o=0,vt=new Map,K=null;r.cleanup(()=>{H=!0,o++,et?.(),et=null}),r.root.innerHTML=zt("Breakout & pullback","All ~2,357 NSE equities, deep S2P E1_TrendRS | R25 | L10 scanner, interactive level chart, and synced runner tracker.",`<div class="actions"><a class="button" href="#conviction?view=check&symbol=${encodeURIComponent(f)}" data-bo-conv-link>Conviction \u2197</a><a class="button" href="#technicals?symbol=${encodeURIComponent(f)}" data-bo-chart-link>Full Studio Chart \u2197</a></div>`,"S2P E1_TrendRS \xB7 R25 \xB7 L10")+`
  <section class="s2p-shell">
    <div class="s2p-bar">
      <div class="s2p-tabs" role="tablist" aria-label="Breakout & Pullback views">
        <button type="button" role="tab" data-bo-tab="setups" aria-selected="${Y==="setups"}">Setups (~2,350)</button>
        <button type="button" role="tab" data-bo-tab="plan" aria-selected="${Y==="plan"}">Plan &amp; Chart</button>
        <button type="button" role="tab" data-bo-tab="tracker" aria-selected="${Y==="tracker"}">Runner Tracker</button>
      </div>
      <form class="s2p-search" data-bo-focus-form>
        <input type="search" name="symbol" value="${S(f)}" placeholder="Focus NSE symbol\u2026" aria-label="Analyze symbol" maxlength="30" required>
        <button type="submit" class="primary">Plan</button>
      </form>
    </div>

    <div data-bo-panel="setups" ${Y==="setups"?"":"hidden"}>
      <div class="s2p-panel">
        <div class="s2p-form-grid">
          <label>Universe
            <select data-bo-universe>
              <option value="nse_all" selected>ALL NSE Official Equities (~2,357)</option>
              <option value="nifty_leaders">Nifty 50 Core Leaders (16)</option>
              <option value="momentum_leaders">Momentum Leaders (14)</option>
              <option value="watchlist">My Saved Watchlist</option>
              <option value="custom">Custom / Paste Symbols</option>
            </select>
          </label>
          <label>Filter Symbol / Sector
            <input type="search" data-bo-q placeholder="e.g. HAL, Auto, Bank\u2026">
          </label>
          <label>Min Turnover
            <select data-bo-turn>
              <option value="0">All</option>
              <option value="2">\u20B92 Cr+</option>
              <option value="10" selected>\u20B910 Cr+</option>
              <option value="50">\u20B950 Cr+</option>
            </select>
          </label>
          <label>Market Cap
            <select data-bo-cap>
              <option value="all">All Caps</option>
              <option value="large">Large (1\u2013100)</option>
              <option value="mid">Mid (101\u2013250)</option>
              <option value="small">Small (251+)</option>
            </select>
          </label>
          <label>52W High
            <select data-bo-hi52>
              <option value="all">Any</option>
              <option value="-10">Within 10%</option>
              <option value="-20">Within 20%</option>
            </select>
          </label>
        </div>

        <div class="s2p-paste" data-bo-custom-wrap hidden style="margin-top:8px">
          <textarea data-bo-custom placeholder="Paste up to 2,500 NSE symbols (comma, space, or newline separated)\u2026"></textarea>
        </div>

        <div class="actions" style="margin-top:10px;justify-content:space-between;flex-wrap:wrap">
          <div class="actions" style="flex-wrap:wrap">
            <button type="button" class="primary" data-bo-scan>Run S2P Bar Scan</button>
            <button type="button" data-bo-stop hidden>Stop Scan</button>
            <button type="button" data-bo-show-snap>Instant NSE View</button>
            <button type="button" data-bo-export>Export CSV</button>
          </div>
          <span class="s2p-meta" data-bo-scan-status>Loading full NSE universe\u2026</span>
        </div>
        <div class="s2p-progress" data-bo-prog hidden><i style="width:0%"></i></div>

        <div class="s2p-chips" style="margin-top:10px" role="group" aria-label="Quick filters" data-bo-chips></div>
      </div>
      <div data-bo-scan-out></div>
    </div>

    <div data-bo-panel="plan" ${Y==="plan"?"":"hidden"}>
      <div data-bo-plan-out></div>
    </div>

    <div data-bo-panel="tracker" ${Y==="tracker"?"":"hidden"}>
      <div class="s2p-panel">
        <div class="s2p-panel-head">
          <h2>S2P Runner Tracker (Paper &amp; Manual Positions)</h2>
          <div class="actions">
            <button type="button" data-tr-refresh>Refresh Prices</button>
            <button type="button" data-tr-export>Export JSON</button>
            <label class="button" style="cursor:pointer;margin:0">Import JSON<input type="file" accept="application/json" data-tr-import hidden></label>
          </div>
        </div>
        <p class="small muted" style="margin:0 0 10px">Synced across PC &amp; phone via Samatva cloud sync (<code>samatva:s2p-tracker:v1</code>). Track post-<strong>2026-12-17</strong> paper trades. Each position counts <strong>once</strong> after combining 75% and 25% legs. Zero real orders are placed.</p>
        <form class="s2p-form-grid" data-tr-add>
          <label>Symbol<input name="symbol" placeholder="e.g. HAL" required maxlength="25"></label>
          <label>Entry Date<input name="entryDate" type="date" value="${Lt()}" required></label>
          <label>Entry \u20B9<input name="entryPrice" type="number" step="0.01" min="0.01" placeholder="100.00" required></label>
          <label>Shares<input name="shares" type="number" step="1" min="1" placeholder="100" required></label>
          <label>Hard Stop \u20B9<input name="stopLoss" type="number" step="0.01" min="0.01" placeholder="93.00" required></label>
          <label>Runner Trail
            <select name="trailMode">
              <option value="L10" selected>L10 \xB7 10-Day Low</option>
              <option value="ATR3">ATR3 \xB7 3\xD7ATR14</option>
            </select>
          </label>
          <button type="submit" class="primary" style="height:36px">+ Add Position</button>
        </form>
      </div>
      <div class="s2p-kpis" data-tr-kpis></div>
      <div data-tr-inline></div>
      <div data-tr-list></div>
    </div>
  </section>`;let U=r.root.querySelector("[data-bo-focus-form]"),J=r.root.querySelector("[data-bo-universe]"),ft=r.root.querySelector("[data-bo-q]"),At=r.root.querySelector("[data-bo-turn]"),wt=r.root.querySelector("[data-bo-cap]"),i=r.root.querySelector("[data-bo-hi52]"),h=r.root.querySelector("[data-bo-custom-wrap]"),L=r.root.querySelector("[data-bo-custom]"),N=r.root.querySelector("[data-bo-scan]"),D=r.root.querySelector("[data-bo-stop]"),Z=r.root.querySelector("[data-bo-show-snap]"),at=r.root.querySelector("[data-bo-export]"),lt=r.root.querySelector("[data-bo-scan-status]"),dt=r.root.querySelector("[data-bo-prog]"),j=dt.querySelector("i"),Rt=r.root.querySelector("[data-bo-chips]"),_=r.root.querySelector("[data-bo-scan-out]"),B=r.root.querySelector("[data-bo-plan-out]"),x=r.root.querySelector("[data-tr-kpis]"),w=r.root.querySelector("[data-tr-inline]"),T=r.root.querySelector("[data-tr-list]"),F=r.root.querySelector("[data-tr-add]");function Ht(e){let s=r.root.querySelector("[data-bo-conv-link]"),d=r.root.querySelector("[data-bo-chart-link]");s&&(s.href=`#conviction?view=check&symbol=${encodeURIComponent(e)}`),d&&(d.href=`#technicals?symbol=${encodeURIComponent(e)}`)}function Et(e){Y=e,r.root.querySelectorAll("[data-bo-tab]").forEach(s=>s.setAttribute("aria-selected",String(s.dataset.boTab===e))),r.root.querySelectorAll("[data-bo-panel]").forEach(s=>{s.hidden=s.dataset.boPanel!==e})}function pt(e){Et(e),e==="plan"&&(!Ct||Ct.symbol!==f)?q(f):e==="tracker"?rt():e==="setups"&&Wt(_)}function V(){let e=G==="s2p"?[["all","All Scanned"],["e1","E1 Pass"],["BREAKOUT_20D","20D Breakout"],["PULLBACK_RECLAIM","Pullback Reclaim"],["L10_BREAK","10D Trail Break"],["EXTENDED","Extended"]]:[["all","All"],["fo","F&O Only"],["accum","Accum \u22652D"],["near10","Near 52W (10%)"],["long_buildup","Long Buildup"],["event","Event Risk"]];Rt.innerHTML=e.map(([s,d])=>`<button type="button" data-bo-chip="${s}" aria-pressed="${E===s}">${d}</button>`).join(""),Rt.querySelectorAll("[data-bo-chip]").forEach(s=>{s.onclick=()=>{E=s.dataset.boChip,y=1,V(),c()}})}function xt(e){return e==="watchlist"?Jt?.watchlist||["RELIANCE","TCS","INFY","HDFCBANK","ITC"]:e==="custom"?Vt(L.value,2500):ct?.baskets?.[e]?ct.baskets[e]:oe[e]?.symbols?oe[e].symbols:(z?.rows||[]).map(s=>s.symbol)}async function Ut(){let[e,s]=await Promise.allSettled([se(),ae()]);if(r.valid()){if(e.status==="fulfilled"&&e.value?.catalog){ct=e.value;let d=J.value||"nse_all",a={};for(let l of ct.catalog)(a[l.category]||=[]).push(l);let u="";for(let[l,v]of Object.entries(a))u+=`<optgroup label="${S(l)}">`+v.map(C=>`<option value="${S(C.id)}">${S(C.label)}</option>`).join("")+"</optgroup>";u+='<optgroup label="Custom"><option value="watchlist">My Saved Watchlist</option><option value="custom">Custom / Paste Any Symbols</option></optgroup>',J.innerHTML=u,J.value=[...J.options].some(l=>l.value===d)?d:"nse_all";let t=r.root.querySelector('[data-bo-tab="setups"]');t&&ct.totalNseCount&&(t.textContent=`Setups (${ct.totalNseCount.toLocaleString("en-IN")})`)}s.status==="fulfilled"&&s.value?.rows?.length?(z=s.value,lt.textContent=`${z.rows.length.toLocaleString("en-IN")} NSE stocks loaded (${z.date||"latest"}) \xB7 Pick any universe or click Run S2P Bar Scan`,G==="snapshot"&&c()):G==="snapshot"&&(lt.textContent="NSE snapshot unavailable \u2014 pick a basket and click Run S2P Bar Scan.",c())}}async function ut(){if(Array.isArray(tt)&&tt.length>=70)return tt;try{let e=await Pt("history?symbol=NIFTY500&range=1y");if(Array.isArray(e?.bars)&&e.bars.length>=70)return tt=e.bars,tt}catch{}try{let e=await Pt("history?symbol=NIFTY&range=1y");if(Array.isArray(e?.bars)&&e.bars.length>=70)return tt=e.bars,tt}catch{}return[]}function gt(){let e=z?.rows||[],s=J.value,d=s!=="nse_all"?new Set(xt(s)):null,a=(ft.value||"").trim().toUpperCase(),u=Number(At.value||0),t=wt.value,l=i.value,v=e.filter(n=>!(d&&!d.has(n.symbol)||a&&!(n.symbol.includes(a)||String(n.sector||"").toUpperCase().includes(a))||(n.turnoverCr||0)<u||t!=="all"&&n.cap!==t||l!=="all"&&(!m(n.from52wHighPct)||n.from52wHighPct<Number(l))||E==="fo"&&!n.futuresRegime||E==="accum"&&(n.accumulationStreak||0)<2||E==="near10"&&(!m(n.from52wHighPct)||n.from52wHighPct<-10)||E==="long_buildup"&&n.futuresRegime!=="Long buildup"||E==="event"&&!n.upcomingEvent)),{key:C,dir:W}=O;return v.sort((n,k)=>{let g=n[C],P=k[C];return typeof g=="string"||typeof P=="string"?String(g||"").localeCompare(String(P||""))*W:((m(g)?g:-1e12)-(m(P)?P:-1e12))*W}),v}function p(){let e=(ft.value||"").trim().toUpperCase(),s=A.filter(t=>e&&!t.symbol.includes(e)?!1:E==="e1"?t.e1Pass===!0:E!=="all"?t.setup===E:!0),d={BREAKOUT_20D:0,PULLBACK_RECLAIM:1,E1_READY:2,CONSOLIDATING:3,EXTENDED:4,BELOW_EMA20:5,L10_BREAK:6,DATA_NA:7},{key:a,dir:u}=O;return s.sort((t,l)=>a==="symbol"?t.symbol.localeCompare(l.symbol)*u:a==="rs63"?((t.metrics?.rs63??-999)-(l.metrics?.rs63??-999))*u:a==="rvol20"?((t.metrics?.rvol20??-1)-(l.metrics?.rvol20??-1))*u:a==="extAtr"?(Math.abs(t.metrics?.extAtr??99)-Math.abs(l.metrics?.extAtr??99))*u:((d[t.setup]??9)-(d[l.setup]??9))*u||(l.metrics?.rs63??-999)-(t.metrics?.rs63??-999)),s}function c(){if(G==="snapshot"){if(!z?.rows?.length){_.innerHTML=Ft("Loading all ~2,357 NSE equities\u2026");return}let e=gt(),s=Math.max(1,Math.ceil(e.length/nt));y=Math.max(1,Math.min(s,y));let d=e.slice((y-1)*nt,y*nt);if(!d.length){_.innerHTML=Dt("No NSE stocks match your filters.");return}let a=(t,l,v=!1)=>`<th data-bsort="${l}" class="${v?"num":""}">${t}<span class="s2p-sort-ind">${O.key===l?O.dir>0?"\u25B2":"\u25BC":""}</span></th>`,u=d.map(t=>{let l=m(t.change)?t.change>0?"positive":t.change<0?"negative":"":"";return`<tr data-pick="${S(t.symbol)}">
          <td><strong>${S(t.symbol)}</strong></td>
          <td>${S(t.sector||"\u2014")}</td>
          <td class="num">${m(t.capRank)?"#"+t.capRank:"\u2014"}</td>
          <td class="num">${$(t.close)}</td>
          <td class="num ${l}">${Tt(t.change,"%")}</td>
          <td class="num">\u20B9${re(t.turnoverCr,1)}</td>
          <td class="num">${m(t.from52wHighPct)?Tt(t.from52wHighPct,"%",1):"\u2014"}</td>
          <td class="num">${m(t.relativeTurnover)?t.relativeTurnover.toFixed(2)+"\xD7":"\u2014"}</td>
          <td class="num">${m(t.deliveryPct)?t.deliveryPct.toFixed(1)+"%":"\u2014"}</td>
          <td class="num">${t.accumulationStreak?t.accumulationStreak+"D":"\u2014"}</td>
          <td>${S(t.futuresRegime||"\u2014")}</td>
          <td><button type="button">Plan &amp; Chart</button></td>
        </tr>`}).join("");_.innerHTML=`<div class="s2p-panel">
        <div class="s2p-panel-head">
          <h3>Instant NSE Market Directory (${e.length.toLocaleString("en-IN")} matched \xB7 Page ${y}/${s})</h3>
          <span class="s2p-meta">Click any row for S2P Plan &amp; Chart, or click "Run S2P Bar Scan" for full EMA20/RS63/L10 rules</span>
        </div>
        <div class="s2p-scroll-shell">
          ${Kt("Swipe / drag sideways \xB7 Click header to sort")}
          <div class="table-wrap keep-key s2p-table-wrap"><table>
            <thead><tr>
              ${a("Stock","symbol")}
              ${a("Sector","sector")}
              ${a("Rank","capRank",!0)}
              ${a("Close","close",!0)}
              ${a("1D %","change",!0)}
              ${a("Turnover Cr","turnoverCr",!0)}
              ${a("vs 52W Hi","from52wHighPct",!0)}
              ${a("Rel Turn","relativeTurnover",!0)}
              ${a("Deliv %","deliveryPct",!0)}
              <th class="num">Accum</th>
              ${a("Futures OI","futuresRegime")}
              <th>Action</th>
            </tr></thead>
            <tbody>${u}</tbody>
          </table></div>
        </div>
        <div class="s2p-pager">
          <span>Showing ${(y-1)*nt+1}\u2013${Math.min(y*nt,e.length)} of ${e.length.toLocaleString("en-IN")}</span>
          <div class="actions">
            <button type="button" data-bp="-1" ${y<=1?"disabled":""}>\u2039 Prev</button>
            <button type="button" data-bp="1" ${y>=s?"disabled":""}>Next \u203A</button>
          </div>
        </div>
      </div>`}else{let e=p(),s=Math.max(1,Math.ceil(e.length/nt));y=Math.max(1,Math.min(s,y));let d=e.slice((y-1)*nt,y*nt);if(!d.length){_.innerHTML=Dt("No scanned S2P rows match your filter yet.");return}let a=(t,l,v=!1)=>`<th data-bsort="${l}" class="${v?"num":""}">${t}<span class="s2p-sort-ind">${O.key===l?O.dir>0?"\u25B2":"\u25BC":""}</span></th>`,u=d.map(t=>{let l=t.levels||{},v=t.metrics||{},C=t.e1Pass===!0?'<span class="pill good">PASS</span>':t.e1Pass===!1?'<span class="pill bad">FAIL</span>':'<span class="pill">N/A</span>',W=m(v.dayChgPct)?v.dayChgPct>0?"positive":v.dayChgPct<0?"negative":"":"";return`<tr data-pick="${S(t.symbol)}">
          <td><strong>${S(t.symbol)}</strong></td>
          <td><span class="pill ${S(t.statusTone||"")}">${S(t.setupLabel)}</span></td>
          <td>${C}</td>
          <td class="num">${$(l.close)}</td>
          <td class="num ${W}">${Tt(v.dayChgPct,"%")}</td>
          <td class="num ${m(v.rs63)?v.rs63>0?"positive":"negative":""}">${Tt(v.rs63," pp",1)}</td>
          <td class="num">${m(v.rvol20)?v.rvol20.toFixed(2)+"\xD7":"\u2014"}</td>
          <td class="num">${m(v.extAtr)?v.extAtr.toFixed(1)+"\xD7":"\u2014"}</td>
          <td class="num">${$(l.pivot20)}</td>
          <td class="num negative">${$(l.hardStop)}</td>
          <td class="num positive">${$(l.l10Trail)}</td>
          <td class="num">${$(l.atr3Trail)}</td>
          <td><button type="button">Plan</button></td>
        </tr>`}).join("");_.innerHTML=`<div class="s2p-panel">
        <div class="s2p-panel-head">
          <h3>Deep S2P Bar Scan (${e.length} matched / ${A.length} scanned \xB7 Page ${y}/${s})</h3>
          <span class="s2p-meta">Click any row for hollow-candle chart &amp; 75/25 plan</span>
        </div>
        <div class="s2p-scroll-shell">
          ${Kt("Swipe / drag sideways \xB7 Click header to sort")}
          <div class="table-wrap keep-key s2p-table-wrap"><table>
            <thead><tr>
              ${a("Stock","symbol")}
              ${a("Setup","rank")}
              <th>E1 Gate</th>
              <th class="num">Close</th><th class="num">Day %</th>
              ${a("RS63","rs63",!0)}
              ${a("RVOL20","rvol20",!0)}
              ${a("Ext/ATR","extAtr",!0)}
              <th class="num">Pivot</th><th class="num">Hard Stop</th><th class="num">10D Trail</th><th class="num">3\xD7ATR</th><th>Open</th>
            </tr></thead>
            <tbody>${u}</tbody>
          </table></div>
        </div>
        <div class="s2p-pager">
          <span>Showing ${(y-1)*nt+1}\u2013${Math.min(y*nt,e.length)} of ${e.length}</span>
          <div class="actions">
            <button type="button" data-bp="-1" ${y<=1?"disabled":""}>\u2039 Prev</button>
            <button type="button" data-bp="1" ${y>=s?"disabled":""}>Next \u203A</button>
          </div>
        </div>
      </div>`}Wt(_),_.querySelectorAll("[data-bsort]").forEach(e=>{e.onclick=()=>{let s=e.dataset.bsort;O=O.key===s?{key:s,dir:-O.dir}:{key:s,dir:s==="symbol"||s==="sector"||s==="capRank"||s==="rank"||s==="extAtr"?1:-1},c()}}),_.querySelectorAll("[data-bp]").forEach(e=>{e.onclick=()=>{y+=Number(e.dataset.bp),c()}}),_.querySelectorAll("[data-pick]").forEach(e=>{e.onclick=()=>{q(e.dataset.pick)}})}async function b(){if(M)return;let e=J.value,s=xt(e);if(e==="nse_all"&&z?.rows?.length){let t=gt().map(l=>l.symbol);t.length&&(s=t)}if(!s.length){Q("No symbols in the selected universe / filters.");return}M=!0,H=!1,G="s2p",E="all",O={key:"rank",dir:1},y=1,A=[],V(),N.disabled=!0,D.hidden=!1,dt.hidden=!1,j.style.width="0%",lt.textContent=`Loading benchmark & scanning ${s.length} symbols\u2026`;let d=await ut(),a=0,u=6;for(let t=0;t<s.length&&!(H||!r.valid());t+=u){let l=s.slice(t,t+u),v=await Promise.all(l.map(async g=>{try{let P=await Pt("history?"+new URLSearchParams({symbol:g,range:"1y"}));return qt({symbol:g,dailyBars:P?.bars||[],benchBars:d})}catch{return qt({symbol:g,dailyBars:[],benchBars:d})}}));if(H||!r.valid())break;A.push(...v),a+=l.length;let C=Math.round(a/s.length*100);j.style.width=C+"%";let W=A.filter(g=>g.e1Pass===!0).length,n=A.filter(g=>g.setup==="BREAKOUT_20D").length,k=A.filter(g=>g.setup==="PULLBACK_RECLAIM").length;lt.textContent=`${a}/${s.length} (${C}%) \xB7 ${W} E1 pass \xB7 ${n} breakouts \xB7 ${k} pullbacks`,(a===l.length||a%24===0||a===s.length)&&c()}M=!1,N.disabled=!1,D.hidden=!0,H&&(lt.textContent+=" \xB7 Stopped by user"),c()}async function q(e){let s=Vt(e,1)[0];if(!s)return;f=s,U.elements.symbol.value=s,Ht(s),Et("plan");let d=++o;et?.(),et=null,B.innerHTML=Ft(`Loading daily chart & S2P 75/25 plan for ${s}\u2026`);let[a,u]=await Promise.all([Pt("history?"+new URLSearchParams({symbol:s,range:"1y"})).catch(X=>({error:X?.message||"Failed to load history"})),ut()]);if(!r.valid()||d!==o)return;if(a?.error||!Array.isArray(a?.bars)||a.bars.length<2){B.innerHTML=Yt(a?.error||`No daily history available for ${s}.`);return}let t=qt({symbol:s,dailyBars:a.bars,benchBars:u});Ct=t;let l=t.levels;if(!l){B.innerHTML=Dt(t.headline);return}let v=1e5,C=1.5,W=Math.max(.01,l.close-l.hardStop),n=Math.max(2,Math.min(Math.floor(v/l.close),Math.floor(v*C/100/W))),k=Number((l.close*1.12).toFixed(2)),g=t.statusTone==="good"?"tone-good":t.statusTone==="bad"?"tone-bad":"tone-warn";B.innerHTML=`
      <div class="s2p-verdict ${g}">
        <div>
          <div class="s2p-verdict-title">
            <h2>${S(t.symbol)}</h2>
            <span class="s2p-verdict-px">${$(l.close)}</span>
            <span class="pill ${S(t.statusTone||"")}">${S(t.statusLabel)}</span>
            <span class="pill">${S(t.setupLabel)}</span>
          </div>
          <p>${S(t.headline)}</p>
          <div class="s2p-meta" style="margin-top:4px">Completed close ${S(t.asOf)} \xB7 E1_TrendRS: ${t.e1Pass===!0?'<strong class="positive">PASS (3/3)</strong>':t.e1Pass===!1?'<strong class="negative">FAIL</strong>':"PARTIAL DATA"} \xB7 RS63 ${Tt(t.metrics?.rs63," pp",1)} \xB7 RVOL20 ${m(t.metrics?.rvol20)?t.metrics.rvol20.toFixed(2)+"\xD7":"\u2014"}</div>
        </div>
        <div class="actions">
          <a class="button" href="#conviction?view=check&symbol=${encodeURIComponent(t.symbol)}">Full Checklist \u2197</a>
          <a class="button" href="#technicals?symbol=${encodeURIComponent(t.symbol)}">Full Studio Chart \u2197</a>
        </div>
      </div>

      <div class="s2p-grid-2" style="margin-top:12px">
        <div class="s2p-panel">
          <div class="s2p-panel-head"><h3>Hollow-Candle S2P Chart</h3><span class="s2p-meta">Purple: EMA20 \xB7 Blue: Pivot \xB7 Green: L10 \xB7 Red: Stop</span></div>
          <div data-bo-chart></div>
          <div class="s2p-level-strip">
            <span class="s2p-level-pill">Pivot 20D: <strong>${$(l.pivot20)}</strong></span>
            <span class="s2p-level-pill">EMA 20: <strong>${$(l.ema20)}</strong></span>
            <span class="s2p-level-pill">Hard Stop: <strong class="negative">${$(l.hardStop)}</strong></span>
            <span class="s2p-level-pill">10D Low (L10): <strong class="positive">${$(l.l10Trail)}</strong></span>
            <span class="s2p-level-pill">3\xD7ATR14: <strong>${$(l.atr3Trail)}</strong></span>
          </div>
        </div>

        <div class="s2p-panel">
          <div class="s2p-panel-head"><h3>75% / 25% S2P Plan &amp; Sizing</h3><span class="s2p-meta">Counts as 1 trade</span></div>
          <div class="s2p-form-grid" data-calc-form>
            <label>Capital \u20B9<input type="number" name="capital" step="5000" min="1000" value="${v}"></label>
            <label>Max Risk %<input type="number" name="riskPct" step="0.25" min="0.25" max="10" value="${C}"></label>
            <label>Entry Price \u20B9<input type="number" name="entryPrice" step="0.01" min="0.01" value="${l.close}"></label>
            <label>Hard Stop \u20B9<input type="number" name="stopLoss" step="0.01" min="0.01" value="${l.hardStop}"></label>
            <label>Whole Shares<input type="number" name="shares" step="1" min="1" value="${n}"></label>
            <label>Ordinary Exit \u20B9<input type="number" name="exitPrice" step="0.01" min="0.01" value="${k}"></label>
            <label>Runner Trail
              <select name="trailMode">
                <option value="L10" selected>L10 \xB7 10-Day Low (${$(l.l10Trail)})</option>
                <option value="ATR3">ATR3 \xB7 3\xD7ATR14 (${$(l.atr3Trail)})</option>
              </select>
            </label>
            <label>Cost (bp RT)<input type="number" name="bp" step="5" min="0" max="200" value="40"></label>
          </div>
          <div class="actions" style="margin-top:8px"><button type="button" data-calc-auto>Auto-Size Shares from Risk %</button></div>
          <div class="s2p-split-visual" style="margin-top:12px"><div class="s75"></div><div class="s25"></div></div>
          <div data-calc-out style="margin-top:8px"></div>
          <div class="actions" style="margin-top:12px">
            <button type="button" class="primary" data-plan-save>+ Save to Runner Tracker</button>
          </div>
        </div>
      </div>`;let P=B.querySelector("[data-bo-chart]");et=ne(P,t.bars,{symbol:t.symbol,levels:l,trailMode:"L10"});let R=B.querySelector("[data-calc-form]"),Bt=B.querySelector("[data-calc-out]"),ht=R.querySelector('[name="trailMode"]');function Ot(){let X=Number(R.querySelector('[name="entryPrice"]').value),St=Number(R.querySelector('[name="stopLoss"]').value),$t=Number(R.querySelector('[name="shares"]').value),kt=Number(R.querySelector('[name="exitPrice"]').value),yt=Number(R.querySelector('[name="bp"]').value),Nt=ht.value;et?.setTrailMode?.(Nt);let st=jt({shares:$t,entryPrice:X,stopLoss:St,exitPrice:kt,e1Pass:t.e1Pass===!0,roundTripBp:yt});if(!st.valid){Bt.innerHTML='<p class="small muted">Enter valid positive prices and shares.</p>';return}let le=Nt==="ATR3"?l.atr3Trail:l.l10Trail;Bt.innerHTML=`
        <div class="s2p-kpis">
          <div class="s2p-kpi"><small>Sell at Exit (75%)</small><strong>${st.sellShares} sh</strong><span>Cash ${$(st.cashReleased,0)}</span></div>
          <div class="s2p-kpi"><small>Keep Runner (25%)</small><strong class="positive">${st.keepShares} sh</strong><span>${Nt} ${$(le)}</span></div>
          <div class="s2p-kpi"><small>Locked Leg P&amp;L</small><strong class="${st.lockedPnl>=0?"positive":"negative"}">${$(st.lockedPnl,0)}</strong><span>After ${yt} bp RT</span></div>
          <div class="s2p-kpi"><small>Max Risk (100%)</small><strong class="negative">${m(st.totalRiskRs)?$(st.totalRiskRs,0):"\u2014"}</strong><span>Runner cost ${$(st.capitalInRunner,0)}</span></div>
        </div>
        <p class="small muted" style="margin:8px 0 0">${S(st.reason)}</p>`}B.querySelector("[data-calc-auto]").onclick=()=>{let X=Math.max(1e3,Number(R.querySelector('[name="capital"]').value)||1e5),St=Math.max(.1,Number(R.querySelector('[name="riskPct"]').value)||1.5),$t=Number(R.querySelector('[name="entryPrice"]').value)||l.close,kt=Number(R.querySelector('[name="stopLoss"]').value)||l.hardStop,yt=Math.max(.01,$t-kt),Nt=Math.max(1,Math.min(Math.floor(X/$t),Math.floor(X*St/100/yt)));R.querySelector('[name="shares"]').value=String(Nt),Ot()},R.querySelectorAll("input, select").forEach(X=>{X.oninput=Ot,X.onchange=Ot}),Ot(),B.querySelector("[data-plan-save]").onclick=()=>{let X=bt(),St=Number(R.querySelector('[name="entryPrice"]').value)||l.close,$t=Number(R.querySelector('[name="stopLoss"]').value)||l.hardStop,kt=Math.max(1,Math.floor(Number(R.querySelector('[name="shares"]').value)||1)),yt=ht.value||"L10";X.unshift({id:"s2p_"+Date.now()+"_"+Math.random().toString(36).slice(2,6),symbol:t.symbol,entryDate:t.asOf||Lt(),entryPrice:St,shares:kt,stopLoss:$t,trailMode:yt,stage:"OPEN",sell75Shares:0,sell75Price:0,sell75Date:"",runnerExitPrice:0,runnerExitDate:"",peakClose:St,source:"paper"}),Mt(X),Q(`Saved ${t.symbol} (${kt} sh, ${yt}) to Runner Tracker.`),pt("tracker")}}function mt(){if(!K){w.innerHTML="";return}let e=bt().find(l=>l.id===K.id);if(!e){K=null,w.innerHTML="";return}let s=vt.get(e.symbol),d=s?.levels?.close||e.entryPrice,a=K.mode==="promote",u=Math.max(0,e.shares-(e.sell75Shares||0)),t=a?`Promote ${e.symbol} \u2014 Sell 75% / Keep 25% Runner`:`Close ${e.symbol} \u2014 Exit Remaining ${u} Shares`;w.innerHTML=`<div class="s2p-inline-box">
      <div class="s2p-panel-head" style="margin-bottom:8px"><h3>${S(t)}</h3><button type="button" data-il-cancel>Cancel</button></div>
      <form class="s2p-form-grid" data-il-form>
        <label>Execution Price \u20B9<input name="price" type="number" step="0.01" min="0.01" value="${d}" required></label>
        <label>Date<input name="date" type="date" value="${s?.asOf||Lt()}" required></label>
        <button type="submit" class="primary" style="height:36px">${a?"Confirm 75/25 Split":"Confirm Close"}</button>
      </form>
    </div>`,w.querySelector("[data-il-cancel]").onclick=()=>{K=null,mt()},w.querySelector("[data-il-form]").onsubmit=l=>{l.preventDefault();let v=Number(l.target.elements.price.value),C=l.target.elements.date.value||Lt();if(!m(v)||v<=0){Q("Enter a valid price.");return}let W=bt(),n=W.find(k=>k.id===e.id);if(n){if(a){let k=jt({shares:n.shares,entryPrice:n.entryPrice,stopLoss:n.stopLoss,exitPrice:v,e1Pass:!0});if(k.keepShares<1){Q("Need at least 2 whole shares to split 75/25.");return}n.stage="RUNNER_25",n.sell75Shares=k.sellShares,n.sell75Price=v,n.sell75Date=C,n.peakClose=Math.max(n.entryPrice,v,d),Q(`Sold ${k.sellShares} sh @ ${$(v)}. Holding ${k.keepShares} runner sh.`)}else n.stage="CLOSED",n.runnerExitPrice=v,n.runnerExitDate=C,Q(`Closed ${n.symbol} @ ${$(v)}.`);Mt(W),K=null,rt()}}}async function rt(e=!1){let s=bt();if(mt(),!s.length){x.innerHTML="",T.innerHTML=Dt("No tracked positions yet. Add a paper trade above or save one from Plan & Chart.");return}let d=[...new Set(s.filter(n=>n.stage!=="CLOSED").map(n=>n.symbol))];if(d.length){let n=await ut(),k=e?d:d.filter(g=>!vt.has(g));if(k.length){T.innerHTML=Ft(`Refreshing ${k.length} tracked symbol${k.length>1?"s":""}\u2026`);for(let g=0;g<k.length;g+=4)await Promise.all(k.slice(g,g+4).map(async P=>{try{let R=await Pt("history?"+new URLSearchParams({symbol:P,range:"1y"}));vt.set(P,qt({symbol:P,dailyBars:R?.bars||[],benchBars:n}))}catch{vt.set(P,null)}}))}}if(!r.valid())return;let a=0,u=0,t=0,l=0,v=0,C=0,W=s.map(n=>{let k=vt.get(n.symbol)||null,g=n.stage==="CLOSED"?{label:"Closed",tone:"",detail:n.runnerExitDate||""}:te(n,k,n.trailMode),P=ee(n,k?.levels?.close,40);n.stage==="CLOSED"?(t++,m(P.pnl)&&P.pnl>0&&l++,v+=P.pnl||0):(n.stage==="RUNNER_25"?u++:a++,C+=P.pnl||0);let R=Math.max(0,(n.shares||0)-(n.sell75Shares||0)),Bt=m(P.pnl)?P.pnl>0?"positive":P.pnl<0?"negative":"":"",ht=[];return n.stage==="OPEN"?(ht.push(`<button type="button" data-tr-promote="${S(n.id)}">75/25</button>`),ht.push(`<button type="button" data-tr-close="${S(n.id)}">Close</button>`)):n.stage==="RUNNER_25"&&ht.push(`<button type="button" data-tr-close="${S(n.id)}">Exit 25%</button>`),ht.push(`<button type="button" data-tr-del="${S(n.id)}">\xD7</button>`),`<tr>
        <td><a href="#breakout-radar?view=plan&symbol=${encodeURIComponent(n.symbol)}" data-tr-plan="${S(n.symbol)}"><strong>${S(n.symbol)}</strong></a><br><span class="s2p-meta">${S(n.entryDate)}</span></td>
        <td><span class="pill ${S(g.tone||"")}">${S(g.label)}</span><br><span class="s2p-meta">${S(g.detail||"")}</span></td>
        <td class="num">${n.stage==="CLOSED"?`0/${n.shares}`:`${R}/${n.shares}`}</td>
        <td class="num">${$(n.entryPrice)}</td>
        <td class="num">${$(k?.levels?.close)}</td>
        <td class="num negative">${$(n.stopLoss)}</td>
        <td class="num positive">${m(g.trailLevel)?$(g.trailLevel):"\u2014"}<br><span class="s2p-meta">${S(n.trailMode||"L10")}</span></td>
        <td class="num ${Bt}"><strong>${m(P.pnl)?$(P.pnl,0):"\u2014"}</strong><br><span class="s2p-meta">${Tt(P.retPct,"%")}</span></td>
        <td><div class="actions" style="gap:4px;flex-wrap:nowrap">${ht.join("")}</div></td>
      </tr>`}).join("");x.innerHTML=`
      <div class="s2p-kpi"><small>Open Full</small><strong>${a}</strong><span>Waiting for exit/stop</span></div>
      <div class="s2p-kpi"><small>Active 25% Runners</small><strong class="positive">${u}</strong><span>Trailing L10 / ATR3</span></div>
      <div class="s2p-kpi"><small>Closed Trades</small><strong>${t}</strong><span>${t?`${(l/t*100).toFixed(1)}% win (${l}/${t})`:"Single-count per entry"}</span></div>
      <div class="s2p-kpi"><small>Realized P&amp;L</small><strong class="${v>=0?"positive":"negative"}">${$(v,0)}</strong><span>40 bp RT assumed</span></div>
      <div class="s2p-kpi"><small>Open MTM P&amp;L</small><strong class="${C>=0?"positive":"negative"}">${$(C,0)}</strong><span>Latest EOD marks</span></div>`,T.innerHTML=`<div class="s2p-panel">
      <div class="s2p-scroll-shell">
        ${Kt("Swipe / drag sideways")}
        <div class="table-wrap keep-key s2p-table-wrap"><table>
          <thead><tr><th>Symbol</th><th>S2P Status</th><th class="num">Qty Rem</th><th class="num">Entry</th><th class="num">Close</th><th class="num">Hard Stop</th><th class="num">Trail Level</th><th class="num">Total P&amp;L</th><th>Actions</th></tr></thead>
          <tbody>${W}</tbody>
        </table></div>
      </div>
    </div>`,Wt(T),T.querySelectorAll("[data-tr-plan]").forEach(n=>{n.onclick=k=>{k.preventDefault(),q(n.dataset.trPlan)}}),T.querySelectorAll("[data-tr-promote]").forEach(n=>{n.onclick=()=>{K={id:n.dataset.trPromote,mode:"promote"},mt()}}),T.querySelectorAll("[data-tr-close]").forEach(n=>{n.onclick=()=>{K={id:n.dataset.trClose,mode:"close"},mt()}}),T.querySelectorAll("[data-tr-del]").forEach(n=>{n.onclick=async()=>{await Gt("Remove tracked position?","This removes the position from your S2P Runner Tracker.")&&(Mt(bt().filter(g=>g.id!==n.dataset.trDel)),K?.id===n.dataset.trDel&&(K=null),rt())}})}r.root.querySelectorAll("[data-bo-tab]").forEach(e=>{e.onclick=()=>pt(e.dataset.boTab)}),U.onsubmit=e=>{e.preventDefault(),q(U.elements.symbol.value)},J.onchange=()=>{h.hidden=J.value!=="custom",y=1,G==="snapshot"&&c()},[ft,At,wt,i].forEach(e=>{e.addEventListener(e.tagName==="INPUT"?"input":"change",()=>{y=1,c()})}),N.onclick=()=>{b()},D.onclick=()=>{H=!0},Z.onclick=()=>{G="snapshot",E="all",O={key:"turnoverCr",dir:-1},y=1,dt.hidden=!0,V(),c()},at.onclick=()=>{if(G==="snapshot"){let e=gt(),s=["Symbol","Sector","Cap","CapRank","Close","ChangePct","TurnoverCr","From52wHighPct","RelTurnover","DeliveryPct","FuturesRegime"],d=e.map(a=>[a.symbol,a.sector||"",a.cap||"",a.capRank??"",a.close??"",a.change??"",a.turnoverCr??"",a.from52wHighPct??"",a.relativeTurnover??"",a.deliveryPct??"",a.futuresRegime||""].map(u=>`"${String(u).replace(/"/g,'""')}"`).join(","));_t("samatva-nse-setups.csv",[s.join(","),...d].join(`\r
`),"text/csv;charset=utf-8")}else{let e=p(),s=["Symbol","AsOf","Setup","E1_Pass","Close","DayPct","RS63_pp","RVOL20","Ext_ATR","Pivot20","HardStop","L10_Trail","ATR3_Trail"],d=e.map(a=>[a.symbol,a.asOf||"",a.setupLabel,a.e1Pass===null?"NA":a.e1Pass?"PASS":"FAIL",a.levels?.close??"",a.metrics?.dayChgPct??"",a.metrics?.rs63??"",a.metrics?.rvol20??"",a.metrics?.extAtr??"",a.levels?.pivot20??"",a.levels?.hardStop??"",a.levels?.l10Trail??"",a.levels?.atr3Trail??""].map(u=>`"${String(u).replace(/"/g,'""')}"`).join(","));_t("samatva-s2p-bar-scan.csv",[s.join(","),...d].join(`\r
`),"text/csv;charset=utf-8")}},F.onsubmit=e=>{e.preventDefault();let s=Vt(F.elements.symbol.value,1)[0],d=Number(F.elements.entryPrice.value),a=Math.floor(Number(F.elements.shares.value)),u=Number(F.elements.stopLoss.value);if(!s||!m(d)||d<=0||a<1||!m(u)||u<=0){Q("Check symbol, entry price, shares, and stop loss.");return}let t=bt();t.unshift({id:"s2p_"+Date.now()+"_"+Math.random().toString(36).slice(2,6),symbol:s,entryDate:F.elements.entryDate.value||Lt(),entryPrice:d,shares:a,stopLoss:u,trailMode:F.elements.trailMode.value||"L10",stage:"OPEN",sell75Shares:0,sell75Price:0,sell75Date:"",runnerExitPrice:0,runnerExitDate:"",peakClose:d,source:"paper"}),Mt(t),F.reset(),F.elements.entryDate.value=Lt(),Q(`Added ${s} to S2P Runner Tracker.`),rt(!0)},r.root.querySelector("[data-tr-refresh]").onclick=()=>{rt(!0)},r.root.querySelector("[data-tr-export]").onclick=()=>_t("samatva-s2p-tracker.json",bt(),"application/json"),r.root.querySelector("[data-tr-import]").onchange=async e=>{let s=e.target.files?.[0];if(s)try{let d=JSON.parse(await s.text());if(!Array.isArray(d))throw new Error("Expected a JSON array.");let a=d.filter(u=>u&&typeof u.symbol=="string"&&m(Number(u.entryPrice))&&Number(u.shares)>=1);Mt(a),Q(`Imported ${a.length} positions.`),rt(!0)}catch(d){Q("Import failed: "+(d?.message||"invalid JSON"))}},V(),Ut(),Y==="plan"?await q(f):Y==="tracker"&&await rt()}export{be as breakoutLab};
