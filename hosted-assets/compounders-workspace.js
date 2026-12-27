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
import { scoreChecks, renderScoreMeter } from './score-meter.js';
import tmdBacktest from './tmd-backtest.json' with { type: 'json' };
import mbBacktest from './multibagger-perm-backtest.json' with { type: 'json' };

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
  stage2_runway: 'Stage-2 + Runway',
  cash_growth: 'Cash-Backed Growth',
  capex_runway: 'Capex / Small-Mid Runway',
  turnaround_vcp: 'Recovery & Tight Base',
  smart_trail: 'Delivery Trail*',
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

function computeConvexityStats(stockBars, mktBars) {
  const sb = Array.isArray(stockBars) ? stockBars.filter((b) => fin(b.c) && b.c > 0 && b.t != null) : [];
  const mb = Array.isArray(mktBars) ? mktBars.filter((b) => fin(b.c) && b.c > 0 && b.t != null) : [];
  if (sb.length < 90 || mb.length < 90) return null;
  const dayKey = (t) => new Date(t > 1e12 ? t : t * 1000).toISOString().slice(0, 10);
  const mktMap = new Map();
  for (let i = 1; i < mb.length; i++) {
    mktMap.set(dayKey(mb[i].t), (mb[i].c - mb[i - 1].c) / mb[i - 1].c);
  }
  const paired = [];
  for (let i = 1; i < sb.length; i++) {
    const k = dayKey(sb[i].t);
    const mr = mktMap.get(k);
    if (!fin(mr)) continue;
    paired.push({ sr: (sb[i].c - sb[i - 1].c) / sb[i - 1].c, mr, v: fin(sb[i].v) ? sb[i].v : null });
  }
  const win126 = paired.slice(-126);
  if (win126.length < 60) return null;
  let upS = 0, upM = 0, dnS = 0, dnM = 0;
  for (const r of win126) {
    if (r.mr > 0.003) { upS += r.sr; upM += r.mr; }
    else if (r.mr < -0.003) { dnS += r.sr; dnM += r.mr; }
  }
  const upCapture = upM > 1e-6 ? upS / upM : null;
  const downCapture = dnM < -1e-6 ? dnS / dnM : null;
  const convexity = fin(upCapture) && fin(downCapture) && downCapture > 0.05 ? upCapture / downCapture : null;
  const win60 = paired.slice(-60);
  let upV = 0, dnV = 0, hasV = 0;
  for (const r of win60) {
    if (fin(r.v) && r.v > 0) { hasV++; if (r.sr > 0) upV += r.v; else if (r.sr < 0) dnV += r.v; }
  }
  const volAccum60 = hasV >= 35 && dnV > 0 ? upV / dnV : null;
  return { n: win126.length, upCapture, downCapture, convexity, volAccum60 };
}

function classifyArchetype(profile, conv, hist5y) {
  if (!profile?.available) return { name: 'General', note: 'Insufficient data to classify archetype.' };
  const sec = `${profile.priceContext?.sector || ''} ${profile.priceContext?.industry || ''}`;
  if (profile.bank) return { name: 'Financial / Bank', note: 'Judged on GNPA/NNPA, NIM, ROA & deposit growth — NOT D/E, Inc. ROIC or CFO/PAT.' };
  const bars = Array.isArray(hist5y?.bars) ? hist5y.bars.filter((b) => fin(b.c)) : [];
  let offHigh = null, above200 = null;
  if (bars.length >= 200) {
    const k = 2 / 201; let ema = bars[0].c, peak = bars[0].c;
    for (const b of bars) { ema = b.c * k + ema * (1 - k); if (b.c > peak) peak = b.c; }
    const last = bars.at(-1).c;
    offHigh = (100 * (last - peak)) / peak; above200 = last > ema;
  }
  if (fin(offHigh) && offHigh <= -28 && above200) return { name: 'Early Turnaround Base', note: 'Reclaiming 200-EMA after ≥28% drawdown (2.23× OOS 2× multibagger lift in backtest).' };
  if (fin(conv?.upCapture) && conv.upCapture > 1.15 && fin(conv?.downCapture) && conv.downCapture < 0.85) return { name: 'Convexity Leader', note: 'Rare asymmetric profile: rises MORE on green days, falls LESS on red days (#1 generalizing combo).' };
  if (/software|it |tech|consult|internet|pharma|health|media|consum/i.test(sec) && (!fin(profile.nicheSignals?.cwipToFixedPct) || profile.nicheSignals.cwipToFixedPct < 10)) {
    return { name: 'Asset-Light Compounder', note: 'Judged on CFO/PAT, OPM stability & Incremental ROIC — physical asset-base expansion exempted.' };
  }
  if (fin(profile.nicheSignals?.cwipToFixedPct) && profile.nicheSignals.cwipToFixedPct >= 15) return { name: 'Capex Inflection Cyclical', note: 'Heavy CWIP pipeline — track commissioning, utilization & OPM ramp rather than trailing P/E.' };
  return { name: 'Core Growth / Mixed', note: 'Standard forensic cash-conversion + ownership + convexity checks apply.' };
}

