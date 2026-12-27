/**
 * Derivatives Desk — Actionable Derivatives Intelligence Workspace.
 *   1. Option Chain & All Greeks + Actionable Briefing (Defense range, Writer ΔOI aggression,
 *      Implied 1σ daily/expiry move, Volatility skew, Gamma regime & Futures carry,
 *      Dual OI Walls + Net GEX profile canvases, Wall #1/#2 badges & inferred strike activity)
 *   2. Participant / Party OI (FII, DII, Pro, Client across all 6 segments + Crowd/Squeeze Synthesis)
 *   3. F&O Futures Scanner (Top Watchlist Highlights: Fresh Longs, Squeeze/Covering, Delivery Divergence)
 *   4. Guide & Assumptions
 *
 * Strictly read-only research — zero order execution. Non-F&O cash stocks never penalized.
 */
import * as U from '/ui.js';
import * as D from '/data.js';
import { wireTableScroll, renderScrollControls } from './s2p-table.js';
import { buildBuyerLadder } from './chart-math.js';
import { isOwnerAccount } from '/google-account.js';

const e = U.esc;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const fmtInt = (v) => (fin(v) ? Math.round(v).toLocaleString('en-IN') : '—');
const fmtNum = (v, d = 2) => (fin(v) ? v.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
const fmtSigned = (v, d = 0, sfx = '') => (fin(v) ? `${v > 0 ? '+' : ''}${d === 0 ? Math.round(v).toLocaleString('en-IN') : v.toFixed(d)}${sfx}` : '—');
const fmtLakh = (v) => {
  if (!fin(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e5) return `${v < 0 ? '−' : ''}${(a / 1e5).toFixed(2)}L`;
  if (a >= 1e3) return `${v < 0 ? '−' : ''}${(a / 1e3).toFixed(1)}K`;
  return Math.round(v).toLocaleString('en-IN');
};
const arrTag = (v) => (!fin(v) || Math.abs(v) < 1e-6 ? '' : v > 0 ? '<span class="t-arr up">▲</span>' : '<span class="t-arr down">▼</span>');
const QUICK_IDX = ['NIFTY', 'BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY'];

function strikeActivityTag(leg, side) {
  if (!leg || !fin(leg.changeOI) || !fin(leg.price) || !fin(leg.prevPrice)) return '';
  const dPx = leg.price - leg.prevPrice;
  const dOi = leg.changeOI;
  if (Math.abs(dOi) < 1 || Math.abs(dPx) < 0.05) return '';
  if (dPx > 0 && dOi > 0) return side === 'call' ? '<span class="oc-act-tag bull" title="Inferred Call Long Build (LTP↑ OI↑)">LB</span>' : '<span class="oc-act-tag bear" title="Inferred Put Long Build (LTP↑ OI↑)">LB</span>';
  if (dPx < 0 && dOi > 0) return side === 'call' ? '<span class="oc-act-tag bear" title="Inferred Call Writing / Short Build (LTP↓ OI↑)">CW</span>' : '<span class="oc-act-tag bull" title="Inferred Put Writing / Short Build (LTP↓ OI↑)">PW</span>';
  if (dPx > 0 && dOi < 0) return '<span class="oc-act-tag bull" title="Inferred Short Covering (LTP↑ OI↓)">SC</span>';
  return '<span class="oc-act-tag bear" title="Inferred Long Unwinding (LTP↓ OI↓)">LU</span>';
}

function buildDerivativesBriefing(d) {
  const s = d.summary || {};
  const spot = d.spot;
  const ce1 = d.ceWalls?.[0] || null;
  const pe1 = d.peWalls?.[0] || null;
  const support = pe1?.strike ?? null;
  const resist = ce1?.strike ?? null;
  let posPct = 50, rangeMsg = 'Major walls not yet separated.';
  if (fin(support) && fin(resist) && resist > support) {
    posPct = Math.max(0, Math.min(100, ((spot - support) / (resist - support)) * 100));
    rangeMsg = posPct >= 80 ? 'Spot pressed near resistance ceiling — breakout or rejection test.'
      : posPct <= 20 ? 'Spot near put-wall floor — support defense or breakdown test.'
        : 'Spot trading mid-range between option walls.';
  }

  const ceChg = s.totalCallChgOI || 0;
  const peChg = s.totalPutChgOI || 0;
  const netWriterRatio = ceChg > 0 ? peChg / ceChg : null;
  const writerHead = peChg > ceChg * 1.25 ? 'Put writers leading'
    : ceChg > peChg * 1.25 ? 'Call writers leading'
      : (peChg < 0 && ceChg < 0 ? 'Both sides unwinding' : 'Balanced writing');
  const writerMsg = `CE ΔOI ${fmtLakh(ceChg)} vs PE ΔOI ${fmtLakh(peChg)}${netWriterRatio ? ` (PCR Δ ${netWriterRatio.toFixed(2)})` : ''} — ${peChg > ceChg * 1.25 ? 'support being defended below spot.' : ceChg > peChg * 1.25 ? 'upside supply capping rallies.' : 'no decisive intraday OI tilt.'}`;

  const dailyMovePct = fin(s.atmIV) ? s.atmIV / Math.sqrt(252) : null;
  const skew = s.skew25d;
  const skewHead = !fin(skew) ? 'Skew unavailable'
    : skew >= 4 ? 'Elevated downside fear'
      : skew >= 1.5 ? 'Normal put hedge bid'
        : skew <= -1 ? 'Call-skew / chase bid' : 'Flat symmetric skew';
  const skewMsg = fin(skew)
    ? `25Δ Put−Call IV spread: ${fmtSigned(skew, 1, ' pp')}. ${skew >= 4 ? 'Institutions paying up for crash protection.' : skew <= -1 ? 'Unusual upside call demand / FOMO.' : 'Option surface priced normally.'}`
    : 'Need liquid 25Δ wings to measure skew.';

  const gex = s.netGexCr;
  const gammaHead = !fin(gex) ? 'GEX unavailable'
    : gex > 0 ? 'Positive GEX (Stabilizing)'
      : 'Negative GEX (Amplifying)';
  const gammaMsg = fin(gex)
    ? `Est. Net GEX ₹${fmtSigned(gex, 0)} Cr · Flip ~${fmtInt(s.gammaFlip)}. ${gex > 0 ? 'Dealer hedging tends to dampen swings / pin near walls.' : 'Moves can accelerate sharply if levels break.'}`
    : 'Dealer gamma estimate unavailable.';

  const fut = d.futures;
  const annCarry = fut && fin(fut.basisPct) && fin(d.dte) && d.dte > 0 ? (fut.basisPct * 365) / d.dte : null;
  const futHead = fut?.regime || 'No active futures row';
  const futMsg = fut
    ? `${fin(fut.basisPct) ? `Basis ${fmtSigned(fut.basisPct, 2, '%')}${fin(annCarry) ? ` (~${fmtSigned(annCarry, 1, '%')} ann. carry)` : ''}` : (fut.basisNote || 'Basis unavailable')} · OI Δ ${fmtSigned(fut.oiChgPct, 1, '%')}${d.ban?.listed ? ' · IN F&O BAN' : ''}.`
    : 'Cash-level index / futures snapshot unavailable.';

  return { support, resist, posPct, rangeMsg, writerHead, writerMsg, dailyMovePct, skewHead, skewMsg, gammaHead, gammaMsg, futHead, futMsg };
}

function drawOiWallCanvas(canvas, data) {
  if (!canvas || !data?.rows?.length) return;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(280, Math.round(rect.width || 460));
  const height = 210;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = width * dpr; canvas.height = height * dpr;
  canvas.style.height = height + 'px';
  const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr);

  const cs = getComputedStyle(document.documentElement);
  const bull = cs.getPropertyValue('--ab-bull').trim() || '#16a34a';
  const bear = cs.getPropertyValue('--ab-bear').trim() || '#dc2626';
  const accent = cs.getPropertyValue('--ab-accent').trim() || '#f59e0b';
  const muted = cs.getPropertyValue('--ab-ink-muted').trim() || '#8b98a5';
  const line = cs.getPropertyValue('--ab-hairline').trim() || 'rgba(148,163,184,0.22)';

  const spot = data.spot;
  const sorted = [...data.rows].sort((a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot)).slice(0, 23).sort((a, b) => a.strike - b.strike);
  const maxOi = Math.max(1, ...sorted.map((r) => Math.max(r.call?.oi || 0, r.put?.oi || 0)));
  const padL = 42, padR = 10, padT = 18, padB = 30;
  const pw = width - padL - padR, ph = height - padT - padB;
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = line; ctx.font = '10px system-ui, sans-serif'; ctx.fillStyle = muted; ctx.textAlign = 'right';
  for (let i = 0; i <= 3; i++) {
    const y = padT + ph - (i / 3) * ph;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(width - padR, y); ctx.stroke();
    ctx.fillText(fmtLakh((maxOi * i) / 3), padL - 4, y + 3);
  }
  const slot = pw / Math.max(1, sorted.length), bw = Math.max(2, Math.min(11, slot * 0.38));
  let spotX = null;
  sorted.forEach((r, i) => {
    const cx = padL + i * slot + slot / 2;
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = bear; ctx.fillRect(cx - bw - 0.5, padT + ph - ((r.call?.oi || 0) / maxOi) * ph, bw, ((r.call?.oi || 0) / maxOi) * ph);
    ctx.fillStyle = bull; ctx.fillRect(cx + 0.5, padT + ph - ((r.put?.oi || 0) / maxOi) * ph, bw, ((r.put?.oi || 0) / maxOi) * ph);
    ctx.globalAlpha = 1;
    if (spotX == null && r.strike >= spot) spotX = cx;
    const step = Math.max(1, Math.ceil(sorted.length / 6));
    if (i % step === 0 || i === sorted.length - 1) { ctx.fillStyle = muted; ctx.textAlign = 'center'; ctx.fillText(String(r.strike), cx, height - 10); }
  });
  if (spotX != null) {
    ctx.save(); ctx.strokeStyle = accent; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(spotX, padT); ctx.lineTo(spotX, padT + ph); ctx.stroke(); ctx.restore();
    ctx.fillStyle = accent; ctx.textAlign = 'center'; ctx.fillText(`Spot ${Math.round(spot)}`, Math.max(padL + 30, Math.min(width - padR - 30, spotX)), padT - 5);
  }
}

function drawGexCanvas(canvas, data) {
  if (!canvas || !data?.rows?.length) return;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(280, Math.round(rect.width || 460));
  const height = 210;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = width * dpr; canvas.height = height * dpr;
  canvas.style.height = height + 'px';
  const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr);

  const cs = getComputedStyle(document.documentElement);
  const bull = cs.getPropertyValue('--ab-bull').trim() || '#16a34a';
  const bear = cs.getPropertyValue('--ab-bear').trim() || '#dc2626';
  const accent = cs.getPropertyValue('--ab-accent').trim() || '#f59e0b';
  const muted = cs.getPropertyValue('--ab-ink-muted').trim() || '#8b98a5';
  const line = cs.getPropertyValue('--ab-hairline').trim() || 'rgba(148,163,184,0.22)';

  const spot = data.spot;
  const sorted = [...data.rows].sort((a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot)).slice(0, 23).sort((a, b) => a.strike - b.strike);
  const maxAbs = Math.max(1, ...sorted.map((r) => Math.abs(r.netGexCr || 0)));
  const padL = 42, padR = 10, padT = 18, padB = 30;
  const pw = width - padL - padR, ph = height - padT - padB;
  const zeroY = padT + ph / 2;
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = line; ctx.beginPath(); ctx.moveTo(padL, zeroY); ctx.lineTo(width - padR, zeroY); ctx.stroke();
  ctx.font = '10px system-ui, sans-serif'; ctx.fillStyle = muted; ctx.textAlign = 'right';
  ctx.fillText('+' + Math.round(maxAbs), padL - 4, padT + 8);
  ctx.fillText('0', padL - 4, zeroY + 3);
  ctx.fillText('−' + Math.round(maxAbs), padL - 4, padT + ph);

  const slot = pw / Math.max(1, sorted.length), bw = Math.max(3, Math.min(16, slot * 0.62));
  let spotX = null;
  sorted.forEach((r, i) => {
    const cx = padL + i * slot + slot / 2;
    const g = r.netGexCr || 0;
    const h = (Math.abs(g) / maxAbs) * (ph / 2 - 2);
    ctx.fillStyle = g >= 0 ? bull : bear;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(cx - bw / 2, g >= 0 ? zeroY - h : zeroY, bw, h);
    ctx.globalAlpha = 1;
    if (spotX == null && r.strike >= spot) spotX = cx;
    const step = Math.max(1, Math.ceil(sorted.length / 6));
    if (i % step === 0 || i === sorted.length - 1) { ctx.fillStyle = muted; ctx.textAlign = 'center'; ctx.fillText(String(r.strike), cx, height - 10); }
  });
  if (spotX != null) {
    ctx.save(); ctx.strokeStyle = accent; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(spotX, padT); ctx.lineTo(spotX, padT + ph); ctx.stroke(); ctx.restore();
    ctx.fillStyle = accent; ctx.textAlign = 'center'; ctx.fillText(`Spot ${Math.round(spot)}`, Math.max(padL + 30, Math.min(width - padR - 30, spotX)), padT - 5);
  }
}

