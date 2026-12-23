import * as U from '/ui.js';
import * as D from '/data.js';
import { singularityOffload } from '/compute-client.js';

const PAPER_KEY = 'equora:singularity-paper:v1';
const fin = (x) => typeof x === 'number' && Number.isFinite(x);
const fmtNum = (x, d = 2) => (fin(x) ? x.toFixed(d) : '—');
const fmtPct = (x, d = 2) => (fin(x) ? `${x > 0 ? '+' : ''}${x.toFixed(d)}%` : '—');
const fmtProb = (x) => (fin(x) ? `${(x * 100).toFixed(1)}%` : '—');
const fmtInr = (x) => (fin(x) ? `₹${Math.round(x).toLocaleString('en-IN')}` : '—');

function loadPaperState() {
  try {
    const raw = JSON.parse(localStorage.getItem(PAPER_KEY) || 'null');
    if (raw && raw.executionMode === 'SIMULATED_PAPER_ONLY') return raw;
  } catch {}
  return {
    executionMode: 'SIMULATED_PAPER_ONLY',
    liveBrokerRouting: false,
    initialCapital: 500000,
    cash: 500000,
    peakEquity: 500000,
    currentDrawdownPct: 0,
    killSwitchActive: false,
    strategySuspended: false,
    suspensionReason: null,
    config: { maxDrawdownSuspendPct: 10, maxSinglePositionPct: 25, maxPortfolioExposurePct: 90, slippageBps: 5, costConfig: {} },
    seenOrderIds: [],
    orders: [],
    positions: {},
    closedTrades: [],
    auditLog: [{ ts: new Date().toISOString(), event: 'ENGINE_INIT', detail: 'Simulated capital ₹500,000' }],
  };
}

function savePaperState(st) {
  try { localStorage.setItem(PAPER_KEY, JSON.stringify(st)); } catch {}
}

/**
 * Interactive 3D orthographic/perspective Canvas plot for genuine Stop% x Target% x Net EV% points.
 */