function buildForensicFlags(profile, insiders, hist5y, conv, arch) {
  const flags = [];
  if (!profile?.available) return flags;
  const pm = profile.metrics || {};
  const ns = profile.nicheSignals || {};
  const hist = profile.history || [];
  const lastYr = hist.at(-1) || {};
  const prevYr = hist.length >= 2 ? hist.at(-2) : null;

  if (!profile.bank) {
    // 1. Incremental ROIC (3Y) — ΔEBIT ÷ ΔInvested Capital (true reinvestment engine)
    if (fin(ns.incrementalRoic3Y)) {
      flags.push({
        label: 'Incremental ROIC (3Y)',
        status: ns.incrementalRoic3Y >= 20 ? 'clear' : ns.incrementalRoic3Y >= 10 ? 'watch' : 'high',
        val: `${ns.incrementalRoic3Y.toFixed(1)}%`,
        note: ns.incrementalRoic3Y >= 20
          ? `New capital earned +${ns.incrementalRoic3Y.toFixed(1)}% (ΔEBIT ₹${fmtNum(ns.deltaEbit3Y, 0)} Cr ÷ ΔIC ₹${fmtNum(ns.deltaIc3Y, 0)} Cr).`
          : `Low return on newly added capital (ΔEBIT ₹${fmtNum(ns.deltaEbit3Y, 0)} Cr ÷ ΔIC ₹${fmtNum(ns.deltaIc3Y, 0)} Cr).`,
      });
    } else if (ns.icDirection === 'shrinking' && fin(ns.deltaEbit3Y)) {
      flags.push({
        label: 'Incremental ROIC (3Y)',
        status: ns.deltaEbit3Y > 0 ? 'clear' : 'watch',
        val: `IC Shrunk`,
        note: `Invested capital fell ₹${fmtNum(Math.abs(ns.deltaIc3Y), 0)} Cr while EBIT changed ${fmtSigned(ns.deltaEbit3Y, 0, ' Cr')} (capital-light / debt payoff).`,
      });
    }
    // 2. Cash vs Accounting Profit
    if (fin(ns.cfoToPat3Y)) {
      flags.push({
        label: '3Y Cash Conversion (CFO / PAT)',
        status: ns.cfoToPat3Y >= 0.75 ? 'clear' : ns.cfoToPat3Y >= 0.45 ? 'watch' : 'high',
        val: `${ns.cfoToPat3Y.toFixed(2)}×${arrow(ns.cfoToPatLatest, ns.cfoToPat3Y, 'Latest vs 3Y CFO/PAT')}`,
        note: ns.cfoToPat3Y >= 0.75 ? 'Profits backed by real bank cash.' : 'Accounting profits outrunning operating cash — check receivables/inventory.',
      });
    }
    // 3. Operating Margin Stability (5Y Pricing-Power Proxy)
    if (fin(ns.opmRange5Y)) {
      flags.push({
        label: 'OPM Stability (5Y Pricing Power)',
        status: ns.opmRange5Y <= 6 && (!fin(ns.opmExpansion3Y) || ns.opmExpansion3Y >= -1) ? 'clear' : ns.opmRange5Y <= 11 ? 'watch' : 'high',
        val: `${fmtNum(ns.opmMin5Y, 1)}–${fmtNum(ns.opmMax5Y, 1)}%${fin(ns.opmExpansion3Y) ? ` (${fmtSigned(ns.opmExpansion3Y, 1, ' pp')})` : ''}`,
        note: 'Tight/expanding operating margin across cycles hints at pricing power (raw COGS gross-margin history varies by filing).',
      });
    }
    // 4. Physical Asset Base Expansion (Cooper, Gulen & Schill 2008: high capex ONLY scores green when backed by Incremental ROIC >= 15% or CFO/PAT >= 0.75!)
    const capexBacked = (fin(ns.incrementalRoic3Y) && ns.incrementalRoic3Y >= 15) || (fin(ns.cfoToPat3Y) && ns.cfoToPat3Y >= 0.75);
    if (fin(ns.assetBaseGrowth3Y)) {
      const isAssetLight = arch?.name === 'Asset-Light Compounder';
      flags.push({
        label: '3Y Asset Base Expansion (FA+CWIP)',
        status: isAssetLight ? 'exempt' : (ns.assetBaseGrowth3Y >= 35 ? (capexBacked ? 'clear' : 'watch') : 'info'),
        val: `${fmtSigned(ns.assetBaseGrowth3Y, 1, '%')}`,
        note: isAssetLight
          ? 'Exempted — asset-light business compounds via people/IP, not factories.'
          : ns.assetBaseGrowth3Y >= 35
            ? (capexBacked ? 'Strong capacity build backed by real ROIC/cash.' : 'Unproven aggressive expansion — research shows high capex without ROIC/cash often underperforms (Cooper et al. 2008).')
            : 'Disciplined/modest physical asset growth (not penalized).',
      });
    }
    // 5. Receivables bloat (channel-stuffing detector)
    if (fin(lastYr.debtorDays) && fin(prevYr?.debtorDays)) {
      const dDays = lastYr.debtorDays - prevYr.debtorDays;
      flags.push({
        label: 'Receivables / Debtor Days Trend',
        status: dDays > 18 ? 'high' : dDays > 7 ? 'watch' : 'clear',
        val: `${Math.round(lastYr.debtorDays)}d${arrow(lastYr.debtorDays, prevYr.debtorDays, 'Debtor days YoY')}`,
        note: dDays > 18 ? `Jumped +${Math.round(dDays)} days YoY — inspect for aggressive revenue booking / slow collections.` : `Change ${fmtSigned(dDays, 0, 'd')} YoY (${Math.round(prevYr.debtorDays)}d → ${Math.round(lastYr.debtorDays)}d).`,
      });
    }
    // 6. Inventory bloat
    if (fin(lastYr.inventoryDays) && fin(prevYr?.inventoryDays)) {
      const iDays = lastYr.inventoryDays - prevYr.inventoryDays;
      flags.push({
        label: 'Inventory Days Trend',
        status: iDays > 25 ? 'high' : iDays > 10 ? 'watch' : 'clear',
        val: `${Math.round(lastYr.inventoryDays)}d${arrow(lastYr.inventoryDays, prevYr.inventoryDays, 'Inventory days YoY')}`,
        note: iDays > 25 ? `Swelled +${Math.round(iDays)} days YoY — check unsold stock vs raw-material stocking.` : `Change ${fmtSigned(iDays, 0, 'd')} YoY.`,
      });
    }
    // 7. Capex / CWIP ahead of revenue (info when small — never triggers INCOMPLETE!)
    if (fin(ns.cwipCr)) {
      const bigCwip = fin(ns.cwipToFixedPct) && ns.cwipToFixedPct >= 15;
      flags.push({
        label: 'CWIP Capex Pipeline',
        status: bigCwip ? (capexBacked ? 'clear' : 'watch') : 'info',
        val: `₹${fmtNum(ns.cwipCr, 0)} Cr${fin(ns.cwipToFixedPct) ? ` (${ns.cwipToFixedPct.toFixed(1)}% of FA)` : ''}${arrow(lastYr.cwip, prevYr?.cwip, 'CWIP YoY')}`,
        note: bigCwip
          ? (capexBacked ? 'Meaningful expansion backed by healthy cash/ROIC — track commissioning in concalls.' : 'Large CWIP without proven ROIC/cash yet — watch commissioning delays & debt.')
          : 'Routine / maintenance capex (not penalized).',
      });
    }
  } else {
    const bm = profile.bankMetrics || {};
    flags.push({
      label: 'Bank Asset Quality (GNPA / NNPA)',
      status: (fin(bm.gnpa) && bm.gnpa > 4) || (fin(bm.nnpa) && bm.nnpa > 1.5) ? 'high' : 'clear',
      val: `GNPA ${fin(bm.gnpa) ? bm.gnpa.toFixed(2) + '%' : '—'} · NNPA ${fin(bm.nnpa) ? bm.nnpa.toFixed(2) + '%' : '—'}`,
      note: 'Banks are audited on credit quality, NIM & ROA — NOT D/E, Inc. ROIC or CFO/PAT.',
    });
  }

  // 8. Low-to-Rising Institutional Ownership Detector (quarterly migration, NOT noisy bulk deals)
  if (fin(ns.instTotalNow) && fin(ns.instYoyPp)) {
    const status = ns.instEmerging ? 'clear' : (ns.instYoyPp < -3 ? 'high' : 'watch');
    flags.push({
      label: 'Institutional Migration (FII+DII)',
      status,
      val: `${ns.instTotalNow.toFixed(2)}% (${fmtSigned(ns.instYoyPp, 2, ' pp YoY')})`,
      note: ns.instEmerging
        ? `Stepping up from a low base (${ns.instTotalYoyAgo.toFixed(1)}% → ${ns.instTotalNow.toFixed(1)}%) — multi-year re-rating sweet spot.`
        : ns.instTotalNow > 40 ? 'Already heavily owned institutionally — less discovery upside.' : 'Quarterly FII+DII snapshot (ignores short-term bulk/block churn).',
    });
  }
  // 9. Equity dilution check (serial diluters destroy compounding)
  if (fin(ns.equityDilution3Y)) {
    flags.push({
      label: '3Y Equity Capital Dilution',
      status: ns.equityDilution3Y > 15 ? 'high' : ns.equityDilution3Y > 5 ? 'watch' : 'clear',
      val: `${fmtSigned(ns.equityDilution3Y, 1, '%')}`,
      note: ns.equityDilution3Y > 15 ? 'Heavy equity dilution over 3Y — check if QIP/warrants/preferential funded high-ROIC growth.' : 'Minimal/self-funded share capital expansion.',
    });
  }
  // 10. Pledge & Promoter pp Δ (always check route!)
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
  // 11. Retail shareholder crowding
  if (fin(ns.shareholderDeltaPct)) {
    flags.push({
      label: 'Retail Crowding (Shareholders YoY)',
      status: ns.shareholderDeltaPct > 45 ? 'watch' : 'clear',
      val: `${fmtSigned(ns.shareholderDeltaPct, 1, '%')}`,
      note: ns.shareholderDeltaPct < -5 ? 'Fewer holders = potential consolidation into stronger hands.' : ns.shareholderDeltaPct > 45 ? 'Sharp retail inflow — check if euphoria/distribution is underway.' : 'Steady holder base.',
    });
  }
  // 12. Stage-2 Base & Trend Structure (5Y price vs EMA 200 — timing layer)
  const bars = Array.isArray(hist5y?.bars) ? hist5y.bars.filter((b) => fin(b.c)) : [];
  if (bars.length >= 200) {
    const k = 2 / 201;
    let ema = bars[0].c, peak = bars[0].c;
    for (const b of bars) { ema = b.c * k + ema * (1 - k); if (b.c > peak) peak = b.c; }
    const last = bars.at(-1).c;
    const vsEma = (100 * (last - ema)) / ema;
    const offHigh = (100 * (last - peak)) / peak;
    flags.push({
      label: 'Stage-2 Base Structure (vs EMA 200)',
      status: last > ema && offHigh >= -22 ? 'clear' : last > ema ? 'watch' : 'high',
      val: `${fmtSigned(vsEma, 1, '%')} · ${offHigh.toFixed(1)}% off high`,
      note: last > ema ? 'Price trading above 200-EMA — timing confirms business trend.' : 'Below 200-EMA — avoid catching a falling knife until base reclaims.',
    });
  }
  // 12b. Asymmetric Convexity (Up/Down Capture vs NIFTY 50 — #1 generalizing 3,080-combo edge!)
  if (conv && fin(conv.upCapture) && fin(conv.downCapture)) {
    const isConvex = conv.upCapture > 1.15 && conv.downCapture < 0.85;
    const isWeak = conv.upCapture < 0.85 && conv.downCapture > 1.05;
    flags.push({
      label: 'Convexity (Up / Down Capture 126d)',
      status: isConvex ? 'clear' : isWeak ? 'high' : 'watch',
      val: `Up ${conv.upCapture.toFixed(2)}× / Dn ${conv.downCapture.toFixed(2)}×${fin(conv.convexity) ? ` (${conv.convexity.toFixed(2)})` : ''}`,
      note: isConvex ? 'Asymmetric winner: captures more upside and resists selloffs (top OOS 2× lift in 3,080-combo test).' : 'Defensive alone is NOT a multibagger; watch for Up-Capture > 1.15× paired with volume accumulation.',
    });
  }
  if (conv && fin(conv.volAccum60)) {
    flags.push({
      label: '60d Up/Down Volume Ratio',
      status: conv.volAccum60 >= 1.25 ? 'clear' : conv.volAccum60 >= 0.95 ? 'watch' : 'high',
      val: `${conv.volAccum60.toFixed(2)}×`,
      note: conv.volAccum60 >= 1.25 ? 'Volume expanding on green days vs red days (BEHAVIOUR INFERRED).' : 'Distribution pressure or flat volume balance.',
    });
  }
  // 13. Disclosed PIT Insider Activity (zero recent filings is INFO, NOT missing data!)
  const insCnt = (insiders?.rows || insiders?.items || []).length;
  flags.push({
    label: 'Promoter / KMP PIT Filings',
    status: insCnt > 0 ? 'clear' : 'info',
    val: insCnt > 0 ? `${insCnt} PIT filing(s)` : 'No recent trades',
    note: 'IDENTITY DISCLOSED layer (open-market promoter/KMP actions). No recent filings is normal and does not reduce the score.',
  });
  return flags;
}

