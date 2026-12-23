/**
 * Conviction Engine — 5-Point Blind-Spot Risk Check + S2P Runner Reference.
 * Designed to COMPLEMENT Breadth 1.1 Demand (never echo-chamber duplicate RS/trend gates!).
 * Keeps full ~2,357 NSE directory, basket compare list, and verified S2P proof.
 */
import * as U from '/ui.js';
import * as D from '/data.js';
import {
  S2P_STATS,
  fin,
  evaluateS2P,
  attachCrossSectionalDemand,
} from './s2p-engine.mjs';
import {
  loadFullMarketSnapshot,
  wireTableScroll,
  renderScrollControls,
} from './s2p-table.js';

const e = U.esc;
const fmtPx = (x, d = 2) => (fin(x) ? '₹' + x.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
const fmtNum = (x, d = 2) => (fin(x) ? x.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
const fmtSigned = (x, sfx = '', d = 2) => (fin(x) ? `${x > 0 ? '+' : ''}${x.toFixed(d)}${sfx}` : '—');

const PRESETS = {
  core: ['RELIANCE', 'HDFCBANK', 'ICICIBANK', 'SBIN', 'INFY', 'TCS', 'BHARTIARTL', 'LT', 'AXISBANK', 'BAJFINANCE', 'MARUTI', 'TITAN', 'SUNPHARMA', 'M&M'],
  momentum: ['HAL', 'BEL', 'TRENT', 'DIXON', 'PERSISTENT', 'COFORGE', 'INDIGO', 'TVSMOTOR', 'CUMMINSIND', 'POLYCAB', 'MCX', 'CDSL'],
};

const PILL_CLS = { PASS: 'good', FAIL: 'bad', WARN: 'warn', UNKNOWN: '' };
const PILL_TXT = { PASS: 'PASS', FAIL: 'FAIL', WARN: 'WATCH', UNKNOWN: 'N/A' };

function parseSymbols(raw, limit = 40) {
  return [...new Set(
    String(raw || '').toUpperCase().split(/[\s,;]+/).filter((s) => /^[A-Z0-9&.\-:]{1,28}$/.test(s))
  )].slice(0, limit);
}

async function runPool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * Pure, honest 5-Point Blind-Spot Risk Assessment.
 * Unavailable data (e.g. non-F&O cash stocks or missing financials) is ALWAYS `na` — never penalized!
 */
export function buildBlindSpotChecks(res, mktRow, profile) {
  const checks = [];
  const lv = res?.levels || null;
  const m = res?.metrics || {};

  // 1. Earnings & Corporate Event Proximity
  if (mktRow?.upcomingEvent) {
    const days = Number(mktRow.upcomingEvent.daysUntil);
    const sev = fin(days) && days <= 3 ? 'high' : 'watch';
    checks.push({
      n: 1,
      title: 'Earnings / Event Proximity',
      status: sev,
      badge: sev === 'high' ? 'HIGH RISK' : 'WATCH',
      value: `${mktRow.upcomingEvent.purpose || 'Board Meeting'} · ${mktRow.upcomingEvent.date || ''}`,
      note: fin(days) ? `${days <= 0 ? 'Today / imminent' : `In ${days} day(s)`} — overnight gap risk outside technical stops.` : 'Check exchange filing timing before entering.',
    });
  } else if (mktRow) {
    checks.push({
      n: 1,
      title: 'Earnings / Event Proximity',
      status: 'clear',
      badge: 'CLEAR',
      value: 'No imminent board event flagged',
      note: 'Based on NSE event calendar snapshot. Still verify company announcements for sudden news.',
    });
  } else {
    checks.push({
      n: 1,
      title: 'Earnings / Event Proximity',
      status: 'na',
      badge: 'N/A',
      value: 'Event feed unavailable',
      note: 'Not penalized — verify upcoming results date manually.',
    });
  }

  // 2. Cash vs F&O Positioning / Ban Check (supplementary — cash-only NEVER penalized!)
  if (mktRow?.futuresRegime) {
    const reg = mktRow.futuresRegime;
    const oiDelta = fin(mktRow.futuresOiDelta) ? fmtSigned(mktRow.futuresOiDelta, '%', 1) : null;
    const sev = reg === 'Short buildup' ? 'high' : reg === 'Long unwinding' ? 'watch' : 'clear';
    const badge = reg === 'Short buildup' ? 'SHORT OI' : reg === 'Long unwinding' ? 'UNWIND' : reg === 'Long buildup' ? 'ALIGNED' : 'COVERING';
    const div = fin(mktRow.deliveryZScore) && fin(mktRow.futuresOiDelta)
      ? (mktRow.deliveryZScore >= 1.2 && mktRow.futuresOiDelta < -1 ? ' · Divergence: high delivery + falling OI.'
        : mktRow.deliveryZScore <= -0.8 && mktRow.futuresOiDelta > 2 ? ' · Caution: low delivery + rising OI.' : '')
      : '';
    checks.push({
      n: 2,
      title: 'Cash vs F&O Positioning',
      status: sev,
      badge,
      value: `${reg}${oiDelta ? ` (OI ${oiDelta})` : ''}`,
      note: `NSE EOD futures context${div} Open Derivatives tab for full strike-by-strike option chain & Greeks.`,
    });
  } else {
    checks.push({
      n: 2,
      title: 'Cash vs F&O Positioning',
      status: 'na',
      badge: 'CASH ONLY',
      value: 'Not in NSE F&O segment',
      note: '90%+ of NSE stocks are cash-only. Never penalized — many top swing & multibagger winners lack F&O.',
    });
  }

  // 3. Liquidity, Turnover & Delivery Sanity
  const turn = fin(mktRow?.turnoverCr) ? mktRow.turnoverCr : (fin(m.turnoverCr) ? m.turnoverCr : null);
  const deliv = fin(mktRow?.deliveryPct) ? mktRow.deliveryPct : null;
  const delZ = fin(mktRow?.deliveryZScore) ? mktRow.deliveryZScore : null;
  if (fin(turn)) {
    const sev = turn < 2 ? 'high' : turn < 10 ? 'watch' : 'clear';
    const badge = turn < 2 ? 'THIN LIQ' : turn < 10 ? 'MODERATE' : 'LIQUID';
    const delTxt = deliv != null ? ` · Deliv ${deliv.toFixed(1)}%${delZ != null ? ` (${fmtSigned(delZ, 'σ', 1)})` : ''}` : '';
    const streak = mktRow ? ` Streak: ${mktRow.accumulationStreak || 0}D accum / ${mktRow.distributionStreak || 0}D dist.` : '';
    checks.push({
      n: 3,
      title: 'Liquidity & Delivery Sanity',
      status: sev,
      badge,
      value: `₹${fmtNum(turn, 1)} Cr / day${delTxt}`,
      note: `${turn < 2 ? 'High slippage risk for ₹10L+ portfolio positions.' : turn < 10 ? 'Manage position size carefully.' : 'Adequate daily liquidity for standard swing sizes.'}${streak} (High delivery ≠ automatic bullishness.)`,
    });
  } else {
    checks.push({
      n: 3,
      title: 'Liquidity & Delivery Sanity',
      status: 'na',
      badge: 'N/A',
      value: 'Turnover data unavailable',
      note: 'Not penalized — check live bid/ask depth before sizing.',
    });
  }

  // 4. Fundamental & Governance Red Flags (bank-aware!)
  if (profile?.available) {
    const pm = profile.metrics || {};
    const ns = profile.nicheSignals || {};
    const bm = profile.bankMetrics || {};
    const flags = [];
    if (profile.bank) {
      if (fin(bm.gnpa) && bm.gnpa > 4) flags.push(`High GNPA ${bm.gnpa.toFixed(1)}%`);
      if (fin(bm.nnpa) && bm.nnpa > 1.5) flags.push(`Elevated NNPA ${bm.nnpa.toFixed(1)}%`);
      if (fin(bm.roa) && bm.roa < 0.7) flags.push(`Low ROA ${bm.roa.toFixed(2)}%`);
    } else {
      if (fin(pm.de) && pm.de > 1.8) flags.push(`High D/E ${pm.de.toFixed(2)}×`);
      if (fin(ns.cfoToPat3Y) && ns.cfoToPat3Y < 0.5) flags.push(`Weak 3Y CFO/PAT ${ns.cfoToPat3Y.toFixed(2)}×`);
    }
    if (fin(pm.epsTtm) && pm.epsTtm < 0) flags.push(`Loss-making (EPS ₹${pm.epsTtm.toFixed(1)})`);
    if (fin(ns.pledgedPct) && ns.pledgedPct > 10) flags.push(`Promoter pledge ${ns.pledgedPct.toFixed(1)}%`);
    if (fin(ns.promoterYoyDelta) && ns.promoterYoyDelta < -3) flags.push(`Promoter YoY ${fmtSigned(ns.promoterYoyDelta, ' pp', 1)}`);
    if (fin(pm.revenueGrowth) && pm.revenueGrowth < -10) flags.push(`Rev YoY ${fmtSigned(pm.revenueGrowth, '%', 1)}`);
    const sev = flags.length >= 2 || (fin(pm.epsTtm) && pm.epsTtm < 0) || (fin(ns.pledgedPct) && ns.pledgedPct > 25) ? 'high' : flags.length === 1 ? 'watch' : 'clear';
    const summaryBits = [
      profile.bank ? (fin(bm.nim) ? `NIM ${bm.nim.toFixed(2)}%` : 'Bank') : (fin(pm.roce) ? `ROCE ${pm.roce.toFixed(1)}%` : null),
      !profile.bank && fin(pm.de) ? `D/E ${pm.de.toFixed(2)}×` : null,
      fin(pm.pe) ? `P/E ${pm.pe.toFixed(1)}` : null,
      fin(ns.pledgedPct) ? `Pledge ${ns.pledgedPct.toFixed(1)}%` : null,
    ].filter(Boolean).join(' · ');
    checks.push({
      n: 4,
      title: 'Fundamental & Ownership Red Flags',
      status: sev,
      badge: sev === 'high' ? `${flags.length} FLAG(S)` : sev === 'watch' ? '1 WATCH' : 'CLEAN',
      value: flags.length ? flags.slice(0, 2).join(' · ') : (summaryBits || 'No major quantitative flags'),
      note: flags.length ? `${flags.join(' · ')}. Open Compounder Dossier for full multi-year cash flow & disclosures.` : `Checked ${profile.scope || 'TTM'} financials & shareholding. Open Compounder Dossier for full niche data.`,
    });
  } else {
    checks.push({
      n: 4,
      title: 'Fundamental & Ownership Red Flags',
      status: 'na',
      badge: 'N/A',
      value: 'Financial profile unavailable',
      note: 'Not penalized — open Companies or Compounder Dossier to retry.',
    });
  }

  // 5. Extension & Gap Risk vs EMA 20
  if (lv && fin(m.extAtr)) {
    const ext = m.extAtr;
    const stopPct = fin(lv.stopRiskPct) ? lv.stopRiskPct : null;
    const sev = ext > 3.2 || (stopPct != null && stopPct > 11) ? 'high' : ext > 2.2 || (stopPct != null && stopPct > 8) ? 'watch' : 'clear';
    const badge = ext > 3.2 ? 'EXTENDED' : ext > 2.2 ? 'STRETCHED' : ext < -2 ? 'BELOW EMA20' : 'CONTAINED';
    checks.push({
      n: 5,
      title: 'Extension & Stop-Distance Risk',
      status: sev,
      badge,
      value: `${fmtSigned(ext, '× ATR', 2)} from EMA20${stopPct != null ? ` · Stop ${stopPct.toFixed(1)}%` : ''}`,
      note: ext > 3.0 ? 'Extended far above EMA20 — higher pullback/mean-reversion risk if chased.' : `Close ${fmtPx(lv.close)} vs EMA20 ${fmtPx(lv.ema20)} · Hard Stop Ref ${fmtPx(lv.hardStop)}.`,
    });
  } else {
    checks.push({
      n: 5,
      title: 'Extension & Stop-Distance Risk',
      status: 'na',
      badge: 'N/A',
      value: 'Insufficient bars for ATR/EMA20',
      note: 'Not penalized — wait for completed history.',
    });
  }

  return checks;
}

function renderCheckView(res, mktRow, profile, breadthNote) {
  if (!res) return U.loading('Running 5-Point Blind-Spot Risk Check…');
  const lv = res.levels;
  const chgCls = fin(res.metrics?.dayChgPct) ? (res.metrics.dayChgPct > 0 ? 'positive' : res.metrics.dayChgPct < 0 ? 'negative' : 'muted') : 'muted';
  const checks = buildBlindSpotChecks(res, mktRow, profile);
  const highCount = checks.filter((c) => c.status === 'high').length;
  const watchCount = checks.filter((c) => c.status === 'watch').length;
  const naCount = checks.filter((c) => c.status === 'na').length;

  let verdictTone = 'tone-good', verdictPill = 'good', verdictTxt = 'NO MAJOR BLIND SPOTS', verdictSub = 'No critical event, liquidity, fundamental, or extension red flags detected. Proceed to sizing & runner plan.';
  if (highCount > 0) {
    verdictTone = 'tone-bad'; verdictPill = 'bad';
    verdictTxt = `${highCount} HIGH-RISK FLAG${highCount > 1 ? 'S' : ''}`;
    verdictSub = 'Review the highlighted blind spot(s) below before acting on a screener signal — never ignore event, debt, or extension risk.';
  } else if (watchCount > 0) {
    verdictTone = 'tone-warn'; verdictPill = 'warn';
    verdictTxt = `${watchCount} WATCH ITEM${watchCount > 1 ? 'S' : ''}`;
    verdictSub = 'No hard blocker flagged, but one or more areas deserve extra caution before sizing.';
  }

  const isFnO = Boolean(mktRow?.futuresRegime);
  const riskCardsHtml = checks.map((c) => {
    const pillCls = c.status === 'high' ? 'bad' : c.status === 'watch' ? 'warn' : c.status === 'clear' ? 'good' : '';
    return `<div class="dx-risk-card ${c.status}">
      <header><span>${c.n} · ${e(c.title)}</span><span class="pill ${pillCls}">${e(c.badge)}</span></header>
      <strong>${e(c.value)}</strong>
      <small>${e(c.note)}</small>
    </div>`;
  }).join('');

  const p = S2P_STATS.primary;
  return `
    <div class="s2p-verdict ${verdictTone}">
      <div>
        <div class="s2p-verdict-title">
          <h2>${e(res.symbol)}</h2>
          ${lv ? `<span class="s2p-verdict-px">${fmtPx(lv.close)}</span><span class="${chgCls}" style="font-weight:600">${fmtSigned(lv.dayChgPct, '%')}</span>` : ''}
          <span class="pill ${verdictPill}">${e(verdictTxt)}</span>
          <span class="pill">${isFnO ? 'F&O' : 'Cash-only'}</span>
          ${mktRow?.cap && mktRow.cap !== 'unclassified' ? `<span class="pill">${e(mktRow.cap.toUpperCase())}${mktRow.capRank ? ` #${mktRow.capRank}` : ''}</span>` : ''}
        </div>
        <p>${e(verdictSub)}</p>
        <div class="s2p-meta" style="margin-top:4px">Completed close: <strong>${e(res.asOf || 'Unavailable')}</strong> · ${naCount ? `${naCount} N/A (not penalized) · ` : ''}${e(breadthNote || 'Breadth 1.1 stays primary entry engine')}</div>
      </div>
      <div class="actions">
        <a class="button primary" href="#breakout-radar?view=plan&symbol=${encodeURIComponent(res.symbol)}">Plan 75/25 &amp; Chart ↗</a>
        ${isFnO ? `<a class="button" href="#derivatives?symbol=${encodeURIComponent(res.symbol)}">Option Chain &amp; Greeks ↗</a>` : ''}
        <a class="button" href="#compounders?view=dossier&symbol=${encodeURIComponent(res.symbol)}">Compounder Dossier ↗</a>
        <a class="button" href="#technicals?symbol=${encodeURIComponent(res.symbol)}">Full Chart ↗</a>
      </div>
    </div>

    <div class="s2p-panel">
      <div class="s2p-panel-head">
        <h3>1 · 5-Point Blind-Spot Risk Check (Complements Breadth 1.1 Demand)</h3>
        <span class="s2p-meta">Non-duplicate checks · Missing / cash-only data is never penalized</span>
      </div>
      <div class="dx-grid-5">${riskCardsHtml}</div>
    </div>

    <div class="s2p-panel">
      <div class="s2p-panel-head">
        <h3>2 · S2P E1_TrendRS | R25 | L10 Runner Rule (Exit Reference Only)</h3>
        <span class="pill">${e(res.e1Pass === true ? 'RUNNER ELIGIBLE' : res.e1Pass === false ? 'EXIT 100%' : 'N/A')}</span>
      </div>
      <p class="s2p-meta" style="margin:0 0 10px">Not an independent entry confirmation (98.7% of Breadth 1.1 entries already have RS63 &gt; 0). Use strictly to decide whether to hold a 25% runner past an ordinary exit.</p>
      <div class="s2p-gates">
        ${res.e1Checks.map((g) => `<div class="s2p-gate ${g.status === 'PASS' ? 'pass' : g.status === 'FAIL' ? 'fail' : ''}">
          <header><span>${e(g.label)}</span><span class="pill ${PILL_CLS[g.status] || ''}">${PILL_TXT[g.status] || 'N/A'}</span></header>
          <strong>${e(g.value)}</strong><small>${e(g.detail)}</small>
        </div>`).join('')}
      </div>
      ${lv ? `<div class="s2p-kpis" style="margin-top:10px">
        <div class="s2p-kpi"><small>20D Pivot</small><strong>${fmtPx(lv.pivot20)}</strong><span>EMA20 ${fmtPx(lv.ema20)}</span></div>
        <div class="s2p-kpi"><small>Hard Stop Ref</small><strong class="negative">${fmtPx(lv.hardStop)}</strong><span>Risk ${fmtNum(lv.stopRiskPct, 1)}% · exit 100%</span></div>
        <div class="s2p-kpi"><small>10D Low Trail (L10)</small><strong class="positive">${fmtPx(lv.l10Trail)}</strong><span>Today break &lt; ${fmtPx(lv.l10Prev)}</span></div>
        <div class="s2p-kpi"><small>3×ATR14 Trail (Alt)</small><strong>${fmtPx(lv.atr3Trail)}</strong><span>ATR14 ${fmtPx(lv.atr14)}</span></div>
      </div>` : ''}
    </div>

    <div class="s2p-caveat">
      <strong>S2P Exit Reference Stats</strong> (${e(S2P_STATS.window)}, ₹10L start, 40 bp RT):
      <strong>${p.cagr}% CAGR</strong> · Max DD <strong>${p.maxDd}%</strong> (${p.ddDays}d) · Calmar <strong>${p.calmar}</strong> · PF <strong>${p.pf}</strong> · Sharpe <strong>${p.sharpe}</strong>.
      Live screener stays on <strong>Breadth 1.1 Demand</strong>. Zero fake win-probability score shown.
    </div>`;
}

function renderStatsView() {
  const rows = [S2P_STATS.primary, S2P_STATS.atr3, S2P_STATS.demandBase, S2P_STATS.l3p90];
  const tri = S2P_STATS.nifty500Tri;
  const tableRows = rows.map((r) => `<tr>
    <td><strong>${e(r.name)}</strong></td>
    <td class="num ${r.cagr >= 34 ? 'positive' : ''}"><strong>${r.cagr.toFixed(2)}%</strong></td>
    <td class="num">${r.win.toFixed(2)}% (${r.wins}/${r.closed})</td>
    <td class="num">${r.maxDd.toFixed(2)}%</td>
    <td class="num">${r.ddDays} d</td>
    <td class="num">${r.calmar.toFixed(2)}</td>
    <td class="num">${r.pf.toFixed(2)}</td>
    <td class="num">${r.sharpe.toFixed(2)}</td>
    <td class="num">₹${(r.endNav / 1e5).toFixed(2)}L</td>
  </tr>`).join('') + `<tr>
    <td>${e(tri.name)}</td>
    <td class="num">${tri.cagr.toFixed(2)}%</td><td class="num">—</td>
    <td class="num negative">${tri.maxDd.toFixed(2)}%</td><td class="num">${tri.ddDays} d</td>
    <td class="num">0.63</td><td class="num">—</td><td class="num">${tri.sharpe.toFixed(2)}</td>
    <td class="num">₹${(tri.endNav / 1e5).toFixed(2)}L</td>
  </tr>`;

  const p = S2P_STATS.primary, d = S2P_STATS.demandBase, a = S2P_STATS.atr3, l3 = S2P_STATS.l3p90;
  return `
    <div class="s2p-panel">
      <div class="s2p-panel-head"><h2>Verified Strategy Scorecard (Standard, 40 bp, lag=0)</h2><span class="s2p-meta">${e(S2P_STATS.window)} · ₹10,00,000 start</span></div>
      <div class="s2p-scroll-shell">
        ${renderScrollControls('Swipe / drag sideways')}
        <div class="table-wrap keep-key s2p-table-wrap"><table>
          <thead><tr><th>Strategy</th><th class="num">CAGR</th><th class="num">Win (W/Closed)</th><th class="num">Max DD</th><th class="num">Recovery</th><th class="num">Calmar</th><th class="num">PF</th><th class="num">Sharpe</th><th class="num">End NAV</th></tr></thead>
          <tbody>${tableRows}</tbody>
        </table></div>
      </div>
    </div>

    <div class="s2p-panel">
      <div class="s2p-panel-head"><h3>270-Scenario Stress &amp; Friction Comparison (3 Engines × 3 Costs × 30 Lags)</h3></div>
      <div class="s2p-scroll-shell">
        ${renderScrollControls('Swipe / drag sideways')}
        <div class="table-wrap keep-key s2p-table-wrap"><table>
          <thead><tr><th>Strategy</th><th class="num">Med CAGR (40 bp)</th><th class="num">Worst DD (40 bp)</th><th class="num">Med CAGR (80 bp)</th><th class="num">Med CAGR (120 bp)</th><th class="num">Worst DD (120 bp)</th><th class="num">Extreme Slip CAGR / Win</th></tr></thead>
          <tbody>
            <tr><td><strong>${e(p.name)}</strong></td><td class="num positive">${p.medCagr40}%</td><td class="num">${p.worstDd40}%</td><td class="num">${p.medCagr80}%</td><td class="num">${p.medCagr120}%</td><td class="num">${p.worstDd120}%</td><td class="num">${p.extremeSlipCagr}% / ${p.extremeSlipWin}%</td></tr>
            <tr><td><strong>${e(a.name)}</strong></td><td class="num">${a.medCagr40}%</td><td class="num">${a.worstDd40}%</td><td class="num">${a.medCagr80}%</td><td class="num">${a.medCagr120}%</td><td class="num">${a.worstDd120}%</td><td class="num">—</td></tr>
            <tr><td>${e(d.name)}</td><td class="num">${d.medCagr40}%</td><td class="num">${d.worstDd40}%</td><td class="num">${d.medCagr80}%</td><td class="num">${d.medCagr120}%</td><td class="num">${d.worstDd120}%</td><td class="num">${d.extremeSlipCagr}% / ${d.extremeSlipWin}%</td></tr>
            <tr><td>${e(l3.name)}</td><td class="num">${l3.medCagr40}%</td><td class="num">${l3.worstDd40}%</td><td class="num">—</td><td class="num">—</td><td class="num">—</td><td class="num negative">${l3.extremeSlipCagr}% / ${l3.extremeSlipWin}%</td></tr>
          </tbody>
        </table></div>
      </div>
    </div>

    <div class="s2p-panel">
      <div class="s2p-panel-head"><h3>What Was Removed &amp; Honest Limits</h3></div>
      <div class="s2p-caveat"><ul>${S2P_STATS.caveats.map((c) => `<li>${e(c)}</li>`).join('')}</ul></div>
    </div>`;
}

export function convictionDesk(ctx) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const initSym = (params.get('symbol') || D.symbolValue() || 'RELIANCE').toUpperCase();
  const reqView = params.get('view');
  let activeTab = (reqView === 'all' || reqView === 'screener') ? 'all'
    : (reqView === 'compare' || reqView === 'leading') ? 'compare'
      : (reqView === 'stats' || reqView === 'studies') ? 'stats' : 'check';
  let currentSymbol = initSym;
  let lastBench = null;
  let lastBreadthNote = '';
  let marketSnap = null;
  let marketMap = new Map();
  let marketPage = 1;
  let mktSort = { key: 'turnoverCr', dir: -1 };
  let lastCompareRows = [];
  let cmpSort = { key: 'rank', dir: 1 };
  let reqSeq = 0;
  const PAGE_SIZE = 50;

  ctx.root.innerHTML = U.head(
    'Conviction Engine',
    '5-Point Blind-Spot Risk Check complementing Breadth 1.1 Demand — plus ~2,350+ NSE directory, basket ranking, and S2P runner proof.',
    `<div class="actions"><a class="button" href="#derivatives?symbol=${encodeURIComponent(currentSymbol)}" data-conv-deriv-link>Derivatives ↗</a><a class="button" href="#compounders?view=dossier&symbol=${encodeURIComponent(currentSymbol)}" data-conv-comp-link>Compounder Dossier ↗</a><a class="button" href="#breakout-radar?view=plan&symbol=${encodeURIComponent(currentSymbol)}" data-conv-plan-link>Plan &amp; Chart ↗</a></div>`,
    'Blind-Spot Risk Check'
  ) + `
  <section class="s2p-shell">
    <div class="s2p-bar">
      <div class="s2p-tabs" role="tablist" aria-label="Conviction Engine views">
        <button type="button" role="tab" data-s2p-tab="check" aria-selected="${activeTab === 'check'}">Check Stock</button>
        <button type="button" role="tab" data-s2p-tab="all" aria-selected="${activeTab === 'all'}">All NSE (~2,350)</button>
        <button type="button" role="tab" data-s2p-tab="compare" aria-selected="${activeTab === 'compare'}">Compare List</button>
        <button type="button" role="tab" data-s2p-tab="stats" aria-selected="${activeTab === 'stats'}">Stats &amp; Proof</button>
      </div>
      <form class="s2p-search" data-s2p-search>
        <input type="search" name="symbol" value="${e(currentSymbol)}" placeholder="NSE symbol (e.g. RELIANCE)…" aria-label="Inspect NSE symbol" maxlength="30" required>
        <button type="submit" class="primary">Check</button>
      </form>
    </div>

    <div data-s2p-view="check" ${activeTab === 'check' ? '' : 'hidden'}></div>

    <div data-s2p-view="all" ${activeTab === 'all' ? '' : 'hidden'}>
      <div class="s2p-panel">
        <div class="s2p-panel-head">
          <h2>All NSE Official Equities Snapshot</h2>
          <span class="s2p-meta" data-mkt-meta>Loading full NSE directory…</span>
        </div>
        <div class="s2p-form-grid">
          <label>Search Symbol / Sector<input type="search" data-mf="q" placeholder="e.g. TATA, Auto, HAL…"></label>
          <label>Market Cap
            <select data-mf="cap">
              <option value="all">All NSE Equities</option>
              <option value="large">Large Cap (1–100)</option>
              <option value="mid">Mid Cap (101–250)</option>
              <option value="small">Small Cap (251+)</option>
            </select>
          </label>
          <label>Min Turnover
            <select data-mf="turn">
              <option value="0">All</option>
              <option value="2">₹2 Cr+</option>
              <option value="10" selected>₹10 Cr+</option>
              <option value="50">₹50 Cr+</option>
              <option value="200">₹200 Cr+</option>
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
              <option value="accum">Accum Streak ≥2D</option>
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

    <div data-s2p-view="compare" ${activeTab === 'compare' ? '' : 'hidden'}>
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
          <textarea data-compare-input placeholder="Paste up to 40 NSE symbols (comma, space, or newline separated)…">${e(PRESETS.core.slice(0, 10).join(', '))}</textarea>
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

    <div data-s2p-view="stats" ${activeTab === 'stats' ? '' : 'hidden'}>${renderStatsView()}</div>
  </section>`;

  const checkHost = ctx.root.querySelector('[data-s2p-view="check"]');
  const mktOut = ctx.root.querySelector('[data-mkt-out]');
  const mktMeta = ctx.root.querySelector('[data-mkt-meta]');
  const mktCount = ctx.root.querySelector('[data-mkt-count]');
  const compareOut = ctx.root.querySelector('[data-compare-out]');
  const compareStatus = ctx.root.querySelector('[data-compare-status]');
  const compareInput = ctx.root.querySelector('[data-compare-input]');
  const compareCsvBtn = ctx.root.querySelector('[data-compare-csv]');
  const searchForm = ctx.root.querySelector('[data-s2p-search]');

  function syncLinks(sym) {
    const pLink = ctx.root.querySelector('[data-conv-plan-link]');
    const dLink = ctx.root.querySelector('[data-conv-deriv-link]');
    const cLink = ctx.root.querySelector('[data-conv-comp-link]');
    if (pLink) pLink.href = `#breakout-radar?view=plan&symbol=${encodeURIComponent(sym)}`;
    if (dLink) dLink.href = `#derivatives?symbol=${encodeURIComponent(sym)}`;
    if (cLink) cLink.href = `#compounders?view=dossier&symbol=${encodeURIComponent(sym)}`;
  }

  function showTab(next) {
    activeTab = next;
    ctx.root.querySelectorAll('[data-s2p-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.s2pTab === next)));
    ctx.root.querySelectorAll('[data-s2p-view]').forEach((p) => { p.hidden = p.dataset.s2pView !== next; });
    if (next === 'all' && !marketSnap) void loadMarket();
    if (next === 'stats') wireTableScroll(ctx.root.querySelector('[data-s2p-view="stats"]'));
  }

  async function ensureBenchmark() {
    if (Array.isArray(lastBench) && lastBench.length >= 70) return lastBench;
    try {
      const b500 = await D.api('history?symbol=NIFTY500&range=1y');
      if (Array.isArray(b500?.bars) && b500.bars.length >= 70) { lastBench = b500.bars; return lastBench; }
    } catch {}
    try {
      const b50 = await D.api('history?symbol=NIFTY&range=1y');
      if (Array.isArray(b50?.bars) && b50.bars.length >= 70) { lastBench = b50.bars; return lastBench; }
    } catch {}
    return [];
  }

  async function ensureMarketMap() {
    if (marketSnap?.rows?.length) return marketSnap;
    try {
      marketSnap = await loadFullMarketSnapshot(false);
      marketMap = new Map((marketSnap?.rows || []).map((r) => [r.symbol, r]));
    } catch {}
    return marketSnap;
  }

  async function loadBreadthNote() {
    try {
      const st = await D.api('market-breadth?view=statistics');
      if (st?.regimeLabel) {
        const r5 = fin(st.advRatio5dPct) ? ` · 5D up ${st.advRatio5dPct.toFixed(1)}%` : '';
        const r10 = fin(st.advRatio10dPct) ? ` · 10D up ${st.advRatio10dPct.toFixed(1)}%` : '';
        lastBreadthNote = `Market regime: ${st.regimeLabel}${r5}${r10}`;
      }
    } catch {}
  }

  async function inspectSymbol(raw) {
    const sym = parseSymbols(raw, 1)[0];
    if (!sym) return;
    currentSymbol = sym;
    searchForm.elements.symbol.value = sym;
    syncLinks(sym);
    showTab('check');
    const id = ++reqSeq;
    checkHost.innerHTML = U.loading(`Running 5-Point Blind-Spot Risk Check for ${sym}…`);

    const [histRes, bench, , , profRes] = await Promise.all([
      D.api('history?' + new URLSearchParams({ symbol: sym, range: '1y' })).catch((err) => ({ error: err?.message || 'Failed to load history' })),
      ensureBenchmark(),
      ensureMarketMap(),
      loadBreadthNote(),
      D.api('company-profile?' + new URLSearchParams({ symbol: sym })).catch(() => null),
    ]);
    if (!ctx.valid() || id !== reqSeq) return;
    if (histRes?.error || !Array.isArray(histRes?.bars)) {
      checkHost.innerHTML = U.error(histRes?.error || `No daily history available for ${sym}.`);
      return;
    }
    const res = evaluateS2P({ symbol: sym, dailyBars: histRes.bars, benchBars: bench });
    checkHost.innerHTML = renderCheckView(res, marketMap.get(sym) || null, profRes, lastBreadthNote);
  }

  function filteredMarketRows() {
    const rows = marketSnap?.rows || [];
    const q = (ctx.root.querySelector('[data-mf="q"]')?.value || '').trim().toUpperCase();
    const cap = ctx.root.querySelector('[data-mf="cap"]')?.value || 'all';
    const minTurn = Number(ctx.root.querySelector('[data-mf="turn"]')?.value || 0);
    const hi52 = ctx.root.querySelector('[data-mf="hi52"]')?.value || 'all';
    const scope = ctx.root.querySelector('[data-mf="scope"]')?.value || 'all';

    const out = rows.filter((r) => {
      if (q && !(r.symbol.includes(q) || String(r.sector || '').toUpperCase().includes(q))) return false;
      if (cap !== 'all' && r.cap !== cap) return false;
      if ((r.turnoverCr || 0) < minTurn) return false;
      if (hi52 !== 'all' && (!fin(r.from52wHighPct) || r.from52wHighPct < Number(hi52))) return false;
      if (scope === 'fo' && !r.futuresRegime) return false;
      if (scope === 'accum' && (r.accumulationStreak || 0) < 2) return false;
      if (scope === 'event' && !r.upcomingEvent) return false;
      return true;
    });

    const { key, dir } = mktSort;
    out.sort((a, b) => {
      const va = a[key], vb = b[key];
      if (typeof va === 'string' || typeof vb === 'string') return String(va || '').localeCompare(String(vb || '')) * dir;
      const na = fin(va) ? va : -1e12, nb = fin(vb) ? vb : -1e12;
      return (na - nb) * dir;
    });
    return out;
  }

  function renderMarketTable() {
    const filtered = filteredMarketRows();
    const total = marketSnap?.rows?.length || 0;
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    marketPage = Math.max(1, Math.min(totalPages, marketPage));
    const slice = filtered.slice((marketPage - 1) * PAGE_SIZE, marketPage * PAGE_SIZE);
    mktCount.textContent = `${filtered.length.toLocaleString('en-IN')} shown of ${total.toLocaleString('en-IN')} NSE stocks · Page ${marketPage}/${totalPages}`;

    if (!slice.length) {
      mktOut.innerHTML = U.empty('No NSE stocks match the current filters.');
      return;
    }

    const th = (label, key, num = false) => `<th data-msort="${key}" class="${num ? 'num' : ''}">${label}<span class="s2p-sort-ind">${mktSort.key === key ? (mktSort.dir > 0 ? '▲' : '▼') : ''}</span></th>`;
    const body = slice.map((r) => {
      const chgCls = fin(r.change) ? (r.change > 0 ? 'positive' : r.change < 0 ? 'negative' : '') : '';
      return `<tr data-pick="${e(r.symbol)}">
        <td><strong>${e(r.symbol)}</strong></td>
        <td>${e(r.sector || '—')}</td>
        <td class="num">${fin(r.capRank) ? '#' + r.capRank : '—'}</td>
        <td class="num">${fmtPx(r.close)}</td>
        <td class="num ${chgCls}">${fmtSigned(r.change, '%')}</td>
        <td class="num">₹${fmtNum(r.turnoverCr, 1)}</td>
        <td class="num">${fin(r.from52wHighPct) ? fmtSigned(r.from52wHighPct, '%', 1) : '—'}</td>
        <td class="num">${fin(r.relativeTurnover) ? r.relativeTurnover.toFixed(2) + '×' : '—'}</td>
        <td class="num">${fin(r.deliveryPct) ? r.deliveryPct.toFixed(1) + '%' : '—'}</td>
        <td>${e(r.futuresRegime || '—')}</td>
        <td>${r.upcomingEvent ? `<span class="pill warn">${e(r.upcomingEvent.daysUntil + 'd')}</span>` : '—'}</td>
        <td><button type="button" data-check-sym="${e(r.symbol)}">Check</button></td>
      </tr>`;
    }).join('');

    mktOut.innerHTML = `<div class="s2p-panel">
      <div class="s2p-scroll-shell">
        ${renderScrollControls('Swipe / drag sideways · Click column to sort')}
        <div class="table-wrap keep-key s2p-table-wrap"><table>
          <thead><tr>
            ${th('Stock', 'symbol')}
            ${th('Sector', 'sector')}
            ${th('Rank', 'capRank', true)}
            ${th('Close', 'close', true)}
            ${th('1D %', 'change', true)}
            ${th('Turnover Cr', 'turnoverCr', true)}
            ${th('vs 52W Hi', 'from52wHighPct', true)}
            ${th('Rel Turn', 'relativeTurnover', true)}
            ${th('Deliv %', 'deliveryPct', true)}
            ${th('Futures OI', 'futuresRegime')}
            <th>Event</th>
            <th>Open</th>
          </tr></thead>
          <tbody>${body}</tbody>
        </table></div>
      </div>
      <div class="s2p-pager">
        <span>Showing ${(marketPage - 1) * PAGE_SIZE + 1}–${Math.min(marketPage * PAGE_SIZE, filtered.length)} of ${filtered.length.toLocaleString('en-IN')}</span>
        <div class="actions">
          <button type="button" data-mp="-1" ${marketPage <= 1 ? 'disabled' : ''}>‹ Prev</button>
          <button type="button" data-mp="1" ${marketPage >= totalPages ? 'disabled' : ''}>Next ›</button>
        </div>
      </div>
    </div>`;

    wireTableScroll(mktOut);
    mktOut.querySelectorAll('[data-msort]').forEach((h) => {
      h.onclick = () => {
        const k = h.dataset.msort;
        mktSort = mktSort.key === k ? { key: k, dir: -mktSort.dir } : { key: k, dir: k === 'symbol' || k === 'sector' || k === 'capRank' ? 1 : -1 };
        renderMarketTable();
      };
    });
    mktOut.querySelectorAll('[data-mp]').forEach((b) => {
      b.onclick = () => { marketPage += Number(b.dataset.mp); renderMarketTable(); };
    });
    mktOut.querySelectorAll('[data-pick]').forEach((tr) => {
      tr.onclick = () => void inspectSymbol(tr.dataset.pick);
    });
  }

  async function loadMarket(force = false) {
    mktMeta.textContent = 'Fetching full NSE closing scan (~2,350+ equities)…';
    mktOut.innerHTML = U.loading('Loading full NSE equity snapshot…');
    try {
      marketSnap = await loadFullMarketSnapshot(force);
      marketMap = new Map((marketSnap?.rows || []).map((r) => [r.symbol, r]));
      mktMeta.textContent = `${(marketSnap?.rows?.length || 0).toLocaleString('en-IN')} NSE stocks · Close ${marketSnap?.date || '—'} · ${marketSnap?.futuresCount || 0} F&O · ${marketSnap?.week52Count || 0} 52W ranges`;
      renderMarketTable();
    } catch (err) {
      mktMeta.textContent = 'Unavailable';
      mktOut.innerHTML = U.error(err?.message || 'Unable to load NSE market snapshot.');
    }
  }

  function renderCompareTable() {
    if (!lastCompareRows.length) return;
    const rankMap = { S2P_READY: 0, EXTENDED: 1, DEVELOPING: 2, PARTIAL_DATA: 3, NO_RETAIN: 4, EXIT_RUNNER: 5, INSUFFICIENT_DATA: 6 };
    const rows = [...lastCompareRows].sort((a, b) => {
      const { key, dir } = cmpSort;
      if (key === 'symbol') return a.symbol.localeCompare(b.symbol) * dir;
      if (key === 'rs63') return ((fin(a.metrics?.rs63) ? a.metrics.rs63 : -999) - (fin(b.metrics?.rs63) ? b.metrics.rs63 : -999)) * dir;
      if (key === 'rvol20') return ((a.metrics?.rvol20 ?? -1) - (b.metrics?.rvol20 ?? -1)) * dir;
      if (key === 'demand') return ((a.metrics?.demandListPct ?? -1) - (b.metrics?.demandListPct ?? -1)) * dir;
      if (key === 'ext') return (Math.abs(a.metrics?.extAtr ?? 99) - Math.abs(b.metrics?.extAtr ?? 99)) * dir;
      return ((rankMap[a.status] ?? 9) - (rankMap[b.status] ?? 9)) * dir || ((b.metrics?.rs63 ?? -999) - (a.metrics?.rs63 ?? -999));
    });

    const th = (lbl, key, num = false) => `<th data-csort="${key}" class="${num ? 'num' : ''}">${lbl}<span class="s2p-sort-ind">${cmpSort.key === key ? (cmpSort.dir > 0 ? '▲' : '▼') : ''}</span></th>`;
    const body = rows.map((r) => {
      const m = r.metrics || {}, lv = r.levels || {};
      const e1Tag = r.e1Pass === true ? '<span class="pill good">PASS</span>' : r.e1Pass === false ? '<span class="pill bad">FAIL</span>' : '<span class="pill">N/A</span>';
      return `<tr data-pick="${e(r.symbol)}">
        <td><strong>${e(r.symbol)}</strong></td>
        <td><span class="pill ${e(r.statusTone || '')}">${e(r.statusLabel)}</span></td>
        <td>${e(r.setupLabel)}</td>
        <td>${e1Tag}</td>
        <td class="num">${fmtPx(lv.close)}</td>
        <td class="num ${fin(m.rs63) ? (m.rs63 > 0 ? 'positive' : 'negative') : ''}">${fmtSigned(m.rs63, ' pp', 1)}</td>
        <td class="num">${fin(m.rvol20) ? m.rvol20.toFixed(2) + '×' : '—'}</td>
        <td class="num">${fin(m.cmf20) ? m.cmf20.toFixed(2) : '—'}</td>
        <td class="num">${fin(m.demandListPct) ? m.demandListPct.toFixed(0) : '—'}</td>
        <td class="num">${fin(m.extAtr) ? m.extAtr.toFixed(1) + '×' : '—'}</td>
        <td class="num positive">${fmtPx(lv.l10Trail)}</td>
        <td class="num negative">${fmtPx(lv.hardStop)}</td>
        <td><a class="button" href="#breakout-radar?view=plan&symbol=${encodeURIComponent(r.symbol)}" data-stop-row>Plan</a></td>
      </tr>`;
    }).join('');

    compareOut.innerHTML = `<div class="s2p-panel">
      <div class="s2p-panel-head"><h3>S2P Ranking (${rows.length} stocks)</h3><span class="s2p-meta">Click any row to open 5-Point Risk Check</span></div>
      <div class="s2p-scroll-shell">
        ${renderScrollControls('Swipe / drag sideways · Click header to sort')}
        <div class="table-wrap keep-key s2p-table-wrap"><table>
          <thead><tr>
            ${th('Stock', 'symbol')}
            ${th('Status', 'rank')}
            <th>Setup</th><th>E1</th>
            <th class="num">Close</th>
            ${th('RS63', 'rs63', true)}
            ${th('RVOL20', 'rvol20', true)}
            <th class="num">CMF20</th>
            ${th('Demand*', 'demand', true)}
            ${th('Ext/ATR', 'ext', true)}
            <th class="num">10D Trail</th>
            <th class="num">Hard Stop</th>
            <th>Action</th>
          </tr></thead>
          <tbody>${body}</tbody>
        </table></div>
      </div>
    </div>`;
    wireTableScroll(compareOut);
    compareOut.querySelectorAll('[data-csort]').forEach((h) => {
      h.onclick = () => {
        const k = h.dataset.csort;
        cmpSort = cmpSort.key === k ? { key: k, dir: -cmpSort.dir } : { key: k, dir: k === 'rank' || k === 'symbol' || k === 'ext' ? 1 : -1 };
        renderCompareTable();
      };
    });
    compareOut.querySelectorAll('[data-pick]').forEach((tr) => {
      tr.onclick = (ev) => {
        if (ev.target.closest('[data-stop-row]')) return;
        void inspectSymbol(tr.dataset.pick);
      };
    });
  }

  async function runCompare(customSyms = null) {
    const syms = customSyms || parseSymbols(compareInput.value, 40);
    if (!syms.length) { compareOut.innerHTML = U.empty('Paste at least one valid NSE symbol.'); return; }
    compareInput.value = syms.join(', ');
    const id = ++reqSeq;
    compareCsvBtn.disabled = true;
    compareStatus.textContent = `Scanning ${syms.length} stocks (max 5 concurrent)…`;
    compareOut.innerHTML = U.loading(`Evaluating ${syms.length} stocks…`);

    const bench = await ensureBenchmark();
    if (!ctx.valid() || id !== reqSeq) return;
    const results = await runPool(syms, 5, async (sym) => {
      try {
        const h = await D.api('history?' + new URLSearchParams({ symbol: sym, range: '1y' }));
        return evaluateS2P({ symbol: sym, dailyBars: h?.bars || [], benchBars: bench });
      } catch {
        return evaluateS2P({ symbol: sym, dailyBars: [], benchBars: bench });
      }
    });
    if (!ctx.valid() || id !== reqSeq) return;

    attachCrossSectionalDemand(results);
    lastCompareRows = results;
    compareCsvBtn.disabled = !results.length;
    compareStatus.textContent = `${results.length} checked · ${results.filter((r) => r.e1Pass === true).length} pass E1_TrendRS`;
    renderCompareTable();
  }

  ctx.root.querySelectorAll('[data-s2p-tab]').forEach((b) => { b.onclick = () => showTab(b.dataset.s2pTab); });
  searchForm.onsubmit = (ev) => { ev.preventDefault(); void inspectSymbol(searchForm.elements.symbol.value); };
  ctx.root.querySelectorAll('[data-mf]').forEach((el) => {
    const evt = el.tagName === 'INPUT' ? 'input' : 'change';
    el.addEventListener(evt, () => { marketPage = 1; if (marketSnap) renderMarketTable(); });
  });
  ctx.root.querySelector('[data-mkt-refresh]').onclick = () => void loadMarket(true);
  ctx.root.querySelector('[data-mkt-run-s2p]').onclick = () => {
    const top30 = filteredMarketRows().slice(0, 30).map((r) => r.symbol);
    if (!top30.length) { U.toast('No filtered stocks to scan.'); return; }
    showTab('compare');
    void runCompare(top30);
  };
  ctx.root.querySelector('[data-mkt-csv]').onclick = () => {
    const rows = filteredMarketRows();
    const hdr = ['Symbol', 'Sector', 'Cap', 'CapRank', 'Close', 'ChangePct', 'TurnoverCr', 'From52wHighPct', 'RelTurnover', 'DeliveryPct', 'FuturesRegime'];
    const lines = rows.map((r) => [r.symbol, r.sector || '', r.cap || '', r.capRank ?? '', r.close ?? '', r.change ?? '', r.turnoverCr ?? '', r.from52wHighPct ?? '', r.relativeTurnover ?? '', r.deliveryPct ?? '', r.futuresRegime || ''].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(','));
    U.download('samatva-nse-all.csv', [hdr.join(','), ...lines].join('\r\n'), 'text/csv;charset=utf-8');
  };
  ctx.root.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.onclick = () => {
      const list = btn.dataset.preset === 'watchlist' ? (D.workspace?.watchlist || PRESETS.core) : PRESETS[btn.dataset.preset];
      void runCompare(list.slice(0, 40));
    };
  });
  ctx.root.querySelector('[data-compare-run]').onclick = () => void runCompare();
  compareCsvBtn.onclick = () => {
    const hdr = ['Symbol', 'AsOf', 'Status', 'Setup', 'E1_Pass', 'Close', 'RS63_pp', 'RVOL20', 'CMF20', 'Demand_ListPct', 'Ext_ATR', 'HardStop', 'L10_Trail', 'ATR3_Trail'];
    const lines = lastCompareRows.map((r) => [r.symbol, r.asOf || '', r.statusLabel, r.setupLabel, r.e1Pass === null ? 'NA' : r.e1Pass ? 'PASS' : 'FAIL', r.levels?.close ?? '', r.metrics?.rs63 ?? '', r.metrics?.rvol20 ?? '', r.metrics?.cmf20 ?? '', r.metrics?.demandListPct ?? '', r.metrics?.extAtr ?? '', r.levels?.hardStop ?? '', r.levels?.l10Trail ?? '', r.levels?.atr3Trail ?? ''].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(','));
    U.download('samatva-s2p-compare.csv', [hdr.join(','), ...lines].join('\r\n'), 'text/csv;charset=utf-8');
  };

  if (activeTab === 'check') void inspectSymbol(currentSymbol);
  else if (activeTab === 'all') void loadMarket();
  else if (activeTab === 'stats') wireTableScroll(ctx.root.querySelector('[data-s2p-view="stats"]'));
}
