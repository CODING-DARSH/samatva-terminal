import * as U from '/ui.js';
import * as D from '/data.js';
import { oracleOffload } from '/compute-client.js';
import { openKiteOrderTicket } from '/zerodha-trade.js';

const STORAGE_KEY = 'equora:oracle:v1';
const fin = (x) => typeof x === 'number' && Number.isFinite(x);
const fmtNum = (x, d = 2) => (fin(x) ? x.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
const fmtPct = (x, d = 2) => (fin(x) ? `${x > 0 ? '+' : ''}${x.toFixed(d)}%` : '—');
const fmtProb = (x) => (fin(x) ? `${(x * 100).toFixed(1)}%` : '—');
const fmtInr = (x) => (fin(x) ? `₹${Math.round(x).toLocaleString('en-IN')}` : '—');

function loadState(symbol) {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
  } catch {}
  return {
    symbol: symbol || saved.symbol || 'RELIANCE',
    mode: saved.mode === 'evaluate' ? 'evaluate' : 'optimize',
    horizon: Number.isInteger(saved.horizon) ? saved.horizon : 10,
    capital: fin(saved.capital) && saved.capital > 0 ? saved.capital : 500000,
    maxMonetaryLoss: fin(saved.maxMonetaryLoss) && saved.maxMonetaryLoss > 0 ? saved.maxMonetaryLoss : 10000,
    maxPctLoss: fin(saved.maxPctLoss) && saved.maxPctLoss > 0 ? saved.maxPctLoss : 2.0,
    entry: saved.entry ?? '',
    stop: saved.stop ?? '',
    target: saved.target ?? '',
    dgp: saved.dgp || 'gjr_t',
    brokerageMode: saved.brokerageMode || 'zero',
    slippageBps: fin(saved.slippageBps) ? saved.slippageBps : 5,
    maxAcceptableDrawdownPct: saved.maxAcceptableDrawdownPct ?? '',
    minExpectedReturnPct: saved.minExpectedReturnPct ?? '0',
    includeWalkForward: Boolean(saved.includeWalkForward),
  };
}

function saveState(st) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(st));
  } catch {}
}