function computeMultibaggerOdds(hist5y, conv, flags) {
  const oddsMap = mbBacktest.simpleOdds || {};
  const bars = Array.isArray(hist5y?.bars) ? hist5y.bars.filter((b) => fin(b.c) && b.c > 0) : [];
  if (bars.length < 200) {
    return { key: 'na', badge: 'NOT ENOUGH DATA', title: 'Need 1Y+ Price History', why: 'Too few trading days to match against past NSE patterns.', o: null, cashBadge: '' };
  }
  const closes = bars.map((b) => b.c);
  const last = closes.at(-1);
  // EMA 50 & EMA 200
  let ema50 = closes[0], ema200 = closes[0];
  const k50 = 2 / 51, k200 = 2 / 201;
  for (const c of closes) { ema50 = c * k50 + ema50 * (1 - k50); ema200 = c * k200 + ema200 * (1 - k200); }
  // 252d high/low
  const w252 = bars.slice(-252);
  const hi252 = Math.max(...w252.map((b) => fin(b.h) ? b.h : b.c));
  const lo252 = Math.min(...w252.map((b) => fin(b.l) ? b.l : b.c));
  // 63d return (vs empirical 70th-pct median +10.4%)
  const ret63 = closes.length > 63 ? (100 * (last - closes.at(-64))) / closes.at(-64) : null;
  // 50d avg daily turnover (Cr) + Turnover Wake-Up (20d / 126d) + Fresh 52W High Launch
  const w50 = bars.slice(-50).filter((b) => fin(b.v) && b.v > 0);
  const avgToCr = w50.length >= 20 ? w50.reduce((s, b) => s + (b.c * b.v) / 1e7, 0) / w50.length : null;
  const w20to = bars.slice(-20).filter((b) => fin(b.v) && b.v > 0);
  const w126to = bars.slice(-126).filter((b) => fin(b.v) && b.v > 0);
  const to20 = w20to.length >= 12 ? w20to.reduce((s, b) => s + (b.c * b.v) / 1e7, 0) / w20to.length : null;
  const to126 = w126to.length >= 80 ? w126to.reduce((s, b) => s + (b.c * b.v) / 1e7, 0) / w126to.length : null;
  const toAccel = fin(to20) && fin(to126) && to126 > 0 ? to20 / to126 : null;
  const prevBars = bars.slice(-90, -10);
  const prev252Hi = bars.length >= 253 ? Math.max(...bars.slice(-253, -1).map((b) => fin(b.h) ? b.h : b.c)) : hi252;
  const wasBelow = prevBars.length >= 40 && prev252Hi > 0 ? Math.max(...prevBars.map((b) => b.c)) / prev252Hi <= 0.94 : false;
  const fresh52wLaunch = hi252 > 0 && last >= 0.96 * hi252 && wasBelow;
  // 14d ATR% approximation (vs empirical median 3.2%)
  let atrSum = 0, atrCnt = 0;
  for (let i = Math.max(1, bars.length - 14); i < bars.length; i++) {
    const h = fin(bars[i].h) ? bars[i].h : bars[i].c;
    const l = fin(bars[i].l) ? bars[i].l : bars[i].c;
    const pc = bars[i - 1].c;
    atrSum += Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)) / pc;
    atrCnt++;
  }
  const atrPct = atrCnt ? (100 * atrSum) / atrCnt : null;
  const up = conv?.upCapture, dn = conv?.downCapture, va = conv?.volAccum60;
  const midLiq = fin(avgToCr) ? (avgToCr >= 5 && avgToCr <= 80) : true; // allow fallback display if volume sparse

  let key = 'normal_avg';
  if (fin(dn) && dn < 0.85 && fin(up) && up > 1.15 && midLiq) key = 'convexity_leader';
  else if (fin(up) && up > 1.15 && fin(ret63) && ret63 >= 10.4 && midLiq && fin(va) && va >= 1.25) key = 'momentum_buying';
  else if (last > ema50 && last >= 0.95 * ema200 && last <= 0.72 * hi252 && last >= 1.15 * lo252) key = 'comeback_base';
  else if (fin(up) && up > 1.15 && last > ema200) key = 'rising_climber';
  else if (last < ema200) key = 'weak_falling';
  else if ((fin(atrPct) && atrPct <= 3.2) || (fin(dn) && dn < 0.85)) key = 'slow_steady';

  const o = oddsMap[key] || null;
  const redFlags = (flags || []).filter((f) => f.status === 'high').length;
  const watchFlags = (flags || []).filter((f) => f.status === 'watch').length;
  const cashBadge = redFlags === 0 && watchFlags <= 2
    ? '<span class="pill good">✓ Business &amp; Cash Look Clean</span>'
    : redFlags >= 2
      ? `<span class="pill bad">⚠ ${redFlags} Red Flag(s) — Check Below</span>`
      : `<span class="pill warn">● ${redFlags} Red / ${watchFlags} Watch — Check Below</span>`;
  const boosters = [];
  if (fresh52wLaunch) boosters.push('Fresh 52W Launch (2.9× lift)');
  if (fin(toAccel) && toAccel >= 2.0) boosters.push(`Trading Wake-Up ${toAccel.toFixed(1)}× (2.8× lift)`);
  else if (fin(toAccel) && toAccel >= 1.5) boosters.push(`Trading Wake-Up ${toAccel.toFixed(1)}× (1.7× lift)`);
  if (fin(up) && up > 1.25 && fin(dn) && dn < 0.80) boosters.push('Super Convexity (3.3× lift)');
  return { key, o, avgToCr, ret63, atrPct, toAccel, fresh52wLaunch, boosters, cashBadge };
}

function buildSwotAndConditions(sym, profile, conv, arch, flags, oddsRes) {
  const ns = profile?.nicheSignals || {};
  const pm = profile?.metrics || {};
  const o = oddsRes?.o || {};
  const r2 = o.ra2y || {}, ro = o.raOos1y || {};
  const strengths = [], weaknesses = [], opportunities = [], threats = [];

  for (const f of flags || []) {
    if (f.status === 'clear') strengths.push(`${f.label}: ${String(f.val).replace(/<[^>]+>/g, '')}`);
    else if (f.status === 'high') weaknesses.push(`${f.label}: ${String(f.val).replace(/<[^>]+>/g, '')} — ${f.note}`);
    else if (f.status === 'watch') weaknesses.push(`Watch — ${f.label}: ${String(f.val).replace(/<[^>]+>/g, '')}`);
  }
  if (!strengths.length) strengths.push('Needs more verified filings to confirm durable strengths.');
  if (!weaknesses.length) weaknesses.push('No major quantitative red flag detected in latest filings (still check customer/RPT risks manually).');

  // Opportunities — strictly grounded in company's real numbers!
  if (fin(ns.cwipToFixedPct) && ns.cwipToFixedPct >= 15) {
    opportunities.push(`CWIP pipeline is ${ns.cwipToFixedPct.toFixed(0)}% of fixed assets — revenue & profit lift if commissioned on time.`);
  }
  if (fin(ns.instTotalNow) && ns.instTotalNow <= 15) {
    opportunities.push(`Low institutional holding (${ns.instTotalNow.toFixed(1)}% FII+DII) — room for multi-year discovery & re-rating if execution delivers.`);
  } else if (ns.instEmerging) {
    opportunities.push(`Institutions stepping up (+${ns.instYoyPp.toFixed(1)} pp YoY) from a low base.`);
  }
  if (oddsRes?.fresh52wLaunch) opportunities.push('Fresh 52-week high launch after 60+ days below (historically 2.9× lift in 1Y 2× odds).');
  if (fin(oddsRes?.toAccel) && oddsRes.toAccel >= 1.5) opportunities.push(`Trading activity woke up (${oddsRes.toAccel.toFixed(1)}× vs 6M avg) — growing market attention.`);
  if (profile?.cap && /small|mid/i.test(profile.cap.type)) opportunities.push(`${profile.cap.type} runway (#${profile.cap.rank}) — much easier to compound 2×–3× than giant large-caps.`);
  if (arch?.name === 'Early Turnaround Base') opportunities.push('Recovering above 200-day trend after a 28%+ fall — earnings normalization upside.');
  if (!opportunities.length) opportunities.push('Check latest concalls/annual reports for new products, exports, or margin-mix upgrades.');

  // Threats — real downside & risk-adjusted exposure!
  if (fin(ro.p_crash25)) threats.push(`Tough-market risk: ${ro.p_crash25}% of similar past setups fell −25% or more within 1 year (worst 10% dip: ${r2.mae_p90 ?? '—'}%).`);
  if (fin(ns.opmRange5Y) && ns.opmRange5Y > 8) threats.push(`Cyclical/cost-swing margins: 5Y OPM swung ${ns.opmMin5Y?.toFixed(1)}–${ns.opmMax5Y?.toFixed(1)}%.`);
  if (fin(pm.de) && !profile?.bank && pm.de > 0.8) threats.push(`Debt burden (D/E ${pm.de.toFixed(2)}) hurts resilience in slowdowns or rate hikes.`);
  if (fin(ns.instTotalNow) && ns.instTotalNow > 40) threats.push(`Crowded institutional ownership (${ns.instTotalNow.toFixed(1)}%) — sharper selloff if results miss.`);
  if (fin(ns.pledgedPct) && ns.pledgedPct > 5) threats.push(`Promoter pledge (${ns.pledgedPct.toFixed(1)}%) increases forced-selling risk in drawdowns.`);
  if (fin(pm.pe) && pm.pe > 55) threats.push(`High expectations priced in (P/E ${pm.pe.toFixed(1)}×) — even small growth misses trigger sharp de-rating.`);
  threats.push('Unverified manually: top-1 customer concentration, related-party transactions & auditor disputes (check Annual Report).');

  // Conditional "IF the company succeeds in doing X, Y, Z" statement
  const conditions = [];
  if (!profile?.bank) {
    conditions.push(`Keeps converting profits into real bank cash (CFO/PAT ≥ 0.75${fin(ns.cfoToPat3Y) ? `; now ${ns.cfoToPat3Y.toFixed(2)}×` : ''})`);
    if (fin(ns.cwipToFixedPct) && ns.cwipToFixedPct >= 15) {
      conditions.push(`Commissions its ₹${fmtNum(ns.cwipCr, 0)} Cr expansion smoothly at ≥15% Incremental ROIC`);
    } else if (fin(ns.opmRange5Y)) {
      conditions.push(`Defends its operating margin around ${fmtNum(ns.opmMax5Y - 2, 0)}%+ while sustaining ≥15% sales growth`);
    } else {
      conditions.push('Sustains ≥15% yearly revenue & profit growth without diluting equity');
    }
  } else {
    conditions.push('Keeps GNPA contained & grows loan book cleanly without rising credit costs');
    conditions.push('Sustains healthy NIM, ROA & low-cost deposit growth');
  }
  conditions.push(`Stays out of a deep −25% business/valuation breakdown (past crash risk in tough 1Y market: ${ro.p_crash25 ?? '—'}%)`);

  const topWeak = (flags || []).find((f) => f.status === 'high');
  const breaker = topWeak
    ? `${topWeak.label} (${String(topWeak.val).replace(/<[^>]+>/g, '')}) worsens further`
    : 'Cash conversion slips below 0.5×, debt jumps sharply, or growth stalls below 10%';

  return { strengths, weaknesses, opportunities, threats, conditions, breaker };
}

