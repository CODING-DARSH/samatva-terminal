/**
 * Multibagger & Compounders (>1Y) — Rebuilt on TMD Equity Group's Forensic,
 * Non-Ratio Research Philosophy:
 *
 *   "Don't start with ratios or the chart. Understand what changed, who is
 *    allocating capital (disclosed identity vs ownership snapshot vs inferred
 *    delivery behaviour), whether real bank cash backs the reported profit,
 *    and use price/volume strictly for timing & risk."
 *
 * Features:
 *  - 5 non-ratio forensic lenses: Cash-Backed Growth, Delivery/Accum Trail
 *    (Behaviour Inferred), Reinvestment/Small-Mid Runway, Recovery & Absorption,
 *    All NSE (~2,200+)
 *  - Green ▲ / Red ▼ directional arrows on EVERY yearly, quarterly & shareholding
 *    metric compared chronologically against the prior period
 *  - Anti-manipulation forensic audit (CFO/PAT, Debtor/Inventory bloat, Equity
 *    dilution, Pledge %, Promoter pp Δ, Retail crowding YoY Δ%)
 *  - Exact 3-level evidence badges: IDENTITY DISCLOSED | OWNERSHIP DISCLOSED |
 *    BEHAVIOUR INFERRED (never conflated!)
 *  - Cloud-synced Management Claims / Concall Ledger + Qualitative Moat Checklist
 *  - 4-Tranche Staggered Pre-Breakout Sizing Calculator (TMD CDSL 25/25/25/25)
 *  - Embedded honest 452-stock Python backtest of testable TMD rules (Q9/Q2/Q10/Q11)
 */
import * as U from '/ui.js';
import * as D from '/data.js';
import { wireTableScroll, renderScrollControls } from './s2p-table.js';
import tmdBacktest from './tmd-backtest.json' with { type: 'json' };