function svgPriceBarriers(bars, sizing, condSummary) {
  if (!Array.isArray(bars) || bars.length < 5 || !sizing?.levels) return '<p class="pad muted">Insufficient candle data.</p>';
  const lv = sizing.levels;
  const W = 560, H = 225, pad = { l: 52, r: 14, t: 14, b: 26 };
  const mae75 = condSummary?.maeWinnersQuantiles?.p25;
  const maePx = fin(mae75) ? lv.entry * (1 + mae75 / 100) : null;

  const ys = bars.flatMap((b) => [b.l, b.h]).concat([lv.stop, lv.target, lv.entry]);
  if (fin(maePx)) ys.push(maePx);
  const minY = Math.min(...ys) * 0.992;
  const maxY = Math.max(...ys) * 1.008;
  const xOf = (i) => pad.l + (i / Math.max(1, bars.length - 1)) * (W - pad.l - pad.r);
  const yOf = (y) => pad.t + ((maxY - y) / Math.max(1e-6, maxY - minY)) * (H - pad.t - pad.b);
  const bw = Math.max(2, Math.min(6, (W - pad.l - pad.r) / bars.length * 0.65));

  const lines = [
    { y: lv.target, label: `Target ${fmtNum(lv.target)} (+${fmtNum(lv.targetDistancePct, 1)}%)`, color: 'var(--ab-bull, #22C55E)', dash: '4 3' },
    { y: lv.entry, label: `Entry ${fmtNum(lv.entry)}`, color: 'var(--ab-accent, #D9B76F)', dash: '' },
    { y: lv.stop, label: `Stop ${fmtNum(lv.stop)} (-${fmtNum(lv.stopDistancePct, 1)}%)`, color: 'var(--ab-neg, #E8687D)', dash: '4 3' },
  ];

  const yTicks = 4;
  let grid = '';
  for (let i = 0; i <= yTicks; i++) {
    const val = minY + (i / yTicks) * (maxY - minY);
    const yy = yOf(val);
    grid += `<line x1="${pad.l}" y1="${yy.toFixed(1)}" x2="${W - pad.r}" y2="${yy.toFixed(1)}" stroke="currentColor" stroke-opacity="0.09"/>`;
    grid += `<text x="${pad.l - 6}" y="${(yy + 3).toFixed(1)}" text-anchor="end" font-size="10" fill="currentColor" fill-opacity="0.65">${fmtNum(val, 0)}</text>`;
  }

  const maeBand = fin(maePx) && maePx < lv.entry
    ? `<rect x="${pad.l}" y="${yOf(lv.entry).toFixed(1)}" width="${W - pad.l - pad.r}" height="${Math.max(1, yOf(maePx) - yOf(lv.entry)).toFixed(1)}" fill="var(--ab-accent, #D9B76F)" fill-opacity="0.08"/><text x="${pad.l + 4}" y="${(yOf(maePx) - 3).toFixed(1)}" font-size="9" fill="var(--ab-accent, #D9B76F)">Winner MAE P75 zone (${fmtNum(maePx, 1)})</text>`
    : '';

  const candles = bars.map((b, i) => {
    const x = xOf(i);
    const up = b.c >= b.o;
    const col = up ? 'var(--ab-bull, #22C55E)' : 'var(--ab-neg, #E8687D)';
    const top = yOf(Math.max(b.o, b.c));
    const bot = yOf(Math.min(b.o, b.c));
    return `<line x1="${x.toFixed(1)}" y1="${yOf(b.h).toFixed(1)}" x2="${x.toFixed(1)}" y2="${yOf(b.l).toFixed(1)}" stroke="${col}" stroke-width="1"/><rect x="${(x - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1.2, bot - top).toFixed(1)}" fill="${col}" fill-opacity="0.85"/>`;
  }).join('');

  const hLines = lines.map((ln) => {
    const yy = yOf(ln.y).toFixed(1);
    return `<line x1="${pad.l}" y1="${yy}" x2="${W - pad.r}" y2="${yy}" stroke="${ln.color}" stroke-width="1.3" ${ln.dash ? `stroke-dasharray="${ln.dash}"` : ''}/><text x="${W - pad.r - 3}" y="${Math.max(12, Number(yy) - 3)}" text-anchor="end" font-size="10" font-weight="600" fill="${ln.color}">${U.esc(ln.label)}</text>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" class="oracle-svg" role="img" aria-label="Price action with Stop, Entry, Target barriers">${grid}${maeBand}${candles}${hLines}<text x="${pad.l}" y="${H - 6}" font-size="10" fill="currentColor" fill-opacity="0.6">${U.esc(bars[0].date)}</text><text x="${W - pad.r}" y="${H - 6}" text-anchor="end" font-size="10" fill="currentColor" fill-opacity="0.6">${U.esc(bars.at(-1).date)}</text></svg>`;
}

function svgFanChart(fanChart, sizing) {
  if (!Array.isArray(fanChart) || !fanChart.length || !sizing?.levels) return '<p class="pad muted">Monte Carlo fan unavailable.</p>';
  const lv = sizing.levels;
  const W = 560, H = 225, pad = { l: 52, r: 16, t: 16, b: 26 };
  const pts = [{ day: 0, p5: lv.entry, p25: lv.entry, p50: lv.entry, p75: lv.entry, p95: lv.entry }, ...fanChart];
  const allY = pts.flatMap((p) => [p.p5, p.p95]).concat([lv.stop, lv.target]);
  const minY = Math.min(...allY) * 0.994;
  const maxY = Math.max(...allY) * 1.006;
  const xOf = (d) => pad.l + (d / Math.max(1, pts.length - 1)) * (W - pad.l - pad.r);
  const yOf = (y) => pad.t + ((maxY - y) / Math.max(1e-6, maxY - minY)) * (H - pad.t - pad.b);

  const area = (loKey, hiKey) => {
    const fwd = pts.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p[hiKey]).toFixed(1)}`).join(' ');
    const rev = pts.slice().reverse().map((p, i) => `${xOf(pts.length - 1 - i).toFixed(1)},${yOf(p[loKey]).toFixed(1)}`).join(' ');
    return `<polygon points="${fwd} ${rev}"/>`;
  };
  const medLine = pts.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.p50).toFixed(1)}`).join(' ');

  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const val = minY + (i / 4) * (maxY - minY);
    const yy = yOf(val);
    grid += `<line x1="${pad.l}" y1="${yy.toFixed(1)}" x2="${W - pad.r}" y2="${yy.toFixed(1)}" stroke="currentColor" stroke-opacity="0.09"/><text x="${pad.l - 6}" y="${(yy + 3).toFixed(1)}" text-anchor="end" font-size="10" fill="currentColor" fill-opacity="0.65">${fmtNum(val, 0)}</text>`;
  }

  return `<svg viewBox="0 0 ${W} ${H}" class="oracle-svg" role="img" aria-label="Monte Carlo P5 to P95 Fan Chart">
    ${grid}
    <g fill="var(--ab-accent, #D9B76F)" fill-opacity="0.14">${area('p5', 'p95')}</g>
    <g fill="var(--ab-accent, #D9B76F)" fill-opacity="0.22">${area('p25', 'p75')}</g>
    <polyline fill="none" stroke="var(--ab-accent, #D9B76F)" stroke-width="2" points="${medLine}"/>
    <line x1="${pad.l}" y1="${yOf(lv.target).toFixed(1)}" x2="${W - pad.r}" y2="${yOf(lv.target).toFixed(1)}" stroke="var(--ab-bull, #22C55E)" stroke-dasharray="4 3" stroke-width="1.3"/>
    <line x1="${pad.l}" y1="${yOf(lv.stop).toFixed(1)}" x2="${W - pad.r}" y2="${yOf(lv.stop).toFixed(1)}" stroke="var(--ab-neg, #E8687D)" stroke-dasharray="4 3" stroke-width="1.3"/>
    <text x="${pad.l}" y="${H - 6}" font-size="10" fill="currentColor" fill-opacity="0.6">Day 0</text>
    <text x="${W - pad.r}" y="${H - 6}" text-anchor="end" font-size="10" fill="currentColor" fill-opacity="0.6">Session ${pts.length - 1} · P5–P95 & P25–P75 bands</text>
  </svg>`;
}

function svgFirstPassageBars(fp) {
  const curve = fp?.historical?.dailyCurve || [];
  const cons = fp?.historical?.conservative;
  if (!cons) return '<p class="pad muted">No historical barrier summary.</p>';
  const W = 560, H = 205, pad = { l: 42, r: 16, t: 18, b: 26 };
  const xOf = (d) => pad.l + (d / Math.max(1, curve.length)) * (W - pad.l - pad.r);
  const yOf = (p) => pad.t + (1 - p) * (H - pad.t - pad.b);

  const ptsT = [`${xOf(0).toFixed(1)},${yOf(0).toFixed(1)}`, ...curve.map((c) => `${xOf(c.day).toFixed(1)},${yOf(c.cumPTarget).toFixed(1)}`)].join(' ');
  const ptsS = [`${xOf(0).toFixed(1)},${yOf(0).toFixed(1)}`, ...curve.map((c) => `${xOf(c.day).toFixed(1)},${yOf(c.cumPStop).toFixed(1)}`)].join(' ');
  const ptsSurv = [`${xOf(0).toFixed(1)},${yOf(1).toFixed(1)}`, ...curve.map((c) => `${xOf(c.day).toFixed(1)},${yOf(c.survival).toFixed(1)}`)].join(' ');

  return `<svg viewBox="0 0 ${W} ${H}" class="oracle-svg" role="img" aria-label="First-passage cumulative incidence and survival curves">
    ${[0, 0.25, 0.5, 0.75, 1].map((p) => `<line x1="${pad.l}" y1="${yOf(p).toFixed(1)}" x2="${W - pad.r}" y2="${yOf(p).toFixed(1)}" stroke="currentColor" stroke-opacity="0.09"/><text x="${pad.l - 6}" y="${(yOf(p) + 3).toFixed(1)}" text-anchor="end" font-size="10" fill="currentColor" fill-opacity="0.65">${Math.round(p * 100)}%</text>`).join('')}
    <polyline fill="none" stroke="var(--ab-bull, #22C55E)" stroke-width="2" points="${ptsT}"/>
    <polyline fill="none" stroke="var(--ab-neg, #E8687D)" stroke-width="2" points="${ptsS}"/>
    <polyline fill="none" stroke="var(--ab-accent, #D9B76F)" stroke-dasharray="3 3" stroke-width="1.4" points="${ptsSurv}"/>
    <text x="${pad.l + 6}" y="14" font-size="10" fill="var(--ab-bull, #22C55E)">● Target First ${fmtProb(cons.pTargetFirst)}</text>
    <text x="${pad.l + 150}" y="14" font-size="10" fill="var(--ab-neg, #E8687D)">● Stop First ${fmtProb(cons.pStopFirst)}</text>
    <text x="${pad.l + 285}" y="14" font-size="10" fill="var(--ab-accent, #D9B76F)">-- Active / Time ${fmtProb(cons.pTimeExit)}</text>
  </svg>`;
}