function renderSwotTable(sym, swot) {
  const ul = (arr) => `<ul style="margin:6px 0 0;padding-left:16px;font-size:12.5px;line-height:1.45">${arr.map((x) => `<li style="margin-bottom:4px">${e(x)}</li>`).join('')}</ul>`;
  return `<div class="s2p-panel">
    <div class="s2p-panel-head"><h3>SWOT Snapshot · ${e(sym)}</h3><span class="s2p-meta">Built strictly from real filings, ownership &amp; price data</span></div>
    <div class="cp-mini-grid">
      <div class="cp-note-box" style="border-top:3px solid var(--ab-bull)"><h4 class="positive">S · Strengths (${swot.strengths.length})</h4>${ul(swot.strengths.slice(0, 6))}</div>
      <div class="cp-note-box" style="border-top:3px solid var(--ab-bear)"><h4 class="negative">W · Weaknesses (${swot.weaknesses.length})</h4>${ul(swot.weaknesses.slice(0, 6))}</div>
      <div class="cp-note-box" style="border-top:3px solid var(--ab-accent)"><h4 style="color:var(--ab-accent)">O · Opportunities (${swot.opportunities.length})</h4>${ul(swot.opportunities.slice(0, 6))}</div>
      <div class="cp-note-box" style="border-top:3px solid var(--ab-warn)"><h4 style="color:var(--ab-warn)">T · Threats (${swot.threats.length})</h4>${ul(swot.threats.slice(0, 6))}</div>
    </div>
  </div>`;
}

function renderOddsHeroCard(sym, oddsRes, swot = null) {
  const o = oddsRes?.o;
  if (!o) {
    return `<div class="s2p-panel"><h3 style="margin:0 0 4px">Multibagger Chance · ${e(sym)}</h3><p class="s2p-meta">Not enough 1-year price history yet to estimate risk-adjusted odds. Check SWOT &amp; health below.</p></div>`;
  }
  const r2 = o.ra2y || {};
  const ro = o.raOos1y || {};
  const toneCls = o.riskTone || (/HIGH/.test(o.badge) ? 'good' : /CAUTION|LOW/.test(o.badge) ? 'bad' : 'warn');
  const headlinePct = r2.p_2x_before_25 ?? o.y2_2x ?? null;
  const winBar = Math.min(100, Math.max(4, headlinePct || 0));
  const crashBar = Math.min(100, Math.max(0, r2.p_25_before_2x ?? 0));
  return `<div class="s2p-panel" style="border-left:4px solid var(--ab-${toneCls === 'good' ? 'bull' : toneCls === 'bad' ? 'bear' : 'warn'})">
    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px">
        <span class="pill ${toneCls}">${e(o.riskGrade || o.badge)}</span>
        <strong style="font-size:16px">${e(o.title)}</strong>
      </div>
      ${oddsRes.cashBadge}
    </div>

    <div style="display:flex;flex-wrap:wrap;align-items:baseline;gap:10px 18px;margin-bottom:10px;padding:12px 14px;border-radius:10px;background:var(--ab-bg-elevated)">
      <div>
        <div class="s2p-meta" style="text-transform:uppercase;letter-spacing:.04em;font-weight:700">Overall Single Chance to 2× First (2Y)</div>
        <div style="display:flex;align-items:baseline;gap:10px;margin-top:2px">
          <strong class="${toneCls === 'good' ? 'positive' : toneCls === 'bad' ? 'negative' : ''}" style="font-size:32px;line-height:1">${headlinePct != null ? headlinePct + '%' : '—'}</strong>
          <span class="s2p-meta">vs −25% dip first: <strong class="negative">${r2.p_25_before_2x ?? '—'}%</strong> · Finished 2Y at 2×/3×: <strong>${o.y2_2x ?? '—'}% / ${o.y2_3x ?? '—'}%</strong> · Tough-1Y crash ≤−25%: <strong>${ro.p_crash25 ?? '—'}%</strong></span>
        </div>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">
      <div>
        <div class="s2p-meta" style="display:flex;justify-content:space-between;margin-bottom:3px"><span>2× hit first (2Y)</span><strong class="positive">${r2.p_2x_before_25 ?? '—'}%</strong></div>
        <div style="height:7px;border-radius:999px;background:var(--ab-bg-interactive);overflow:hidden"><div style="width:${winBar}%;height:100%;background:var(--ab-bull)"></div></div>
      </div>
      <div>
        <div class="s2p-meta" style="display:flex;justify-content:space-between;margin-bottom:3px"><span>−25% dip hit first (2Y)</span><strong class="negative">${r2.p_25_before_2x ?? '—'}%</strong></div>
        <div style="height:7px;border-radius:999px;background:var(--ab-bg-interactive);overflow:hidden"><div style="width:${crashBar}%;height:100%;background:var(--ab-bear)"></div></div>
      </div>
    </div>

    ${swot ? `<div style="padding:10px 12px;border-radius:8px;border:1px solid var(--ab-hairline);background:var(--ab-bg-surface);margin-bottom:8px">
      <div style="font-size:12.5px;font-weight:700;margin-bottom:4px">This chance holds <em>IF</em> ${e(sym)} successfully does this:</div>
      <ul style="margin:0;padding-left:16px;font-size:12.5px;line-height:1.45">
        ${swot.conditions.map((c) => `<li>${e(c)}</li>`).join('')}
      </ul>
      <div class="s2p-meta" style="margin-top:6px"><strong class="negative">What breaks this thesis:</strong> ${e(swot.breaker)}.</div>
    </div>` : ''}

    <div style="display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--ab-ink-secondary)">
      <span><strong>Typical Dip (MAE):</strong> <span class="negative">${r2.mae_med ?? '—'}%</span> (Worst 10%: ${r2.mae_p90 ?? '—'}%)</span>
      <span><strong>Tough 1Y Sortino / PF:</strong> ${ro.sortino != null ? (ro.sortino > 0 ? '+' : '') + ro.sortino : '—'} / ${ro.pf ?? '—'}</span>
      <span><strong>2Y 2× ÷ Crash:</strong> ${r2.odds_ratio ?? '—'}×</span>
    </div>
    ${oddsRes.boosters?.length ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:7px"><span class="s2p-meta" style="align-self:center"><strong>Extra Boosters:</strong></span>${oddsRes.boosters.map((b) => `<span class="pill good">★ ${e(b)}</span>`).join('')}</div>` : ''}
    <p class="s2p-meta" style="margin:6px 0 0">Calibrated on <strong>${o.n.toLocaleString('en-IN')} past NSE matches</strong> (2021–2026, after 0.50% costs — <em>not a guarantee</em>; mild Nifty-500 survivorship applies).</p>
  </div>`;
}

function renderSimpleOddsCheatSheet() {
  const oddsMap = mbBacktest.simpleOdds || {};
  const rows = Object.values(oddsMap).map((o) => {
    const r2 = o.ra2y || {}, ro = o.raOos1y || {};
    const cls = o.riskTone || (/HIGH|ABOVE/.test(o.badge) ? 'good' : /CAUTION|LOW/.test(o.badge) ? 'bad' : 'warn');
    return `<tr>
      <td><span class="pill ${cls}">${e(o.riskGrade || o.badge)}</span> <strong>${e(o.title)}</strong><br><small class="s2p-meta">${e(o.why)}</small></td>
      <td class="num"><strong class="positive">${r2.p_2x_before_25 != null ? r2.p_2x_before_25 + '%' : '—'}</strong><br><small class="negative">vs −25%: ${r2.p_25_before_2x ?? '—'}%</small></td>
      <td class="num"><strong>${o.y2_2x != null ? o.y2_2x + '%' : '—'}</strong><br><small>3×: ${o.y2_3x ?? '—'}%</small></td>
      <td class="num ${ro.p_crash25 <= 12 ? 'positive' : ro.p_crash25 >= 20 ? 'negative' : ''}"><strong>${ro.p_crash25 ?? '—'}%</strong><br><small>loss: ${ro.p_loss ?? '—'}%</small></td>
      <td class="num negative">${r2.mae_med ?? '—'}%<br><small>P90: ${r2.mae_p90 ?? '—'}%</small></td>
      <td class="num"><strong>${r2.odds_ratio ?? '—'}×</strong></td>
      <td class="num"><strong>${ro.sortino != null ? (ro.sortino > 0 ? '+' : '') + ro.sortino : '—'}</strong><br><small>PF ${ro.pf ?? '—'}</small></td>
    </tr>`;
  }).join('');
  const b2 = mbBacktest.riskAdjustedBaseline?.y2 || {}, bo = mbBacktest.riskAdjustedBaseline?.oos1y || {};
  return `<div class="s2p-panel">
    <div class="s2p-panel-head"><h2>Risk-Adjusted Multibagger Cheat Sheet (Reward vs Real Drawdown)</h2><span class="s2p-meta">Daily OHLC paths · 2021–2026</span></div>
    <div class="s2p-scroll-shell">${renderScrollControls('Swipe sideways · Includes crash risk & real dips')}<div class="table-wrap keep-key s2p-table-wrap"><table>
      <thead><tr><th>Stock Type (Risk-Adj Grade)</th><th class="num">2× First (2Y)</th><th class="num">End 2Y 2×</th><th class="num">1Y Crash ≤−25%</th><th class="num">Typical Dip</th><th class="num">2Y Odds/Crash</th><th class="num">1Y Tough Sortino</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div></div>
    <p class="s2p-meta" style="margin-top:8px">Normal average stock: 2× first <strong>${b2.p_2x_before_25 ?? 32.5}%</strong> vs −25% first <strong>${b2.p_25_before_2x ?? 31.2}%</strong> · End 2Y 2× <strong>${b2.p_2x ?? 18.4}%</strong> · Tough 1Y crash ≤−25%: <strong>${bo.p_crash25 ?? 14.9}%</strong> (Sortino ${bo.sortino ?? 0.30}, PF ${bo.pf ?? 1.71}).</p>
  </div>`;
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
    ${renderSimpleOddsCheatSheet()}
    <details class="s2p-panel" style="margin-top:10px">
      <summary style="cursor:pointer;font-weight:700;padding:4px 0">Show full quant proof tables (3,080 combinations &amp; TMD tests) ▾</summary>
      <div style="margin-top:12px">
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
    </div>

    ${renderMultibaggerPermSection()}
      </div>
    </details>`;
}