export function derivativesDesk(ctx) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  let activeTab = ['rollover', 'positioning', 'participants', 'futures', 'guide'].includes(params.get('view')) ? params.get('view') : 'chain';
  let currentSym = (params.get('symbol') || 'NIFTY').toUpperCase();
  let currentExpiry = params.get('expiry') || '';
  let strikeRange = 'all';
  let colMode = 'core';
  let chainData = null;
  let rollData = null;
  let rollFilter = 'all';
  let rollSector = 'ALL';
  let poiData = null;
  let futData = null;
  let futFilter = 'all';
  let futSort = { key: 'oiChgPct', dir: -1 };
  let reqSeq = 0;
  let livePolling = D.isNseMarketWindow();
  let liveTimer = null;
  let lastDxRedraw = null, lastDxW = window.innerWidth;
  const onDxResize = () => {
    if (Math.abs(window.innerWidth - lastDxW) > 1) {
      lastDxW = window.innerWidth;
      if (activeTab === 'chain' && lastDxRedraw) requestAnimationFrame(lastDxRedraw);
    }
  };
  const stopLiveTimer = () => { if (liveTimer) { clearInterval(liveTimer); liveTimer = null; } };
  const startLiveTimer = () => {
    stopLiveTimer();
    if (!livePolling) return;
    liveTimer = setInterval(() => {
      if (!ctx.valid() || document.hidden || activeTab !== 'chain' || !D.isNseMarketWindow()) return;
      void loadChain(currentSym, currentExpiry, { silent: true, fresh: true });
    }, 15000);
  };
  window.addEventListener('resize', onDxResize);
  ctx.cleanup?.(() => { stopLiveTimer(); window.removeEventListener('resize', onDxResize); });

  ctx.root.innerHTML = U.head(
    'Derivatives Desk',
    'Clear, layman-friendly F&O edge — live Option Chain, 3-expiry Rollover & Carry (Dec→Jan→Feb), FII/DII Long-Short & Futures buildup.',
    `<div class="actions"><button type="button" data-dx-live aria-pressed="${livePolling}">${livePolling ? '● Live 15s: ON' : 'Live 15s: OFF'}</button><button type="button" data-dx-refresh>Refresh</button><a class="button" href="#money-flow">Money Flow ↗</a></div>`,
    'Research Only · No Execution'
  ) + `
  <section class="s2p-shell">
    <div class="s2p-bar">
      <div class="s2p-tabs" role="tablist" aria-label="Derivatives Desk views">
        <button type="button" role="tab" data-dx-tab="chain" aria-selected="${activeTab === 'chain'}">Option Chain</button>
        <button type="button" role="tab" data-dx-tab="rollover" aria-selected="${activeTab === 'rollover'}">Rollover &amp; Carry</button>
        <button type="button" role="tab" data-dx-tab="positioning" aria-selected="${activeTab === 'positioning'}">FII / DII Long-Short</button>
        <button type="button" role="tab" data-dx-tab="futures" aria-selected="${activeTab === 'futures'}">Futures Scanner</button>
        <button type="button" role="tab" data-dx-tab="guide" aria-selected="${activeTab === 'guide'}">Guide</button>
      </div>
      <form class="s2p-search" data-dx-search>
        <input type="search" name="symbol" value="${e(currentSym)}" placeholder="NIFTY, BANKNIFTY, RELIANCE…" aria-label="F&O symbol" maxlength="28" required>
        <button type="submit" class="primary">Load Chain</button>
      </form>
    </div>

    <div data-dx-view="chain" ${activeTab === 'chain' ? '' : 'hidden'}>
      <div class="s2p-panel">
        <div class="oc-controls" style="justify-content:space-between">
          <div class="s2p-chips">
            ${QUICK_IDX.map((s) => `<button type="button" data-dx-quick="${s}">${s}</button>`).join('')}
          </div>
          <div class="oc-controls">
            <select data-oc-expiry aria-label="Expiry date"><option value="">Nearest expiry</option></select>
            <select data-oc-range aria-label="Strike range">
              <option value="all">All Strikes</option>
              <option value="15">±15% from Spot</option>
              <option value="8" selected>Near ATM (±8%)</option>
            </select>
            <select data-oc-cols aria-label="Visible columns">
              <option value="core" selected>Simple (OI + IV + Δ)</option>
              <option value="full">Full Greeks + GEX</option>
              <option value="quotes">Quotes + Spread</option>
            </select>
            <button type="button" data-oc-csv disabled>Export CSV</button>
          </div>
        </div>
      </div>
      <div data-dx-chain-out></div>
    </div>

    <div data-dx-view="rollover" ${activeTab === 'rollover' ? '' : 'hidden'}>
      <div data-dx-roll-out></div>
    </div>

    <div data-dx-view="positioning" ${activeTab === 'positioning' ? '' : 'hidden'}>
      <div data-dx-pos-out></div>
    </div>

    <div data-dx-view="participants" ${activeTab === 'participants' ? '' : 'hidden'}>
      <div data-dx-poi-out></div>
    </div>

    <div data-dx-view="futures" ${activeTab === 'futures' ? '' : 'hidden'}>
      <div data-dx-fut-out></div>
    </div>

    <div data-dx-view="guide" ${activeTab === 'guide' ? '' : 'hidden'}>
      <div class="s2p-panel">
        <div class="s2p-panel-head"><h2>How to Derive Real Edge From Derivatives (Without Trading F&amp;O)</h2></div>
        <div class="cp-mini-grid">
          <div class="cp-note-box"><h4>Start With the Equity (TMD Principle)</h4><ul><li>Options are derived from the underlying equity — never buy/reject a stock solely from an option chain.</li><li>Only <strong>~180–220 NSE stocks</strong> trade in F&amp;O. Cash-only stocks are <strong>never penalized</strong>.</li></ul></div>
          <div class="cp-note-box"><h4>Strike Activity Tags (Inferred)</h4><ul><li><strong>LB:</strong> LTP ↑ &amp; OI ↑ (fresh long build).</li><li><strong>CW / PW:</strong> LTP ↓ &amp; OI ↑ (call/put writing defending strike).</li><li><strong>SC:</strong> LTP ↑ &amp; OI ↓ (short covering).</li><li><strong>LU:</strong> LTP ↓ &amp; OI ↓ (long unwinding).</li><li><em>Inferred strictly from ΔLTP &amp; ΔOI — NOT disclosed buyer identity.</em></li></ul></div>
          <div class="cp-note-box"><h4>Greeks &amp; Implied Move</h4><ul><li><strong>Daily 1σ move ≈ ATM IV ÷ √252</strong> (shows what a normal day is priced at before earnings!).</li><li><strong>25Δ Skew:</strong> High positive = institutions paying up for downside puts.</li><li><strong>Delta / Gamma / Theta / Vega / Rho:</strong> B = Broker Live (Upstox) · BS = Black-Scholes est. (r = 6.5%).</li></ul></div>
          <div class="cp-note-box"><h4>GEX &amp; Gamma Flip Assumption</h4><ul><li>Assumes standard dealer positioning (net short puts / long calls). <strong>NOT</strong> exchange-verified inventory.</li><li>Positive GEX dampens moves; negative GEX amplifies breakouts/selloffs.</li></ul></div>
          <div class="cp-note-box"><h4>Intraday CE/PE Ladder · 60d Empirical Audit</h4><ul><li>Tested on <strong>5 instruments</strong> (NIFTY, BANKNIFTY, RELIANCE, HDFCBANK, TCS), strict next-bar-open, 4 bp RT cost.</li><li><strong>Raw ladder:</strong> IS 44.4% / −0.204R (PF 0.60) · OOS 60.3% / +0.107R (PF 1.31).</li><li><strong>+ Wait 30m ORB breakout:</strong> IS <strong>54.8%</strong> / −0.030R (PF 0.92) · OOS <strong>62.1%</strong> / <strong>+0.227R</strong> (PF <strong>1.72</strong>).</li><li><em>Use ORB confirmation + SL ~ Anchor + 50% @ level 2 / 50% @ level 3. Never trade blindly inside opening noise.</em></li></ul></div>
        </div>
      </div>
    </div>
  </section>`;

  const chainOut = ctx.root.querySelector('[data-dx-chain-out]');
  const rollOut = ctx.root.querySelector('[data-dx-roll-out]');
  const posOut = ctx.root.querySelector('[data-dx-pos-out]');
  const poiOut = ctx.root.querySelector('[data-dx-poi-out]');
  const futOut = ctx.root.querySelector('[data-dx-fut-out]');
  const liveBtn = ctx.root.querySelector('[data-dx-live]');
  const expSel = ctx.root.querySelector('[data-oc-expiry]');
  const rangeSel = ctx.root.querySelector('[data-oc-range]');
  const colsSel = ctx.root.querySelector('[data-oc-cols]');
  const csvBtn = ctx.root.querySelector('[data-oc-csv]');
  const searchForm = ctx.root.querySelector('[data-dx-search]');

  function showTab(next) {
    activeTab = next;
    ctx.root.querySelectorAll('[data-dx-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.dxTab === next)));
    ctx.root.querySelectorAll('[data-dx-view]').forEach((p) => { p.hidden = p.dataset.dxView !== next; });
    if (next === 'chain') {
      if (!chainData) void loadChain(currentSym, currentExpiry);
      startLiveTimer();
    } else {
      stopLiveTimer();
    }
    if (next === 'rollover' && !rollData) void loadRollover();
    if (next === 'positioning' || next === 'participants') {
      if (!poiData) void loadParticipants();
      else { renderPositioning(); renderParticipants(); }
    }
    if (next === 'futures' && !futData) void loadFutures();
  }

  function renderChain() {
    if (!chainData?.available) {
      csvBtn.disabled = true;
      const fut = chainData?.futures;
      chainOut.innerHTML = `<div class="s2p-panel">
        <div class="s2p-verdict tone-warn">
          <div>
            <div class="s2p-verdict-title"><h2>${e(chainData?.symbol || currentSym)}</h2><span class="pill warn">${chainData?.isFnO === false ? 'CASH-ONLY' : 'UNAVAILABLE'}</span>${chainData?.ban?.listed ? '<span class="oc-ban-pill">F&amp;O BAN</span>' : ''}</div>
            <p>${e(chainData?.reason || 'Option chain unavailable right now.')}</p>
          </div>
          <div class="actions"><a class="button" href="#connections">Connect Upstox ↗</a><a class="button" href="#compounders?view=dossier&symbol=${encodeURIComponent(currentSym)}">Compounder Odds ↗</a></div>
        </div>
        ${fut ? `<div class="s2p-kpis" style="margin-top:12px">
          <div class="s2p-kpi"><small>Futures Close</small><strong>₹${fmtNum(fut.futClose)}</strong><span>Expiry ${e(fut.expiry)}</span></div>
          <div class="s2p-kpi"><small>Regime</small><strong>${e(fut.regime)}</strong><span>OI Δ ${fmtSigned(fut.oiChgPct, 1, '%')}${arrTag(fut.oiChgPct)}</span></div>
          <div class="s2p-kpi"><small>Delivery %</small><strong>${fin(fut.deliveryPct) ? fut.deliveryPct.toFixed(1) + '%' : '—'}</strong><span>Z ${fmtSigned(fut.deliveryZScore, 1, 'σ')}</span></div>
        </div>` : ''}
      </div>`;
      return;
    }

    csvBtn.disabled = false;
    const d = chainData, s = d.summary || {};
    const brief = buildDerivativesBriefing(d);
    expSel.innerHTML = (d.expiries || []).map((ex) => `<option value="${e(ex)}" ${ex === d.expiry ? 'selected' : ''}>${e(ex)}</option>`).join('') || `<option value="">${e(d.expiry || '—')}</option>`;

    const ceWallMap = new Map((d.ceWalls || []).map((w, i) => [w.strike, i + 1]));
    const peWallMap = new Map((d.peWalls || []).map((w, i) => [w.strike, i + 1]));
    const ladBasis = fin(d.futures?.basisPts) ? d.futures.basisPts : 0;
    const ladAnchor = d.spot;
    const ladSigma = fin(s.atmIV) && s.atmIV > 2
      ? ladAnchor * (s.atmIV / 100) / Math.sqrt(252)
      : ladAnchor * 0.0085;
    const ladConfs = [
      ...(d.ceWalls || []).map((w, i) => ({ value: w.strike, weight: i === 0 ? 2.4 : 1.8, source: `Call OI Wall ${w.strike}`, kind: 'oi' })),
      ...(d.peWalls || []).map((w, i) => ({ value: w.strike, weight: i === 0 ? 2.4 : 1.8, source: `Put OI Wall ${w.strike}`, kind: 'oi' })),
      ...(fin(s.maxPain) ? [{ value: s.maxPain, weight: 1.8, source: 'Max Pain', kind: 'oi' }] : []),
    ];
    const ladder = buildBuyerLadder({
      anchor: ladAnchor,
      dailySigma: ladSigma,
      confluences: ladConfs,
      side: 'spot',
      futuresBasis: ladBasis,
      reference: 'Live Spot',
      sigmaSource: fin(s.atmIV) ? `ATM IV ${s.atmIV.toFixed(1)}%` : 'Est. 0.85% σ',
    });
    const ladFmt = (list) => list.map((x) => Math.round(x.price)).join('-');
    const filteredRows = d.rows.filter((r) => {
      if (strikeRange === 'all') return true;
      const pctBand = Number(strikeRange) / 100;
      return r.strike >= d.spot * (1 - pctBand) && r.strike <= d.spot * (1 + pctBand);
    });
    const maxOi = Math.max(1, ...filteredRows.map((r) => Math.max(r.call?.oi || 0, r.put?.oi || 0)));
    const greekTag = (leg) => (leg?.greekSource === 'broker' ? '<span class="oc-g-tag" title="Broker live Greek">B</span>' : leg?.greekSource === 'bs' ? '<span class="oc-g-tag" title="Black-Scholes est.">BS</span>' : '');
    const oiBar = (side, val) => (val > 0 ? `<span class="oc-oi-bar ${side}" style="width:${Math.min(100, (100 * val) / maxOi).toFixed(1)}%"></span>` : '');

    const callCols = colMode === 'core'
      ? ['IV', 'Δ', 'OI', 'ΔOI', 'LTP']
      : colMode === 'quotes'
        ? ['Spread%', 'Bid', 'Ask', 'Vol', 'OI', 'LTP']
        : ['GEX Cr', 'ρ', 'ν', 'Θ', 'Γ', 'Δ', 'IV', 'Vol', 'ΔOI', 'OI', 'LTP'];
    const putCols = [...callCols].reverse();

    const cell = (leg, label, side, baseCls = '') => {
      const td = (cls, body) => {
        const merged = [baseCls, cls].filter(Boolean).join(' ');
        return `<td${merged ? ` class="${merged}"` : ''}>${body}</td>`;
      };
      if (!leg) return td('', '—');
      switch (label) {
        case 'LTP': return td('', `<strong>${fin(leg.price) ? leg.price.toFixed(2) : '—'}</strong>${strikeActivityTag(leg, side)}`);
        case 'OI': return td('oc-oi-cell', `${oiBar(side, leg.oi)}${fmtLakh(leg.oi)}`);
        case 'ΔOI': return td(fin(leg.changeOI) ? (leg.changeOI > 0 ? 'positive' : leg.changeOI < 0 ? 'negative' : '') : '', `${fmtSigned(leg.changeOI, 0)}${arrTag(leg.changeOI)}`);
        case 'Vol': return td('', fmtLakh(leg.volume));
        case 'IV': return td('', `${fin(leg.iv) ? leg.iv.toFixed(1) + '%' : '—'}${leg.ivSource === 'bs' ? '<span class="oc-g-tag">BS</span>' : ''}`);
        case 'Δ': return td('', `${fin(leg.delta) ? leg.delta.toFixed(3) : '—'}${greekTag(leg)}`);
        case 'Γ': return td('', fin(leg.gamma) ? leg.gamma.toFixed(5) : '—');
        case 'Θ': return td('negative', fin(leg.theta) ? leg.theta.toFixed(2) : '—');
        case 'ν': return td('', fin(leg.vega) ? leg.vega.toFixed(2) : '—');
        case 'ρ': return td('', fin(leg.rho) ? leg.rho.toFixed(3) : '—');
        case 'GEX Cr': return td(fin(leg.gexCr) ? (leg.gexCr > 0 ? 'positive' : leg.gexCr < 0 ? 'negative' : '') : '', fmtSigned(leg.gexCr, 1));
        case 'Bid': return td('', fin(leg.bid) ? leg.bid.toFixed(2) : '—');
        case 'Ask': return td('', fin(leg.ask) ? leg.ask.toFixed(2) : '—');
        case 'Spread%': return td('', fin(leg.spreadPct) ? leg.spreadPct.toFixed(1) + '%' : '—');
        default: return td('', '—');
      }
    };

    let spotInserted = false;
    const bodyRows = filteredRows.map((r) => {
      const isAtm = r.strike === s.atmStrike;
      const itmCall = r.strike < d.spot;
      const itmPut = r.strike > d.spot;
      let spotLine = '';
      if (!spotInserted && r.strike > d.spot) {
        spotInserted = true;
        spotLine = `<tr class="oc-spot-line"><td colspan="${callCols.length + 1 + putCols.length}">— SPOT ₹${fmtNum(d.spot)} ${d.futures?.price ? `· FUT ₹${fmtNum(d.futures.price)} (${fmtSigned(d.futures.basisPts, 1)} pts / ${fmtSigned(d.futures.basisPct, 2, '%')})` : ''} —</td></tr>`;
      }
      const cw = ceWallMap.get(r.strike), pw = peWallMap.get(r.strike);
      const badges = (isAtm ? ' <span class="oc-g-tag">ATM</span>' : '') + (cw ? ` <span class="oc-wall-badge res">R${cw}</span>` : '') + (pw ? ` <span class="oc-wall-badge sup">S${pw}</span>` : '');
      const distPct = ((r.strike - d.spot) / d.spot) * 100;
      const cHtml = callCols.map((c) => cell(r.call, c, 'call', itmCall ? 'itm-call' : '')).join('');
      const pHtml = putCols.map((p) => cell(r.put, p, 'put', itmPut ? 'itm-put' : '')).join('');
      return `${spotLine}<tr class="${isAtm ? 'oc-atm' : ''}">${cHtml}<td class="oc-strike" title="${fmtSigned(distPct, 1, '%')} from spot">${r.strike}${badges}</td>${pHtml}</tr>`;
    }).join('');

    chainOut.innerHTML = `
      <div class="s2p-panel">
        <div class="s2p-panel-head">
          <h2>Actionable Derivatives Briefing · ${e(d.symbol)} (${e(d.expiry)}${fin(d.dte) ? ` · ${d.dte}d` : ''}) ${d.ban?.listed ? '<span class="oc-ban-pill">F&amp;O BAN</span>' : ''}</h2>
          <span class="s2p-meta"><span class="pill ${/Upstox/i.test(d.source || '') && d.marketOpen ? 'good' : ''}">${/Upstox/i.test(d.source || '') ? (d.marketOpen ? 'LIVE · Upstox' : 'Upstox · Closed') : 'NSE Public'}</span> · Greeks: <strong>${d.greekMode === 'broker' ? 'Broker Live' : d.greekMode === 'mixed' ? 'Broker + BS' : 'BS est. (r=' + d.riskFreeRatePct + '%)'}</strong> · ${e(d.timestamp || d.retrievedAt)}</span>
        </div>
        <div class="dx-brief-grid">
          <div class="dx-brief-card">
            <small>1 · Wall-Defended Range${fin(d.dte) && d.dte <= 4 && fin(s.maxPain) ? ' · Expiry Pin' : ''}</small>
            <strong>${fmtInt(brief.support)} – ${fmtInt(brief.resist)}</strong>
            <div class="dx-range-meter"><i style="left:${brief.posPct.toFixed(1)}%"></i></div>
            <p>${e(brief.rangeMsg)}${fin(d.dte) && d.dte <= 4 && fin(s.maxPain) ? ` <br><strong>Max-Pain Magnet:</strong> ${fmtInt(s.maxPain)} (${fmtSigned(s.maxPain - d.spot, 0)} pts / ${fmtSigned((100 * (s.maxPain - d.spot)) / d.spot, 2, '%')})` : ''}</p>
          </div>
          <div class="dx-brief-card">
            <small>2 · Writer Aggression (ΔOI)</small>
            <strong>${e(brief.writerHead)}</strong>
            <p>${e(brief.writerMsg)}</p>
          </div>
          <div class="dx-brief-card">
            <small>3 · Options-Implied Move</small>
            <strong>${fin(s.impliedMovePct) ? `±${s.impliedMovePct}% (₹${fmtNum(s.straddlePts, 1)})` : '—'}</strong>
            <p>Range ${fmtInt(s.impliedLower)}–${fmtInt(s.impliedUpper)}${fin(brief.dailyMovePct) ? ` · 1σ daily ≈ ±${brief.dailyMovePct.toFixed(2)}%` : ''}</p>
          </div>
          <div class="dx-brief-card">
            <small>4 · Fear Skew &amp; IV Surface</small>
            <strong>${e(brief.skewHead)}</strong>
            <p>ATM IV ${fin(s.atmIV) ? s.atmIV.toFixed(1) + '%' : '—'} · ${e(brief.skewMsg)}</p>
          </div>
          <div class="dx-brief-card">
            <small>5 · Gamma &amp; Futures Carry</small>
            <strong>${e(brief.gammaHead)}</strong>
            <p>${e(brief.gammaMsg)} <br>Futures: <strong>${e(brief.futHead)}</strong> — ${e(brief.futMsg)}</p>
          </div>
          <div class="dx-brief-card">
            <small>6 · Intraday CE / PE Buyers Ladder</small>
            <strong class="positive">CE ${e(ladFmt(ladder.ce))}</strong>
            <strong class="negative" style="display:block;margin-top:2px">PE ${e(ladFmt(ladder.pe))}</strong>
            <p>Anchor ~${fmtInt(ladder.anchor)} (Live Spot · lognormal) · 1σ ±${fmtInt(ladder.dailySigma)} · BM touch 92/76/58%</p>
            <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">
              <button type="button" data-dx-copy-ladder style="min-height:28px;font-size:11.5px;padding:3px 9px">Copy Levels</button>
              <a class="button" href="#technicals?symbol=${encodeURIComponent(d.symbol)}&frame=15m" style="min-height:28px;font-size:11.5px;padding:3px 9px">15m Chart ↗</a>
            </div>
          </div>
        </div>
        <div class="dx-dual-canvas">
          <div><h4>Call OI (Red) vs Put OI (Green) Walls</h4><canvas class="oc-wall-canvas" data-oc-canvas></canvas></div>
          <div><h4>Est. Net Dealer GEX by Strike (₹ Cr · +Pin / −Accel)</h4><canvas class="oc-wall-canvas" data-gex-canvas></canvas></div>
        </div>
      </div>

      <div class="s2p-panel">
        <div class="s2p-panel-head">
          <h3>Full Strike-by-Strike Option Chain (Call | Strike | Put)</h3>
          <span class="s2p-meta">PCR OI <strong>${fin(s.pcrOI) ? s.pcrOI.toFixed(2) : '—'}</strong> · Max Pain <strong>${fmtInt(s.maxPain)}</strong> · R1/S1 = Wall Rank · LB/CW/PW/SC/LU = Inferred from ΔLTP &amp; ΔOI</span>
        </div>
        <div class="s2p-scroll-shell">
          ${renderScrollControls('Drag / swipe sideways for all Greeks (Δ, Γ, Θ, ν, ρ, GEX)')}
          <div class="table-wrap oc-wrap s2p-table-wrap"><table>
            <thead>
              <tr class="oc-group"><th class="call-hdr" colspan="${callCols.length}">CALLS (CE)</th><th class="oc-strike">STRIKE</th><th class="put-hdr" colspan="${putCols.length}">PUTS (PE)</th></tr>
              <tr>${callCols.map((c) => `<th>${e(c)}</th>`).join('')}<th class="oc-strike">Strike</th>${putCols.map((p) => `<th>${e(p)}</th>`).join('')}</tr>
            </thead>
            <tbody>${bodyRows}</tbody>
          </table></div>
        </div>
        <div class="s2p-caveat" style="margin-top:8px">${e(d.gexAssumption)}</div>
      </div>`;

    wireTableScroll(chainOut);
    chainOut.querySelector('[data-dx-copy-ladder]')?.addEventListener('click', async () => {
      const txt = [
        `${d.symbol} spot (~${Math.round(d.spot)})`,
        '',
        `CE buyers`,
        ladFmt(ladder.ce),
        '',
        `PE buyers`,
        ladFmt(ladder.pe),
        '',
        `SL ~ Anchor ${Math.round(ladder.anchor)} · Chart Studio locks to Day Open`,
      ].join('\n');
      try { await navigator.clipboard.writeText(txt); U.toast('Copied CE / PE buyers ladder'); }
      catch { U.toast(`CE ${ladFmt(ladder.ce)} | PE ${ladFmt(ladder.pe)}`); }
    });
    const redrawCanvases = () => {
      drawOiWallCanvas(chainOut.querySelector('[data-oc-canvas]'), d);
      drawGexCanvas(chainOut.querySelector('[data-gex-canvas]'), d);
    };
    requestAnimationFrame(redrawCanvases);
    lastDxRedraw = redrawCanvases;
  }

  function renderTermSvg(terms) {
    if (!Array.isArray(terms) || terms.length < 2) return '<span class="s2p-meta">Single expiry</span>';
    const closes = terms.map((t) => t.close).filter(fin);
    if (closes.length < 2) return '';
    const lo = Math.min(...closes), hi = Math.max(...closes), span = Math.max(0.01, hi - lo);
    const W = 170, H = 38, pad = 6;
    const pts = terms.map((t, i) => [pad + (i / (terms.length - 1)) * (W - pad * 2), H - pad - ((t.close - lo) / span) * (H - pad * 2)]);
    const up = closes.at(-1) >= closes[0];
    const col = up ? 'var(--ab-bull, #22c55e)' : 'var(--ab-bear, #ef4444)';
    return `<svg viewBox="0 0 ${W} ${H}" class="dx-term-svg" aria-label="Futures term structure curve"><path d="${pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')}" fill="none" stroke="${col}" stroke-width="2"/>${pts.map((p) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.8" fill="${col}"/>`).join('')}</svg>`;
  }

  function renderRollover() {
    if (!rollOut) return;
    if (!rollData?.available) {
      rollOut.innerHTML = U.error(rollData?.error || 'NSE 3-expiry futures rollover data unavailable.');
      return;
    }
    const sm = rollData.summary || {};
    const idxCards = (rollData.indices || []).map((r) => `
      <div class="dx-pos-card ${r.tone === 'good' ? 'bull' : r.tone === 'bad' ? 'bear' : ''}">
        <div class="dx-pos-card-top"><small>${e(r.symbol)} · ${e(r.nearExpiry?.slice(5))}→${e(r.nextExpiry?.slice(5) || '—')}</small><span class="pill ${r.tone === 'neutral' ? '' : r.tone}">${e(r.verdict)}</span></div>
        <strong>Roll ${r.rolloverPct}% · ${fin(r.annCarryPct) ? r.annCarryPct.toFixed(1) + '% ann.' : '—'}</strong>
        ${renderTermSvg(r.termStructure)}
        <div class="dx-pos-meta"><span>Cost ${fmtSigned(r.rollCostPts, 1)} pts${r.abnormalCarry ? ` · ${e(r.abnormalCarry)}` : ''}</span><span>ΣOI ${fmtSigned(r.combinedOiChgPct, 1, '%')}</span></div>
      </div>`).join('');

    const secChips = [
      `<button type="button" class="dx-sec-chip ${rollSector === 'ALL' ? 'active' : ''}" data-rsec="ALL">All Sectors (${rollData.total})</button>`,
      ...(rollData.sectors || []).slice(0, 12).map((s) => `<button type="button" class="dx-sec-chip ${s.bias} ${rollSector === s.sector ? 'active' : ''}" data-rsec="${e(s.sector)}">${e(s.sector)} <b>${s.avgRollPct}%</b>${fin(s.avgAnnCarryPct) ? ` · ${s.avgAnnCarryPct.toFixed(1)}%` : ''}</button>`),
    ].join('');

    const fChips = [
      ['all', 'All'],
      ['bull', 'Bullish Long Roll'],
      ['bear', 'Bearish Short Roll'],
      ['truth', `Smart-Money Truth (${sm.smartMoneyCount || 0})`],
      ['carry', `Abnormal Carry (${sm.abnormalCarryCount || 0})`],
      ['ban', `Ban / OI Surge (${(rollData.highlights?.banSurge || []).length})`],
    ];

    const q = (rollOut.querySelector('[data-roll-q]')?.value || '').trim().toUpperCase();
    const filterRollRows = (term) => rollData.rows.filter((r) => {
      if (rollSector !== 'ALL' && r.sector !== rollSector) return false;
      if (term && !(r.symbol.includes(term) || String(r.sector || '').toUpperCase().includes(term))) return false;
      if (rollFilter === 'bull') return r.verdict === 'Bullish Long Roll';
      if (rollFilter === 'bear') return r.verdict === 'Bearish Short Roll';
      if (rollFilter === 'truth') return Boolean(r.smartMoneyTruth);
      if (rollFilter === 'carry') return Boolean(r.abnormalCarry);
      if (rollFilter === 'ban') return Boolean(r.banned || (r.combinedOiChgPct ?? 0) >= 8);
      return true;
    });
    const renderRollBody = (list) => list.slice(0, 120).map((r) => `<tr>
      <td><strong>${e(r.symbol)}</strong>${r.banned ? ' <span class="oc-ban-pill">BAN</span>' : ''}<div class="small muted">${e(r.sector || '—')}</div></td>
      <td><span class="pill ${r.tone === 'neutral' ? '' : r.tone}">${e(r.verdict)}</span>${r.smartMoneyTruth ? `<div><span class="pill warn" style="margin-top:2px;font-size:10px">${e(r.smartMoneyTruth)}</span></div>` : ''}</td>
      <td class="num"><strong>${r.rolloverPct.toFixed(1)}%</strong><div class="dx-ls-bar" style="margin-top:3px"><span class="l" style="width:${Math.min(100, r.rolloverPct).toFixed(0)}%;background:var(--ab-accent,#f59e0b)"></span></div></td>
      <td class="num ${fin(r.rollCostPct) ? (r.rollCostPct < 0 ? 'negative' : 'positive') : ''}">${fmtSigned(r.rollCostPct, 2, '%')}${arrTag(r.rollCostDeltaBps)}<div class="small muted">${fin(r.annCarryPct) ? r.annCarryPct.toFixed(1) + '% ann.' : '—'}</div></td>
      <td>${r.abnormalCarry ? `<span class="pill ${r.abnormalCarry === 'Rich Premium' ? 'good' : 'bad'}">${e(r.abnormalCarry)}</span>` : '<span class="s2p-meta">Normal</span>'}</td>
      <td class="num">${fmtLakh(r.combinedOI)}<div class="small ${fin(r.combinedOiChgPct) ? (r.combinedOiChgPct > 0 ? 'positive' : 'negative') : 'muted'}">${fmtSigned(r.combinedOiChgPct, 1, '%')}</div></td>
      <td class="num">${fin(r.deliveryPct) ? r.deliveryPct.toFixed(1) + '%' : '—'}<div class="small muted">${fin(r.deliveryZScore) ? `Z ${fmtSigned(r.deliveryZScore, 1, 'σ')}` : ''}</div></td>
      <td><button type="button" data-open-chain="${e(r.symbol)}">Chain ↗</button></td>
    </tr>`).join('') || '<tr><td colspan="8" class="small muted">No contracts match this filter.</td></tr>';
    let filtered = filterRollRows(q);
    const tableRows = renderRollBody(filtered);

    rollOut.innerHTML = `
      <div class="s2p-panel">
        <div class="s2p-panel-head">
          <h2>${e(sm.headlineVerdict)} · ${e(rollData.nearExpiry || 'Near')} → ${e(rollData.nextExpiry || 'Next')}${fin(rollData.dteNear) ? ` (${rollData.dteNear}d left)` : ''}</h2>
          <span class="s2p-meta">${e(rollData.source)} · ${e(rollData.date)}</span>
        </div>
        <div class="s2p-kpis" style="margin-bottom:10px">
          <div class="s2p-kpi"><small>Market Rollover %</small><strong>${fin(sm.avgRollPct) ? sm.avgRollPct + '%' : '—'}</strong><span>OI-weighted Next + Far share</span></div>
          <div class="s2p-kpi"><small>Avg Annualized Carry</small><strong>${fin(sm.avgAnnCarryPct) ? sm.avgAnnCarryPct + '%' : '—'}</strong><span>Benchmark T-bill ~${sm.riskFreeBenchmarkPct}%</span></div>
          <div class="s2p-kpi"><small>Smart-Money Truth</small><strong class="positive">${sm.smartMoneyCount || 0} stocks</strong><span>Cash Delivery vs Futures conflicts</span></div>
          <div class="s2p-kpi"><small>Ban / Abnormal Carry</small><strong class="${(sm.banCount || 0) > 0 ? 'negative' : ''}">${sm.banCount || 0} ban · ${sm.abnormalCarryCount || 0} carry</strong><span>Pre-ban OI surge alerts</span></div>
        </div>
        <div class="dx-pos-headlines">${idxCards}</div>
        <details class="dx-plain-guide" style="margin-top:10px">
          <summary>New to Rollover? Read this in 15 seconds</summary>
          <p class="small muted" style="margin:6px 0 0"><strong>Why it beats normal OI:</strong> When December nears expiry, Dec OI falls automatically even if big funds stay bullish. <strong>Combined OI (Dec+Jan+Feb)</strong> fixes that illusion. <strong>High Roll % + Higher Roll Cost + OI ↑</strong> = funds are paying up to carry longs into January (<strong>Bullish Long Roll</strong>). <strong>Negative Roll Cost (Backwardation)</strong> = abnormal shorting or squeeze pressure.</p>
        </details>
      </div>

      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3>Sector Rollover Heatmap</h3><span class="s2p-meta">Click any sector to filter below · Green = Bullish majority · Red = Bearish majority</span></div>
        <div class="dx-sec-grid">${secChips}</div>
      </div>

      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3 data-roll-count>Rollover &amp; Smart-Money Matrix (${filtered.length}/${rollData.total})</h3><span class="s2p-meta">Showing top 120 by OI value · Cash ${e(rollData.cashDate || '—')}</span></div>
        <div class="s2p-chips" style="margin-bottom:8px">${fChips.map(([k, lbl]) => `<button type="button" data-rf="${k}" class="${rollFilter === k ? 'primary' : ''}">${e(lbl)}</button>`).join('')}</div>
        <div class="oc-controls" style="margin-bottom:8px"><input type="search" data-roll-q value="${e(q)}" placeholder="Search stock or sector…" style="height:34px;max-width:260px"></div>
        <div class="s2p-scroll-shell">
          ${renderScrollControls('Swipe / drag sideways for Carry, Combined OI & Delivery Z-score')}
          <div class="table-wrap keep-key s2p-table-wrap">
            <table>
              <thead><tr><th>Symbol</th><th>Verdict / Divergence</th><th class="num">Roll %</th><th class="num">Roll Cost</th><th>Carry Flag</th><th class="num">3-Exp OI</th><th class="num">Deliv %</th><th>Chain</th></tr></thead>
              <tbody data-roll-tbody>${tableRows}</tbody>
            </table>
          </div>
        </div>
        <p class="small muted" style="margin-top:8px">Note: NSE Bhavcopy reports all 3 expiries (Near/Next/Far) &amp; active F&amp;O ban list; exact intraday MWPL % is not published in the public Bhavcopy CSV, so Ban/OI Surge combines active bans with ≥+8% combined OI spikes.</p>
      </div>`;
    wireTableScroll(rollOut);
    const bindRollChains = () => rollOut.querySelectorAll('[data-open-chain]').forEach((b) => { b.onclick = () => { showTab('chain'); void loadChain(b.dataset.openChain, ''); }; });
    bindRollChains();
    rollOut.querySelectorAll('[data-rsec]').forEach((b) => { b.onclick = () => { rollSector = b.dataset.rsec; renderRollover(); }; });
    rollOut.querySelectorAll('[data-rf]').forEach((b) => { b.onclick = () => { rollFilter = b.dataset.rf; renderRollover(); }; });
    rollOut.querySelector('[data-roll-q]')?.addEventListener('input', (ev) => {
      filtered = filterRollRows(ev.target.value.trim().toUpperCase());
      const tb = rollOut.querySelector('[data-roll-tbody]');
      const cnt = rollOut.querySelector('[data-roll-count]');
      if (tb) tb.innerHTML = renderRollBody(filtered);
      if (cnt) cnt.textContent = `Rollover & Smart-Money Matrix (${filtered.length}/${rollData.total})`;
      bindRollChains();
    });
  }

  async function loadRollover() {
    rollOut.innerHTML = U.loading('Parsing NSE 3-expiry futures (Dec/Jan/Feb), Roll Cost & Cash Delivery join…');
    try { rollData = await D.api('derivatives-desk?view=rollover'); if (!ctx.valid()) return; renderRollover(); }
    catch (err) { rollOut.innerHTML = U.error(err?.message || 'Rollover engine unavailable.'); }
  }

  async function loadChain(sym, expiry = '', opts = {}) {
    const clean = String(sym || 'NIFTY').trim().toUpperCase();
    currentSym = clean; currentExpiry = expiry; searchForm.elements.symbol.value = clean;
    const id = ++reqSeq;
    if (!opts.silent) chainOut.innerHTML = U.loading(`Loading live option chain, Greeks & GEX for ${clean}…`);
    try {
      const qs = new URLSearchParams({ view: 'chain', symbol: clean });
      if (expiry) qs.set('expiry', expiry);
      if (opts.fresh) qs.set('fresh', '1');
      const next = await D.api('derivatives-desk?' + qs.toString());
      if (!ctx.valid() || id !== reqSeq) return;
      if (opts.silent && !next?.available && chainData?.available) return;
      chainData = next;
      renderChain();
    } catch (err) {
      if (!ctx.valid() || id !== reqSeq) return;
      if (opts.silent && chainData?.available) return;
      chainData = { available: false, symbol: clean, reason: err?.message || 'Option chain request failed.' };
      renderChain();
    }
  }

  function stanceInfo(segKey, data) {
    const net = data?.net ?? 0;
    const ls = fin(data?.lsRatioPct) ? data.lsRatioPct : 50;
    const isFut = segKey === 'futIndex' || segKey === 'futStock';
    const isCall = segKey === 'optIdxCall' || segKey === 'optStkCall';
    if (!data || (!data.long && !data.short)) return { label: 'NO DATA', cls: '', bias: 'flat' };
    if (Math.abs(ls - 50) < 1.5 && Math.abs(net) < 500) return { label: isFut ? 'BALANCED' : 'FLAT', cls: '', bias: 'flat' };
    if (isFut) {
      return net > 0
        ? { label: 'NET LONG', cls: 'good', bias: 'bull' }
        : { label: 'NET SHORT', cls: 'bad', bias: 'bear' };
    }
    if (isCall) {
      return net > 0
        ? { label: 'LONG CALLS', cls: 'good', bias: 'bull' }
        : { label: 'CALL WRITING', cls: 'bad', bias: 'bear' };
    }
    // Put options: Long Puts = bearish/hedge, Put Writing (net short puts) = bullish floor defense
    return net > 0
      ? { label: 'LONG PUTS', cls: 'bad', bias: 'bear' }
      : { label: 'PUT WRITING', cls: 'good', bias: 'bull' };
  }

  function renderPositioning() {
    if (!posOut) return;
    if (!poiData?.available) {
      posOut.innerHTML = U.error(poiData?.error || 'NSE Participant Long-Short data is temporarily unavailable.');
      return;
    }
    const byName = Object.fromEntries(poiData.parties.map((p) => [p.party, p]));
    const fii = byName.FII, dii = byName.DII, pro = byName.Pro, cli = byName.Client;
    const headlineCards = [
      ['FII · Index Futures', fii?.futIndex, 'futIndex'],
      ['FII · Stock Futures', fii?.futStock, 'futStock'],
      ['DII · Index Futures', dii?.futIndex, 'futIndex'],
      ['Pro · Index Options', pro?.optIdxPut, 'optIdxPut'],
      ['Client · Index Futures', cli?.futIndex, 'futIndex'],
    ].map(([title, seg, key]) => {
      const st = stanceInfo(key, seg);
      const ls = fin(seg?.lsRatioPct) ? seg.lsRatioPct : null;
      return `<div class="dx-pos-card ${st.bias}">
        <div class="dx-pos-card-top"><small>${e(title)}</small><span class="pill ${st.cls}">${e(st.label)}</span></div>
        <strong class="${(seg?.net || 0) > 0 ? 'positive' : (seg?.net || 0) < 0 ? 'negative' : ''}">${fmtSigned(seg?.net, 0)} ${arrTag(seg?.chg1d)}</strong>
        <div class="dx-ls-bar" aria-label="Long ${ls != null ? ls.toFixed(1) : '—'}% vs Short"><span class="l" style="width:${ls != null ? Math.max(2, Math.min(98, ls)).toFixed(1) : 50}%"></span></div>
        <div class="dx-pos-meta"><span>Long ${ls != null ? ls.toFixed(1) + '%' : '—'}</span><span>1D ${fmtSigned(seg?.chg1d, 0)}</span></div>
      </div>`;
    }).join('');

    const segDefs = [
      ['futIndex', 'Index Futures'],
      ['futStock', 'Stock Futures'],
      ['optIdxCall', 'Index Calls (CE)'],
      ['optIdxPut', 'Index Puts (PE)'],
      ['optStkCall', 'Stock Calls (CE)'],
      ['optStkPut', 'Stock Puts (PE)'],
    ];
    const order = ['FII', 'DII', 'Pro', 'Client'];
    const matrixBody = order.map((name) => {
      const p = byName[name];
      if (!p) return '';
      const cells = segDefs.map(([k]) => {
        const s = p[k] || {};
        const st = stanceInfo(k, s);
        const ls = fin(s.lsRatioPct) ? s.lsRatioPct : null;
        return `<td class="dx-pos-cell">
          <div class="dx-pos-cell-head"><span class="pill ${st.cls}">${e(st.label)}</span></div>
          <div class="dx-pos-net ${s.net > 0 ? 'positive' : s.net < 0 ? 'negative' : ''}">${fmtSigned(s.net, 0)} ${arrTag(s.chg1d)}</div>
          <div class="dx-ls-bar"><span class="l" style="width:${ls != null ? Math.max(2, Math.min(98, ls)).toFixed(1) : 50}%"></span></div>
          <div class="dx-pos-sub">L ${ls != null ? ls.toFixed(0) + '%' : '—'} · 1D ${fmtLakh(s.chg1d)} · 5D ${fmtLakh(s.chg5d)}</div>
        </td>`;
      }).join('');
      return `<tr><td class="dx-party-col"><strong>${e(name)}</strong><small>${name === 'FII' ? 'Foreign Inst.' : name === 'DII' ? 'Domestic Inst.' : name === 'Pro' ? 'Prop Desks' : 'Retail / HNI'}</small></td>${cells}</tr>`;
    }).join('');

    const histRows = (poiData.history || []).slice().reverse().map((h, idx, arr) => {
      const prev = arr[idx + 1];
      const fNet = h.FII?.futIndexNet, fPrev = prev?.FII?.futIndexNet;
      const fsNet = h.FII?.futStockNet, fsPrev = prev?.FII?.futStockNet;
      const dNet = h.DII?.futIndexNet, dPrev = prev?.DII?.futIndexNet;
      const cNet = h.Client?.futIndexNet, cPrev = prev?.Client?.futIndexNet;
      return `<tr>
        <td><strong>${e(h.date)}</strong></td>
        <td class="num ${fNet > 0 ? 'positive' : 'negative'}">${fmtSigned(fNet, 0)}${arrTag(prev ? fNet - fPrev : null)}</td>
        <td class="num">${fin(h.FII?.futIndexLS) ? h.FII.futIndexLS.toFixed(1) + '%' : '—'}</td>
        <td class="num ${fsNet > 0 ? 'positive' : 'negative'}">${fmtSigned(fsNet, 0)}${arrTag(prev ? fsNet - fsPrev : null)}</td>
        <td class="num ${h.FII?.optIdxCallNet > 0 ? 'positive' : 'negative'}">${fmtSigned(h.FII?.optIdxCallNet, 0)}</td>
        <td class="num ${h.FII?.optIdxPutNet > 0 ? 'negative' : 'positive'}">${fmtSigned(h.FII?.optIdxPutNet, 0)}</td>
        <td class="num ${dNet > 0 ? 'positive' : 'negative'}">${fmtSigned(dNet, 0)}${arrTag(prev ? dNet - dPrev : null)}</td>
        <td class="num ${cNet > 0 ? 'positive' : 'negative'}">${fmtSigned(cNet, 0)}${arrTag(prev ? cNet - cPrev : null)}</td>
      </tr>`;
    }).join('');

    posOut.innerHTML = `
      <div class="s2p-panel">
        <div class="s2p-panel-head">
          <h2>Who Is Sitting Long vs Short? · As of ${e(poiData.date)}</h2>
          <span class="s2p-meta">${e(poiData.source)} · Green bar = Long % · Red = Short %</span>
        </div>
        <div class="dx-pos-headlines">${headlineCards}</div>
      </div>

      <div class="s2p-panel">
        <div class="s2p-panel-head">
          <h3>Party × Contract Positioning Matrix (Futures &amp; Options)</h3>
          <span class="s2p-meta">1D vs ${e(poiData.compare1dDate || '—')} · 5D vs ${e(poiData.compare5dDate || '—')}</span>
        </div>
        <div class="s2p-scroll-shell">
          ${renderScrollControls('Swipe / drag sideways to view Index & Stock contracts')}
          <div class="table-wrap keep-key s2p-table-wrap">
            <table class="dx-pos-table">
              <thead><tr><th>Party</th>${segDefs.map(([, lbl]) => `<th>${e(lbl)}</th>`).join('')}</tr></thead>
              <tbody>${matrixBody}</tbody>
            </table>
          </div>
        </div>
        <div class="dx-pos-note">
          <span><strong>Important data scope:</strong> NSE Clearing officially publishes <em>aggregate exchange-wide</em> FII / DII / Pro / Client contracts split by <strong>Index vs Stock</strong> (not individual stock-by-stock FII/DII contracts). For individual stock Futures buildup (Long Buildup, Short Buildup, Short Covering, Long Unwinding), open the scanner.</span>
          <button type="button" data-jump-fut>F&amp;O Futures Scanner ↗</button>
        </div>
      </div>

      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3>8-Session Positioning Shift (Newest First)</h3></div>
        <div class="s2p-scroll-shell">
          ${renderScrollControls('Swipe / drag sideways')}
          <div class="table-wrap keep-key s2p-table-wrap">
            <table>
              <thead><tr><th>Date</th><th class="num">FII Idx Fut</th><th class="num">FII L%</th><th class="num">FII Stk Fut</th><th class="num">FII Idx CE</th><th class="num">FII Idx PE</th><th class="num">DII Idx Fut</th><th class="num">Client Idx Fut</th></tr></thead>
              <tbody>${histRows}</tbody>
            </table>
          </div>
        </div>
      </div>`;
    wireTableScroll(posOut);
    posOut.querySelector('[data-jump-fut]')?.addEventListener('click', () => showTab('futures'));
  }

  function renderParticipants() {
    if (!poiData?.available) { poiOut.innerHTML = U.error(poiData?.error || 'NSE Participant OI is unavailable.'); return; }
    const segs = [['futIndex', 'Idx Fut'], ['futStock', 'Stk Fut'], ['optIdxCall', 'Idx CE'], ['optIdxPut', 'Idx PE'], ['optStkCall', 'Stk CE'], ['optStkPut', 'Stk PE']];
    const maxAbs = Math.max(1, ...poiData.parties.flatMap((p) => segs.map(([k]) => Math.abs(p[k]?.net || 0))));
    const byName = Object.fromEntries(poiData.parties.map((p) => [p.party, p]));
    const fii = byName.FII, cli = byName.Client, pro = byName.Pro;
    const fiiLS = fii?.futIndex?.lsRatioPct;
    const crowdMsg = fin(fiiLS)
      ? (fiiLS <= 25 ? `FII Index Futures heavily net short (${fiiLS.toFixed(1)}% long) — crowded short positioning carries sharp short-covering squeeze risk on positive triggers.`
        : fiiLS >= 70 ? `FII Index Futures heavily net long (${fiiLS.toFixed(1)}% long) — crowded long exposure raises pullback risk on negative surprises.`
          : `FII Index Futures balanced (${fiiLS.toFixed(1)}% long).`)
      : 'FII L/S ratio unavailable.';
    const smartDiv = fii && cli && fii.futIndex?.net * cli.futIndex?.net < 0
      ? `Smart vs Retail split: FII is net ${fii.futIndex.net > 0 ? 'LONG' : 'SHORT'} index futures while Clients are net ${cli.futIndex.net > 0 ? 'LONG' : 'SHORT'}.`
      : 'FII and Client index futures currently aligned in direction.';

    const cards = poiData.parties.map((p) => {
      const ls = p.futIndex?.lsRatioPct;
      const bars = segs.map(([k, lbl]) => {
        const net = p[k]?.net || 0;
        const w = Math.min(50, (50 * Math.abs(net)) / maxAbs);
        return `<div class="poi-bar-row"><span>${lbl}</span><div class="poi-track"><span class="mid"></span><span class="fill ${net >= 0 ? 'pos' : 'neg'}" style="width:${w.toFixed(1)}%"></span></div><span class="${net > 0 ? 'positive' : net < 0 ? 'negative' : ''}" style="text-align:right;font-weight:600">${fmtLakh(net)}${arrTag(p[k]?.chg1d)}</span></div>`;
      }).join('');
      return `<div class="poi-card"><header><h4>${e(p.party)}</h4><span class="pill ${fin(ls) ? (ls >= 55 ? 'good' : ls <= 35 ? 'bad' : '') : ''}">Idx L/S ${fin(ls) ? ls.toFixed(1) + '%' : '—'}</span></header>${bars}</div>`;
    }).join('');

    const matrixRows = [];
    for (const p of poiData.parties) {
      for (const [k, lbl] of [...segs, ['total', 'Total']]) {
        const s = p[k] || {};
        matrixRows.push(`<tr><td><strong>${e(p.party)}</strong></td><td>${lbl}</td><td class="num">${fmtInt(s.long)}</td><td class="num">${fmtInt(s.short)}</td><td class="num ${s.net > 0 ? 'positive' : s.net < 0 ? 'negative' : ''}"><strong>${fmtSigned(s.net, 0)}</strong>${arrTag(s.chg1d)}</td><td class="num ${s.chg1d > 0 ? 'positive' : s.chg1d < 0 ? 'negative' : ''}">${fmtSigned(s.chg1d, 0)}${arrTag(s.chg1d)}</td><td class="num ${s.chg5d > 0 ? 'positive' : s.chg5d < 0 ? 'negative' : ''}">${fmtSigned(s.chg5d, 0)}${arrTag(s.chg5d)}</td><td class="num">${fin(s.lsRatioPct) ? s.lsRatioPct.toFixed(1) + '%' : '—'}</td></tr>`);
      }
    }

    const histRows = (poiData.history || []).map((h, idx, arr) => {
      const prev = arr[idx - 1];
      return `<tr><td><strong>${e(h.date)}</strong></td>
        <td class="num ${h.FII?.futIndexNet > 0 ? 'positive' : 'negative'}">${fmtSigned(h.FII?.futIndexNet, 0)}${arrTag(prev ? h.FII?.futIndexNet - prev.FII?.futIndexNet : null)}</td>
        <td class="num">${fin(h.FII?.futIndexLS) ? h.FII.futIndexLS.toFixed(1) + '%' : '—'}${arrTag(prev ? h.FII?.futIndexLS - prev.FII?.futIndexLS : null)}</td>
        <td class="num ${h.DII?.futIndexNet > 0 ? 'positive' : 'negative'}">${fmtSigned(h.DII?.futIndexNet, 0)}${arrTag(prev ? h.DII?.futIndexNet - prev.DII?.futIndexNet : null)}</td>
        <td class="num ${h.Pro?.futIndexNet > 0 ? 'positive' : 'negative'}">${fmtSigned(h.Pro?.futIndexNet, 0)}${arrTag(prev ? h.Pro?.futIndexNet - prev.Pro?.futIndexNet : null)}</td>
        <td class="num ${h.Client?.futIndexNet > 0 ? 'positive' : 'negative'}">${fmtSigned(h.Client?.futIndexNet, 0)}${arrTag(prev ? h.Client?.futIndexNet - prev.Client?.futIndexNet : null)}</td>
        <td class="num ${h.FII?.futStockNet > 0 ? 'positive' : 'negative'}">${fmtSigned(h.FII?.futStockNet, 0)}${arrTag(prev ? h.FII?.futStockNet - prev.FII?.futStockNet : null)}</td></tr>`;
    }).join('');

    poiOut.innerHTML = `
      <div class="s2p-panel">
        <div class="s2p-panel-head"><h2>Participant Positioning Read · ${e(poiData.date)}</h2><span class="s2p-meta">${e(poiData.source)} · ${poiData.sessionsLoaded} sessions</span></div>
        <div class="dx-brief-grid" style="margin-bottom:10px">
          <div class="dx-brief-card"><small>FII Crowding Check</small><strong>Idx Fut L/S ${fin(fiiLS) ? fiiLS.toFixed(1) + '%' : '—'}</strong><p>${e(crowdMsg)}</p></div>
          <div class="dx-brief-card"><small>Institutional vs Retail</small><strong>${fii && cli && fii.futIndex?.net * cli.futIndex?.net < 0 ? 'Diverging' : 'Aligned'}</strong><p>${e(smartDiv)}</p></div>
          <div class="dx-brief-card"><small>Pro Desk Options Bias</small><strong>CE ${fmtLakh(pro?.optIdxCall?.net)} · PE ${fmtLakh(pro?.optIdxPut?.net)}</strong><p>Negative PE net = pros writing puts (floor support); negative CE net = capping upside.</p></div>
        </div>
        <div class="poi-party-grid">${cards}</div>
      </div>
      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3>Complete Long / Short / Net Matrix (▲/▼ vs prior session)</h3><span class="s2p-meta">1D vs ${e(poiData.compare1dDate || '—')} · 5D vs ${e(poiData.compare5dDate || '—')}</span></div>
        <div class="s2p-scroll-shell">${renderScrollControls('Swipe / drag sideways')}<div class="table-wrap keep-key s2p-table-wrap"><table><thead><tr><th>Party</th><th>Segment</th><th class="num">Long</th><th class="num">Short</th><th class="num">Net</th><th class="num">1D Δ</th><th class="num">5D Δ</th><th class="num">Long %</th></tr></thead><tbody>${matrixRows.join('')}</tbody></table></div></div>
      </div>
      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3>Recent Sessions Net Trend</h3></div>
        <div class="s2p-scroll-shell">${renderScrollControls('Swipe / drag sideways')}<div class="table-wrap keep-key s2p-table-wrap"><table><thead><tr><th>Date</th><th class="num">FII Idx Net</th><th class="num">FII L/S %</th><th class="num">DII Idx Net</th><th class="num">Pro Idx Net</th><th class="num">Client Idx Net</th><th class="num">FII Stk Net</th></tr></thead><tbody>${histRows}</tbody></table></div></div>
      </div>
      <div class="s2p-panel"><div class="s2p-panel-head"><h3>NSE F&amp;O Ban List (${e(poiData.ban?.date || '—')})</h3></div><div style="display:flex;flex-wrap:wrap;gap:6px">${poiData.ban?.symbols?.length ? poiData.ban.symbols.map((b) => `<span class="oc-ban-pill">${e(b)}</span>`).join(' ') : '<span class="s2p-meta">No securities in ban.</span>'}</div></div>`;
    wireTableScroll(poiOut);
  }

  async function loadParticipants() {
    const msg = U.loading('Loading NSE Participant OI across FII, DII, Pro & Client…');
    if (posOut) posOut.innerHTML = msg;
    poiOut.innerHTML = msg;
    try {
      poiData = await D.api('derivatives-desk?view=participants');
      if (!ctx.valid()) return;
      renderPositioning();
      renderParticipants();
    } catch (err) {
      const errHtml = U.error(err?.message || 'Participant OI unavailable.');
      if (posOut) posOut.innerHTML = errHtml;
      poiOut.innerHTML = errHtml;
    }
  }

  function renderFutures() {
    if (!futData?.available) { futOut.innerHTML = U.error(futData?.error || 'F&O Futures Scanner unavailable.'); return; }
    const freshLongs = futData.rows.filter((r) => !r.isIndex && !r.banned && r.regime === 'Long buildup' && (r.basisPct ?? 0) >= 0).sort((a, b) => (b.oiChgPct || 0) - (a.oiChgPct || 0)).slice(0, 6);
    const squeezes = futData.rows.filter((r) => !r.isIndex && (r.regime === 'Short covering' || r.regime === 'Short buildup') && (r.deliveryZScore ?? -9) >= 0.6).sort((a, b) => (b.deliveryZScore || 0) - (a.deliveryZScore || 0)).slice(0, 6);
    const divs = futData.rows.filter((r) => r.divergence).slice(0, 6);

    const q = (futOut.querySelector('[data-fut-q]')?.value || '').trim().toUpperCase();
    const filterFutRows = (query) => {
      const term = String(query || '').trim().toUpperCase();
      let list = futData.rows.filter((r) => {
        if (term && !(r.symbol.includes(term) || String(r.sector || '').toUpperCase().includes(term))) return false;
        if (futFilter === 'div') return Boolean(r.divergence);
        if (futFilter === 'roll') return Boolean(r.rollFlag);
        if (futFilter === 'ban') return Boolean(r.banned);
        if (futFilter !== 'all') return r.regime === futFilter;
        return true;
      });
      const { key, dir } = futSort;
      return [...list].sort((a, b) => {
        const va = a[key], vb = b[key];
        if (typeof va === 'string' || typeof vb === 'string') return String(va || '').localeCompare(String(vb || '')) * dir;
        return ((fin(va) ? va : -1e12) - (fin(vb) ? vb : -1e12)) * dir;
      });
    };
    const renderFutRowHtml = (list) => list.map((r) => `<tr>
      <td><strong>${e(r.symbol)}</strong>${r.banned ? ' <span class="oc-ban-pill">BAN</span>' : ''}${r.rollFlag ? ' <span class="pill warn">ROLL</span>' : ''}</td>
      <td>${e(r.sector || '—')}</td>
      <td><span class="pill ${r.regime === 'Long buildup' ? 'good' : r.regime === 'Short buildup' ? 'bad' : r.regime === 'Short covering' ? 'warn' : ''}">${e(r.regime)}</span></td>
      <td class="num">₹${fmtNum(r.futClose)}</td>
      <td class="num ${fin(r.basisPct) ? (r.basisPct > 0 ? 'positive' : 'negative') : ''}">${fmtSigned(r.basisPct, 2, '%')}</td>
      <td class="num ${fin(r.priceChgPct) ? (r.priceChgPct > 0 ? 'positive' : 'negative') : ''}">${fmtSigned(r.priceChgPct, 2, '%')}${arrTag(r.priceChgPct)}</td>
      <td class="num">${fmtLakh(r.oi)}</td>
      <td class="num ${fin(r.oiChgPct) ? (r.oiChgPct > 0 ? 'positive' : 'negative') : ''}">${fmtSigned(r.oiChgPct, 1, '%')}${arrTag(r.oiChgPct)}</td>
      <td class="num">${fmtSigned(r.oi3ChgPct, 1, '%')}${arrTag(r.oi3ChgPct)}</td>
      <td class="num">${fin(r.deliveryPct) ? r.deliveryPct.toFixed(1) + '%' : '—'}</td>
      <td>${r.divergence ? `<span class="pill warn">${e(r.divergence)}</span>` : '—'}</td>
      <td><button type="button" data-open-chain="${e(r.symbol)}">Chain ↗</button></td>
    </tr>`).join('');
    let rows = filterFutRows(q);
    const c = futData.counts || {};
    const chips = [['all', `All (${futData.total})`], ['Long buildup', `Long buildup (${c['Long buildup'] || 0})`], ['Short covering', `Short covering (${c['Short covering'] || 0})`], ['Short buildup', `Short buildup (${c['Short buildup'] || 0})`], ['Long unwinding', `Long unwinding (${c['Long unwinding'] || 0})`], ['div', 'Divergence'], ['roll', 'Rollover'], ['ban', `Ban (${futData.banList?.length || 0})`]];
    const th = (lbl, k, num = false) => `<th data-fsort="${k}" class="${num ? 'num' : ''}">${lbl}<span class="s2p-sort-ind">${futSort.key === k ? (futSort.dir > 0 ? '▲' : '▼') : ''}</span></th>`;
    const body = renderFutRowHtml(rows);

    const miniList = (arr, fmt) => arr.length ? arr.map((r) => `<button type="button" class="pill" data-open-chain="${e(r.symbol)}" style="cursor:pointer">${e(r.symbol)} · ${fmt(r)}</button>`).join(' ') : '<span class="s2p-meta">None today</span>';

    futOut.innerHTML = `
      <div class="s2p-panel">
        <div class="s2p-panel-head"><h2>Actionable F&amp;O Highlights · ${e(futData.date)}</h2><span class="s2p-meta">Click any stock pill to open its full strike-by-strike chain</span></div>
        <div class="dx-brief-grid">
          <div class="dx-brief-card"><small>Fresh Long Accumulation</small><div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px">${miniList(freshLongs, (r) => fmtSigned(r.oiChgPct, 1, '% OI'))}</div></div>
          <div class="dx-brief-card"><small>Squeeze / High-Deliv vs Short OI</small><div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px">${miniList(squeezes, (r) => `Z ${fmtSigned(r.deliveryZScore, 1, 'σ')}`)}</div></div>
          <div class="dx-brief-card"><small>Cash vs Futures Divergence</small><div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px">${miniList(divs, (r) => r.oiChgPct < 0 ? 'Deliv↑ OI↓' : 'Deliv↓ OI↑')}</div></div>
        </div>
      </div>
      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3 data-fut-count>All NSE F&amp;O Futures Scanner (${rows.length}/${futData.total})</h3><span class="s2p-meta">${e(futData.source)} · Cash ${e(futData.cashDate || '—')}</span></div>
        <div class="s2p-chips" style="margin-bottom:10px">${chips.map(([k, lbl]) => `<button type="button" data-ff="${e(k)}" aria-pressed="${futFilter === k}" class="${futFilter === k ? 'primary' : ''}">${e(lbl)}</button>`).join('')}</div>
        <div class="oc-controls"><input type="search" data-fut-q value="${e(q)}" placeholder="Filter symbol / sector…" style="height:34px;max-width:260px"><button type="button" data-fut-csv>Export CSV</button></div>
      </div>
      <div class="s2p-panel"><div class="s2p-scroll-shell">${renderScrollControls('Swipe / drag sideways · Click header to sort')}<div class="table-wrap keep-key s2p-table-wrap"><table><thead><tr>${th('Symbol', 'symbol')}${th('Sector', 'sector')}${th('Regime', 'regime')}${th('Fut Close', 'futClose', true)}${th('Basis %', 'basisPct', true)}${th('Price Δ%', 'priceChgPct', true)}${th('OI', 'oi', true)}${th('OI 1D%', 'oiChgPct', true)}${th('OI 3D%', 'oi3ChgPct', true)}${th('Deliv %', 'deliveryPct', true)}<th>Divergence</th><th>Options</th></tr></thead><tbody data-fut-tbody>${body}</tbody></table></div></div></div>`;
    wireTableScroll(futOut);
    const bindChainBtns = () => futOut.querySelectorAll('[data-open-chain]').forEach((b) => { b.onclick = () => { showTab('chain'); void loadChain(b.dataset.openChain, ''); }; });
    bindChainBtns();
    futOut.querySelectorAll('[data-ff]').forEach((b) => { b.onclick = () => { futFilter = b.dataset.ff; renderFutures(); }; });
    futOut.querySelector('[data-fut-q]')?.addEventListener('input', (ev) => {
      rows = filterFutRows(ev.target.value);
      const tb = futOut.querySelector('[data-fut-tbody]');
      const cnt = futOut.querySelector('[data-fut-count]');
      if (tb) tb.innerHTML = renderFutRowHtml(rows);
      if (cnt) cnt.textContent = `All NSE F&O Futures Scanner (${rows.length}/${futData.total})`;
      bindChainBtns();
    });
    futOut.querySelectorAll('[data-fsort]').forEach((h) => {
      h.onclick = () => { const k = h.dataset.fsort; futSort = futSort.key === k ? { key: k, dir: -futSort.dir } : { key: k, dir: k === 'symbol' || k === 'sector' ? 1 : -1 }; renderFutures(); };
    });
    futOut.querySelector('[data-fut-csv]').onclick = () => {
      const hdr = ['Symbol', 'Sector', 'Expiry', 'Regime', 'FutClose', 'BasisPct', 'PriceChgPct', 'OI', 'OIChgPct', 'OI3ChgPct', 'DeliveryPct', 'Divergence', 'Banned'];
      const lines = rows.map((r) => [r.symbol, r.sector || '', r.expiry, r.regime, r.futClose ?? '', r.basisPct ?? '', r.priceChgPct ?? '', r.oi ?? '', r.oiChgPct ?? '', r.oi3ChgPct ?? '', r.deliveryPct ?? '', r.divergence || '', r.banned ? 'YES' : 'NO'].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(','));
      U.download('samatva-fo-futures.csv', [hdr.join(','), ...lines].join('\r\n'), 'text/csv;charset=utf-8');
    };
  }

  async function loadFutures() {
    futOut.innerHTML = U.loading('Loading NSE F&O Bhavcopy across all futures contracts…');
    try { futData = await D.api('derivatives-desk?view=futures'); if (!ctx.valid()) return; renderFutures(); }
    catch (err) { futOut.innerHTML = U.error(err?.message || 'Futures scanner unavailable.'); }
  }

  ctx.root.querySelectorAll('[data-dx-tab]').forEach((b) => { b.onclick = () => showTab(b.dataset.dxTab); });
  ctx.root.querySelectorAll('[data-dx-quick]').forEach((b) => { b.onclick = () => { showTab('chain'); void loadChain(b.dataset.dxQuick, ''); }; });
  searchForm.onsubmit = (ev) => { ev.preventDefault(); showTab('chain'); void loadChain(searchForm.elements.symbol.value, ''); };
  expSel.onchange = () => void loadChain(currentSym, expSel.value);
  rangeSel.onchange = () => { strikeRange = rangeSel.value; if (chainData) renderChain(); };
  colsSel.onchange = () => { colMode = colsSel.value; if (chainData) renderChain(); };
  ctx.root.querySelector('[data-dx-refresh]').onclick = () => {
    if (activeTab === 'chain') void loadChain(currentSym, currentExpiry, { fresh: true });
    else if (activeTab === 'rollover') { rollData = null; void loadRollover(); }
    else if (activeTab === 'positioning' || activeTab === 'participants') { poiData = null; void loadParticipants(); }
    else if (activeTab === 'futures') { futData = null; void loadFutures(); }
  };
  if (liveBtn) {
    liveBtn.onclick = () => {
      livePolling = !livePolling;
      liveBtn.setAttribute('aria-pressed', String(livePolling));
      liveBtn.textContent = livePolling ? '● Live 15s: ON' : 'Live 15s: OFF';
      if (livePolling) { startLiveTimer(); if (activeTab === 'chain') void loadChain(currentSym, currentExpiry, { silent: true, fresh: true }); }
      else stopLiveTimer();
    };
  }
  csvBtn.onclick = () => {
    if (!chainData?.rows?.length) return;
    const hdr = ['Strike', 'CE_LTP', 'CE_OI', 'CE_ChgOI', 'CE_Vol', 'CE_IV', 'CE_Delta', 'CE_Gamma', 'CE_Theta', 'CE_Vega', 'CE_Rho', 'CE_GEX_Cr', 'PE_LTP', 'PE_OI', 'PE_ChgOI', 'PE_Vol', 'PE_IV', 'PE_Delta', 'PE_Gamma', 'PE_Theta', 'PE_Vega', 'PE_Rho', 'PE_GEX_Cr', 'Net_GEX_Cr'];
    const lines = chainData.rows.map((r) => { const c = r.call || {}, p = r.put || {}; return [r.strike, c.price, c.oi, c.changeOI, c.volume, c.iv, c.delta, c.gamma, c.theta, c.vega, c.rho, c.gexCr, p.price, p.oi, p.changeOI, p.volume, p.iv, p.delta, p.gamma, p.theta, p.vega, p.rho, p.gexCr, r.netGexCr].map((v) => v ?? '').join(','); });
    U.download(`samatva-chain-${chainData.symbol}-${chainData.expiry}.csv`, [hdr.join(','), ...lines].join('\r\n'), 'text/csv;charset=utf-8');
  };

  if (activeTab === 'chain') { void loadChain(currentSym, currentExpiry); startLiveTimer(); }
  else if (activeTab === 'rollover') void loadRollover();
  else if (activeTab === 'positioning' || activeTab === 'participants') void loadParticipants();
  else if (activeTab === 'futures') void loadFutures();
}