function svgHistogram(bins, var95Pct) {
  if (!Array.isArray(bins) || !bins.length) return '<p class="pad muted">Distribution unavailable.</p>';
  const W = 560, H = 205, pad = { l: 42, r: 16, t: 16, b: 28 };
  const maxD = Math.max(...bins.map((b) => b.density), 1e-4);
  const bw = (W - pad.l - pad.r) / bins.length;
  const yOf = (d) => pad.t + (1 - d / maxD) * (H - pad.t - pad.b);
  const barsSvg = bins.map((b, i) => {
    const x = pad.l + i * bw;
    const h = H - pad.b - yOf(b.density);
    const inTail = fin(var95Pct) && b.midPct <= var95Pct;
    const col = inTail ? 'var(--ab-neg, #E8687D)' : b.midPct >= 0 ? 'var(--ab-bull, #22C55E)' : 'var(--ab-ink-muted, #8492A8)';
    return `<rect x="${(x + 0.5).toFixed(1)}" y="${yOf(b.density).toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${h.toFixed(1)}" fill="${col}" fill-opacity="${inTail ? '0.85' : '0.62'}"/>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" class="oracle-svg" role="img" aria-label="Simulated net P&L histogram">
    ${barsSvg}
    <text x="${pad.l}" y="${H - 8}" font-size="10" fill="currentColor" fill-opacity="0.65">${fmtPct(bins[0].fromPct, 1)}</text>
    <text x="${(pad.l + W - pad.r) / 2}" y="${H - 8}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity="0.65">Net Return Distribution (Red = Left Tail ≤ VaR95 ${fmtPct(var95Pct, 2)})</text>
    <text x="${W - pad.r}" y="${H - 8}" text-anchor="end" font-size="10" fill="currentColor" fill-opacity="0.65">${fmtPct(bins.at(-1).toPct, 1)}</text>
  </svg>`;
}

function svgMaeMfeScatter(samples, sizing) {
  if (!Array.isArray(samples) || !samples.length || !sizing?.levels) return '<p class="pad muted">No historical sample points.</p>';
  const lv = sizing.levels;
  const W = 560, H = 220, pad = { l: 46, r: 16, t: 16, b: 28 };
  const xs = samples.map((s) => Math.abs(s.maePct)).concat([lv.stopDistancePct]);
  const ys = samples.map((s) => s.mfePct).concat([lv.targetDistancePct]);
  const maxX = Math.max(4, ...xs) * 1.08;
  const maxY = Math.max(4, ...ys) * 1.08;
  const xOf = (v) => pad.l + (v / maxX) * (W - pad.l - pad.r);
  const yOf = (v) => pad.t + (1 - v / maxY) * (H - pad.t - pad.b);

  const dots = samples.map((s) => {
    const col = s.retPct > 0 ? 'var(--ab-bull, #22C55E)' : 'var(--ab-neg, #E8687D)';
    return `<circle cx="${xOf(Math.abs(s.maePct)).toFixed(1)}" cy="${yOf(s.mfePct).toFixed(1)}" r="3.1" fill="${col}" fill-opacity="0.72"><title>${U.esc(s.date)}: MAE ${fmtPct(s.maePct, 2)}, MFE ${fmtPct(s.mfePct, 2)}, Terminal ${fmtPct(s.retPct, 2)}</title></circle>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" class="oracle-svg" role="img" aria-label="Historical MAE vs MFE excursion scatter plot">
    <line x1="${xOf(lv.stopDistancePct).toFixed(1)}" y1="${pad.t}" x2="${xOf(lv.stopDistancePct).toFixed(1)}" y2="${H - pad.b}" stroke="var(--ab-neg, #E8687D)" stroke-dasharray="4 3" stroke-width="1.3"/>
    <line x1="${pad.l}" y1="${yOf(lv.targetDistancePct).toFixed(1)}" x2="${W - pad.r}" y2="${yOf(lv.targetDistancePct).toFixed(1)}" stroke="var(--ab-bull, #22C55E)" stroke-dasharray="4 3" stroke-width="1.3"/>
    ${dots}
    <text x="${pad.l}" y="${H - 8}" font-size="10" fill="currentColor" fill-opacity="0.65">0%</text>
    <text x="${(pad.l + W - pad.r) / 2}" y="${H - 8}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity="0.65">Adverse Excursion |MAE|% (Stop=${fmtNum(lv.stopDistancePct, 1)}%)</text>
    <text x="${W - pad.r}" y="${H - 8}" text-anchor="end" font-size="10" fill="currentColor" fill-opacity="0.65">${fmtNum(maxX, 1)}%</text>
  </svg>`;
}

function svgQQPlot(qq) {
  if (!Array.isArray(qq) || qq.length < 10) return '<p class="pad muted">QQ data unavailable.</p>';
  const W = 560, H = 200, pad = { l: 42, r: 16, t: 16, b: 26 };
  const lim = Math.max(3, ...qq.flatMap((p) => [Math.abs(p.theoreticalZ), Math.abs(p.empiricalZ)]));
  const xOf = (z) => pad.l + ((z + lim) / (2 * lim)) * (W - pad.l - pad.r);
  const yOf = (z) => pad.t + (1 - (z + lim) / (2 * lim)) * (H - pad.t - pad.b);

  const dots = qq.map((p) => `<circle cx="${xOf(p.theoreticalZ).toFixed(1)}" cy="${yOf(p.empiricalZ).toFixed(1)}" r="2.6" fill="var(--ab-accent, #D9B76F)" fill-opacity="0.8"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="oracle-svg" role="img" aria-label="QQ plot testing return normality">
    <line x1="${xOf(-lim).toFixed(1)}" y1="${yOf(-lim).toFixed(1)}" x2="${xOf(lim).toFixed(1)}" y2="${yOf(lim).toFixed(1)}" stroke="var(--ab-neg, #f05a65)" stroke-dasharray="4 3" stroke-width="1.3"/>
    ${dots}
    <text x="${(pad.l + W - pad.r) / 2}" y="${H - 6}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity="0.65">Theoretical Normal Z vs Empirical Standardized Z (S-curve = Fat Tails)</text>
  </svg>`;
}

function svgCalibrationCurve(probCal) {
  const bins = probCal?.combinedOosMetrics?.empirical_bayes_shrunk?.bins || [];
  if (!bins.length) return '<p class="pad muted">Enable "Include OOS Walk-Forward Calibration" to compute stock-specific purged reliability bins.</p>';
  const W = 560, H = 205, pad = { l: 42, r: 16, t: 16, b: 26 };
  const xOf = (p) => pad.l + p * (W - pad.l - pad.r);
  const yOf = (p) => pad.t + (1 - p) * (H - pad.t - pad.b);
  const pts = bins.map((b) => `${xOf(b.meanPredictedProb).toFixed(1)},${yOf(b.empiricalHitRate).toFixed(1)}`).join(' ');
  const dots = bins.map((b) => `<circle cx="${xOf(b.meanPredictedProb).toFixed(1)}" cy="${yOf(b.empiricalHitRate).toFixed(1)}" r="4" fill="var(--ab-pos, #18b87a)"><title>${U.esc(b.bin)}: n=${b.count}, Pred ${fmtProb(b.meanPredictedProb)}, Obs ${fmtProb(b.empiricalHitRate)}</title></circle>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="oracle-svg" role="img" aria-label="Out-of-sample reliability diagram">
    <line x1="${xOf(0).toFixed(1)}" y1="${yOf(0).toFixed(1)}" x2="${xOf(1).toFixed(1)}" y2="${yOf(1).toFixed(1)}" stroke="currentColor" stroke-opacity="0.45" stroke-dasharray="4 3"/>
    <polyline fill="none" stroke="var(--ab-pos, #18b87a)" stroke-width="1.8" points="${pts}"/>
    ${dots}
    <text x="${(pad.l + W - pad.r) / 2}" y="${H - 6}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity="0.65">Predicted Prob vs Observed OOS Hit Rate (Empirical Bayes Shrunk)</text>
  </svg>`;
}

function renderHeatmap(heatmap) {
  if (!heatmap?.cells?.length) return '<p class="pad muted">Heatmap requires optimization grid.</p>';
  const stops = heatmap.stopPcts;
  const targets = heatmap.targetPcts;
  const map = new Map(heatmap.cells.map((c) => [`${c.stopPct}:${c.targetPct}`, c]));
  const rows = stops.map((s) => `<tr><th class="num">${s.toFixed(1)}% (${fmtNum(map.get(`${s}:${targets[0]}`)?.stop, 1) || '—'})</th>${
    targets.map((t) => {
      const c = map.get(`${s}:${t}`);
      if (!c) return '<td class="num muted">—</td>';
      const tone = c.netEvPct > 0.4 ? 'pos' : c.netEvPct < 0 ? 'neg' : '';
      return `<td class="num oracle-heat-cell ${tone}" data-use-stop="${c.stop}" data-use-target="${c.target}" title="Click to inspect in Evaluate Mode: Stop ₹${c.stop} Target ₹${c.target}"><div>${fmtPct(c.netEvPct, 2)}</div><small>P ${fmtProb(c.pTargetFirst)}</small></td>`;
    }).join('')
  }</tr>`).join('');

  return `<div class="table-wrap"><table class="oracle-heat-table"><thead><tr><th>Stop \\ Target</th>${targets.map((t) => `<th class="num">+${t.toFixed(1)}%</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

export async function tradeIntelligence(ctx) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const state = loadState(params.get('symbol') || D.symbolValue('RELIANCE'));
  saveState(state);

  ctx.root.innerHTML = U.head('Trade Intelligence · Project ORACLE', 'Constrained probabilistic sizing, GJR-t Monte Carlo & purged NSE barrier research') + `
    <section class="oracle-shell">
      <form id="oracle-form" class="oracle-controls card">
        <div class="oracle-row-main">
          <label>Symbol<input name="symbol" value="${U.esc(state.symbol)}" maxlength="30" required></label>
          <label>Mode
            <select name="mode">
              <option value="optimize"${state.mode === 'optimize' ? ' selected' : ''}>Optimization Mode (Discover Levels)</option>
              <option value="evaluate"${state.mode === 'evaluate' ? ' selected' : ''}>Evaluation Mode (Exact Setup)</option>
            </select>
          </label>
          <label>Horizon (Sessions)
            <div class="oracle-horizon-wrap">
              <input name="horizon" type="number" min="1" max="120" value="${state.horizon}" required>
              <div class="oracle-h-pills">${[5, 10, 15, 20, 25].map((h) => `<button type="button" class="chip${state.horizon === h ? ' on' : ''}" data-h="${h}">${h}D</button>`).join('')}</div>
            </div>
          </label>
          <label>Capital (₹)<input name="capital" type="number" min="1000" step="any" value="${state.capital}" required></label>
          <label>Max Risk (₹)<input name="maxMonetaryLoss" type="number" min="100" step="any" value="${state.maxMonetaryLoss}"></label>
          <label>Max Risk (%)<input name="maxPctLoss" type="number" min="0.1" max="50" step="0.1" value="${state.maxPctLoss}"></label>
          <label>DGP Model
            <select name="dgp">
              <option value="gjr_t"${state.dgp === 'gjr_t' ? ' selected' : ''}>GJR-GARCH(1,1) + Student-t</option>
              <option value="stationary_bootstrap"${state.dgp === 'stationary_bootstrap' ? ' selected' : ''}>Stationary Block Bootstrap</option>
              <option value="regime_conditioned"${state.dgp === 'regime_conditioned' ? ' selected' : ''}>Regime-Conditioned Bootstrap</option>
              <option value="jump_diffusion"${state.dgp === 'jump_diffusion' ? ' selected' : ''}>Calibrated Jump-Diffusion</option>
              <option value="gbm"${state.dgp === 'gbm' ? ' selected' : ''}>GBM Benchmark (Normality Baseline)</option>
            </select>
          </label>
        </div>

        <details class="oracle-advanced"${state.mode === 'evaluate' ? ' open' : ''}>
          <summary>Exact Entry / Stop / Target Levels, Friction & Walk-Forward Calibration Options</summary>
          <div class="oracle-row-adv">
            <label>Entry ₹ (Evaluate)<input name="entry" type="number" step="0.05" placeholder="Latest close" value="${U.esc(String(state.entry))}"></label>
            <label>Stop-Loss ₹ (Evaluate)<input name="stop" type="number" step="0.05" placeholder="Required in Evaluate" value="${U.esc(String(state.stop))}"></label>
            <label>Target ₹ (Evaluate)<input name="target" type="number" step="0.05" placeholder="Required in Evaluate" value="${U.esc(String(state.target))}"></label>
            <label>Brokerage Tier
              <select name="brokerageMode">
                <option value="zero"${state.brokerageMode === 'zero' ? ' selected' : ''}>Zero Equity Delivery (₹0)</option>
                <option value="flat20"${state.brokerageMode === 'flat20' ? ' selected' : ''}>Discount Flat (Up to ₹20)</option>
                <option value="custom_bps"${state.brokerageMode === 'custom_bps' ? ' selected' : ''}>Institutional (Bps)</option>
              </select>
            </label>
            <label>Slippage (bps)<input name="slippageBps" type="number" min="0" max="200" step="1" value="${state.slippageBps}"></label>
            <label>Max Tail DD % (Gate)<input name="maxAcceptableDrawdownPct" type="number" step="0.5" placeholder="Optional cap" value="${U.esc(String(state.maxAcceptableDrawdownPct))}"></label>
            <label>Min Net EV % (Gate)<input name="minExpectedReturnPct" type="number" step="0.1" value="${U.esc(String(state.minExpectedReturnPct))}"></label>
            <label class="oracle-chk"><input type="checkbox" name="includeWalkForward"${state.includeWalkForward ? ' checked' : ''}> Run Purged OOS Walk-Forward Calibration</label>
          </div>
        </details>

        <div class="oracle-actions">
          <button type="submit" class="primary">Run Probabilistic Analysis</button>
          <span class="muted oracle-note">Long-only NSE Equity Delivery · Statutory STT 0.1% B/S, Stamp 0.015% B, Exch/IPFT/SEBI, GST 18%, DP ₹15.34</span>
        </div>
      </form>

      <div id="oracle-output"></div>
    </section>
  `;

  const form = ctx.root.querySelector('#oracle-form');
  const out = ctx.root.querySelector('#oracle-output');

  form.querySelectorAll('[data-h]').forEach((btn) => {
    btn.onclick = () => {
      form.elements.horizon.value = btn.dataset.h;
      form.querySelectorAll('[data-h]').forEach((b) => b.classList.toggle('on', b === btn));
    };
  });

  async function runQuery(overrides = {}) {
    const fd = new FormData(form);
    const body = {
      symbol: String(fd.get('symbol') || 'RELIANCE').trim(),
      mode: String(fd.get('mode') || 'optimize'),
      horizon: Number(fd.get('horizon') || 10),
      capital: Number(fd.get('capital') || 500000),
      maxMonetaryLoss: fd.get('maxMonetaryLoss') ? Number(fd.get('maxMonetaryLoss')) : null,
      maxPctLoss: fd.get('maxPctLoss') ? Number(fd.get('maxPctLoss')) : null,
      dgp: String(fd.get('dgp') || 'gjr_t'),
      brokerageMode: String(fd.get('brokerageMode') || 'zero'),
      slippageBps: Number(fd.get('slippageBps') ?? 5),
      entry: fd.get('entry') ? Number(fd.get('entry')) : null,
      stop: fd.get('stop') ? Number(fd.get('stop')) : null,
      target: fd.get('target') ? Number(fd.get('target')) : null,
      maxAcceptableDrawdownPct: fd.get('maxAcceptableDrawdownPct') ? Number(fd.get('maxAcceptableDrawdownPct')) : null,
      minExpectedReturnPct: fd.get('minExpectedReturnPct') !== '' ? Number(fd.get('minExpectedReturnPct')) : 0,
      includeWalkForward: form.elements.includeWalkForward.checked,
      ...overrides,
    };

    saveState({
      ...body,
      entry: body.entry ?? '',
      stop: body.stop ?? '',
      target: body.target ?? '',
      maxAcceptableDrawdownPct: body.maxAcceptableDrawdownPct ?? '',
      minExpectedReturnPct: String(body.minExpectedReturnPct),
    });

    out.innerHTML = U.loading(`Computing conditional strata, ${body.dgp.toUpperCase()} Monte Carlo & barrier expectations for ${U.esc(body.symbol)}…`);
    try {
      const resp = await oracleOffload(body);
      if (!ctx.valid()) return;
      renderResponse(resp);
    } catch (err) {
      if (!ctx.valid() || D.cancelled(err)) return;
      out.innerHTML = U.error(err);
    }
  }

  function renderResponse(resp) {
    if (!resp || resp.status === 'INSUFFICIENT_HISTORY' || resp.result?.status === 'INSUFFICIENT_HISTORY') {
      out.innerHTML = `<div class="oracle-banner no-trade"><strong>INSUFFICIENT VERIFIED HISTORY</strong><p>${U.esc(resp?.reason || resp?.result?.reason || 'History requirements not met.')}</p></div>`;
      return;
    }

    const prov = resp.provenance || {};
    const isOpt = resp.mode === 'optimize';
    const evalObj = isOpt ? resp.result?.primaryRecommendation : resp.result;
    if (!evalObj || evalObj.status !== 'OK') {
      out.innerHTML = U.error(new Error(evalObj?.reason || 'Evaluation could not complete.'));
      return;
    }

    const gov = evalObj.governance || { status: 'NO_TRADE', blockers: [], cautions: [] };
    const lv = evalObj.sizing?.levels || {};
    const sz = evalObj.sizing?.sizing || {};
    const hp = evalObj.firstPassage?.historical || {};
    const hCons = hp.conservative || {};
    const hNet = evalObj.firstPassage?.historicalNetConservative || {};
    const mc = evalObj.monteCarlo?.primary?.summary || {};
    const paramCI = evalObj.monteCarlo?.primary?.parameterUncertainty;
    const cond = evalObj.conditionalHistory || {};
    const dist = evalObj.distributions || {};

    const bannerCls = gov.status === 'APPROVE' ? 'approve' : gov.status === 'CAUTION' ? 'caution' : 'no-trade';
    const bannerHtml = `
      <div class="oracle-banner ${bannerCls}">
        <div class="oracle-banner-top">
          <strong>${U.esc(gov.status.replace('_', ' '))} — ${U.esc(resp.symbol)} (${resp.mode.toUpperCase()} · ${evalObj.horizon}S)</strong>
          <span class="actions">
            <span>Ref Close ${fmtNum(evalObj.referenceClose)} · Regime: ${U.esc(evalObj.currentState?.trend)} / ${U.esc(evalObj.currentState?.volRegime)} Vol / ${U.esc(evalObj.currentState?.structure)}</span>
            <button type="button" class="chip positive" id="oracle-kite-buy">Buy via Zerodha (${sz.shares || 1} sh) ↗</button>
            <button type="button" class="chip negative" id="oracle-kite-sell">Sell</button>
          </span>
        </div>
        ${gov.blockers?.length ? `<ul class="oracle-gate-list">${gov.blockers.map((b) => `<li><b>${U.esc(b.code)}:</b> ${U.esc(b.detail)}</li>`).join('')}</ul>` : ''}
        ${gov.cautions?.length ? `<ul class="oracle-gate-list caution">${gov.cautions.map((c) => `<li><b>${U.esc(c.code)}:</b> ${U.esc(c.detail)}</li>`).join('')}</ul>` : ''}
      </div>
    `;

    const provStrip = `
      <div class="oracle-prov">
        <span><b>Source:</b> ${U.esc(prov.provider)} (${U.esc(prov.dataClassification)})</span>
        <span><b>Basis:</b> ${U.esc(prov.returnBasis)} (${prov.barsCount} bars: ${U.esc(prov.firstDate)} → ${U.esc(prov.lastDate)})</span>
        <span><b>Stratum:</b> ${U.esc(cond.selectedLabel)} (n=${hp.nFilled}, Non-Overlap=${hp.nonOverlapN}, N_eff=${cond.selectedSummary?.nEff}, ${U.esc(cond.selectedSummary?.sampleAdequacy)})</span>
        <span><b>Retrieved:</b> ${U.esc(prov.retrievedAt?.slice(0, 19).replace('T', ' '))}Z</span>
      </div>
    `;

    const kpiHtml = `
      <div class="oracle-kpi-grid">
        <div class="kpi"><small>Admissible Position</small><strong class="num">${sz.shares} sh</strong><span>${fmtInr(sz.capitalDeployed)} (${fmtNum(evalObj.accountImpact?.capitalAllocationPct, 1)}% cap) · Tick ₹${evalObj.sizing?.tickSize}</span></div>
        <div class="kpi"><small>Tick-Aligned Plan</small><strong class="num">${fmtNum(lv.entry)} / ${fmtNum(lv.stop)} / ${fmtNum(lv.target)}</strong><span>Stop -${fmtNum(lv.stopDistancePct, 1)}% · Target +${fmtNum(lv.targetDistancePct, 1)}%</span></div>
        <div class="kpi"><small>Net R:R vs Break-Even</small><strong class="num">${fmtNum(sz.netRiskReward, 2)}R · ${fmtProb(sz.breakEvenWinProb)}</strong><span>Cost ${fmtInr(sz.roundTripCostAtTarget)} (${fmtNum(sz.roundTripCostBps, 1)} bps)</span></div>
        <div class="kpi"><small>Empirical P(Target First)</small><strong class="num">${fmtProb(hCons.pTargetFirst)}</strong><span>Ambiguity Bounds [${fmtProb(hp.bounds?.pTargetMin)} – ${fmtProb(hp.bounds?.pTargetMax)}]</span></div>
        <div class="kpi"><small>Expected Net Return (${evalObj.monteCarlo?.primary?.dgp?.toUpperCase() || 'MC'})</small><strong class="num ${mc.expectedNetReturnPct >= 0 ? 'pos' : 'neg'}">${fmtPct(mc.expectedNetReturnPct, 2)} (${fmtInr(mc.expectedNetPnlInr)})</strong><span>Sim SE ±${fmtNum(mc.simSE?.expectedNetReturnPctSE, 2)}% · Hist Net ${fmtPct(hNet.netEvGivenFillPct, 2)}</span></div>
        <div class="kpi"><small>Left-Tail ES95 & -5% Gap Stress</small><strong class="num neg">${fmtPct(mc.netES95Pct, 2)} (${fmtInr(-(evalObj.accountImpact?.mcAccountES95LossInr || 0))})</strong><span>-5% Gap Loss: ${fmtInr(-(sz.gapStress?.find((g) => g.gapBelowStopPct === -5)?.realizedLoss || 0))} (${fmtNum(evalObj.accountImpact?.gapStress5PctAccountPct, 2)}% acct)</span></div>
      </div>
    `;

    const profilesHtml = isOpt && resp.result?.profiles ? `
      <section class="card pad oracle-section">
        <h3>Constrained Optimization Profiles (${resp.result.feasibleCandidatesCount} Feasible / ${resp.result.totalCandidatesScreened} Screened)</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Profile</th><th class="num">Entry ₹</th><th class="num">Stop ₹</th><th class="num">Target ₹</th><th class="num">Shares</th><th class="num">Net R:R</th><th class="num">P(Target)</th><th class="num">Net EV %</th><th class="num">Stability</th><th></th></tr></thead>
          <tbody>${Object.values(resp.result.profiles).map((p) => {
            const c = p.candidate;
            return `<tr><td><b>${U.esc(p.label)}</b></td><td class="num">${fmtNum(c.entry)}</td><td class="num">${fmtNum(c.stop)} (${fmtNum(c.stopPct, 1)}%)</td><td class="num">${fmtNum(c.target)} (+${fmtNum(c.targetPct, 1)}%)</td><td class="num">${c.shares}</td><td class="num">${fmtNum(c.netRiskReward, 2)}</td><td class="num">${fmtProb(c.pTargetFirst)}</td><td class="num ${c.netEvPct >= 0 ? 'pos' : 'neg'}">${fmtPct(c.netEvPct, 2)}</td><td class="num">${fmtNum(c.stabilityScore, 2)}</td><td><button type="button" class="chip" data-load-eval="${c.entry}|${c.stop}|${c.target}">Inspect</button></td></tr>`;
          }).join('')}</tbody>
        </table></div>
      </section>
    ` : '';

    const modelCompHtml = `
      <section class="card pad oracle-section">
        <h3>Model, Volatility & Normality Diagnostics</h3>
        <div class="oracle-two-tables">
          <div class="table-wrap"><table>
            <thead><tr><th>Barrier / Path Model</th><th class="num">P(Target)</th><th class="num">P(Stop)</th><th class="num">P(Time)</th><th class="num">Net EV %</th><th class="num">ES95 %</th></tr></thead>
            <tbody>
              <tr><td><b>Empirical Historical (Conservative)</b></td><td class="num">${fmtProb(hCons.pTargetFirst)}</td><td class="num">${fmtProb(hCons.pStopFirst)}</td><td class="num">${fmtProb(hCons.pTimeExit)}</td><td class="num">${fmtPct(hNet.netEvGivenFillPct, 2)}</td><td class="num muted">See Tail</td></tr>
              <tr><td>Empirical Historical (Optimistic)</td><td class="num">${fmtProb(hp.optimistic?.pTargetFirst)}</td><td class="num">${fmtProb(hp.optimistic?.pStopFirst)}</td><td class="num">${fmtProb(hp.optimistic?.pTimeExit)}</td><td class="num">${fmtPct(evalObj.firstPassage?.historicalNetOptimistic?.netEvGivenFillPct, 2)}</td><td class="num muted">—</td></tr>
              <tr><td>Analytical Continuous GBM (Benchmark)</td><td class="num">${fmtProb(evalObj.firstPassage?.analyticalContinuousBenchmark?.pTargetFirst)}</td><td class="num">${fmtProb(evalObj.firstPassage?.analyticalContinuousBenchmark?.pStopFirst)}</td><td class="num">${fmtProb(evalObj.firstPassage?.analyticalContinuousBenchmark?.pTimeExit)}</td><td class="num muted">No Gaps</td><td class="num muted">—</td></tr>
              ${(evalObj.monteCarlo?.comparisons || []).map((m) => `<tr><td>${m.isBenchmarkOnly ? '<span class="muted">[Benchmark]</span> ' : ''}${U.esc(m.label)}</td><td class="num">${fmtProb(m.summary?.pTargetFirst)}</td><td class="num">${fmtProb(m.summary?.pStopFirst)}</td><td class="num">${fmtProb(m.summary?.pTimeExit)}</td><td class="num">${fmtPct(m.summary?.expectedNetReturnPct, 2)}</td><td class="num">${fmtPct(m.summary?.netES95Pct, 2)}</td></tr>`).join('')}
            </tbody>
          </table></div>
          <div class="table-wrap"><table>
            <thead><tr><th>Volatility Estimator</th><th class="num">Annualized %</th><th class="num">Status / QLIKE</th></tr></thead>
            <tbody>
              <tr><td>GJR-GARCH(1,1) (Recommended)</td><td class="num">${fmtNum(evalObj.volatility?.recommended?.annualizedVolPct, 2)}%</td><td class="num">${evalObj.volatility?.gjrParams?.hasLeverageEffect ? 'Leverage γ=' + fmtNum(evalObj.volatility.gjrParams.gamma, 3) : 'Fitted'}</td></tr>
              <tr><td>Yang-Zhang (21d OHLC+Gap)</td><td class="num">${fmtNum(evalObj.volatility?.range?.yangZhang?.annualizedVolPct, 2)}%</td><td class="num">Approved OOS</td></tr>
              <tr><td>Close-to-Close (21d)</td><td class="num">${fmtNum(evalObj.volatility?.range?.closeToClose?.annualizedVolPct, 2)}%</td><td class="num muted">Demoted vs GJR/YZ</td></tr>
              <tr><td>Intraday Realized Volatility</td><td class="num">${evalObj.volatility?.intradayRealizedVol?.status === 'OK' ? fmtNum(evalObj.volatility.intradayRealizedVol.annualizedVolPct, 2) + '%' : 'UNAVAILABLE'}</td><td class="num muted">${U.esc(evalObj.volatility?.intradayRealizedVol?.status)}</td></tr>
              <tr><td>Return Tails (Skew / Ex.Kurtosis / JB)</td><td class="num">${fmtNum(dist.sampleStats?.skewness, 2)} / ${fmtNum(dist.sampleStats?.excessKurtosis, 2)}</td><td class="num">JB=${fmtNum(dist.normalityTests?.jarqueBera?.statistic, 0)} (t-df=${fmtNum(dist.models?.studentT?.params?.df, 1)})</td></tr>
              ${paramCI ? `<tr><td>Parameter Uncertainty 90% CI</td><td class="num">P [${fmtProb(paramCI.pTargetCI90?.[0])}–${fmtProb(paramCI.pTargetCI90?.[1])}]</td><td class="num">EV [${fmtPct(paramCI.expectedNetReturnCI90?.[0], 2)}..${fmtPct(paramCI.expectedNetReturnCI90?.[1], 2)}]</td></tr>` : ''}
            </tbody>
          </table></div>
        </div>
      </section>
    `;

    const cal = resp.walkForwardValidation;
    const holdout=cal?.probabilityCalibration?.holdoutMetrics?.empirical_bayes_shrunk;
    const evidence=U.card('Evidence for this setup',U.table(['Measure','Result'],[
      ['Historical fills / non-overlapping trials',fmtNum(hp.nFilled,0)+' / '+fmtNum(hp.nonOverlapN,0)],
      ['Same-bar target-first bounds',Number.isFinite(hp.bounds?.pTargetMin)&&Number.isFinite(hp.bounds?.pTargetMax)?fmtProb(hp.bounds.pTargetMin)+' to '+fmtProb(hp.bounds.pTargetMax):'Insufficient evidence'],
      ['Held-out model evaluation',holdout?holdout.n+' trials · Observed hit rate '+fmtProb(holdout.observedBaseRate)+' · Brier score '+fmtNum(holdout.brierScore,4):'Insufficient evidence or validation not run']
    ])+U.note('Same-bar bounds reflect unknown order within a candle. Held-out results describe the historical model test.'));
    const calSection = cal ? `
      <section class="card pad oracle-section">
        <h3>Purged Out-of-Sample Walk-Forward Calibration (${cal.probabilityCalibration?.splits?.totalNonOverlapOosTrials || 0} Non-Overlapping Trials, Embargo=${evalObj.horizon + 2}D)</h3>
        <div class="oracle-charts-grid">
          <div class="card pad"><h4>OOS Calibration Reliability Diagram</h4>${svgCalibrationCurve(cal.probabilityCalibration)}</div>
          <div class="card pad"><h4>OOS Probability & Volatility Benchmarks</h4>
            <div class="table-wrap"><table>
              <thead><tr><th>Predictor</th><th class="num">Brier</th><th class="num">BSS</th><th class="num">LogLoss</th><th class="num">ECE</th></tr></thead>
              <tbody>${Object.entries(cal.probabilityCalibration?.combinedOosMetrics || {}).filter(([, v]) => v).map(([k, v]) => `<tr><td>${U.esc(k)}</td><td class="num">${fmtNum(v.brierScore, 4)}</td><td class="num">${fmtNum(v.brierSkillScore, 4)}</td><td class="num">${fmtNum(v.logLoss, 4)}</td><td class="num">${fmtProb(v.ece)}</td></tr>`).join('')}</tbody>
            </table></div>
          </div>
        </div>
      </section>
    ` : '';

    out.innerHTML = `
      ${bannerHtml}
      ${provStrip}
      ${evidence}
      ${kpiHtml}
      ${profilesHtml}
      <div class="oracle-charts-grid">
        <div class="card pad"><h4>Price Action, Tick Barriers & Winner-MAE Zone</h4>${svgPriceBarriers(evalObj.recentBars, evalObj.sizing, cond.selectedSummary)}</div>
        <div class="card pad"><h4>Monte Carlo Fan Projection (P5 / P25 / P50 / P75 / P95)</h4>${svgFanChart(evalObj.monteCarlo?.primary?.fanChart, evalObj.sizing)}</div>
        <div class="card pad"><h4>Finite-Horizon First-Passage Incidence Curves</h4>${svgFirstPassageBars(evalObj.firstPassage)}</div>
        <div class="card pad"><h4>After-Cost Net P&L Distribution (Left-Tail Shaded)</h4>${svgHistogram(evalObj.monteCarlo?.primary?.netHistogram, mc.netVaR95Pct)}</div>
        <div class="card pad"><h4>Conditional Historical MAE vs MFE Excursion</h4>${svgMaeMfeScatter(cond.maeMfeSample, evalObj.sizing)}</div>
        <div class="card pad"><h4>Standardized QQ Normality Check (Non-Normality Proof)</h4>${svgQQPlot(evalObj.qqPlot)}</div>
      </div>
      ${isOpt && resp.result?.heatmap ? `<section class="card pad oracle-section"><h3>Stop × Target Optimization Landscape (Click Any Cell to Evaluate)</h3>${renderHeatmap(resp.result.heatmap)}</section>` : ''}
      ${modelCompHtml}
      ${calSection}
    `;

    out.querySelector('#oracle-kite-buy').onclick = () => openKiteOrderTicket({
      symbol: resp.symbol,
      side: 'BUY',
      qty: sz.shares || 1,
      price: lv.entry,
      stoploss: lv.stop,
      target: lv.target,
      label: `ORACLE ${resp.mode.toUpperCase()} Plan`,
    });
    out.querySelector('#oracle-kite-sell').onclick = () => openKiteOrderTicket({
      symbol: resp.symbol,
      side: 'SELL',
      qty: sz.shares || 1,
      price: lv.entry,
      label: 'ORACLE Exit / Short',
    });

    out.querySelectorAll('[data-load-eval]').forEach((btn) => {
      btn.onclick = () => {
        const [e, s, t] = btn.dataset.loadEval.split('|');
        form.elements.mode.value = 'evaluate';
        form.elements.entry.value = e;
        form.elements.stop.value = s;
        form.elements.target.value = t;
        form.querySelector('.oracle-advanced').open = true;
        runQuery({ mode: 'evaluate', entry: Number(e), stop: Number(s), target: Number(t) });
      };
    });
    out.querySelectorAll('[data-use-stop]').forEach((td) => {
      td.onclick = () => {
        form.elements.mode.value = 'evaluate';
        form.elements.entry.value = String(resp.result.heatmap.entry);
        form.elements.stop.value = td.dataset.useStop;
        form.elements.target.value = td.dataset.useTarget;
        form.querySelector('.oracle-advanced').open = true;
        runQuery({ mode: 'evaluate', entry: resp.result.heatmap.entry, stop: Number(td.dataset.useStop), target: Number(td.dataset.useTarget) });
      };
    });
  }

  form.onsubmit = (ev) => {
    ev.preventDefault();
    runQuery();
  };

  await runQuery();
}