function renderMultibaggerPermSection() {
  const m = mbBacktest;
  const meta = m.meta || {};
  const bAll = m.baseline?.all1y || {}, bIs = m.baseline?.is1y || {}, bOos = m.baseline?.oos1y || {};
  const winnerRows = (m.topGeneralizingWinners || []).map((r) => `
    <tr>
      <td><strong>${e(r.combo)}</strong></td>
      <td class="num">${r.k}</td>
      <td class="num">${r.is_mean > 0 ? '+' : ''}${r.is_mean}%</td>
      <td class="num">${r.is_mb2}%</td>
      <td class="num">${r.oos_n}</td>
      <td class="num ${r.oos_mean > 0 ? 'positive' : 'negative'}"><strong>${r.oos_mean > 0 ? '+' : ''}${r.oos_mean}%</strong></td>
      <td class="num"><strong>${r.oos_mb2}% (${r.mb2_lift_oos}×)</strong></td>
      <td class="num">${r.oos_pf}</td>
      <td class="num">${r.y2_mb2 != null ? r.y2_mb2 + '%' : '—'}</td>
      <td class="num">${r.y2_mb3 != null ? r.y2_mb3 + '%' : '—'}</td>
    </tr>`).join('');
  const singleRows = (m.singleFactors || []).map((r) => `
    <tr>
      <td><strong>${e(r.combo)}</strong></td>
      <td class="num">${r.is_mean > 0 ? '+' : ''}${r.is_mean}%</td>
      <td class="num">${r.is_mb2}%</td>
      <td class="num ${r.oos_mean > 0 ? 'positive' : 'negative'}">${r.oos_mean > 0 ? '+' : ''}${r.oos_mean}%</td>
      <td class="num">${r.oos_mb2}%</td>
      <td class="num ${r.mb2_lift_oos >= 1.15 ? 'positive' : r.mb2_lift_oos < 0.85 ? 'negative' : ''}"><strong>${r.mb2_lift_oos}×</strong></td>
      <td class="num">${r.oos_pf}</td>
    </tr>`).join('');
  const archRows = (m.archetypes || []).map((a) => `
    <tr>
      <td><strong>${e(a.archetype)}</strong><br><small class="s2p-meta">${e(a.rule)}</small></td>
      <td class="num">${a.all?.n ?? '—'}</td>
      <td class="num">${a.all?.mean != null ? fmtSigned(a.all.mean, 1, '%') : '—'}</td>
      <td class="num">${a.all?.mb2 != null ? a.all.mb2 + '%' : '—'}</td>
      <td class="num ${a.oos?.mean > 0 ? 'positive' : 'negative'}"><strong>${a.oos?.mean != null ? fmtSigned(a.oos.mean, 1, '%') : '—'}</strong></td>
      <td class="num"><strong>${a.oos?.mb2 != null ? a.oos.mb2 + '%' : '—'}</strong></td>
      <td class="num">${a.y2?.mb2 != null ? a.y2.mb2 + '%' : '—'}</td>
    </tr>`).join('');
  const ybyRows = (m.yearByYear || []).flatMap((grp) => grp.years.map((y, idx) => `
    <tr>
      <td>${idx === 0 ? `<strong>${e(grp.label)}</strong><br><small class="s2p-meta">${grp.uniqueStocks} unique stocks</small>` : ''}</td>
      <td class="num">${y.yr}</td>
      <td class="num">${y.n}</td>
      <td class="num">${y.uniq}</td>
      <td class="num ${y.med >= 0 ? 'positive' : 'negative'}"><strong>${fmtSigned(y.med, 1, '%')}</strong></td>
      <td class="num">${fmtSigned(y.mean, 1, '%')}</td>
      <td class="num">${y.win}%</td>
      <td class="num"><strong>${y.mb2}%</strong></td>
      <td class="num negative">${fmtSigned(y.p10, 1, '%')}</td>
    </tr>`)).join('');

  return `
    <div class="s2p-panel" style="margin-top:12px">
      <div class="s2p-panel-head"><h2>3,080-Combo Multibagger Discovery Backtest (Purged Walk-Forward)</h2><span class="s2p-meta">${e(meta.dateRange)} · ${meta.stocks} NSE stocks</span></div>
      <div class="s2p-kpis" style="margin-bottom:10px">
        <div class="s2p-kpi"><small>Combos Tested</small><strong>${meta.totalCombosAttempted?.toLocaleString('en-IN')}</strong></div>
        <div class="s2p-kpi"><small>Beat IS &amp; OOS</small><strong>${meta.combosBeatingBothISAndOOS}</strong></div>
        <div class="s2p-kpi"><small>IS↔OOS 2× Corr</small><strong>${meta.isOosMb2Corr}</strong></div>
        <div class="s2p-kpi"><small>Top-100 IS Fail OOS</small><strong class="negative">${meta.top100IsFailOosPct}%</strong></div>
      </div>
      <div class="s2p-caveat"><strong>Split:</strong> ${e(meta.splitRule)} · <strong>Cost:</strong> ${e(meta.costAssumption)} · Baseline 1Y IS: +${bIs.mean}% (${bIs.mb2}% 2×) | Baseline 1Y Untouched OOS: +${bOos.mean}% (${bOos.mb2}% 2×) | All 1Y: +${bAll.mean}%.<br><strong>Honest Warning:</strong> ${e(meta.caveat)} Note: single extreme winners (e.g., CUPID) inflate <em>mean</em> returns — always read <strong>median</strong> and <strong>2× hit rate</strong> below!</div>

      <div class="s2p-panel-head" style="margin-top:12px"><h3>Top Generalizing Combinations (Beat Baseline in BOTH IS &amp; Untouched OOS)</h3></div>
      <div class="s2p-scroll-shell">${renderScrollControls('Swipe / drag sideways')}<div class="table-wrap keep-key s2p-table-wrap"><table>
        <thead><tr><th>Signal Combination</th><th class="num">k</th><th class="num">IS Mean</th><th class="num">IS 2×</th><th class="num">OOS n</th><th class="num">OOS Mean</th><th class="num">OOS 2× (Lift)</th><th class="num">OOS PF</th><th class="num">2Y 2×</th><th class="num">2Y 3×</th></tr></thead>
        <tbody>${winnerRows}</tbody>
      </table></div></div>

      <div class="s2p-panel-head" style="margin-top:14px"><h3>Year-by-Year Stability Audit (Median Immune to Outliers)</h3></div>
      <div class="s2p-scroll-shell">${renderScrollControls('Swipe / drag sideways')}<div class="table-wrap keep-key s2p-table-wrap"><table>
        <thead><tr><th>Strategy</th><th class="num">Year</th><th class="num">n</th><th class="num">Uniq</th><th class="num">Median</th><th class="num">Mean</th><th class="num">Win%</th><th class="num">2× %</th><th class="num">P10 Tail</th></tr></thead>
        <tbody>${ybyRows}</tbody>
      </table></div></div>

      <div class="s2p-panel-head" style="margin-top:14px"><h3>Single-Factor Reality Check (What Works vs What Gets Debunked)</h3></div>
      <div class="s2p-scroll-shell">${renderScrollControls('Swipe / drag sideways')}<div class="table-wrap keep-key s2p-table-wrap"><table>
        <thead><tr><th>Single Factor</th><th class="num">IS Mean</th><th class="num">IS 2×</th><th class="num">OOS Mean</th><th class="num">OOS 2×</th><th class="num">OOS Lift</th><th class="num">OOS PF</th></tr></thead>
        <tbody>${singleRows}</tbody>
      </table></div></div>

      <div class="s2p-panel-head" style="margin-top:14px"><h3>Archetype Flexibility (Why Different Stocks Need Different Rules)</h3></div>
      <div class="s2p-scroll-shell">${renderScrollControls('Swipe / drag sideways')}<div class="table-wrap keep-key s2p-table-wrap"><table>
        <thead><tr><th>Archetype &amp; Rule</th><th class="num">All n</th><th class="num">All Mean</th><th class="num">All 2×</th><th class="num">OOS Mean</th><th class="num">OOS 2×</th><th class="num">2Y 2×</th></tr></thead>
        <tbody>${archRows}</tbody>
      </table></div></div>
    </div>`;
}