function mount3DSurfaceCanvas(canvas, surface3D) {
  if (!canvas || !surface3D?.points?.length) return () => {};
  const ctx = canvas.getContext('2d');
  const pts = surface3D.points;
  let yaw = 0.65;
  let pitch = 0.52;
  let dragging = false;
  let lastX = 0, lastY = 0;

  const stops = pts.map((p) => p.stopPct);
  const targets = pts.map((p) => p.targetPct);
  const evs = pts.map((p) => p.netEvPct);
  const minS = Math.min(...stops), maxS = Math.max(...stops, minS + 0.5);
  const minT = Math.min(...targets), maxT = Math.max(...targets, minT + 0.5);
  const minE = Math.min(...evs, -1), maxE = Math.max(...evs, 1);

  const norm = (v, lo, hi) => ((v - lo) / Math.max(1e-6, hi - lo)) * 2 - 1;

  function draw() {
    const cs = getComputedStyle(document.documentElement);
    const ink = cs.getPropertyValue('--ab-ink-primary').trim() || '#EDF1F7';
    const muted = cs.getPropertyValue('--ab-ink-muted').trim() || '#8492A8';
    const bull = cs.getPropertyValue('--ab-bull').trim() || '#34C78E';
    const bear = cs.getPropertyValue('--ab-bear').trim() || '#E8687D';
    const accent = cs.getPropertyValue('--ab-accent').trim() || '#D9B76F';

    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const project = (x, y, z) => {
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const x1 = x * cy - y * sy;
      const y1 = x * sy + y * cy;
      const z2 = z * cp - y1 * sp;
      const y2 = z * sp + y1 * cp;
      const scale = Math.min(w, h) * 0.28 * (2.6 / (3.2 + y2 * 0.35));
      return { sx: w / 2 + x1 * scale, sy: h / 2 - z2 * scale, depth: y2 };
    };

    // Draw 3D coordinate floor wireframe
    ctx.strokeStyle = muted;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 1;
    for (const g of [-1, -0.5, 0, 0.5, 1]) {
      const a = project(-1, g, -1), b = project(1, g, -1);
      ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
      const c = project(g, -1, -1), d = project(g, 1, -1);
      ctx.beginPath(); ctx.moveTo(c.sx, c.sy); ctx.lineTo(d.sx, d.sy); ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Sort 3D data stems painter's algorithm back-to-front
    const projected = pts.map((p) => {
      const x = norm(p.stopPct, minS, maxS);
      const y = norm(p.targetPct, minT, maxT);
      const z = norm(p.netEvPct, minE, maxE);
      const base = project(x, y, -1);
      const top = project(x, y, z);
      return { p, base, top };
    }).sort((a, b) => a.top.depth - b.top.depth);

    for (const { p, base, top } of projected) {
      const col = p.netEvPct > 0.2 ? bull : p.netEvPct < 0 ? bear : accent;
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(base.sx, base.sy); ctx.lineTo(top.sx, top.sy); ctx.stroke();

      ctx.globalAlpha = 0.95;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(top.sx, top.sy, 5.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = ink;
      ctx.font = '10px ui-monospace, monospace';
      ctx.fillText(fmtPct(p.netEvPct, 1), top.sx + 7, top.sy + 3);
    }

    ctx.fillStyle = muted;
    ctx.font = '11px Inter, sans-serif';
    ctx.fillText(`Drag to orbit · X: Stop (${fmtNum(minS, 1)}%..${fmtNum(maxS, 1)}%) · Y: Target (+${fmtNum(minT, 1)}%..+${fmtNum(maxT, 1)}%) · Z: Net EV%`, 10, h - 10);
  }

  const onDown = (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; };
  const onMove = (e) => {
    if (!dragging) return;
    yaw += (e.clientX - lastX) * 0.01;
    pitch = Math.max(0.1, Math.min(1.3, pitch + (e.clientY - lastY) * 0.01));
    lastX = e.clientX; lastY = e.clientY;
    draw();
  };
  const onUp = () => { dragging = false; };
  const onTheme = () => draw();

  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('aether-theme', onTheme);
  draw();

  return () => {
    canvas.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('aether-theme', onTheme);
  };
}

export async function singularityLab(ctx) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  let activeSymbol = params.get('symbol') || D.symbolValue('RELIANCE');
  let activeHorizon = 10;
  let paperState = loadPaperState();
  let surfaceCleanup = () => {};
  ctx.cleanup(() => surfaceCleanup());

  ctx.root.innerHTML = U.head('Project SINGULARITY · Advanced Intelligence Lab', 'Validated quantitative indicators, purged ML research, 3D optimization surface, isolated paper execution & read-only AI research') + `
    <section class="sing-shell">
      <div class="card pad sing-toolbar">
        <form id="sing-form" class="sing-bar-form">
          <label>NSE Symbol<input name="symbol" value="${U.esc(activeSymbol)}" maxlength="30" required></label>
          <label>Horizon
            <select name="horizon">
              <option value="5">5 Sessions</option>
              <option value="10" selected>10 Sessions</option>
              <option value="15">15 Sessions</option>
              <option value="20">20 Sessions</option>
              <option value="25">25 Sessions</option>
            </select>
          </label>
          <button type="submit" class="primary">Run SINGULARITY Suite</button>
        </form>

        <div class="sing-theme-lab" aria-label="EQUORA Theme Laboratory">
          <span class="muted">Theme Lab:</span>
          ${[
            ['dark', 'Dusk'],
            ['black', 'Black'],
            ['aurora', 'Aurora'],
            ['light', 'Canvas'],
            ['paper', 'Paper'],
          ].map(([k, lbl]) => `<button type="button" class="chip" data-sing-theme="${k}">${lbl}</button>`).join('')}
          <button type="button" class="chip" id="sing-cb-toggle">Colorblind Palette</button>
          <button type="button" class="chip" id="sing-motion-toggle">Reduced Motion</button>
        </div>
      </div>

      <div id="sing-content"></div>
    </section>
  `;

  const form = ctx.root.querySelector('#sing-form');
  const content = ctx.root.querySelector('#sing-content');

  ctx.root.querySelectorAll('[data-sing-theme]').forEach((btn) => {
    btn.onclick = () => {
      const targetBtn = document.querySelector(`[data-ab-theme="${btn.dataset.singTheme}"]`);
      if (targetBtn) targetBtn.click();
    };
  });

  const cbBtn = ctx.root.querySelector('#sing-cb-toggle');
  const syncCbBtn = () => cbBtn.classList.toggle('on', document.documentElement.dataset.cbPalette === 'cb');
  syncCbBtn();
  cbBtn.onclick = () => {
    const next = document.documentElement.dataset.cbPalette === 'cb' ? 'standard' : 'cb';
    document.documentElement.dataset.cbPalette = next;
    try { localStorage.setItem('equora:cb-palette', next); } catch {}
    syncCbBtn();
    window.dispatchEvent(new Event('aether-theme'));
  };

  const motBtn = ctx.root.querySelector('#sing-motion-toggle');
  const syncMotBtn = () => motBtn.classList.toggle('on', document.documentElement.dataset.motion === 'reduced');
  syncMotBtn();
  motBtn.onclick = () => {
    const next = document.documentElement.dataset.motion === 'reduced' ? 'normal' : 'reduced';
    document.documentElement.dataset.motion = next;
    try { localStorage.setItem('equora:motion', next); } catch {}
    syncMotBtn();
  };

  async function loadAll() {
    content.innerHTML = U.loading(`Computing SINGULARITY indicators, purged ML CV, 3D surface & AI synthesis for ${U.esc(activeSymbol)}…`);
    try {
      const d = await singularityOffload({ symbol: activeSymbol, horizon: activeHorizon });
      if (!ctx.valid()) return;
      renderDashboard(d);
    } catch (err) {
      if (!ctx.valid() || D.cancelled(err)) return;
      content.innerHTML = U.error(err);
    }
  }

  function renderPaperLedgerHtml(st) {
    const posList = Object.values(st.positions || {});
    return `
      <div class="sing-paper-banner${st.killSwitchActive ? ' killed' : ''}">
        <strong>SIMULATED PAPER EXECUTION ONLY · LIVE BROKER DISABLED</strong>
        <span>Cash: <b>${fmtInr(st.cash)}</b> · Drawdown: <b>${fmtNum(st.currentDrawdownPct, 2)}%</b> · Kill Switch: <b>${st.killSwitchActive ? 'ACTIVE (BLOCKED)' : 'ARMED / OFF'}</b></span>
      </div>
      <div class="sing-paper-controls">
        <button type="button" id="sing-kill-btn" class="${st.killSwitchActive ? '' : 'danger'}">${st.killSwitchActive ? 'Reset Kill Switch' : 'Activate Emergency Kill Switch'}</button>
        <button type="button" id="sing-reset-ledger">Reset Simulated Ledger</button>
      </div>
      <form id="sing-paper-order" class="planner-form">
        <div class="planner-fields">
          <label>Shares<input type="number" name="shares" min="1" step="1" required></label>
          <label>Hypothetical fill (₹)<input type="number" name="limit" min="0.01" step="any" required></label>
          <label>Stop (₹)<input type="number" name="stop" min="0.01" step="any" required></label>
          <label>Target (₹)<input type="number" name="target" min="0.01" step="any"></label>
          <label>Trailing stop (%)<input type="number" name="trailing" min="0.01" max="99.99" step="any"></label>
        </div>
        <div class="actions"><button id="sing-buy-sim">Simulate Order Fill (${U.esc(activeSymbol)})</button><span data-paper-status role="status"></span></div>
      </form>
      <div class="table-wrap"><table>
        <thead><tr><th>Open Paper Positions (${posList.length})</th><th class="num">Shares</th><th class="num">Entry ₹</th><th class="num">Stop ₹</th><th class="num">Target ₹</th><th class="num">Basis ₹</th></tr></thead>
        <tbody>${posList.length ? posList.map((p) => `<tr><td>${U.esc(p.symbol)}</td><td class="num">${p.shares}</td><td class="num">${fmtNum(p.entryPrice)}</td><td class="num">${fmtNum(p.stopPrice)}</td><td class="num">${fmtNum(p.targetPrice)}</td><td class="num">${fmtInr(p.costBasisInr)}</td></tr>`).join('') : '<tr><td colspan="6" class="muted">No open simulated positions.</td></tr>'}</tbody>
      </table></div>
      <details class="sing-audit-log"><summary>Audit Log & Last Orders (${st.orders.length} orders · ${st.auditLog.length} events)</summary>
        <ul>${st.auditLog.slice(-8).reverse().map((l) => `<li><code>${U.esc(l.ts.slice(11, 19))}</code> <b>${U.esc(l.event)}</b> — ${U.esc(l.detail)}</li>`).join('')}</ul>
      </details>
    `;
  }

  function renderDashboard(d) {
    surfaceCleanup();
    if (d.status !== 'OK') {
      content.innerHTML = U.error(new Error(d.reason || 'Insufficient data for SINGULARITY analysis.'));
      return;
    }

    const ind = d.indicators || {};
    const ml = d.mlResearch || {};
    const mlOk = ml.status === 'OK' && Boolean(ml.models);
    const ai = d.ai || {};
    const lastPrice = d.provenance?.reference?.rawClose;

    content.innerHTML = `
      <div class="oracle-prov">
        <span><b>Instrument:</b> ${U.esc(d.symbol)} (${U.esc(d.provenance?.exchange)})</span>
        <span><b>Source:</b> ${U.esc(d.provenance?.provider)} (${d.provenance?.barsCount} sessions, ${U.esc(d.provenance?.returnBasis)})</span>
        <span><b>Completed price session:</b> ${U.esc(d.provenance?.reference?.sessionDate || 'Unavailable')} · Provider close ${U.money(d.provenance?.reference?.rawClose)} · Research basis close ${U.money(d.provenance?.reference?.researchClose)}</span>
        <span><b>ML Signal Governance:</b> ${ml.actionableSignalAllowed ? 'VALIDATED EXPERIMENTAL' : 'RESEARCH ONLY — NOT AN ACTIONABLE SIGNAL'}</span>
      </div>

      <div class="sing-grid">
        <section class="card pad">
          <div class="sing-head-row">
            <h3>3D Risk–Reward–Expectancy Landscape</h3>
            <button type="button" class="chip" id="sing-toggle-2d">Show 2D Slice Table</button>
          </div>
          <canvas id="sing-3d-canvas" width="540" height="290" class="sing-canvas"></canvas>
          <div id="sing-2d-alt" hidden>
            <div class="table-wrap"><table>
              <thead><tr><th class="num">Stop %</th><th class="num">Target %</th><th class="num">Net EV %</th><th class="num">P(Target)</th><th class="num">Net R:R</th></tr></thead>
              <tbody>${(d.surface3D?.points || []).slice(0, 14).map((p) => `<tr><td class="num">${fmtNum(p.stopPct, 1)}%</td><td class="num">+${fmtNum(p.targetPct, 1)}%</td><td class="num ${p.netEvPct >= 0 ? 'pos' : 'neg'}">${fmtPct(p.netEvPct)}</td><td class="num">${fmtProb(p.pTargetFirst)}</td><td class="num">${fmtNum(p.netRiskReward)}</td></tr>`).join('')}</tbody>
            </table></div>
          </div>
        </section>

        <section class="card pad">
          <h3>Read-Only AI Research Intelligence</h3>
          <div class="oracle-banner caution">
            <strong>${U.esc(ai.providerUsed || 'deterministic_tool_synth')} (${U.esc(ai.providerStatus || 'UNAVAILABLE')})</strong>
            <p class="oracle-note">${U.esc(ai.providerBlocker || 'Connected via verified EQUORA tool output.')}</p>
          </div>
          <form id="sing-ai-form" class="sing-ai-form">
            <input name="query" placeholder="Ask about indicators, ML skill, risk, or simulated execution…" value="Analyze regime, indicator stats, and ML out-of-sample status.">
            <button type="submit">Query Tools</button>
          </form>
          <div id="sing-ai-claims" class="sing-claims">${(ai.claims || []).map((c) => `<div class="sing-claim"><span class="chip">${U.esc(c.category)}</span><span>${U.esc(c.claim)}</span><small class="muted">[${U.esc(c.sourceTool)}]</small></div>`).join('')}</div>
        </section>
      </div>

      <section class="card pad oracle-section">
        <h3>Purged Walk-Forward Machine Learning Lab (Embargo = ${ml.purgedEmbargoSessions ?? '—'}D · NIFTY 500 PIT: UNAVAILABLE)</h3>
        ${mlOk ? `
        <div class="oracle-two-tables">
          <div class="table-wrap"><table>
            <thead><tr><th>Model</th><th>Gate Status</th><th class="num">OOS Brier</th><th class="num">OOS BSS</th><th class="num">Taken Net Ret</th></tr></thead>
            <tbody>
              <tr><td>Climatology Baseline</td><td>BASELINE</td><td class="num">${fmtNum(ml.models.climatologyBaseline?.brierScore, 4)}</td><td class="num">0.0000</td><td class="num">—</td></tr>
              <tr><td>Ridge Logistic (L2)</td><td><b>${U.esc(ml.models.ridgeLogistic?.status)}</b></td><td class="num">${fmtNum(ml.models.ridgeLogistic?.brierScore, 4)}</td><td class="num">${fmtNum(ml.models.ridgeLogistic?.brierSkillScore, 4)}</td><td class="num">${fmtPct(ml.models.ridgeLogistic?.oosTakenNetReturnPct)}</td></tr>
              <tr><td>GBDT Boosted Stumps</td><td><b>${U.esc(ml.models.gbdtStumps?.status)}</b></td><td class="num">${fmtNum(ml.models.gbdtStumps?.brierScore, 4)}</td><td class="num">${fmtNum(ml.models.gbdtStumps?.brierSkillScore, 4)}</td><td class="num">${fmtPct(ml.models.gbdtStumps?.oosTakenNetReturnPct)}</td></tr>
            </tbody>
          </table></div>
          <div class="table-wrap"><table>
            <thead><tr><th>Feature</th><th class="num">Logistic Wt</th><th class="num">Perm Brier Δ</th><th class="num">Concept Drift PSI</th><th>Status</th></tr></thead>
            <tbody>${(ml.featureDiagnostics || []).map((f) => `<tr><td>${U.esc(f.feature)}</td><td class="num">${fmtNum(f.logisticStdWeight, 3)}</td><td class="num">${fmtNum(f.oosPermutationBrierDelta, 5)}</td><td class="num">${fmtNum(f.driftPSI, 3)}</td><td>${U.esc(f.driftStatus)}</td></tr>`).join('')}</tbody>
          </table></div>
        </div>` : `
        <div class="oracle-banner caution">
          <strong>ML RESEARCH STATUS: ${U.esc(ml.status || 'UNAVAILABLE')}</strong>
          <p class="oracle-note">Purged walk-forward ML requires at least 320 labeled causal samples past the EMA200 warmup (found ${ml.labeledSamples ?? 0}).</p>
        </div>`}
      </section>

      <section class="card pad oracle-section">
        <h3>Validated Indicator Audit & Governance Catalog</h3>
        <div class="oracle-kpi-grid">
          <div class="kpi"><small>Swing Structure</small><strong>${U.esc(ind.marketStructure.regime)}</strong><span>${U.esc(ind.marketStructure.breakoutState)} · MTF: ${U.esc(ind.multiTimeframe?.alignment)}</span></div>
          <div class="kpi"><small>Variance Ratio VR(5) / Hurst</small><strong class="num">${fmtNum(ind.statistical.vr5?.vr, 3)} / ${fmtNum(ind.statistical.hurst?.hurst, 3)}</strong><span>${U.esc(ind.statistical.vr5?.regime)} (Z=${fmtNum(ind.statistical.vr5?.zStat, 2)})</span></div>
          <div class="kpi"><small>Amihud Illiquidity & VWAP Disp</small><strong class="num">${fmtNum(ind.liquidity?.amihud21PctPerCr, 4)}%/Cr</strong><span>20d VWAP Disp: ${fmtNum(ind.liquidity?.vwapDispersion20Pct, 2)}%</span></div>
          <div class="kpi"><small>Beta63 & Residual Mom Z</small><strong class="num">${fmtNum(ind.crossSectional?.beta63, 2)} · ${fmtNum(ind.crossSectional?.residualMomentum21Z, 2)}σ</strong><span>RS vs NIFTY: ${fmtPct(ind.crossSectional?.relativeStrength21Pct)}</span></div>
          <div class="kpi"><small>Microstructure (EOD Check)</small><strong>${U.esc(ind.microstructure?.status)}</strong><span>No L2 fabrication without verified order book</span></div>
        </div>
        <details><summary>Indicator Acceptance & Rejection Registry (${ind.catalog.length} Audited Families)</summary>
          <div class="table-wrap"><table>
            <thead><tr><th>ID</th><th>Category</th><th>Verdict</th><th>Audit Note</th></tr></thead>
            <tbody>${ind.catalog.map((c) => `<tr><td><code>${U.esc(c.id)}</code></td><td>${U.esc(c.category)}</td><td><b>${U.esc(c.status)}</b></td><td>${U.esc(c.note)}</td></tr>`).join('')}</tbody>
          </table></div>
        </details>
      </section>

      <section class="card pad oracle-section" id="sing-paper-host">
        <h3>Isolated Paper-Trading Simulator & Safety Controls</h3>
        <div id="sing-paper-body">${renderPaperLedgerHtml(paperState)}</div>
      </section>
    `;

    surfaceCleanup = mount3DSurfaceCanvas(content.querySelector('#sing-3d-canvas'), d.surface3D);

    content.querySelector('#sing-toggle-2d').onclick = (ev) => {
      const box = content.querySelector('#sing-2d-alt');
      box.hidden = !box.hidden;
      ev.currentTarget.textContent = box.hidden ? 'Show 2D Slice Table' : 'Hide 2D Slice Table';
    };

    content.querySelector('#sing-ai-form').onsubmit = async (ev) => {
      ev.preventDefault();
      const q = ev.currentTarget.elements.query.value;
      const box = content.querySelector('#sing-ai-claims');
      box.innerHTML = U.loading('Running verified read-only research tools…');
      try {
        const res = await D.api('singularity', {
          method: 'POST',
          body: { action: 'ask_ai', symbol: activeSymbol, horizon: activeHorizon, query: q },
        });
        const claims=res.ai?.claims;
        box.innerHTML = Array.isArray(claims)?claims.map((c) => `<div class="sing-claim"><span class="chip">${U.esc(c.category)}</span><span>${U.esc(c.claim)}</span><small class="muted">[${U.esc(c.sourceTool)}]</small></div>`).join(''):U.note(res.reason||'Verified research evidence is unavailable.',true);
      } catch (err) {
        box.innerHTML = U.error(err);
      }
    };

    const bindPaperButtons = () => {
      const pBody = content.querySelector('#sing-paper-body');
      const orderForm=pBody.querySelector('#sing-paper-order');
      const paperStatus=orderForm.querySelector('[data-paper-status]');
      const submit=orderForm.querySelector('button');
      const reference=d.provenance?.reference;
      if(fin(lastPrice))orderForm.elements.limit.value=lastPrice.toFixed(2);
      if(!fin(reference?.advShares)){
        submit.disabled=true;
        paperStatus.textContent='Verified 20-session volume is unavailable for fill limits.';
      }
      let pending=false;
      async function update(payload){
        if(pending)return;
        pending=true;
        const controls=[...pBody.querySelectorAll('button:not(:disabled)')];
        controls.forEach(control=>{control.disabled=true;});
        try{
          const res=await D.api('singularity',{method:'POST',body:{action:'validate_paper_order',symbol:d.symbol,state:paperState,...payload}});
          if(!ctx.valid()||!orderForm.isConnected)return;
          paperState=res.state;
          savePaperState(paperState);
          pBody.innerHTML=renderPaperLedgerHtml(paperState);
          bindPaperButtons();
          if(res.order)pBody.querySelector('[data-paper-status]').textContent=`Simulated order ${res.order.status.toLowerCase()}${res.order.rejectCode?' · '+res.order.rejectCode:''}.`;
        }catch(error){
          if(ctx.valid()&&orderForm.isConnected)paperStatus.textContent=error.message;
        }finally{
          pending=false;
          controls.forEach(control=>{control.disabled=false;});
        }
      }
      pBody.querySelector('#sing-kill-btn').onclick=()=>update({killSwitchAction:paperState.killSwitchActive?'reset':'trigger'});
      orderForm.onsubmit=event=>{
        event.preventDefault();
        if(submit.disabled)return;
        const field=name=>orderForm.elements[name].valueAsNumber;
        const target=field('target'),trailing=field('trailing');
        update({order:{clientOrderId:`UI-SIM-${crypto.randomUUID()}`,symbol:d.symbol,side:'BUY',
          shares:field('shares'),limitPrice:field('limit'),stopPrice:field('stop'),
          marketTimestampMs:reference.timestamp,advShares:reference.advShares,
          targetPrice:fin(target)?target:null,trailingStopPct:fin(trailing)?trailing:null}});
      };

      pBody.querySelector('#sing-reset-ledger').onclick = () => {
        localStorage.removeItem(PAPER_KEY);
        paperState = loadPaperState();
        pBody.innerHTML = renderPaperLedgerHtml(paperState);
        bindPaperButtons();
      };
    };
    bindPaperButtons();
  }

  form.onsubmit = (ev) => {
    ev.preventDefault();
    activeSymbol = String(form.elements.symbol.value || 'RELIANCE').trim().toUpperCase();
    activeHorizon = Number(form.elements.horizon.value || 10);
    loadAll();
  };

  await loadAll();
}
