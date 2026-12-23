import * as U from './ui.js';
import * as D from './data.js';
import { researchLeaderboardOffload, researchExcursionOffload } from './compute-client.js';

const HORIZONS = [1, 3, 5, 7, 10, 20];

function verdictTone(v) {
  if (v === 'VALIDATED') return 'pos';
  if (v === 'FAILED_VALIDATION') return 'neg';
  return 'warn';
}

function fmtRetCell(cell) {
  if (!cell || cell.status === 'PENDING') {
    const prog = cell?.realizedSessions != null && cell?.horizon ? `${cell.realizedSessions}/${cell.horizon}d` : 'Pending';
    return `<span class="tag warn" title="Pending full session maturity">${U.esc(prog)}</span>`;
  }
  if (cell.status === 'SUSPENDED' || cell.status === 'MISSING_DATA' || cell.priceReturnPct == null) {
    return `<span class="tag">${U.esc(cell.status || 'N/A')}</span>`;
  }
  const cls = U.pctTone(cell.priceReturnPct);
  const exc = cell.excessNifty500Pct != null ? `<small class="rf-sub">vs N500 ${U.pct(cell.excessNifty500Pct)}</small>` : '';
  return `<span class="${cls} mono">${U.pct(cell.priceReturnPct)}</span>${exc}`;
}

function renderScatterSvg(points = []) {
  if (!points.length) return '<div class="empty">No realized excursions for this filter yet.</div>';
  const w = 480, h = 230, padL = 42, padR = 14, padT = 14, padB = 28;
  const xs = points.map((p) => Number(p.mae)).filter(Number.isFinite);
  const ys = points.map((p) => Number(p.mfe)).filter(Number.isFinite);
  if (!xs.length || !ys.length) return '<div class="empty">Insufficient numeric excursion points.</div>';

  const minX = Math.min(-1, Math.floor(Math.min(...xs)));
  const maxX = Math.max(0.5, Math.ceil(Math.max(...xs)));
  const minY = Math.min(0, Math.floor(Math.min(...ys)));
  const maxY = Math.max(2, Math.ceil(Math.max(...ys)));
  const sx = (v) => padL + ((v - minX) / Math.max(1e-6, maxX - minX)) * (w - padL - padR);
  const sy = (v) => h - padB - ((v - minY) / Math.max(1e-6, maxY - minY)) * (h - padT - padB);

  const zeroX = sx(0), zeroY = sy(0);
  const dots = points.map((p) => {
    if (!Number.isFinite(p.mae) || !Number.isFinite(p.mfe)) return '';
    const cx = sx(p.mae).toFixed(1), cy = sy(p.mfe).toFixed(1);
    const fill = p.ret > 0 ? 'var(--ab-up, #16c784)' : p.ret < 0 ? 'var(--ab-down, #ea3943)' : 'var(--ab-ink-muted, #8e9bab)';
    return `<circle cx="${cx}" cy="${cy}" r="3.4" fill="${fill}" fill-opacity="0.72"><title>${U.esc(p.symbol)} · MAE ${U.num(p.mae, 2)}% · MFE ${U.num(p.mfe, 2)}% · Ret ${p.ret != null ? U.num(p.ret, 2) + '%' : 'n/a'}</title></circle>`;
  }).join('');

  return `<svg viewBox="0 0 ${w} ${h}" class="rf-svg" role="img" aria-label="MFE vs MAE scatter plot">
    <line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${w - padR}" y2="${zeroY.toFixed(1)}" stroke="currentColor" stroke-opacity="0.22" stroke-dasharray="3 3"/>
    <line x1="${zeroX.toFixed(1)}" y1="${padT}" x2="${zeroX.toFixed(1)}" y2="${h - padB}" stroke="currentColor" stroke-opacity="0.22" stroke-dasharray="3 3"/>
    <line x1="${padL}" y1="${h - padB}" x2="${w - padR}" y2="${h - padB}" stroke="currentColor" stroke-opacity="0.3"/>
    <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${h - padB}" stroke="currentColor" stroke-opacity="0.3"/>
    ${dots}
    <text x="${w / 2}" y="${h - 6}" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.7">MAE (%) — Maximum Adverse Excursion</text>
    <text x="12" y="${h / 2}" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.7" transform="rotate(-90 12 ${h / 2})">MFE (%)</text>
    <text x="${padL}" y="${h - 14}" font-size="9.5" fill="currentColor" opacity="0.6">${U.num(minX, 1)}%</text>
    <text x="${w - padR - 22}" y="${h - 14}" font-size="9.5" fill="currentColor" opacity="0.6">${U.num(maxX, 1)}%</text>
    <text x="4" y="${padT + 8}" font-size="9.5" fill="currentColor" opacity="0.6">+${U.num(maxY, 0)}%</text>
  </svg>`;
}