export function compoundersWorkspace(ctx) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  let activeTab = params.get('view') === 'dossier' ? 'dossier' : params.get('view') === 'backtest' ? 'backtest' : params.get('view') === 'limits' ? 'limits' : params.get('view') === 'screener' ? 'screener' : (params.get('symbol') ? 'dossier' : 'screener');
  let currentSym = (params.get('symbol') || D.symbolValue() || 'TRENT').toUpperCase();
  let scanData = null;
  let lens = 'stage2_runway';
  let page = 1;
  let sort = { key: 'cfoToPat', dir: -1 };
  let reqSeq = 0;
  const PAGE_SIZE = 50;

  ctx.root.innerHTML = U.head(
    'Multibagger & Compounders (>1Y)',
    'Simple long-term check: search any stock to see its historical chance to 2× / 3× and whether real cash backs the business.',
    `<div class="actions"><a class="button" href="#breakout-radar?symbol=${encodeURIComponent(currentSym)}" data-cp-bo>Breakout Plan ↗</a><a class="button" href="#technicals?symbol=${encodeURIComponent(currentSym)}" data-cp-chart>Full Chart ↗</a></div>`,
    'Long-Term Investing (>1Y)'
  ) + `
  <section class="s2p-shell">
    <div class="s2p-bar">
      <div class="s2p-tabs" role="tablist" aria-label="Compounders views">
        <button type="button" role="tab" data-cp-tab="dossier" aria-selected="${activeTab === 'dossier'}">Check a Stock (Odds)</button>
        <button type="button" role="tab" data-cp-tab="screener" aria-selected="${activeTab === 'screener'}">Find Stocks</button>
        <button type="button" role="tab" data-cp-tab="backtest" aria-selected="${activeTab === 'backtest'}">Chances &amp; Proof</button>
        <button type="button" role="tab" data-cp-tab="limits" aria-selected="${activeTab === 'limits'}">Limits</button>
      </div>
      <form class="s2p-search" data-cp-search>
        <input type="search" name="symbol" value="${e(currentSym)}" placeholder="Company name or symbol (e.g. Titan, HDFC Bank)…" aria-label="Company name or NSE symbol" maxlength="60" autocomplete="off" required>
        <button type="submit" class="primary">Check Chances</button>
      </form>
    </div>

    <div data-cp-view="screener" ${activeTab === 'screener' ? '' : 'hidden'}>
      <div class="s2p-panel">
        <div class="s2p-panel-head"><h2>Multibagger Candidates (~2,200+ NSE &gt; ₹150 Cr)</h2><span class="s2p-meta" data-cp-meta>Loading…</span></div>
        <div class="cp-lens-chips" style="margin-bottom:8px" data-cp-lenses>
          ${Object.entries(LENS_LABELS).map(([k, lbl]) => `<button type="button" data-lens="${k}" aria-pressed="${lens === k}">${e(lbl)}</button>`).join('')}
        </div>
        <details>
          <summary style="cursor:pointer;font-size:12.5px;font-weight:600;color:var(--ab-ink-secondary)">Refine filters (cap, sector, cash, debt) ▾</summary>
          <div class="s2p-form-grid" style="margin-top:8px">
            <label>Search Name / Symbol / Sector<input type="search" data-cf="q" placeholder="e.g. Titan, Dixon, Infra…"></label>
            <label>Cap Bucket<select data-cf="cap"><option value="all">All Caps</option><option value="small">Small / Micro</option><option value="mid">Mid Cap (101–250)</option><option value="large">Large Cap (1–100)</option></select></label>
            <label>Sector<select data-cf="sector"><option value="all">All Sectors</option></select></label>
            <label>Min CFO / PAT<input type="number" data-cf="minCfo" value="" placeholder="e.g. 0.7" step="0.1"></label>
            <label>Min Capex / Rev %<input type="number" data-cf="minCapex" value="" placeholder="e.g. 4" step="1"></label>
            <label>Hide Red Flags<select data-cf="clean"><option value="all">Show All</option><option value="yes">Zero Quant Flags Only</option></select></label>
            <label>Structure<select data-cf="stage2"><option value="all">Any</option><option value="yes">Stage-2 (&gt; EMA200)</option></select></label>
          </div>
          <div class="actions" style="margin-top:8px;justify-content:space-between;flex-wrap:wrap">
            <div class="actions"><button type="button" data-cp-refresh>Refresh Live Scan</button><button type="button" data-cp-csv disabled>Export CSV</button></div>
            <span class="s2p-meta" data-cp-count></span>
          </div>
        </details>
      </div>
      <div data-cp-table></div>
    </div>

    <div data-cp-view="dossier" ${activeTab === 'dossier' ? '' : 'hidden'}><div data-cp-dossier-out></div></div>
    <div data-cp-view="backtest" ${activeTab === 'backtest' ? '' : 'hidden'}>${renderBacktestTab()}</div>
    <div data-cp-view="limits" ${activeTab === 'limits' ? '' : 'hidden'}>
      <div class="s2p-panel">
        <div class="s2p-panel-head"><h2>3 Strict Evidence Levels (From TMD Equity Group Notes)</h2></div>
        <div class="cp-mini-grid">
          <div class="cp-note-box"><h4><span class="tmd-ev-tag identity">Identity Disclosed</span></h4><ul><li>PIT insider filings naming promoter/director/KMP + trade date vs filing date.</li><li>Short-term Bulk/Block deals are intentionally <strong>excluded</strong> from Compounders (&gt;1Y) because one-day desk churn rarely drives multi-year compounding.</li><li>Route matters: open-market buy ≠ preferential allotment ≠ inter-se transfer.</li></ul></div>
          <div class="cp-note-box"><h4><span class="tmd-ev-tag ownership">Ownership Disclosed</span></h4><ul><li>Quarterly shareholding pattern (FII+DII stepping up from a low base ≤15% → multi-year re-rating sweet spot).</li><li>Always tracked in <strong>percentage points (pp)</strong> — e.g. 29.80% → 29.97% = <strong>+0.17 pp</strong>, NOT +0.17% growth!</li><li>Denominator changes (dilution/buyback) can shift % with zero selling.</li></ul></div>
          <div class="cp-note-box"><h4><span class="tmd-ev-tag inferred">Behaviour Inferred</span></h4><ul><li>Delivery %, delivery Z-score, accumulation streaks, tight-range volume absorption, VCP contraction.</li><li><strong>Never</strong> proves WHO bought. Treat purely as investigation prompts.</li></ul></div>
          <div class="cp-note-box"><h4>What Free Data Still Misses (Verify Manually)</h4><ul><li><strong>Top-1 customer / product / export / subsidy concentration</strong> (&gt;30% single-point-of-failure risk).</li><li><strong>Related-Party Transactions (RPT % of sales)</strong> &amp; auditor resignation / qualified opinion history.</li><li><strong>Order-book / backlog visibility</strong>, capacity utilization % &amp; unit-economics shift.</li><li><strong>TAM size vs Market Cap</strong> &amp; 5–10Y point-in-time fundamental backtest (avoiding survivorship bias).</li></ul></div>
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

  function candidateRankScore(r) {
    let sc = 0;
    if (!r.redFlags?.length) sc += 25; else sc -= r.redFlags.length * 14;
    if (r.isBank) { if (fin(r.roe) && r.roe >= 14) sc += 18; }
    else {
      if (fin(r.cfoToPat)) sc += Math.min(24, Math.max(-10, r.cfoToPat * 20));
      if (fin(r.de)) sc += r.de <= 0.3 ? 10 : r.de <= 0.7 ? 4 : -8;
    }
    if (fin(r.revGrowth)) sc += Math.min(18, Math.max(-8, r.revGrowth * 0.55));
    if (fin(r.epsGrowth)) sc += Math.min(18, Math.max(-8, r.epsGrowth * 0.35));
    if (r.stage2) sc += 14;
    if (r.accumStreak >= 2) sc += 8;
    if (fin(r.deliveryZScore) && r.deliveryZScore >= 1.0) sc += 6;
    if (fin(r.marketCapCr) && r.marketCapCr >= 250 && r.marketCapCr <= 25000) sc += 10;
    if (fin(r.turnoverCr) && r.turnoverCr >= 5 && r.turnoverCr <= 80) sc += 8;
    if (fin(r.from52wHighPct) && r.from52wHighPct >= -20) sc += 6;
    return sc;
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

    // Top 15 calm clickable candidate cards (plain English — zero spreadsheet overload!)
    const topCards = [...filtered].sort((a, b) => candidateRankScore(b) - candidateRankScore(a)).slice(0, 15);
    const cardsHtml = `<div class="s2p-panel" style="margin-bottom:10px">
      <div class="s2p-panel-head"><h3>Top Multibagger Candidates (${topCards.length})</h3><span class="s2p-meta">Click any company for its SWOT table &amp; single 2× chance</span></div>
      <div class="cp-mini-grid" style="grid-template-columns:repeat(auto-fill,minmax(250px,1fr))">
        ${topCards.map((r) => {
          const clean = !r.redFlags?.length;
          const why = [
            fin(r.revGrowth) ? `Sales ${fmtSigned(r.revGrowth, 0, '%')}` : '',
            fin(r.epsGrowth) ? `EPS ${fmtSigned(r.epsGrowth, 0, '%')}` : '',
            r.isBank ? (fin(r.roe) ? `ROE ${r.roe.toFixed(0)}%` : '') : (fin(r.cfoToPat) ? `Cash ${r.cfoToPat.toFixed(2)}×` : ''),
            r.stage2 ? 'Above 200-EMA' : '',
            r.accumStreak >= 2 ? `${r.accumStreak}D accumulation` : '',
          ].filter(Boolean).slice(0, 4).join(' · ');
          const tag = r.stage2 && clean && fin(r.turnoverCr) && r.turnoverCr >= 5 && r.turnoverCr <= 80
            ? '<span class="pill good">Strong Candidate</span>'
            : clean ? '<span class="pill good">Clean Cash</span>' : `<span class="pill bad">${e(r.redFlags[0])}</span>`;
          return `<button type="button" data-open-dos="${e(r.symbol)}" style="text-align:left;padding:12px;border-radius:10px;border:1px solid var(--ab-hairline);background:var(--ab-bg-elevated);cursor:pointer;display:grid;gap:5px">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px"><strong style="font-size:14px;color:var(--ab-ink-primary)">${e((r.name || r.symbol).slice(0, 26))}</strong>${tag}</div>
            <div class="s2p-meta">${e(r.symbol)} · ${e((r.cap || '').toUpperCase())}${fin(r.marketCapCr) ? ` · ₹${fmtNum(r.marketCapCr, 0)} Cr` : ''}${r.sector ? ` · ${e(r.sector)}` : ''}</div>
            <div style="font-size:12px;color:var(--ab-ink-secondary)">${e(why || 'Click to inspect odds & SWOT')}</div>
            <div style="font-size:11.5px;font-weight:700;color:var(--ab-bull)">Open SWOT &amp; Single 2× Chance ↗</div>
          </button>`;
        }).join('')}
      </div>
    </div>`;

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
      <td class="num">${fin(r.floatPct) ? r.floatPct.toFixed(1) + '%' : '—'}</td>
      <td class="num">${fin(r.opm) ? r.opm.toFixed(1) + '%' : '—'}</td>
      <td class="num ${fin(r.perf1y) ? (r.perf1y > 0 ? 'positive' : 'negative') : ''}">${fmtSigned(r.perf1y, 1, '%')}</td>
      <td class="num">${fin(r.vsEma200Pct) ? fmtSigned(r.vsEma200Pct, 1, '%') : '—'}</td>
      <td class="num">${fin(r.volM) ? r.volM.toFixed(1) + '%' : '—'}</td>
      <td><button type="button" data-open-dos="${e(r.symbol)}">SWOT &amp; Odds ↗</button></td>
    </tr>`).join('');

    tblHost.innerHTML = `${cardsHtml}<details class="s2p-panel">
      <summary style="cursor:pointer;font-weight:700">Show full ${filtered.length.toLocaleString('en-IN')}-stock screener table ▾</summary>
      <div class="s2p-scroll-shell" style="margin-top:10px">${renderScrollControls('Swipe / drag sideways · Real Cash, Capex, Float, Delivery & Flags first')}<div class="table-wrap keep-key s2p-table-wrap"><table>
        <thead><tr>
          ${th('Stock', 'symbol')}${th('Cap', 'capRank', true)}<th>Audit Flags</th>
          ${th('CFO/PAT', 'cfoToPat', true)}${th('CFO Cr', 'cfoCr', true)}${th('Capex/Rev', 'capexToRevPct', true)}${th('NetCash Cr', 'netCashCr', true)}
          ${th('Rev YoY', 'revGrowth', true)}${th('EPS YoY', 'epsGrowth', true)}${th('FCF Cr', 'fcfCr', true)}${th('Mcap Cr', 'marketCapCr', true)}
          ${th('Deliv %', 'deliveryPct', true)}${th('Del Z', 'deliveryZScore', true)}<th>Accum*</th>${th('Float %', 'floatPct', true)}${th('OPM %', 'opm', true)}${th('1Y %', 'perf1y', true)}${th('vs EMA200', 'vsEma200Pct', true)}${th('Vol M%', 'volM', true)}<th>Open</th>
        </tr></thead>
        <tbody>${body}</tbody>
      </table></div></div>
      <div class="s2p-pager"><span>Showing ${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, filtered.length)} of ${filtered.length.toLocaleString('en-IN')}</span><div class="actions"><button type="button" data-cp-p="-1" ${page <= 1 ? 'disabled' : ''}>‹ Prev</button><button type="button" data-cp-p="1" ${page >= totalPages ? 'disabled' : ''}>Next ›</button></div></div>
    </details>`;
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
    const query = String(raw || currentSym || '').trim();
    if (!query) return;
    const id = ++reqSeq;
    let sym = query.toUpperCase();
    dossierHost.innerHTML = U.loading(`Finding “${query}”…`);
    try {
      const resolved = await D.resolveSymbol(query);
      if (resolved) sym = String(resolved).toUpperCase();
    } catch {
      // Fallback to raw symbol token if resolver is unavailable
    }
    if (!ctx.valid() || id !== reqSeq) return;
    sym = sym.replace(/[^A-Z0-9&.-]/g, '');
    if (!sym) {
      dossierHost.innerHTML = U.empty(`Could not find a listed stock matching “${query}”. Try typing a company name like Titan or HDFC Bank.`);
      return;
    }
    currentSym = sym; searchForm.elements.symbol.value = sym;
    const boLink = ctx.root.querySelector('[data-cp-bo]');
    if (boLink) boLink.href = `#breakout-radar?symbol=${encodeURIComponent(sym)}`;
    ctx.root.querySelector('[data-cp-chart]').href = `#technicals?symbol=${encodeURIComponent(sym)}`;
    dossierHost.innerHTML = U.loading(`Checking ${sym} odds & cash health…`);

    const [profile, insiders, disclosures, hist5y, nifty5y] = await Promise.all([
      D.api('company-profile?' + new URLSearchParams({ symbol: sym })).catch(() => null),
      D.api('insiders?' + new URLSearchParams({ symbol: sym })).catch(() => null),
      D.api('disclosures?' + new URLSearchParams({ symbol: sym })).catch(() => null),
      D.api('history?' + new URLSearchParams({ symbol: sym, range: '5y' })).catch(() => null),
      D.api('history?' + new URLSearchParams({ symbol: 'NIFTY', range: '2y' })).catch(() => null),
    ]);
    if (!ctx.valid() || id !== reqSeq) return;

    const conv = computeConvexityStats(hist5y?.bars, nifty5y?.bars);
    const arch = classifyArchetype(profile, conv, hist5y);
    const flags = buildForensicFlags(profile, insiders, hist5y, conv, arch);
    const oddsRes = computeMultibaggerOdds(hist5y, conv, flags);
    const swot = buildSwotAndConditions(sym, profile, conv, arch, flags, oddsRes);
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
    const ns = profile?.nicheSignals || {};
    const instSweetSpot = fin(ns.instTotalNow) && fin(ns.instYoyPp)
      ? `<div class="cp-note-box"><h4>Institutional Migration Summary (Bulk/Block Deals Excluded)</h4><ul><li>Latest FII + DII: <strong>${ns.instTotalNow.toFixed(2)}%</strong> (${fmtSigned(ns.instYoyPp, 2, ' pp YoY')}${fin(ns.instTotalYoyAgo) ? ` from ${ns.instTotalYoyAgo.toFixed(2)}%` : ''})</li><li>Re-rating Status: <strong>${ns.instEmerging ? 'Stepping up from low base (≤15% → +1.5 pp+)' : ns.instTotalNow > 40 ? 'Already heavily owned institutionally' : 'Steady / watch'}</strong></li><li>Promoter Stake Δ: <strong>${fmtSigned(ns.promoterYoyDelta, 2, ' pp YoY')}</strong> · Pledge: <strong>${fin(ns.pledgedPct) ? ns.pledgedPct.toFixed(1) + '%' : '0 / N/A'}</strong></li><li>Retail Shareholders Δ: <strong>${fmtSigned(ns.shareholderDeltaPct, 1, '% YoY')}</strong></li></ul></div>`
      : '<div class="cp-note-box"><h4>Institutional Migration Summary</h4><p class="s2p-meta">Insufficient multi-quarter shareholding data to compute YoY institutional migration.</p></div>';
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
          <div class="s2p-verdict-title"><h2>${e(sym)}</h2><span class="s2p-verdict-px">${fmtPx(curPx || null)}</span><span class="pill good">${e(arch.name)}</span>${profile?.cap ? `<span class="pill">${e(profile.cap.type.toUpperCase())} #${profile.cap.rank}</span>` : ''}${profile?.scope ? `<span class="pill">${e(profile.scope)}</span>` : ''}${profile?.bank ? '<span class="pill warn">BANK METRICS</span>' : ''}</div>
          <p>${e(profile?.name || '')}${profile?.priceContext?.sector ? ` · ${e(profile.priceContext.sector)}` : ''}${profile?.priceContext?.industry ? ` · ${e(profile.priceContext.industry)}` : ''} — <em>${e(arch.note)}</em></p>
        </div>
        <div class="actions"><a class="button" href="#breakout-radar?symbol=${encodeURIComponent(sym)}">Breakout Plan ↗</a><a class="button" href="#derivatives?symbol=${encodeURIComponent(sym)}">Derivatives ↗</a><a class="button primary" href="#technicals?symbol=${encodeURIComponent(sym)}">Full Chart ↗</a></div>
      </div>

      ${renderOddsHeroCard(sym, oddsRes, swot)}

      ${renderSwotTable(sym, swot)}

      <div class="s2p-panel">
        ${renderScoreMeter(scoreChecks(flags.map((f) => ({ label: f.label, status: f.status })), { requireAll: true }), `${sym} · Business Health Check`, 'Checks cash flow, debt, margins, dilution & trend. Banks & asset-light businesses are judged flexibly.')}
        <details style="margin-top:10px">
          <summary style="cursor:pointer;font-weight:650;font-size:13px">See all ${flags.length} health checks (${flags.filter((f) => f.status === 'clear').length} strong · ${flags.filter((f) => f.status === 'watch').length} watch · ${flags.filter((f) => f.status === 'high').length} red) ▾</summary>
          <div class="dx-grid-5" style="margin-top:10px">${flags.map((f) => `<div class="dx-risk-card ${f.status}"><header><span>${e(f.label)}</span><span class="pill ${f.status === 'high' ? 'bad' : f.status === 'watch' ? 'warn' : f.status === 'clear' ? 'good' : ''}">${f.status === 'high' ? 'FLAG' : f.status === 'watch' ? 'WATCH' : f.status === 'clear' ? 'OK' : 'INFO'}</span></header><strong>${f.val}</strong><small>${e(f.note)}</small></div>`).join('')}</div>
          ${rangesHtml ? `<div class="s2p-kpis" style="margin-top:10px">${rangesHtml}</div>` : ''}
        </details>
      </div>

      ${histRows ? `<details class="s2p-panel">
        <summary style="cursor:pointer;font-weight:700">Yearly Results &amp; Cash Flow (₹ Cr · ▲ up / ▼ down) ▾</summary>
        <div class="s2p-scroll-shell" style="margin-top:10px">${renderScrollControls('Swipe / drag sideways · Newest year first')}<div class="table-wrap keep-key s2p-table-wrap"><table>
          <thead><tr><th>Year</th><th class="num">Sales</th><th class="num">OPM%</th><th class="num">Profit</th><th class="num">EPS</th><th class="num">ROCE%</th><th class="num">CFO</th><th class="num">FCF</th><th class="num">CWIP</th><th class="num">Fixed</th><th class="num">Debt</th><th class="num">D/E</th><th class="num">Eq Cap</th><th class="num">Debt D</th><th class="num">Inv D</th><th class="num">CCC</th></tr></thead>
          <tbody>${histRows}</tbody>
        </table></div></div>
      </details>` : ''}

      ${qRows ? `<details class="s2p-panel">
        <summary style="cursor:pointer;font-weight:700">Quarterly Growth &amp; Margins (₹ Cr · ▲ up / ▼ down) ▾</summary>
        <div class="s2p-scroll-shell" style="margin-top:10px">${renderScrollControls('Swipe / drag sideways · Newest quarter first')}<div class="table-wrap keep-key s2p-table-wrap"><table>
          <thead><tr><th>Quarter</th><th class="num">Sales</th><th class="num">YoY%</th><th class="num">Op Profit</th><th class="num">OPM%</th><th class="num">Net Profit</th><th class="num">EPS</th></tr></thead>
          <tbody>${qRows}</tbody>
        </table></div></div>
      </details>` : ''}

      <details class="s2p-panel">
        <summary style="cursor:pointer;font-weight:700">Promoters &amp; Big Investors (FII / DII · no bulk/block noise) ▾</summary>
        <div style="margin-top:10px">
          ${shpRows ? `<div class="s2p-scroll-shell" style="margin-bottom:12px">${renderScrollControls('Quarterly Shareholding (pp arrows)')}<div class="table-wrap keep-key s2p-table-wrap"><table><thead><tr><th>Quarter</th><th class="num">Promoters</th><th class="num">FIIs</th><th class="num">DIIs</th><th class="num">Govt</th><th class="num">Public</th><th class="num">Shareholders</th></tr></thead><tbody>${shpRows}</tbody></table></div></div>` : ''}
          <div class="cp-mini-grid">
            <div class="cp-note-box"><h4>Promoter / KMP Insider Trades</h4>${insiderRows ? `<div class="table-wrap"><table><thead><tr><th>Trade</th><th>Filed</th><th>Person</th><th>Cat</th><th class="num">Buy</th><th class="num">Sell</th><th class="num">Pledge</th></tr></thead><tbody>${insiderRows}</tbody></table></div>` : '<p class="s2p-meta">No recent PIT filings returned.</p>'}</div>
            ${instSweetSpot}
          </div>
        </div>
      </details>

      <details class="s2p-panel">
        <summary style="cursor:pointer;font-weight:700">Concall Promises Tracker (Did Management Keep Their Word?) ▾</summary>
        <div style="margin-top:10px">
          <div class="s2p-form-grid" style="margin-bottom:8px">
            <label>Quarter<input type="text" data-cl-q placeholder="e.g. Q2 FY27"></label>
            <label>Claim / Guidance<input type="text" data-cl-txt placeholder="e.g. Margin to reach 18%"></label>
            <label>Metric<input type="text" data-cl-met placeholder="e.g. OPM / Utilization"></label>
            <label>Outcome<select data-cl-st><option>Pending</option><option>Met</option><option>Missed</option><option>Delayed</option></select></label>
          </div>
          <button type="button" class="primary" data-cl-add style="margin-bottom:8px">+ Log Promise</button>
          <div data-cl-list></div>
        </div>
      </details>

      <details class="s2p-panel">
        <summary style="cursor:pointer;font-weight:700">5-Year Chart, Annual Reports &amp; Filings ▾</summary>
        <div style="margin-top:10px">
          ${priceSparkSvg(hist5y?.bars)}
          <div class="cp-mini-grid" style="margin-top:10px">
            <div class="cp-note-box"><h4>Annual Reports &amp; Concalls</h4><div class="cp-doc-list">${docItems || '<span class="s2p-meta">No documents parsed.</span>'}</div></div>
            <div class="cp-note-box"><h4>Recent Exchange Filings</h4><div class="cp-doc-list">${filingItems || '<span class="s2p-meta">No recent filings returned.</span>'}</div></div>
          </div>
        </div>
      </details>

      <details class="s2p-panel">
        <summary style="cursor:pointer;font-weight:700">My Checklist, Notes &amp; 4-Step Buying Plan ▾</summary>
        <div style="margin-top:10px">
          <div class="cp-checklist-grid">${MOAT_CHECKS.map(([k, lbl]) => `<label class="cp-chk-item"><input type="checkbox" data-moat-chk="${k}" ${myNote.checks?.[k] ? 'checked' : ''}><span>${e(lbl)}</span></label>`).join('')}</div>
          <textarea class="cp-notes-area" data-moat-text placeholder="Write simple reason to own &amp; reason to sell for ${e(sym)}…">${e(myNote.text || '')}</textarea>
          <span class="s2p-meta" data-note-status>Auto-saved</span>
          <div class="s2p-form-grid" style="margin-top:10px">
            <label>Total Allocation (₹)<input type="number" data-sz-cap value="100000" step="10000"></label>
            <label>Planned Entry Price (₹)<input type="number" data-sz-px value="${curPx ? curPx.toFixed(2) : ''}" step="0.5"></label>
          </div>
          <div class="s2p-meta" data-sz-out style="margin-top:6px"></div>
        </div>
      </details>`;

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
      out.innerHTML = `Each 25% tranche = <strong>₹${t.toLocaleString('en-IN')} (~${sh} shares)</strong>: 1) Initial base · 2) Strength add · 3) Breakout · 4) Reserve cash.<br><span style="color:var(--ab-warn)"><strong>Important R&amp;D tip:</strong> Avoid tight −20% or EMA 200 stops on 1Y+ compounders — in our backtest they cut profit factor from <strong>2.59 → 1.43</strong> and killed 65% of 2× winners. Exit when the <em>business thesis</em> breaks instead.</span>`;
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
  searchForm.onsubmit = (ev) => { ev.preventDefault(); const raw = searchForm.elements.symbol.value.trim(); if (!raw) return; const wasDossier = activeTab === 'dossier'; currentSym = raw; showTab('dossier'); if (wasDossier) void loadDossier(raw); };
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
