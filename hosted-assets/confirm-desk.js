import * as D from '/data.js';
import * as U from '/ui.js';
import { evaluateConfirmation, compareConfirmBacktest } from './confirm-engine.mjs';
import valData from './strategy-validation.json';

const e = U.esc;
const fmt = (x, d = 2) => (Number.isFinite(x) ? x.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
const inr = (x, d = 2) => (Number.isFinite(x) ? '₹' + fmt(x, d) : '—');
const STATUS_PILL = {
  PASS: ['PASS', 'good'],
  CAUTION: ['WAIT', 'warn'],
  FAIL: ['FAIL', 'bad'],
  UNKNOWN: ['DATA N/A', ''],
};
const CHECK_MARK = { pass: '✓', warn: '•', fail: '✕', unknown: '?' };
const CHECK_CLS = { pass: 'positive', warn: 'amber', fail: 'negative', unknown: 'muted' };

function renderSingleResult(r, bt, capital, gearKey) {
  const bannerTone = r.verdictTone === 'good' ? 'approve' : r.verdictTone === 'bad' ? 'no-trade' : 'caution';
  const p = r.plan;
  const gLabel = valData.apex.gears[gearKey]?.label || 'Growth';
  const eraCards = r.eras.map((er) => {
    const [lbl, tone] = STATUS_PILL[er.status] || STATUS_PILL.UNKNOWN;
    return `<article class="cf-era-card">
      <header>
        <div><small>${e(er.era)}</small><h3>${e(er.title)}</h3></div>
        <span class="pill ${tone}">${e(lbl)}</span>
      </header>
      <ul>${er.checks.map(([st, txt]) => `<li><b class="${CHECK_CLS[st] || ''}">${CHECK_MARK[st] || '•'}</b><span>${e(txt)}</span></li>`).join('')}</ul>
    </article>`;
  }).join('');

  const btHtml = bt?.available
    ? `<div class="card pad cf-bt-card">
        <div class="cf-bt-head"><strong>Causal Self-Check on ${e(r.symbol)} (APEX · EMA100 / +35%→EMA50 / −15%, ${bt.costPct}% RT)</strong><small class="muted">Single-stock check — not a portfolio forecast</small></div>
        <div class="cf-bt-grid">
          <div class="kpi"><small>Unfiltered 40S Entries</small><strong>${bt.baseline.n ? `${fmt(bt.baseline.meanPct)}%` : '—'}</strong><span>n=${bt.baseline.n} · Win ${bt.baseline.winRatePct ?? '—'}% · Worst ${bt.baseline.worstPct ?? '—'}%</span></div>
          <div class="kpi"><small>APEX Confirmed Only</small><strong class="${(bt.confirmed.meanPct ?? 0) > 0 ? 'positive' : (bt.confirmed.meanPct ?? 0) < 0 ? 'negative' : ''}">${bt.confirmed.n ? `${fmt(bt.confirmed.meanPct)}%` : 'No signals'}</strong><span>n=${bt.confirmed.n} · Win ${bt.confirmed.winRatePct ?? '—'}% · Worst ${bt.confirmed.worstPct ?? '—'}%</span></div>
        </div>
      </div>`
    : '';

  return `
    <div class="oracle-banner ${bannerTone} cf-banner">
      <div class="oracle-banner-top">
        <div>
          <small class="muted" style="letter-spacing:.08em">SAMATVA APEX · ${e(gLabel.toUpperCase())}</small>
          <h2 style="margin:2px 0 4px">${e(r.symbol)} — ${e(r.verdictLabel)}</h2>
          <p style="margin:0">${e(r.headline)}</p>
        </div>
        <div class="cf-score-badges">
          <span class="pill good">${r.passedEras} Pass</span>
          <span class="pill bad">${r.failedEras} Fail</span>
          ${r.unknownEras ? `<span class="pill">${r.unknownEras} N/A</span>` : ''}
        </div>
      </div>
    </div>

    ${p ? `<div class="cf-plan-grid">
      <div class="kpi"><small>Close &amp; APEX Score</small><strong>${inr(p.close)}</strong><span>Score ${r.metrics.apexScore ?? '—'} · 52W ${Number.isFinite(r.metrics.pctFrom52w) ? r.metrics.pctFrom52w + '%' : '—'}</span></div>
      <div class="kpi"><small>Profit-Lock Target</small><strong class="positive">${inr(p.profitLockTrigger)}</strong><span>+35% → tighten trail to EMA 50</span></div>
      <div class="kpi bo-kpi-sl"><small>Exit &amp; Disaster Stop</small><strong class="negative">${p.ema100Exit ? `Close < ${inr(p.ema100Exit)}` : inr(p.stopLoss)}</strong><span>Hard −15% stop ${inr(p.disasterStop)}</span></div>
      <div class="kpi"><small>InvVol Slot (${p.slotPct}% · ${p.invVolMult}×)</small><strong>${p.suggestedQty} shares</strong><span>${inr(p.suggestedValue, 0)} eq · ${inr(p.liquidReserve, 0)} reserve</span></div>
    </div>` : ''}

    <div class="cf-era-grid">${eraCards}</div>

    <div class="card pad cf-exec-note">
      <div class="actions" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <div class="actions">
          <a class="button primary" href="#technicals?symbol=${encodeURIComponent(r.symbol)}">Open Chart ↗</a>
          <a class="button" href="#fundamentals?symbol=${encodeURIComponent(r.symbol)}">Fundamentals ↗</a>
          <a class="button" href="#money-flow?view=orders&book=${encodeURIComponent(r.symbol)}">Order Book Execution Check ↗</a>
        </div>
        <small class="muted">Capital ₹${Math.round(capital).toLocaleString('en-IN')} · Max 12 InvVol slots</small>
      </div>
      <p class="small muted" style="margin:8px 0 0"><strong>Role of Order Book:</strong> ${e(r.executionNote)}</p>
    </div>
    ${btHtml}`;
}

export function mountConfirmDesk(host, ctx, { initialSymbol = 'RELIANCE' } = {}) {
  let reqSeq = 0;
  const g100 = valData.apex.gears.growth100;
  const g80 = valData.apex.gears.balanced80;
  const g50 = valData.apex.gears.shield50;
  const bm = valData.benchmarks.NIFTY500;

  host.innerHTML = `
    <div class="card pad cf-desk-head">
      <form class="cf-form" data-cf-form>
        <label class="cf-sym-input">Stock or Screener List (comma-separated, up to 15)
          <input type="text" name="symbols" value="${e(initialSymbol)}" maxlength="300" placeholder="e.g. RELIANCE or HAL, BEL, TRENT, DIXON, ICICIBANK" required>
        </label>
        <label>Allocation Gear
          <select name="gear">
            <option value="growth100" selected>Growth 100% Eq (27.7% CAGR / −21.5% DD)</option>
            <option value="balanced80">Balanced 80/20 (24.7% CAGR / −16.8% DD)</option>
            <option value="shield50">Shield 50/50 (19.3% CAGR / −9.8% DD)</option>
          </select>
        </label>
        <label>Total Capital (₹)
          <input type="number" name="capital" value="1000000" min="10000" step="10000">
        </label>
        <button type="submit" class="primary">Run APEX</button>
      </form>
      <p class="small muted" style="margin:6px 0 0"><strong>SAMATVA APEX:</strong> Smooth Vol-Adjusted Dual Momentum (<code>12-1M</code> + <code>6-1M</code>) × Frog-in-the-Pan · 12-Slot Inverse-Vol Parity · Profit-Lock (<code>EMA 50</code> once +35%) · <strong>Gold-INR Crisis Shield</strong> (<code>55%</code> Gold &gt; EMA 150 + Liquid when Regime Shield closes).</p>
    </div>

    <div class="card pad cf-val-strip" style="margin-top:10px">
      <div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:6px;margin-bottom:6px">
        <strong>Verified 9Y Portfolio Backtest · 475 Clean AMFI 1–500 Stocks (2018–2026)</strong>
        <small class="muted">vs Nifty 500: ${bm.cagr}% CAGR / ${bm.sharpe} Sharpe / ${bm.maxDd}% DD</small>
      </div>
      <div class="rx-table" tabindex="0"><table>
        <thead><tr><th>APEX Gear</th><th>9Y CAGR (40 / 80 bp)</th><th>OOS 2023–26</th><th>Win Rate</th><th>Sharpe (rf=0 / rf=6%)</th><th>9Y Max DD</th><th>OOS Max DD</th><th>Large-94</th></tr></thead>
        <tbody>
          <tr><td><strong>Growth (100% Eq + Bear Gold)</strong></td><td class="positive"><strong>${g100.cagr40}%</strong> / ${g100.cagr80}%</td><td class="positive">${g100.oosCagr}%</td><td>${g100.win40}%</td><td>${g100.sharpeRf0} / ${g100.sharpeRf6}</td><td class="negative">${g100.maxDd40}%</td><td>${g100.oosMaxDd}%</td><td>${g100.large94Cagr}% (Sh ${g100.large94Sharpe})</td></tr>
          <tr><td><strong>Balanced (80% Eq + Gold/Liq)</strong></td><td class="positive">${g80.cagr40}%</td><td class="positive">${g80.oosCagr}%</td><td>${g80.win40}%</td><td>${g80.sharpeRf0} / ${g80.sharpeRf6}</td><td>${g80.maxDd40}%</td><td>${g80.oosMaxDd}%</td><td>—</td></tr>
          <tr><td><strong>Shield &lt;10% DD (50% Eq + Gold/Liq)</strong></td><td class="positive">${g50.cagr40}%</td><td class="positive">${g50.oosCagr}%</td><td>${g50.win40}%</td><td><strong>${g50.sharpeRf0}</strong> / ${g50.sharpeRf6}</td><td class="positive"><strong>${g50.maxDd40}%</strong></td><td class="positive">${g50.oosMaxDd}%</td><td>${g50.large94Cagr}% (Sh ${g50.large94Sharpe})</td></tr>
        </tbody>
      </table></div>
      <p class="small muted" style="margin:6px 0 0">${e(valData.caveat)}</p>
    </div>
    <div data-cf-out style="margin-top:12px"></div>`;

  const form = host.querySelector('[data-cf-form]');
  const out = host.querySelector('[data-cf-out]');

  async function evaluateList(rawText) {
    const id = ++reqSeq;
    const syms = [...new Set(String(rawText || '').toUpperCase().split(/[\s,;]+/).filter((s) => /^[A-Z0-9&.\-:]{1,28}$/.test(s)))].slice(0, 15);
    const capital = Math.max(10000, Number(form.elements.capital.value) || 1000000);
    const gearKey = form.elements.gear.value || 'growth100';
    const eqW = valData.apex.gears[gearKey]?.eqW ?? 1.0;
    if (!syms.length) { out.innerHTML = U.empty('Enter at least one valid NSE symbol.'); return; }
    out.innerHTML = U.loading(`Running SAMATVA APEX across ${syms.length} stock${syms.length > 1 ? 's' : ''}…`);

    const [benchRes, scanRes] = await Promise.allSettled([
      D.api('history?symbol=NIFTY500&range=5y'),
      D.api('conviction-scan'),
    ]);
    if (!ctx.valid() || id !== reqSeq) return;
    let benchBars = benchRes.status === 'fulfilled' ? (benchRes.value?.bars || []) : [];
    if (benchBars.length < 200) {
      try { const b50 = await D.api('history?symbol=NIFTY&range=5y'); benchBars = b50?.bars || benchBars; } catch {}
    }
    const scanData = scanRes.status === 'fulfilled' ? scanRes.value : null;
    const macro = scanData?.macro || null;

    const results = [];
    for (const sym of syms) {
      if (!ctx.valid() || id !== reqSeq) return;
      const [histRes, profRes, evRes] = await Promise.allSettled([
        D.api('history?' + new URLSearchParams({ symbol: sym, range: syms.length === 1 ? '5y' : '2y' })),
        D.api('company-profile?' + new URLSearchParams({ symbol: sym })),
        D.api('money-flow?' + new URLSearchParams({ view: 'events', symbol: sym })),
      ]);
      const bars = histRes.status === 'fulfilled' ? (histRes.value?.bars || []) : [];
      const profile = profRes.status === 'fulfilled' ? profRes.value : null;
      const events = evRes.status === 'fulfilled' ? (evRes.value?.events || []) : [];
      const scanRow = scanData?.rows?.find((x) => x.symbol === sym) || null;
      const res = evaluateConfirmation({
        symbol: sym,
        dailyBars: bars,
        benchBars,
        macro,
        profile,
        turnoverCr: scanRow?.turnoverCr ?? null,
        upcomingEvents: events,
        capital,
        equityWeight: eqW,
      });
      const bt = syms.length === 1 ? compareConfirmBacktest(bars, benchBars, { costPct: 0.40 }) : null;
      results.push({ res, bt });
    }
    if (!ctx.valid() || id !== reqSeq) return;

    if (results.length === 1) {
      out.innerHTML = renderSingleResult(results[0].res, results[0].bt, capital, gearKey);
      return;
    }

    const order = { CONFIRM_SETUP: 0, WAIT_PULLBACK: 1, WAIT_DEVELOPING: 2, WAIT_EVENT: 3, AVOID_REGIME: 4, AVOID_ILLIQUID: 5, AVOID_WEAK_TREND: 6, INSUFFICIENT_DATA: 7 };
    results.sort((a, b) => (order[a.res.verdict] ?? 9) - (order[b.res.verdict] ?? 9) || (b.res.metrics.apexScore ?? -99) - (a.res.metrics.apexScore ?? -99));
    const pillFor = (er) => {
      const [lbl, tone] = STATUS_PILL[er?.status] || STATUS_PILL.UNKNOWN;
      return U.raw(`<span class="pill ${tone}">${e(lbl)}</span>`);
    };
    const tbl = U.table(
      ['Stock', 'Verdict', 'APEX Score', 'Shield', 'Leader', 'Timing', 'Event', 'EMA 100 Exit', 'InvVol Qty', 'Open'],
      results.map(({ res: r }) => [
        U.raw(`<strong>${e(r.symbol)}</strong>`),
        U.raw(`<span class="pill ${r.verdictTone}">${e(r.verdictLabel.split('·')[0].trim())}</span>`),
        U.raw(`<strong>${r.metrics.apexScore ?? '—'}</strong>`),
        pillFor(r.eras[0]),
        pillFor(r.eras[1]),
        pillFor(r.eras[2]),
        pillFor(r.eras[3]),
        r.plan?.ema100Exit ? inr(r.plan.ema100Exit) : '—',
        r.plan ? String(r.plan.suggestedQty) : '—',
        U.raw(`<button type="button" data-cf-open="${e(r.symbol)}">Inspect</button>`),
      ])
    );
    out.innerHTML = `<div class="card pad"><h3>SAMATVA APEX Ranking Matrix · ${results.length} Stocks</h3><p class="small muted">Sorted by verdict and highest APEX Score (fill top 12 slots first). Click Inspect for full gate details and Profit-Lock plan.</p>${tbl}</div>`;
    out.querySelectorAll('[data-cf-open]').forEach((btn) => {
      btn.onclick = () => {
        const sym = btn.dataset.cfOpen;
        form.elements.symbols.value = sym;
        void evaluateList(sym);
      };
    });
  }

  form.onsubmit = (ev) => { ev.preventDefault(); void evaluateList(form.elements.symbols.value); };
  form.elements.gear.onchange = () => void evaluateList(form.elements.symbols.value);
  void evaluateList(initialSymbol);
  return { evaluate: (sym) => { form.elements.symbols.value = sym; void evaluateList(sym); } };
}