function renderTimeBarsSvg(buckets = {}) {
  const entries = Object.entries(buckets);
  const maxV = Math.max(1, ...entries.map(([, v]) => v));
  const w = 340, h = 160, padL = 24, padB = 26, bw = (w - padL - 12) / Math.max(1, entries.length);
  const bars = entries.map(([label, val], i) => {
    const bh = ((val / maxV) * (h - padB - 18));
    const x = padL + i * bw + 6;
    const y = h - padB - bh;
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(12, bw - 12).toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="var(--ab-accent, #22d3ee)" fill-opacity="0.75"/>
      <text x="${(x + (bw - 12) / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-size="10" fill="currentColor">${val}</text>
      <text x="${(x + (bw - 12) / 2).toFixed(1)}" y="${h - 8}" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.75">${U.esc(label)}d</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${w} ${h}" class="rf-svg" role="img" aria-label="Sessions to reach MFE distribution">${bars}</svg>`;
}

export async function mountResearchFoundationPanel(host, ctx) {
  if (!host) return;
  host.innerHTML = `<div class="card pad">
    <div class="rf-toolbar">
      <div>
        <small class="eyebrow">FORWARD RESEARCH & VALIDATION ENGINE</small>
        <h2 style="margin:2px 0 0">7-Day Primary Forward Return, MFE/MAE & OOS Validation</h2>
      </div>
      <div class="rf-controls">
        <label>Entry Basis
          <select data-rf-ref>
            <option value="SIGNAL_CLOSE">Signal Close (EOD)</option>
            <option value="NEXT_OPEN_EXEC">Next-Day Open (+Slip)</option>
          </select>
        </label>
        <label>Instrument
          <select data-rf-inst>
            <option value="ALL">All Instruments</option>
            <option value="EQUITY">Equities Only</option>
            <option value="ETF">ETFs Only</option>
          </select>
        </label>
        <label>Excursion Horizon
          <select data-rf-horizon>
            <option value="1">1D</option>
            <option value="3">3D</option>
            <option value="5">5D</option>
            <option value="7" selected>7D ★ Primary</option>
            <option value="10">10D</option>
            <option value="20">20D</option>
          </select>
        </label>
        <label>Maturity
          <select data-rf-maturity>
            <option value="ALL">Realized + Pending</option>
            <option value="REALIZED">Realized Only</option>
            <option value="PENDING">Pending Only</option>
          </select>
        </label>
        <button type="button" data-rf-refresh>Refresh</button>
      </div>
    </div>
    <div data-rf-banner class="section"></div>
    <div data-rf-scoreboard class="section"></div>
    <div data-rf-body class="section">${U.loading('Loading D1 empirical snapshots, excursions and validation report…')}</div>
  </div>`;

  const state = {
    refConvention: 'SIGNAL_CLOSE',
    instrumentType: 'ALL',
    horizon: 7,
    maturity: 'ALL',
    sortHorizon: 7,
  };
  let rawPacket = null;

  const refEl = host.querySelector('[data-rf-ref]');
  const instEl = host.querySelector('[data-rf-inst]');
  const horEl = host.querySelector('[data-rf-horizon]');
  const matEl = host.querySelector('[data-rf-maturity]');
  const bannerEl = host.querySelector('[data-rf-banner]');
  const bodyEl = host.querySelector('[data-rf-body]');

  async function renderDerived() {
    if (!ctx.valid() || !rawPacket) return;
    if (!rawPacket.available) {
      bannerEl.innerHTML = U.error(rawPacket.error || 'Research database unavailable.');
      bodyEl.innerHTML = '';
      return;
    }

    const rep = rawPacket.validation?.report;
    const verdict = rep?.verdict || 'NOT_YET_VALIDATED';
    const reasons = rep?.reasons || [];

    bannerEl.innerHTML = `<div class="rf-disclosure-bar">
      <span class="tag ${verdictTone(verdict)}">OOS Verdict: ${U.esc(verdict)}</span>
      <span class="tag">Primary Horizon: 7D Trading Sessions</span>
      <span class="tag">Granularity: DAILY_OHLC</span>
      <span class="tag">Source: NSE Bhavcopy + Daily Cron</span>
      <span class="tag">${U.num(rawPacket.snapshots?.length || 0, 0)} Signals Loaded</span>
    </div>
    ${reasons.length ? `<details class="rf-reasons" open><summary>Empirical Validation Audit & Honest Disclosures (${reasons.length})</summary><ul>${reasons.map((r) => `<li>${U.esc(r)}</li>`).join('')}</ul></details>` : ''}`;

    const [lbRes, excRes] = await Promise.all([
      researchLeaderboardOffload({
        snapshots: rawPacket.snapshots || [],
        forwardRows: rawPacket.forwardRows || [],
        opts: {
          refConvention: state.refConvention,
          instrumentFilter: state.instrumentType,
          sortHorizon: state.sortHorizon,
          limit: 120,
        },
      }),
      researchExcursionOffload({
        snapshots: rawPacket.snapshots || [],
        forwardRows: rawPacket.forwardRows || [],
        excursionRows: rawPacket.excursions || [],
        filter: {
          horizon: state.horizon,
          refConvention: state.refConvention,
          instrumentType: state.instrumentType,
        },
      }),
    ]);

    if (!ctx.valid()) return;

    let lbRows = lbRes?.rows || [];
    if (state.maturity === 'REALIZED') lbRows = lbRows.filter((r) => r.horizons?.[state.sortHorizon]?.status === 'REALIZED');
    else if (state.maturity === 'PENDING') lbRows = lbRows.filter((r) => r.horizons?.[state.sortHorizon]?.status !== 'REALIZED');

    const lbHtml = lbRows.length
      ? U.table(
          ['Stock', 'Type', 'Signal Date', 'Regime', 'Score', '1D', '3D', '5D', '7D ★', '10D', '20D'],
          lbRows.slice(0, 60).map((row) => [
            U.symLink(row.symbol),
            U.raw(`<span class="tag">${U.esc(row.instrumentType)}</span>`),
            row.signalDate,
            row.regime,
            U.num(row.stealthScore, 1),
            ...HORIZONS.map((h) => U.raw(fmtRetCell(row.horizons?.[h]))),
          ]),
          { sort: false, caption: `${lbRes.realizedCount} realized vs ${lbRes.pendingCount} pending at ${state.sortHorizon}D (${state.instrumentType})` }
        )
      : U.empty('No signals match the active instrument/maturity filter.');

    const sum = excRes?.summary;
    const cap = sum?.capture || {};
    const excMetricsHtml = sum && sum.n > 0
      ? `<div class="grid g4 section">
          ${U.metric(`MFE Median (${state.horizon}D)`, U.pct(sum.mfe?.medianPct), `Mean ${U.pct(sum.mfe?.meanPct)}`)}
          ${U.metric(`MAE Median (${state.horizon}D)`, U.pct(sum.mae?.medianPct), `Mean ${U.pct(sum.mae?.meanPct)}`)}
          ${U.metric('Return Capture Ratio', cap.meanReturnCaptureRatio != null ? U.num(cap.meanReturnCaptureRatio, 2) + 'x' : 'N/A', `|MAE|/MFE ${cap.medianAdverseToFavorable != null ? U.num(cap.medianAdverseToFavorable, 2) + 'x' : 'n/a'}`)}
          ${U.metric('Recovery Rate (> -1% DD)', cap.recoveryRateAfter1PctDrawdownPct != null ? U.num(cap.recoveryRateAfter1PctDrawdownPct, 1) + '%' : 'N/A', `n = ${sum.n} realized (${sum.mfe?.hits?.ge5Pct != null ? U.num(sum.mfe.hits.ge5Pct, 0) + '%' : 'n/a'} hit +5% MFE)`)}
        </div>
        <div class="grid g2 section">
          <div class="card pad"><h3>MAE% vs MFE% Path Excursion (${state.horizon}D)</h3>${renderScatterSvg(excRes.scatter)}</div>
          <div class="card pad"><h3>Sessions to Peak Favorable Excursion</h3>${renderTimeBarsSvg(excRes.timeToMfeBuckets)}<p class="small muted">Hits: +2% (${U.num(sum.mfe?.hits?.ge2Pct, 0)}%) · +3% (${U.num(sum.mfe?.hits?.ge3Pct, 0)}%) · +5% (${U.num(sum.mfe?.hits?.ge5Pct, 0)}%) | Drawdowns: -2% (${U.num(sum.mae?.hits?.['le-2Pct'], 0)}%) · -3% (${U.num(sum.mae?.hits?.['le-3Pct'], 0)}%) · -5% (${U.num(sum.mae?.hits?.['le-5Pct'], 0)}%)</p></div>
        </div>`
      : U.note(`No realized ${state.horizon}D excursion sample yet under ${state.refConvention}.`);

    const part = rep?.partitionAudit;
    const evalRows = [
      ['Train (60% In-Sample)', rep?.inSampleTrain],
      ['Validation (20% Tuned)', rep?.validationOutOfSample],
      ['Test (20% Untouched)', rep?.untouchedHoldoutTest],
    ].filter(([, x]) => x).map(([label, x]) => [
      label,
      U.num(x.n, 0),
      x.winRateWilson?.rate != null ? U.num(x.winRateWilson.rate * 100, 1) + '%' : 'N/A',
      x.clusteredReturnStats?.meanPct != null ? U.pct(x.clusteredReturnStats.meanPct) : 'N/A',
      x.spearmanScoreVsRet?.rho != null ? U.num(x.spearmanScoreVsRet.rho, 3) : 'N/A',
      x.calibration?.brierSkillScore != null ? U.num(x.calibration.brierSkillScore, 3) : 'N/A',
      x.calibration?.ece != null ? U.num(x.calibration.ece, 3) : 'N/A',
    ]);

    const calRows = (rep?.oosScoreCalibrationTable || []).map((b) => [
      b.bucket,
      U.num(b.oosN, 0),
      b.oosWinRatePct != null ? U.num(b.oosWinRatePct, 1) + '%' : 'N/A',
      b.meanCalibratedProbPct != null ? U.num(b.meanCalibratedProbPct, 1) + '%' : 'N/A',
      b.ciLowPct != null && b.ciHighPct != null ? `${U.num(b.ciLowPct, 0)}%–${U.num(b.ciHighPct, 0)}%` : 'N/A',
      b.meanOosReturn7dPct != null ? U.pct(b.meanOosReturn7dPct) : 'N/A',
      b.sufficientSample ? 'Yes' : 'Low N',
    ]);

    const fdrRows = (rep?.walkForwardSummary?.regimeMultipleTesting || []).map((r) => [
      r.regime,
      U.num(r.n, 0),
      r.meanPct != null ? U.pct(r.meanPct) : 'N/A',
      r.pValue != null ? U.num(r.pValue, 4) : 'N/A',
      r.bhAdjustedQ != null ? U.num(r.bhAdjustedQ, 4) : 'N/A',
    ]);

    bodyEl.innerHTML = `
      <div class="section">
        <div class="rf-subhead">
          <h3>Forward Return Leaderboard (${state.refConvention})</h3>
          <div class="rf-sort-pills">Sort by: ${HORIZONS.map((h) => `<button type="button" data-rf-sort="${h}" aria-pressed="${state.sortHorizon === h}">${h}D${h === 7 ? ' ★' : ''}</button>`).join('')}</div>
        </div>
        ${lbHtml}
      </div>
      <div class="section">
        <h3>Price-Path Excursion Analytics (MFE / MAE)</h3>
        ${excMetricsHtml}
      </div>
      <div class="section rf-split-stack">
        <div class="card pad">
          <h3>Chronological 60 / 20 / 20 & Purged Audit</h3>
          ${part ? `<p class="small muted">Purged: ${part.purgedCount} · Embargoed (${part.embargoSessions}D gap): ${part.embargoedCount} · Train ${part.trainN} / Val ${part.validationN} / Test ${part.testN}</p>` : ''}
          ${evalRows.length ? U.table(['Split', 'N', 'Win%', 'Mean 7D', 'Spearman', 'BSS', 'ECE'], evalRows, { sort: false }) : U.empty('Validation split summary pending.')}
        </div>
        <div class="card pad">
          <h3>Benjamini-Hochberg Multiple Testing (OOS)</h3>
          ${fdrRows.length ? U.table(['Regime', 'OOS N', 'Mean 7D', 'p-value', 'BH q-val'], fdrRows, { sort: false }) : U.empty('Regime FDR tests pending.')}
        </div>
      </div>
      <div class="section card pad">
        <h3>Out-of-Sample Score Calibration Table (7D Horizon)</h3>
        ${calRows.length ? U.table(['Stealth Score Bucket', 'OOS N', 'OOS Win%', 'Calibrated P(+)', '95% Wilson CI', 'Mean 7D Ret', 'N>=20?'], calRows, { sort: false }) : U.empty('Calibration buckets pending.')}
      </div>`;

    bodyEl.querySelectorAll('[data-rf-sort]').forEach((btn) => {
      btn.onclick = () => {
        state.sortHorizon = Number(btn.dataset.rfSort || 7);
        void renderDerived();
      };
    });
  }

  async function loadScoreboard() {
    const hostSb = host.querySelector('[data-rf-scoreboard]');
    if (!hostSb) return;
    try {
      const sb = await D.api('filter-scoreboard?' + new URLSearchParams({ horizon: '20', refConvention: state.refConvention }));
      if (!ctx.valid()) return;
      const rows = (sb?.cohorts || []).map((c) => {
        const badgeCls = c.gateStatus === 'PROMOTED' ? 'good' : c.gateStatus === 'REJECTED' ? 'bad' : c.gateStatus === 'BASELINE_POSITIVE' ? 'good' : c.gateStatus === 'BASELINE_NEGATIVE' ? 'bad' : 'warn';
        const pctFill = Math.min(100, Math.round((c.n / Math.max(1, c.targetN)) * 100));
        return [
          c.label,
          U.raw(`<span>${c.n} / ${c.targetN}</span><div style="height:4px;background:var(--t-rule);border-radius:3px;margin-top:3px"><div style="height:100%;width:${pctFill}%;background:var(--ab-bull);border-radius:3px"></div></div>`),
          c.winRatePct != null ? c.winRatePct.toFixed(1) + '%' : '—',
          c.meanNetPct != null ? U.pctTone(c.meanNetPct) : '—',
          c.profitFactor != null ? c.profitFactor.toFixed(2) + '×' : '—',
          c.worstDrawdownPct != null ? U.pctTone(c.worstDrawdownPct) : '—',
          U.raw(`<span class="pill ${badgeCls}" title="${U.esc(c.reason)}">${U.esc(c.gateStatus.replaceAll('_', ' '))}</span>`),
        ];
      });
      hostSb.innerHTML = `<div class="card pad"><h3>Leading Edge Confirmation Filter Scoreboard (20S Non-Overlapping Gate)</h3><p class="small muted">${U.esc(sb?.methodology || '')}</p>${rows.length ? U.table(['Filter Cohort', 'Matured n / 40', 'Win %', 'Net Avg', 'Profit Factor', 'Worst DD', 'Promotion Gate'], rows) : U.empty('No matured observations yet.')}</div>`;
    } catch {
      if (ctx.valid()) hostSb.innerHTML = '';
    }
  }

  async function loadPacket() {
    bodyEl.innerHTML = U.loading('Fetching D1 forward returns, excursions & OOS validation…');
    void loadScoreboard();
    try {
      const qs = new URLSearchParams({
        view: 'summary',
        refConvention: state.refConvention,
        horizon: String(state.horizon),
        instrumentType: state.instrumentType,
        limit: '180',
      });
      rawPacket = await D.api('research-forward?' + qs.toString(), { signal: ctx.signal });
      if (!ctx.valid()) return;
      await renderDerived();
    } catch (err) {
      if (D.cancelled(err) || !ctx.valid()) return;
      bodyEl.innerHTML = U.error(err?.message || 'Unable to load forward research analytics.');
    }
  }

  refEl.onchange = () => { state.refConvention = refEl.value; void loadPacket(); };
  instEl.onchange = () => { state.instrumentType = instEl.value; void renderDerived(); };
  horEl.onchange = () => { state.horizon = Number(horEl.value || 7); state.sortHorizon = state.horizon; void loadPacket(); };
  matEl.onchange = () => { state.maturity = matEl.value; void renderDerived(); };
  host.querySelector('[data-rf-refresh]').onclick = () => void loadPacket();

  await loadPacket();
}