const e = U.esc;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const fmtNum = (v, d = 1) => (fin(v) ? v.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
const fmtPx = (v) => (fin(v) ? '₹' + v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—');
const fmtSigned = (v, d = 1, sfx = '') => (fin(v) ? `${v > 0 ? '+' : ''}${v.toFixed(d)}${sfx}` : '—');
const NOTES_KEY = 'samatva:compounder-notes:v1';
const CLAIMS_KEY = 'samatva:mgmt-claims:v1';

/**
 * Green ▲ when current > prior, Red ▼ when current < prior (chronological comparison).
 */
function arrow(curr, prev, label = '') {
  if (!fin(curr) || !fin(prev)) return '';
  const diff = curr - prev;
  if (Math.abs(diff) < 1e-6) return '<span class="t-arr flat" title="Unchanged vs prior period">–</span>';
  const sign = diff > 0 ? '+' : '';
  const tip = `${label ? label + ': ' : ''}${prev.toFixed(2)} → ${curr.toFixed(2)} (${sign}${diff.toFixed(2)})`;
  return diff > 0
    ? `<span class="t-arr up" aria-label="up" title="${e(tip)}">▲</span>`
    : `<span class="t-arr down" aria-label="down" title="${e(tip)}">▼</span>`;
}

const LENS_LABELS = {
  cash_growth: 'Cash-Backed Growth',
  smart_trail: 'Delivery Trail*',
  capex_runway: 'Capex / Small-Mid Runway',
  turnaround_vcp: 'Recovery & Tight Base',
  all: 'All NSE',
};

const MOAT_CHECKS = [
  ['business', 'Business model understood (products, customers, moat, competitors)'],
  ['concall', 'Listened/read latest concall & annual report (management candor)'],
  ['cash', 'Profits convert to real bank cash (CFO ≥ PAT, no receivable/inv bloat)'],
  ['capital', 'Capital allocation clean (no serial dilution, low related-party risk)'],
  ['owners', 'Ownership change route checked (market buy vs preferential/inter-se/OFS)'],
  ['exit', 'Exact thesis-breaker & max allocation written before investing'],
];

function readJson(k) {
  try {
    const x = JSON.parse(localStorage.getItem(k) || '{}');
    return x && typeof x === 'object' ? x : {};
  } catch { return {}; }
}
function writeJson(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch {}
}

function priceSparkSvg(bars) {
  if (!Array.isArray(bars) || bars.length < 20) return '<p class="s2p-meta">Insufficient 5Y history.</p>';
  const w = 680, h = 112, pad = 6;
  const closes = bars.map((b) => b.c).filter(fin);
  if (closes.length < 20) return '';
  const min = Math.min(...closes), max = Math.max(...closes), span = Math.max(1e-6, max - min);
  const ema = [];
  const k = 2 / 201;
  let cur = closes[0];
  for (let i = 0; i < closes.length; i++) {
    cur = i === 0 ? closes[0] : closes[i] * k + cur * (1 - k);
    ema.push(cur);
  }
  const x = (i) => pad + (i / (closes.length - 1)) * (w - pad * 2);
  const y = (v) => pad + (1 - (v - min) / span) * (h - pad * 2);
  const pLine = closes.map((c, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(c).toFixed(1)}`).join(' ');
  const eLine = ema.map((c, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(c).toFixed(1)}`).join(' ');
  const ret = ((closes.at(-1) / closes[0]) - 1) * 100;
  let peak = closes[0], maxDd = 0;
  for (const c of closes) {
    if (c > peak) peak = c;
    const dd = (100 * (c - peak)) / peak;
    if (dd < maxDd) maxDd = dd;
  }
  const offAth = (100 * (closes.at(-1) - peak)) / peak;
  return `<svg class="cp-spark-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-label="5-year price vs EMA 200">
    <path d="${eLine}" fill="none" stroke="var(--ab-accent)" stroke-width="1.3" stroke-dasharray="4 3" opacity="0.85"/>
    <path d="${pLine}" fill="none" stroke="${ret >= 0 ? 'var(--ab-bull)' : 'var(--ab-bear)'}" stroke-width="1.8"/>
  </svg>
  <div class="s2p-meta" style="display:flex;flex-wrap:wrap;gap:12px;margin-top:4px">
    <span>Loaded return: <strong class="${ret >= 0 ? 'positive' : 'negative'}">${fmtSigned(ret, 1, '%')}</strong></span>
    <span>Max DD: <strong class="negative">${maxDd.toFixed(1)}%</strong></span>
    <span>Off Period High: <strong>${offAth.toFixed(1)}%</strong></span>
    <span>Dashed = EMA 200 (timing layer LAST)</span>
  </div>`;
}

function buildForensicFlags(profile, insiders, deals) {
  const flags = [];
  if (!profile?.available) return flags;
  const pm = profile.metrics || {};
  const ns = profile.nicheSignals || {};
  const hist = profile.history || [];
  const lastYr = hist.at(-1) || {};
  const prevYr = hist.length >= 2 ? hist.at(-2) : null;

  if (!profile.bank) {
    // 1. Cash vs Accounting Profit
    if (fin(ns.cfoToPat3Y)) {
      flags.push({
        label: '3Y Cash Conversion (CFO / PAT)',
        status: ns.cfoToPat3Y >= 0.75 ? 'clear' : ns.cfoToPat3Y >= 0.45 ? 'watch' : 'high',
        val: `${ns.cfoToPat3Y.toFixed(2)}×${arrow(ns.cfoToPatLatest, ns.cfoToPat3Y, 'Latest vs 3Y CFO/PAT')}`,
        note: ns.cfoToPat3Y >= 0.75 ? 'Profits backed by real bank cash.' : 'Accounting profits outrunning operating cash — check receivables/inventory.',
      });
    }
    // 2. Receivables bloat (channel-stuffing detector)
    if (fin(lastYr.debtorDays) && fin(prevYr?.debtorDays)) {
      const dDays = lastYr.debtorDays - prevYr.debtorDays;
      flags.push({
        label: 'Receivables / Debtor Days Trend',
        status: dDays > 18 ? 'high' : dDays > 7 ? 'watch' : 'clear',
        val: `${Math.round(lastYr.debtorDays)}d${arrow(lastYr.debtorDays, prevYr.debtorDays, 'Debtor days YoY')}`,
        note: dDays > 18 ? `Jumped +${Math.round(dDays)} days YoY — inspect for aggressive revenue booking / slow collections.` : `Change ${fmtSigned(dDays, 0, 'd')} YoY (${Math.round(prevYr.debtorDays)}d → ${Math.round(lastYr.debtorDays)}d).`,
      });
    }
    // 3. Inventory bloat
    if (fin(lastYr.inventoryDays) && fin(prevYr?.inventoryDays)) {
      const iDays = lastYr.inventoryDays - prevYr.inventoryDays;
      flags.push({
        label: 'Inventory Days Trend',
        status: iDays > 25 ? 'high' : iDays > 10 ? 'watch' : 'clear',
        val: `${Math.round(lastYr.inventoryDays)}d${arrow(lastYr.inventoryDays, prevYr.inventoryDays, 'Inventory days YoY')}`,
        note: iDays > 25 ? `Swelled +${Math.round(iDays)} days YoY — check unsold stock vs raw-material stocking.` : `Change ${fmtSigned(iDays, 0, 'd')} YoY.`,
      });
    }
    // 4. Capex / CWIP ahead of revenue
    if (fin(ns.cwipCr)) {
      flags.push({
        label: 'CWIP Capex Pipeline',
        status: fin(ns.cwipToFixedPct) && ns.cwipToFixedPct >= 15 ? 'clear' : 'na',
        val: `₹${fmtNum(ns.cwipCr, 0)} Cr${fin(ns.cwipToFixedPct) ? ` (${ns.cwipToFixedPct.toFixed(1)}% of FA)` : ''}${arrow(lastYr.cwip, prevYr?.cwip, 'CWIP YoY')}`,
        note: fin(ns.cwipToFixedPct) && ns.cwipToFixedPct >= 15 ? 'Meaningful expansion underway — track commissioning timeline in concalls!' : 'Check maintenance vs growth capex.',
      });
    }
  } else {
    const bm = profile.bankMetrics || {};
    flags.push({
      label: 'Bank Asset Quality (GNPA / NNPA)',
      status: (fin(bm.gnpa) && bm.gnpa > 4) || (fin(bm.nnpa) && bm.nnpa > 1.5) ? 'high' : 'clear',
      val: `GNPA ${fin(bm.gnpa) ? bm.gnpa.toFixed(2) + '%' : '—'} · NNPA ${fin(bm.nnpa) ? bm.nnpa.toFixed(2) + '%' : '—'}`,
      note: 'Banks are audited on credit quality, NIM & ROA — NOT D/E or CFO/PAT.',
    });
  }

  // 5. Equity dilution check (serial diluters destroy compounding)
  if (fin(ns.equityDilution3Y)) {
    flags.push({
      label: '3Y Equity Capital Dilution',
      status: ns.equityDilution3Y > 15 ? 'high' : ns.equityDilution3Y > 5 ? 'watch' : 'clear',
      val: `${fmtSigned(ns.equityDilution3Y, 1, '%')}`,
      note: ns.equityDilution3Y > 15 ? 'Heavy equity dilution over 3Y — check if QIP/warrants/preferential funded high-ROCE growth.' : 'Minimal/self-funded share capital expansion.',
    });
  }
  // 6. Pledge & Promoter pp Δ (always check route!)
  if (fin(ns.pledgedPct) || fin(ns.promoterYoyDelta)) {
    const pl = ns.pledgedPct;
    const pYoy = ns.promoterYoyDelta;
    flags.push({
      label: 'Promoter Stake (pp) & Pledging',
      status: (fin(pl) && pl > 15) || (fin(pYoy) && pYoy < -4) ? 'high' : (fin(pl) && pl > 2) || (fin(pYoy) && pYoy < -1) ? 'watch' : 'clear',
      val: `${fin(pm.promoters) ? pm.promoters.toFixed(2) + '%' : '—'} (${fmtSigned(pYoy, 2, ' pp YoY')}) · Pledge ${fin(pl) ? pl.toFixed(1) + '%' : '0/N/A'}`,
      note: 'Check route (open-market buy vs OFS, warrant, inter-se transfer or denominator dilution) — stake change ≠ automatic verdict.',
    });
  }
  // 7. Retail shareholder crowding
  if (fin(ns.shareholderDeltaPct)) {
    flags.push({
      label: 'Retail Crowding (Shareholders YoY)',
      status: ns.shareholderDeltaPct > 45 ? 'watch' : 'clear',
      val: `${fmtSigned(ns.shareholderDeltaPct, 1, '%')}`,
      note: ns.shareholderDeltaPct < -5 ? 'Fewer holders = potential consolidation into stronger hands.' : ns.shareholderDeltaPct > 45 ? 'Sharp retail inflow — check if euphoria/distribution is underway.' : 'Steady holder base.',
    });
  }
  // 8. Disclosed PIT / Deal Activity
  const insCnt = (insiders?.rows || insiders?.items || []).length;
  const dealCnt = (deals?.rows || deals?.deals || []).length;
  flags.push({
    label: 'Identity-Disclosed Activity',
    status: insCnt > 0 || dealCnt > 0 ? 'clear' : 'na',
    val: `${insCnt} PIT filing(s) · ${dealCnt} Bulk/Block`,
    note: 'IDENTITY DISCLOSED layer — separate from inferred delivery behaviour.',
  });
  return flags;
}

function renderBacktestTab() {
  const b = tmdBacktest;
  const rowsBlock = (obj) => Object.entries(obj || {}).map(([name, h]) => `
    <tr>
      <td><strong>${e(name)}</strong></td>
      <td class="num">${h['10d']?.n ?? '—'}</td>
      <td class="num ${fin(h['10d']?.mean) ? (h['10d'].mean > 0 ? 'positive' : 'negative') : ''}">${fmtSigned(h['10d']?.mean, 2, '%')}</td>
      <td class="num">${fmtNum(h['10d']?.winPct, 1)}%</td>
      <td class="num ${fin(h['20d']?.mean) ? (h['20d'].mean > 0 ? 'positive' : 'negative') : ''}">${fmtSigned(h['20d']?.mean, 2, '%')}</td>
      <td class="num">${fmtNum(h['20d']?.winPct, 1)}%</td>
      <td class="num ${fin(h['40d']?.mean) ? (h['40d'].mean > 0 ? 'positive' : 'negative') : ''}"><strong>${fmtSigned(h['40d']?.mean, 2, '%')}</strong></td>
      <td class="num">${fmtNum(h['40d']?.winPct, 1)}%</td>
      <td class="num">${fmtSigned(h['40d']?.excessMean, 2, ' pp')}</td>
      <td class="num"><strong>${fmtNum(h['40d']?.pf, 2)}</strong></td>
    </tr>`).join('');

  const q10 = b.q10_staggered_vs_breakout || {};
  const q11Rows = Object.entries(b.q11_tmd_exit_rules_on_breadth_trades || {}).map(([name, s]) => `
    <tr>
      <td><strong>${e(name)}</strong></td>
      <td class="num">${s.n}</td>
      <td class="num ${s.mean > 0 ? 'positive' : 'negative'}"><strong>${fmtSigned(s.mean, 2, '%')}</strong></td>
      <td class="num">${fmtSigned(s.median, 2, '%')}</td>
      <td class="num">${fmtNum(s.winPct, 1)}%</td>
      <td class="num"><strong>${fmtNum(s.pf, 2)}</strong></td>
      <td class="num negative">${fmtSigned(s.worst, 2, '%')}</td>
      <td class="num positive">${fmtSigned(s.best, 2, '%')}</td>
    </tr>`).join('');

  return `
    <div class="s2p-caveat"><strong>Dataset &amp; Method:</strong> ${e(b.dataset)} · ${e(b.costAssumption)}.<br><strong>Honest Limit:</strong> ${e(b.caveat)}</div>

    <div class="s2p-panel">
      <div class="s2p-panel-head"><h3>TMD Q9 · Does VCP Range/ATR/Volume Contraction Improve Breakouts?</h3><span class="s2p-meta">vs Nifty 500 TRI</span></div>
      <div class="s2p-scroll-shell">${renderScrollControls('Swipe / drag sideways')}<div class="table-wrap keep-key s2p-table-wrap"><table>
        <thead><tr><th>Setup</th><th class="num">n (10D)</th><th class="num">10D Mean</th><th class="num">10D Win</th><th class="num">20D Mean</th><th class="num">20D Win</th><th class="num">40D Mean</th><th class="num">40D Win</th><th class="num">40D vs TRI</th><th class="num">40D PF</th></tr></thead>
        <tbody>${rowsBlock(b.q9_vcp_contraction)}</tbody>
      </table></div></div>
      <p class="s2p-meta" style="margin-top:8px"><strong>Takeaway:</strong> Single-candle ≥60% contraction beat control at 40D (+4.62% / PF 2.04 vs +3.05% / PF 1.66, modest n=273). Full multi-leg VCP improved 40D slightly (PF 1.75) but lagged on 10D/20D (−0.22% / +1.23%).</p>
    </div>

    <div class="s2p-panel">
      <div class="s2p-panel-head"><h3>TMD Q2 · Tight-Range High-Volume Absorption (Behaviour Inferred)</h3></div>
      <div class="s2p-scroll-shell">${renderScrollControls('Swipe / drag sideways')}<div class="table-wrap keep-key s2p-table-wrap"><table>
        <thead><tr><th>High-Volume Type (RVOL ≥ 1.5×)</th><th class="num">n (10D)</th><th class="num">10D Mean</th><th class="num">10D Win</th><th class="num">20D Mean</th><th class="num">20D Win</th><th class="num">40D Mean</th><th class="num">40D Win</th><th class="num">40D vs TRI</th><th class="num">40D PF</th></tr></thead>
        <tbody>${rowsBlock(b.q2_tight_range_absorption)}</tbody>
      </table></div></div>
      <p class="s2p-meta" style="margin-top:8px"><strong>Key Finding:</strong> Quiet tight-range high-volume pullbacks/absorptions beat wide-range breakout chases cleanly at 40D (PF 1.88–2.10 vs PF 1.52) with tighter MAE (−8.8% vs −10.6%)!</p>
    </div>

    <div class="s2p-panel">
      <div class="s2p-panel-head"><h3>TMD Q10 · Staggered Pre-Breakout (25/25/50) vs 100% Breakout-Only</h3><span class="s2p-meta">${q10.totalApproachSetups} tight pivot approaches · ${q10.breakoutTriggeredPct}% broke out · ${q10.stoppedBefore40dPct}% hit tight stop</span></div>
      <div class="s2p-scroll-shell">${renderScrollControls('Swipe / drag sideways')}<div class="table-wrap keep-key s2p-table-wrap"><table>
        <thead><tr><th>Entry Style</th><th class="num">n</th><th class="num">Mean</th><th class="num">Median</th><th class="num">Win %</th><th class="num">PF</th><th class="num">Worst</th><th class="num">Best</th></tr></thead>
        <tbody>
          <tr><td><strong>Staggered 25/25/50 (All approaches)</strong></td><td class="num">${q10.staggered_25_25_50_capitalWeighted?.n}</td><td class="num">${fmtSigned(q10.staggered_25_25_50_capitalWeighted?.mean, 2, '%')}</td><td class="num negative">${fmtSigned(q10.staggered_25_25_50_capitalWeighted?.median, 2, '%')}</td><td class="num">${q10.staggered_25_25_50_capitalWeighted?.winPct}%</td><td class="num">${q10.staggered_25_25_50_capitalWeighted?.pf}</td><td class="num negative">${q10.staggered_25_25_50_capitalWeighted?.worst}%</td><td class="num positive">${q10.staggered_25_25_50_capitalWeighted?.best}%</td></tr>
          <tr><td><strong>100% Breakout-Only (When triggered)</strong></td><td class="num">${q10.breakoutOnly_100pct_whenTriggered?.n}</td><td class="num">${fmtSigned(q10.breakoutOnly_100pct_whenTriggered?.mean, 2, '%')}</td><td class="num negative">${fmtSigned(q10.breakoutOnly_100pct_whenTriggered?.median, 2, '%')}</td><td class="num">${q10.breakoutOnly_100pct_whenTriggered?.winPct}%</td><td class="num">${q10.breakoutOnly_100pct_whenTriggered?.pf}</td><td class="num negative">${q10.breakoutOnly_100pct_whenTriggered?.worst}%</td><td class="num positive">${q10.breakoutOnly_100pct_whenTriggered?.best}%</td></tr>
        </tbody>
      </table></div></div>
      <p class="s2p-meta" style="margin-top:8px"><strong>Honest Verdict:</strong> Early 25% entries cut worst loss (−16.8% vs −23.0%) because position wasn't full on failures, <em>but</em> taking early tranches on the 41.6% of bases that never broke out lowered win rate (24.9% vs 39.2%) and expectancy (+0.29% vs +0.70%).</p>
    </div>

    <div class="s2p-panel">
      <div class="s2p-panel-head"><h3>TMD Q11 · Partial Exits Tested on 220 Live Breadth 1.1 Demand Trades</h3></div>
      <div class="s2p-scroll-shell">${renderScrollControls('Swipe / drag sideways')}<div class="table-wrap keep-key s2p-table-wrap"><table>
        <thead><tr><th>Exit Rule (Matched 220 Trades)</th><th class="num">n</th><th class="num">Mean</th><th class="num">Median</th><th class="num">Win %</th><th class="num">PF</th><th class="num">Worst</th><th class="num">Best</th></tr></thead>
        <tbody>${q11Rows}</tbody>
      </table></div></div>
      <p class="s2p-meta" style="margin-top:8px"><strong>Honest Verdict:</strong> <strong>Booking 30% at +30%</strong> slightly improved PF (3.82 → 3.88) &amp; mean (+5.53% → +5.65%). <strong>Selling 25% near 52W high</strong> hurt (−0.94 pp). <strong>Exiting 100% below EMA 20</strong> whipsawed badly (win 63.6% → 45.9%, PF 3.82 → 2.56) — do NOT replace Breadth 1.1's exit with EMA 20!</p>
    </div>`;
}

export function compoundersWorkspace(ctx) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  let activeTab = params.get('view') === 'dossier' ? 'dossier' : params.get('view') === 'backtest' ? 'backtest' : params.get('view') === 'limits' ? 'limits' : 'screener';
  let currentSym = (params.get('symbol') || D.symbolValue() || 'TRENT').toUpperCase();
  let scanData = null;
  let lens = 'cash_growth';
  let page = 1;
  let sort = { key: 'cfoToPat', dir: -1 };
  let reqSeq = 0;
  const PAGE_SIZE = 50;

  ctx.root.innerHTML = U.head(
    'Multibagger & Compounders (>1Y)',
    'TMD Forensic Framework — real cash vs profit, capex/CWIP, ownership pp deltas, PIT/deals, delivery absorption, concall ledger & honest backtest.',
    `<div class="actions"><a class="button" href="#conviction?symbol=${encodeURIComponent(currentSym)}" data-cp-conv>Risk Check ↗</a><a class="button" href="#technicals?symbol=${encodeURIComponent(currentSym)}" data-cp-chart>Full Chart ↗</a></div>`,
    'Non-Ratio Forensic Research'
  ) + `
  <section class="s2p-shell">
    <div class="tmd-chain">
      <span class="step">1 · What changed</span><span class="step">2 · Who benefited</span><span class="step">3 · Who invested</span><span class="step">4 · How (Route)</span><span class="step">5 · Cash delivered</span><span class="step">6 · Priced in &amp; Exit</span>
    </div>
    <div class="s2p-bar">
      <div class="s2p-tabs" role="tablist" aria-label="Compounders views">
        <button type="button" role="tab" data-cp-tab="screener" aria-selected="${activeTab === 'screener'}">Forensic Screener</button>
        <button type="button" role="tab" data-cp-tab="dossier" aria-selected="${activeTab === 'dossier'}">Master Dossier</button>
        <button type="button" role="tab" data-cp-tab="backtest" aria-selected="${activeTab === 'backtest'}">TMD Backtest Proof</button>
        <button type="button" role="tab" data-cp-tab="limits" aria-selected="${activeTab === 'limits'}">Framework &amp; Limits</button>
      </div>
      <form class="s2p-search" data-cp-search>
        <input type="search" name="symbol" value="${e(currentSym)}" placeholder="Open dossier (e.g. DIXON)…" aria-label="NSE symbol" maxlength="28" required>
        <button type="submit" class="primary">Open Dossier</button>
      </form>
    </div>

    <div data-cp-view="screener" ${activeTab === 'screener' ? '' : 'hidden'}>
      <div class="s2p-panel">
        <div class="s2p-panel-head"><h2>Non-Ratio Discovery Lenses (~2,200+ NSE &gt; ₹150 Cr)</h2><span class="s2p-meta" data-cp-meta>Loading…</span></div>
        <div class="cp-lens-chips" style="margin-bottom:10px" data-cp-lenses>
          ${Object.entries(LENS_LABELS).map(([k, lbl]) => `<button type="button" data-lens="${k}" aria-pressed="${lens === k}">${e(lbl)}</button>`).join('')}
        </div>
        <div class="s2p-form-grid">
          <label>Search Symbol / Name / Sector<input type="search" data-cf="q" placeholder="e.g. Textile, Dixon, Infra…"></label>
          <label>Cap Bucket<select data-cf="cap"><option value="all">All Caps</option><option value="small">Small / Micro</option><option value="mid">Mid Cap (101–250)</option><option value="large">Large Cap (1–100)</option></select></label>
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
      <div class="s2p-caveat">*<strong>Delivery Trail</strong> is tagged <span class="tmd-ev-tag inferred">BEHAVIOUR INFERRED</span> — unusual delivery NEVER proves mutual-fund or promoter identity. Always open the <strong>Master Dossier</strong> to verify actual cash flows, debtor/inventory days, PIT filings, and concalls.</div>
      <div data-cp-table></div>
    </div>

    <div data-cp-view="dossier" ${activeTab === 'dossier' ? '' : 'hidden'}><div data-cp-dossier-out></div></div>
    <div data-cp-view="backtest" ${activeTab === 'backtest' ? '' : 'hidden'}>${renderBacktestTab()}</div>
    <div data-cp-view="limits" ${activeTab === 'limits' ? '' : 'hidden'}>
      <div class="s2p-panel">
        <div class="s2p-panel-head"><h2>3 Strict Evidence Levels (From TMD Equity Group Notes)</h2></div>
        <div class="cp-mini-grid">
          <div class="cp-note-box"><h4><span class="tmd-ev-tag identity">Identity Disclosed</span></h4><ul><li>PIT insider filings naming promoter/director/KMP + trade date vs filing date.</li><li>Bulk/block deal disclosures naming executing client.</li><li>Route matters: open-market buy ≠ preferential allotment ≠ inter-se transfer.</li></ul></div>
          <div class="cp-note-box"><h4><span class="tmd-ev-tag ownership">Ownership Disclosed</span></h4><ul><li>Quarterly shareholding pattern &amp; MF scheme holdings.</li><li>Always tracked in <strong>percentage points (pp)</strong> — e.g. 29.80% → 29.97% = <strong>+0.17 pp</strong>, NOT +0.17% growth!</li><li>Denominator changes (dilution/buyback) can shift % with zero selling.</li></ul></div>
          <div class="cp-note-box"><h4><span class="tmd-ev-tag inferred">Behaviour Inferred</span></h4><ul><li>Delivery %, delivery Z-score, accumulation streaks, tight-range volume absorption, VCP contraction.</li><li><strong>Never</strong> proves WHO bought. Treat purely as investigation prompts.</li></ul></div>
          <div class="cp-note-box"><h4>Why Ratios Alone Fail</h4><ul><li>P/E, ROE, and EPS can be boosted by leverage, working-capital stretching, or one-off accounting gains.</li><li>Forensic checks in the Master Dossier test <strong>3Y CFO/PAT</strong>, <strong>Debtor Days</strong>, <strong>Inventory Days</strong>, <strong>Equity Dilution</strong>, <strong>CWIP</strong>, and <strong>Concall Execution</strong>.</li></ul></div>
        </div>
      </div>
    </div>
  </section>`;

  const metaEl = ctx.root.querySelector('[data-cp-meta]');
  const countEl = ctx.root.querySelector('[data-cp-count]');
  const tblHost = ctx.root.querySelector('[data-cp-table]');
  const dossierHost = ctx.root.querySelector('[data-cp-dossier-out]');
  const sectorSel = ctx.root.querySelector('[data-cf="sector"]');
  const csvBtn = ctx.root.querySelector('[data-cp-csv]');
  const searchForm = ctx.root.querySelector('[data-cp-search]');

  function showTab(next) {
    activeTab = next;
    ctx.root.querySelectorAll('[data-cp-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.cpTab === next)));
    ctx.root.querySelectorAll('[data-cp-view]').forEach((p) => { p.hidden = p.dataset.cpView !== next; });
    if (next === 'screener' && !scanData) void loadScan();
    if (next === 'dossier') void loadDossier(currentSym);
    if (next === 'backtest') wireTableScroll(ctx.root.querySelector('[data-cp-view="backtest"]'));
  }

  function filteredRows() {
    const rows = scanData?.rows || [];
    const q = (ctx.root.querySelector('[data-cf="q"]')?.value || '').trim().toUpperCase();
    const cap = ctx.root.querySelector('[data-cf="cap"]')?.value || 'all';
    const sector = sectorSel.value || 'all';
    const minCfo = ctx.root.querySelector('[data-cf="minCfo"]')?.value;
    const minCapex = ctx.root.querySelector('[data-cf="minCapex"]')?.value;
    const clean = ctx.root.querySelector('[data-cf="clean"]')?.value || 'all';
    const s2 = ctx.root.querySelector('[data-cf="stage2"]')?.value || 'all';

    const out = rows.filter((r) => {
      if (lens !== 'all' && !r.lenses?.includes(lens)) return false;
      if (q && !(r.symbol.includes(q) || String(r.name || '').toUpperCase().includes(q) || String(r.sector || '').toUpperCase().includes(q))) return false;
      if (cap !== 'all' && r.cap !== cap) return false;
      if (sector !== 'all' && r.sector !== sector) return false;
      if (minCfo !== '' && (!fin(r.cfoToPat) || r.cfoToPat < Number(minCfo))) return false;
      if (minCapex !== '' && (!fin(r.capexToRevPct) || r.capexToRevPct < Number(minCapex))) return false;
      if (clean === 'yes' && r.redFlags?.length) return false;
      if (s2 === 'yes' && !r.stage2) return false;
      return true;
    });
    const { key, dir } = sort;
    out.sort((a, b) => {
      const va = a[key], vb = b[key];
      if (typeof va === 'string' || typeof vb === 'string') return String(va || '').localeCompare(String(vb || '')) * dir;
      return ((fin(va) ? va : -1e12) - (fin(vb) ? vb : -1e12)) * dir;
    });
    return out;
  }

  function renderTable() {
    const filtered = filteredRows();
    const total = scanData?.rows?.length || 0;
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    page = Math.max(1, Math.min(totalPages, page));
    const slice = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    countEl.textContent = `${filtered.length.toLocaleString('en-IN')} shown of ${total.toLocaleString('en-IN')} · Page ${page}/${totalPages}`;
    csvBtn.disabled = !filtered.length;
    if (!slice.length) { tblHost.innerHTML = U.empty('No companies match these filters. Try widening filters or choosing All NSE.'); return; }

    const th = (lbl, k, num = false) => `<th data-cs="${k}" class="${num ? 'num' : ''}">${lbl}<span class="s2p-sort-ind">${sort.key === k ? (sort.dir > 0 ? '▲' : '▼') : ''}</span></th>`;
    const body = slice.map((r) => `<tr>
      <td><strong>${e(r.symbol)}</strong><br><small class="s2p-meta">${e((r.name || '').slice(0, 26))}</small></td>
      <td>${e(r.cap?.toUpperCase() || '—')}${r.capRank ? ` #${r.capRank}` : ''}</td>
      <td>${r.redFlags?.length ? `<span class="pill bad">${e(r.redFlags.join(', '))}</span>` : '<span class="pill good">Clean</span>'}</td>
      <td class="num ${fin(r.cfoToPat) ? (r.cfoToPat >= 0.7 ? 'positive' : r.cfoToPat < 0.45 ? 'negative' : '') : ''}"><strong>${fin(r.cfoToPat) ? r.cfoToPat.toFixed(2) + '×' : (r.isBank ? 'Bank' : '—')}</strong></td>
      <td class="num">${fin(r.cfoCr) ? '₹' + fmtNum(r.cfoCr, 0) : '—'}</td>
      <td class="num">${fin(r.capexToRevPct) ? r.capexToRevPct.toFixed(1) + '%' : '—'}</td>
      <td class="num ${fin(r.netCashCr) ? (r.netCashCr >= 0 ? 'positive' : 'negative') : ''}">${fin(r.netCashCr) ? '₹' + fmtNum(r.netCashCr, 0) : '—'}</td>
      <td class="num ${fin(r.revGrowth) ? (r.revGrowth > 0 ? 'positive' : 'negative') : ''}">${fmtSigned(r.revGrowth, 1, '%')}</td>
      <td class="num ${fin(r.epsGrowth) ? (r.epsGrowth > 0 ? 'positive' : 'negative') : ''}">${fmtSigned(r.epsGrowth, 1, '%')}</td>
      <td class="num">${fin(r.fcfCr) ? '₹' + fmtNum(r.fcfCr, 0) : '—'}</td>
      <td class="num">${fin(r.marketCapCr) ? fmtNum(r.marketCapCr, 0) : '—'}</td>
      <td class="num">${fin(r.deliveryPct) ? r.deliveryPct.toFixed(1) + '%' : '—'}</td>
      <td class="num">${fin(r.deliveryZScore) ? fmtSigned(r.deliveryZScore, 1, 'σ') : '—'}</td>
      <td>${r.accumStreak ? `<span class="pill good">${r.accumStreak}D+</span>` : '—'}</td>
      <td class="num">${fin(r.vsEma200Pct) ? fmtSigned(r.vsEma200Pct, 1, '%') : '—'}</td>
      <td class="num">${fin(r.volM) ? r.volM.toFixed(1) + '%' : '—'}</td>
      <td><button type="button" data-open-dos="${e(r.symbol)}">Dossier ↗</button></td>
    </tr>`).join('');

    tblHost.innerHTML = `<div class="s2p-panel">
      <div class="s2p-scroll-shell">${renderScrollControls('Swipe / drag sideways · Real Cash, Capex, Delivery & Flags first')}<div class="table-wrap keep-key s2p-table-wrap"><table>
        <thead><tr>
          ${th('Stock', 'symbol')}${th('Cap', 'capRank', true)}<th>Audit Flags</th>
          ${th('CFO/PAT', 'cfoToPat', true)}${th('CFO Cr', 'cfoCr', true)}${th('Capex/Rev', 'capexToRevPct', true)}${th('NetCash Cr', 'netCashCr', true)}
          ${th('Rev YoY', 'revGrowth', true)}${th('EPS YoY', 'epsGrowth', true)}${th('FCF Cr', 'fcfCr', true)}${th('Mcap Cr', 'marketCapCr', true)}
          ${th('Deliv %', 'deliveryPct', true)}${th('Del Z', 'deliveryZScore', true)}<th>Accum*</th>${th('vs EMA200', 'vsEma200Pct', true)}${th('Vol M%', 'volM', true)}<th>Open</th>
        </tr></thead>
        <tbody>${body}</tbody>
      </table></div></div>
      <div class="s2p-pager"><span>Showing ${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, filtered.length)} of ${filtered.length.toLocaleString('en-IN')}</span><div class="actions"><button type="button" data-cp-p="-1" ${page <= 1 ? 'disabled' : ''}>‹ Prev</button><button type="button" data-cp-p="1" ${page >= totalPages ? 'disabled' : ''}>Next ›</button></div></div>
    </div>`;
    wireTableScroll(tblHost);
    tblHost.querySelectorAll('[data-cs]').forEach((h) => { h.onclick = () => { const k = h.dataset.cs; sort = sort.key === k ? { key: k, dir: -sort.dir } : { key: k, dir: k === 'symbol' || k === 'capRank' || k === 'volM' ? 1 : -1 }; renderTable(); }; });
    tblHost.querySelectorAll('[data-cp-p]').forEach((b) => { b.onclick = () => { page += Number(b.dataset.cpP); renderTable(); }; });
    tblHost.querySelectorAll('[data-open-dos]').forEach((b) => { b.onclick = () => { currentSym = b.dataset.openDos; searchForm.elements.symbol.value = currentSym; showTab('dossier'); }; });
  }

  async function loadScan(force = false) {
    metaEl.textContent = 'Scanning ~2,200+ NSE stocks…';
    tblHost.innerHTML = U.loading('Loading forensic cash, capex & delivery universe…');
    try {
      scanData = await D.api('compounders' + (force ? '?refresh=1' : ''));
      if (!ctx.valid()) return;
      if (!scanData?.available) throw Error(scanData?.error || 'Screener unavailable.');
      metaEl.textContent = `${scanData.counts.all.toLocaleString('en-IN')} NSE stocks · Delivery ${scanData.cashDate || '—'}`;
      sectorSel.innerHTML = '<option value="all">All Sectors</option>' + (scanData.sectors || []).map((s) => `<option value="${e(s)}">${e(s)}</option>`).join('');
      ctx.root.querySelectorAll('[data-lens]').forEach((b) => { const k = b.dataset.lens; b.textContent = `${LENS_LABELS[k]} (${scanData.counts[k] ?? 0})`; });
      renderTable();
    } catch (err) { metaEl.textContent = 'Unavailable'; tblHost.innerHTML = U.error(err?.message || 'Unable to load screener.'); }
  }

  async function loadDossier(raw) {
    const sym = String(raw || currentSym || '').trim().toUpperCase().replace(/[^A-Z0-9&.-]/g, '');
    if (!sym) return;
    currentSym = sym; searchForm.elements.symbol.value = sym;
    ctx.root.querySelector('[data-cp-conv]').href = `#conviction?symbol=${encodeURIComponent(sym)}`;
    ctx.root.querySelector('[data-cp-chart]').href = `#technicals?symbol=${encodeURIComponent(sym)}`;
    const id = ++reqSeq;
    dossierHost.innerHTML = U.loading(`Assembling TMD Master Dossier for ${sym}…`);

    const [profile, insiders, deals, disclosures, hist5y] = await Promise.all([
      D.api('company-profile?' + new URLSearchParams({ symbol: sym })).catch(() => null),
      D.api('insiders?' + new URLSearchParams({ symbol: sym })).catch(() => null),
      D.api('money-flow?' + new URLSearchParams({ view: 'deals', symbol: sym })).catch(() => null),
      D.api('disclosures?' + new URLSearchParams({ symbol: sym })).catch(() => null),
      D.api('history?' + new URLSearchParams({ symbol: sym, range: '5y' })).catch(() => null),
    ]);
    if (!ctx.valid() || id !== reqSeq) return;

    const flags = buildForensicFlags(profile, insiders, deals);
    const notesAll = readJson(NOTES_KEY), myNote = notesAll[sym] || { checks: {}, text: '' };
    const claimsAll = readJson(CLAIMS_KEY), myClaims = Array.isArray(claimsAll[sym]) ? claimsAll[sym] : [];

    // Yearly trajectory WITH green ▲ / red ▼ arrows comparing against prior chronological year!
    const histRev = [...(profile?.history || [])].reverse();
    const histRows = histRev.map((r, i) => {
      const p = histRev[i + 1];
      return `<tr>
        <td><strong>${e(r.year)}</strong></td>
        <td class="num">${fmtNum(r.sales, 0)}${arrow(r.sales, p?.sales, 'Sales')}</td>
        <td class="num">${fmtNum(r.opm, 1)}%${arrow(r.opm, p?.opm, 'OPM %')}</td>
        <td class="num">${fmtNum(r.profit, 0)}${arrow(r.profit, p?.profit, 'Profit')}</td>
        <td class="num">${fmtNum(r.eps, 2)}${arrow(r.eps, p?.eps, 'EPS')}</td>
        <td class="num">${fmtNum(r.roce, 1)}%${arrow(r.roce, p?.roce, 'ROCE %')}</td>
        <td class="num ${fin(r.cfo) ? (r.cfo > 0 ? 'positive' : 'negative') : ''}">${fmtNum(r.cfo, 0)}${arrow(r.cfo, p?.cfo, 'CFO')}</td>
        <td class="num ${fin(r.fcf) ? (r.fcf > 0 ? 'positive' : 'negative') : ''}">${fmtNum(r.fcf, 0)}${arrow(r.fcf, p?.fcf, 'FCF')}</td>
        <td class="num">${fmtNum(r.cwip, 0)}${arrow(r.cwip, p?.cwip, 'CWIP')}</td>
        <td class="num">${fmtNum(r.fixedAssets, 0)}${arrow(r.fixedAssets, p?.fixedAssets, 'Fixed Assets')}</td>
        <td class="num">${fmtNum(r.debt, 0)}${arrow(r.debt, p?.debt, 'Debt')}</td>
        <td class="num">${fmtNum(r.de, 2)}${arrow(r.de, p?.de, 'D/E')}</td>
        <td class="num">${fmtNum(r.equityCap, 1)}${arrow(r.equityCap, p?.equityCap, 'Equity Cap')}</td>
        <td class="num">${fmtNum(r.debtorDays, 0)}${arrow(r.debtorDays, p?.debtorDays, 'Debtor Days')}</td>
        <td class="num">${fmtNum(r.inventoryDays, 0)}${arrow(r.inventoryDays, p?.inventoryDays, 'Inventory Days')}</td>
        <td class="num">${fmtNum(r.ccc, 0)}${arrow(r.ccc, p?.ccc, 'CCC')}</td>
      </tr>`;
    }).join('');

    // Quarterly WITH green ▲ / red ▼ arrows comparing against prior chronological quarter!
    const qRev = [...(profile?.quarters || [])].reverse();
    const qRows = qRev.map((q, i) => {
      const p = qRev[i + 1];
      return `<tr>
        <td><strong>${e(q.period)}</strong></td>
        <td class="num">${fmtNum(q.sales, 0)}${arrow(q.sales, p?.sales, 'Sales')}</td>
        <td class="num">${fin(q.salesGrowth) ? fmtSigned(q.salesGrowth, 1, '%') : '—'}${arrow(q.salesGrowth, p?.salesGrowth, 'YoY Sales %')}</td>
        <td class="num">${fmtNum(q.operatingProfit, 0)}${arrow(q.operatingProfit, p?.operatingProfit, 'Op. Profit')}</td>
        <td class="num">${fmtNum(q.opm, 1)}%${arrow(q.opm, p?.opm, 'OPM %')}</td>
        <td class="num">${fmtNum(q.profit, 0)}${arrow(q.profit, p?.profit, 'Net Profit')}</td>
        <td class="num">${fmtNum(q.eps, 2)}${arrow(q.eps, p?.eps, 'EPS')}</td>
      </tr>`;
    }).join('');

    // Shareholding WITH exact pp arrows
    const sRev = [...(profile?.shareholding || [])].reverse();
    const shpRows = sRev.map((s, i) => {
      const p = sRev[i + 1];
      return `<tr>
        <td><strong>${e(s.period)}</strong></td>
        <td class="num">${fmtNum(s.promoters, 2)}%${arrow(s.promoters, p?.promoters, 'Promoters pp')}</td>
        <td class="num">${fmtNum(s.fii, 2)}%${arrow(s.fii, p?.fii, 'FII pp')}</td>
        <td class="num">${fmtNum(s.dii, 2)}%${arrow(s.dii, p?.dii, 'DII pp')}</td>
        <td class="num">${fmtNum(s.government, 2)}%${arrow(s.government, p?.government, 'Govt pp')}</td>
        <td class="num">${fmtNum(s.public, 2)}%${arrow(s.public, p?.public, 'Public pp')}</td>
        <td class="num">${fin(s.shareholders) ? Math.round(s.shareholders).toLocaleString('en-IN') : '—'}${arrow(s.shareholders, p?.shareholders, 'Shareholders')}</td>
      </tr>`;
    }).join('');

    const insiderRows = (insiders?.rows || insiders?.items || []).slice(0, 15).map((r) => `<tr><td>${e(r.sortDate || '—')}</td><td>${e(r.published || '—')}</td><td>${e(r.person || r.name || '—')}</td><td>${e(r.category || '—')}</td><td class="num positive">${fin(r.bought) && r.bought > 0 ? Math.round(r.bought).toLocaleString('en-IN') : '—'}</td><td class="num negative">${fin(r.sold) && r.sold > 0 ? Math.round(r.sold).toLocaleString('en-IN') : '—'}</td><td class="num">${fin(r.pledged) && r.pledged > 0 ? Math.round(r.pledged).toLocaleString('en-IN') : '—'}</td></tr>`).join('');
    const dealList = deals?.rows || deals?.deals || [];
    const dealRows = (Array.isArray(dealList) ? dealList : []).slice(0, 12).map((d) => `<tr><td>${e(d.date || '—')}</td><td>${e(d.type || d.dealType || '—')}</td><td>${e(d.client || d.clientName || '—')}</td><td><span class="pill ${/buy/i.test(d.side || d.buySell || '') ? 'good' : 'bad'}">${e(d.side || d.buySell || '—')}</span></td><td class="num">${fin(d.qty || d.quantity) ? Math.round(d.qty || d.quantity).toLocaleString('en-IN') : '—'}</td><td class="num">${fmtNum(d.price, 2)}</td></tr>`).join('');
    const filingItems = (disclosures?.items || []).slice(0, 10).map((f) => `<a href="${e(f.url || '#')}" target="_blank" rel="noopener noreferrer">${e(f.date || '')} · ${e((f.subject || f.title || f.desc || 'Filing').slice(0, 120))}</a>`).join('');
    const docItems = (profile?.documents || []).slice(0, 12).map((doc) => `<a href="${e(doc.url)}" target="_blank" rel="noopener noreferrer">${e(doc.title)}</a>`).join('');
    const rangesHtml = Object.entries(profile?.growthRanges || {}).map(([title, obj]) => {
      const bits = Object.entries(obj || {}).map(([k, v]) => `<span>${e(k)}: <strong class="${fin(v) ? (v > 0 ? 'positive' : 'negative') : ''}">${fin(v) ? v.toFixed(1) + '%' : '—'}</strong></span>`).join(' · ');
      return `<div class="s2p-kpi"><small>${e(title)}</small><span style="font-size:12px;line-height:1.5;color:var(--ab-ink-primary)">${bits || '—'}</span></div>`;
    }).join('');
    const curPx = profile?.priceContext?.close ?? 0;

    dossierHost.innerHTML = `
      <div class="s2p-verdict tone-good">
        <div>
          <div class="s2p-verdict-title"><h2>${e(sym)}</h2><span class="s2p-verdict-px">${fmtPx(curPx || null)}</span>${profile?.cap ? `<span class="pill">${e(profile.cap.type.toUpperCase())} #${profile.cap.rank}</span>` : ''}${profile?.scope ? `<span class="pill">${e(profile.scope)}</span>` : ''}${profile?.bank ? '<span class="pill warn">BANK METRICS</span>' : ''}</div>
          <p>${e(profile?.name || '')}${profile?.priceContext?.sector ? ` · ${e(profile.priceContext.sector)}` : ''}${profile?.priceContext?.industry ? ` · ${e(profile.priceContext.industry)}` : ''}</p>
        </div>
        <div class="actions"><a class="button" href="#conviction?symbol=${encodeURIComponent(sym)}">Risk Check ↗</a><a class="button" href="#derivatives?symbol=${encodeURIComponent(sym)}">Derivatives ↗</a><a class="button primary" href="#technicals?symbol=${encodeURIComponent(sym)}">Full Chart ↗</a></div>
      </div>

      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3>1 · Anti-Manipulation Forensic Audit (Beyond Ratios)</h3><span class="s2p-meta">Green ▲ up / Red ▼ down vs prior period</span></div>
        <div class="dx-grid-5">${flags.map((f) => `<div class="dx-risk-card ${f.status}"><header><span>${e(f.label)}</span><span class="pill ${f.status === 'high' ? 'bad' : f.status === 'watch' ? 'warn' : f.status === 'clear' ? 'good' : ''}">${f.status === 'high' ? 'FLAG' : f.status === 'watch' ? 'WATCH' : f.status === 'clear' ? 'OK' : 'INFO'}</span></header><strong>${f.val}</strong><small>${e(f.note)}</small></div>`).join('')}</div>
        ${rangesHtml ? `<div class="s2p-kpis" style="margin-top:10px">${rangesHtml}</div>` : ''}
      </div>

      ${histRows ? `<div class="s2p-panel">
        <div class="s2p-panel-head"><h3>2 · Yearly Forensic &amp; Business Trajectory (₹ Cr · ▲ up / ▼ down vs prior year)</h3></div>
        <div class="s2p-scroll-shell">${renderScrollControls('Swipe / drag sideways · Newest year first')}<div class="table-wrap keep-key s2p-table-wrap"><table>
          <thead><tr><th>Year</th><th class="num">Sales</th><th class="num">OPM%</th><th class="num">Profit</th><th class="num">EPS</th><th class="num">ROCE%</th><th class="num">CFO</th><th class="num">FCF</th><th class="num">CWIP</th><th class="num">Fixed</th><th class="num">Debt</th><th class="num">D/E</th><th class="num">Eq Cap</th><th class="num">Debt D</th><th class="num">Inv D</th><th class="num">CCC</th></tr></thead>
          <tbody>${histRows}</tbody>
        </table></div></div>
      </div>` : ''}

      ${qRows ? `<div class="s2p-panel">
        <div class="s2p-panel-head"><h3>3 · Quarterly Operating Acceleration (₹ Cr · ▲ up / ▼ down vs prior quarter)</h3></div>
        <div class="s2p-scroll-shell">${renderScrollControls('Swipe / drag sideways · Newest quarter first')}<div class="table-wrap keep-key s2p-table-wrap"><table>
          <thead><tr><th>Quarter</th><th class="num">Sales</th><th class="num">YoY%</th><th class="num">Op Profit</th><th class="num">OPM%</th><th class="num">Net Profit</th><th class="num">EPS</th></tr></thead>
          <tbody>${qRows}</tbody>
        </table></div></div>
      </div>` : ''}

      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3>4 · Ownership &amp; Identity Trail</h3><div><span class="tmd-ev-tag identity">Identity Disclosed</span> <span class="tmd-ev-tag ownership">Ownership (pp Δ)</span></div></div>
        ${shpRows ? `<div class="s2p-scroll-shell" style="margin-bottom:12px">${renderScrollControls('Quarterly Shareholding (pp arrows)')}<div class="table-wrap keep-key s2p-table-wrap"><table><thead><tr><th>Quarter</th><th class="num">Promoters</th><th class="num">FIIs</th><th class="num">DIIs</th><th class="num">Govt</th><th class="num">Public</th><th class="num">Shareholders</th></tr></thead><tbody>${shpRows}</tbody></table></div></div>` : ''}
        <div class="cp-mini-grid">
          <div class="cp-note-box"><h4>PIT Insider Timeline (Trade vs Filing Date)</h4>${insiderRows ? `<div class="table-wrap"><table><thead><tr><th>Trade</th><th>Filed</th><th>Person</th><th>Cat</th><th class="num">Buy</th><th class="num">Sell</th><th class="num">Pledge</th></tr></thead><tbody>${insiderRows}</tbody></table></div>` : '<p class="s2p-meta">No recent PIT filings returned.</p>'}</div>
          <div class="cp-note-box"><h4>Bulk &amp; Block Deals</h4>${dealRows ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Type</th><th>Client</th><th>Side</th><th class="num">Qty</th><th class="num">Px</th></tr></thead><tbody>${dealRows}</tbody></table></div>` : '<p class="s2p-meta">No recent bulk/block deals returned.</p>'}</div>
        </div>
      </div>

      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3>5 · Concall-First Management Claims Ledger (Cloud-Synced)</h3><span class="s2p-meta">Track promises vs actual delivery across quarters</span></div>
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
        <div class="s2p-panel-head"><h3>6 · Documents, Filings &amp; 5Y Structure (Timing Layer Last)</h3></div>
        ${priceSparkSvg(hist5y?.bars)}
        <div class="cp-mini-grid" style="margin-top:10px">
          <div class="cp-note-box"><h4>Annual Reports, Concalls &amp; Announcements</h4><div class="cp-doc-list">${docItems || '<span class="s2p-meta">No documents parsed.</span>'}</div></div>
          <div class="cp-note-box"><h4>Recent Exchange Disclosures</h4><div class="cp-doc-list">${filingItems || '<span class="s2p-meta">No recent filings returned.</span>'}</div></div>
        </div>
      </div>

      <div class="s2p-panel">
        <div class="s2p-panel-head"><h3>7 · Qualitative Moat Checklist &amp; 4-Tranche Sizing (CDSL Example)</h3><span class="s2p-meta" data-note-status>Auto-saved &amp; cloud-synced</span></div>
        <div class="cp-checklist-grid">${MOAT_CHECKS.map(([k, lbl]) => `<label class="cp-chk-item"><input type="checkbox" data-moat-chk="${k}" ${myNote.checks?.[k] ? 'checked' : ''}><span>${e(lbl)}</span></label>`).join('')}</div>
        <textarea class="cp-notes-area" data-moat-text placeholder="Write business thesis, order-book durability, capex ramp, and exact thesis-breaker for ${e(sym)}…">${e(myNote.text || '')}</textarea>
        <div class="s2p-form-grid" style="margin-top:10px">
          <label>Total Allocation (₹)<input type="number" data-sz-cap value="100000" step="10000"></label>
          <label>Planned Entry Price (₹)<input type="number" data-sz-px value="${curPx ? curPx.toFixed(2) : ''}" step="0.5"></label>
        </div>
        <div class="s2p-meta" data-sz-out style="margin-top:6px"></div>
      </div>`;

    wireTableScroll(dossierHost);

    // Claims ledger wiring
    const renderClaims = () => {
      const box = dossierHost.querySelector('[data-cl-list]');
      if (!myClaims.length) { box.innerHTML = '<p class="s2p-meta">No claims logged for ' + e(sym) + ' yet.</p>'; return; }
      box.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Quarter</th><th>Management Statement</th><th>Metric</th><th>Status</th><th></th></tr></thead><tbody>${myClaims.map((c, idx) => `<tr><td>${e(c.q)}</td><td>${e(c.txt)}</td><td>${e(c.met)}</td><td><span class="pill ${c.st === 'Met' ? 'good' : c.st === 'Missed' ? 'bad' : 'warn'}">${e(c.st)}</span></td><td><button type="button" data-cl-del="${idx}">×</button></td></tr>`).join('')}</tbody></table></div>`;
      box.querySelectorAll('[data-cl-del]').forEach((b) => { b.onclick = () => { myClaims.splice(Number(b.dataset.clDel), 1); const a = readJson(CLAIMS_KEY); a[sym] = myClaims; writeJson(CLAIMS_KEY, a); renderClaims(); }; });
    };
    renderClaims();
    dossierHost.querySelector('[data-cl-add]').onclick = () => {
      const q = dossierHost.querySelector('[data-cl-q]').value.trim() || 'Latest';
      const txt = dossierHost.querySelector('[data-cl-txt]').value.trim();
      const met = dossierHost.querySelector('[data-cl-met]').value.trim() || '—';
      const st = dossierHost.querySelector('[data-cl-st]').value;
      if (!txt) return;
      myClaims.unshift({ q, txt, met, st, at: new Date().toISOString().slice(0, 10) });
      const a = readJson(CLAIMS_KEY); a[sym] = myClaims; writeJson(CLAIMS_KEY, a);
      dossierHost.querySelector('[data-cl-txt]').value = ''; renderClaims();
    };

    // Notes wiring
    const persistNote = () => {
      const all = readJson(NOTES_KEY);
      const checks = {};
      dossierHost.querySelectorAll('[data-moat-chk]').forEach((cb) => { checks[cb.dataset.moatChk] = cb.checked; });
      all[sym] = { checks, text: dossierHost.querySelector('[data-moat-text]').value, updatedAt: new Date().toISOString() };
      writeJson(NOTES_KEY, all);
      const st = dossierHost.querySelector('[data-note-status]');
      if (st) st.textContent = 'Saved ' + new Date().toLocaleTimeString('en-IN');
    };
    dossierHost.querySelectorAll('[data-moat-chk]').forEach((cb) => { cb.onchange = persistNote; });
    dossierHost.querySelector('[data-moat-text]').addEventListener('input', persistNote);

    // 4-Tranche CDSL sizing preview
    const renderSize = () => {
      const cap = Number(dossierHost.querySelector('[data-sz-cap]').value || 0);
      const px = Number(dossierHost.querySelector('[data-sz-px]').value || 0);
      const out = dossierHost.querySelector('[data-sz-out]');
      if (!(cap > 0 && px > 0)) { out.textContent = 'Enter allocation and price to calculate 25/25/25/25 tranches.'; return; }
      const t = Math.round(cap * 0.25), sh = Math.floor(t / px);
      out.innerHTML = `Each 25% tranche = <strong>₹${t.toLocaleString('en-IN')} (~${sh} shares)</strong>: 1) Initial base · 2) Strength add · 3) Breakout · 4) Reserve cash. <em>(Note: See Backtest tab — pre-breakout early tranches cut worst loss −16.8% vs −23.0% but lowered win rate vs breakout-only!)</em>`;
    };
    renderSize();
    dossierHost.querySelector('[data-sz-cap]').addEventListener('input', renderSize);
    dossierHost.querySelector('[data-sz-px]').addEventListener('input', renderSize);
  }

  ctx.root.querySelectorAll('[data-cp-tab]').forEach((b) => { b.onclick = () => showTab(b.dataset.cpTab); });
  ctx.root.querySelectorAll('[data-lens]').forEach((b) => {
    b.onclick = () => { lens = b.dataset.lens; page = 1; ctx.root.querySelectorAll('[data-lens]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.lens === lens))); if (scanData) renderTable(); };
  });
  ctx.root.querySelectorAll('[data-cf]').forEach((el) => { el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', () => { page = 1; if (scanData) renderTable(); }); });
  searchForm.onsubmit = (ev) => { ev.preventDefault(); currentSym = searchForm.elements.symbol.value.trim().toUpperCase(); showTab('dossier'); };
  ctx.root.querySelector('[data-cp-refresh]').onclick = () => void loadScan(true);
  ctx.root.querySelector('[data-cp-csv]').onclick = () => {
    const rows = filteredRows();
    const hdr = ['Symbol', 'Name', 'Cap', 'Flags', 'CFO_PAT', 'CFO_Cr', 'Capex_Rev_Pct', 'NetCash_Cr', 'RevYoY', 'EPSYoY', 'FCF_Cr', 'McapCr', 'DeliveryPct', 'DeliveryZ', 'AccumStreak', 'VsEMA200', 'VolM'];
    const lines = rows.map((r) => [r.symbol, r.name, r.cap, (r.redFlags || []).join('|'), r.cfoToPat ?? '', r.cfoCr ?? '', r.capexToRevPct ?? '', r.netCashCr ?? '', r.revGrowth ?? '', r.epsGrowth ?? '', r.fcfCr ?? '', r.marketCapCr ?? '', r.deliveryPct ?? '', r.deliveryZScore ?? '', r.accumStreak ?? 0, r.vsEma200Pct ?? '', r.volM ?? ''].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(','));
    U.download(`samatva-forensic-compounders-${lens}.csv`, [hdr.join(','), ...lines].join('\r\n'), 'text/csv;charset=utf-8');
  };

  if (activeTab === 'screener') void loadScan();
  else if (activeTab === 'dossier') void loadDossier(currentSym);
  else if (activeTab === 'backtest') wireTableScroll(ctx.root.querySelector('[data-cp-view="backtest"]'));
}
