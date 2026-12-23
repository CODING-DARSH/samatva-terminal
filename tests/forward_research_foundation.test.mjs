import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../worker-src/research/constants.cjs');
const Etf = require('../worker-src/research/etf-classifier.cjs');
const Corp = require('../worker-src/research/corporate-adjuster.cjs');
const Cap = require('../worker-src/research/signal-capture.cjs');
const Fwd = require('../worker-src/research/forward-returns.cjs');
const Exc = require('../worker-src/research/excursion-engine.cjs');
const Val = require('../worker-src/research/validation-engine.cjs');

const approx = (actual, expected, eps = 1e-6, msg = '') => {
  assert.ok(typeof actual === 'number' && Number.isFinite(actual), `${msg} expected finite number, got ${actual}`);
  assert.ok(Math.abs(actual - expected) <= eps, `${msg} expected ${expected} ± ${eps}, got ${actual}`);
};

function makeCalendar(count = 120, startDate = '2025-01-01') {
  const out = [];
  let ms = Date.parse(`${startDate}T00:00:00Z`);
  while (out.length < count) {
    const d = new Date(ms).getUTCDay();
    if (d !== 0 && d !== 6) out.push(new Date(ms).toISOString().slice(0, 10));
    ms += 86400000;
  }
  return out;
}

test('Phase 2: Official NSE ETF vs Equity separation classifies NIFTYBEES/GOLDBEES as ETF', () => {
  assert.equal(Etf.classifyInstrument('NIFTYBEES'), 'ETF');
  assert.equal(Etf.classifyInstrument('BANKBEES'), 'ETF');
  assert.equal(Etf.classifyInstrument('GOLDBEES'), 'ETF');
  assert.equal(Etf.classifyInstrument('RELIANCE'), 'EQUITY');
  assert.equal(Etf.classifyInstrument('INFY'), 'EQUITY');
  assert.equal(Etf.classifyInstrument('TCS'), 'EQUITY');
});

test('Phase 2: Causal signal capture is strictly invariant to future data poisoning', () => {
  const cal = makeCalendar(15, '2025-02-03');
  const packetsDesc = [];
  for (let i = 10; i >= 0; i--) {
    const isSignal = i === 10;
    const rows = new Map();
    rows.set('INFY', {
      close: isSignal ? 1560 : 1500,
      prevClose: isSignal ? 1500 : 1495,
      change: isSignal ? 4.0 : 0.2,
      turnoverLakh: isSignal ? 12000 : 4000,
      volume: isSignal ? 800000 : 250000,
      deliveryQty: isSignal ? 560000 : 100000, // 70% vs 40% baseline
    });
    rows.set('NIFTYBEES', {
      close: 260,
      prevClose: 256,
      change: isSignal ? 1.6 : 0.1,
      turnoverLakh: isSignal ? 3000 : 1200,
      volume: isSignal ? 1100000 : 450000,
      deliveryQty: isSignal ? 770000 : 225000,
    });
    packetsDesc.push({ date: cal[i], rows });
  }

  const signalDate = cal[10];
  const bench = new Map([['NIFTY IT', 42000], ['NIFTY 50', 23500], ['NIFTY 500', 21400]]);
  const cleanSnaps = Cap.captureCausalSignalsForDate(signalDate, packetsDesc, {
    benchmarkClosesBySymbol: bench,
    captureMode: 'LIVE_EOD_CAPTURE',
    createdAt: 1700000000000,
  });

  // Poison with extreme future bar strictly AFTER signalDate
  const futurePacket = {
    date: cal[11],
    rows: new Map([['INFY', { close: 9999, prevClose: 1560, change: 540, turnoverLakh: 999999, volume: 10000000, deliveryQty: 9900000 }]]),
  };
  const poisonedSnaps = Cap.captureCausalSignalsForDate(signalDate, [futurePacket, ...packetsDesc], {
    benchmarkClosesBySymbol: bench,
    captureMode: 'LIVE_EOD_CAPTURE',
    createdAt: 1700000000000,
  });

  assert.equal(cleanSnaps.length, poisonedSnaps.length);
  assert.deepEqual(cleanSnaps, poisonedSnaps, 'Future bars must never alter causal signal capture');
  const infy = cleanSnaps.find((s) => s.symbol === 'INFY');
  const bees = cleanSnaps.find((s) => s.symbol === 'NIFTYBEES');
  assert.equal(infy.instrument_type, 'EQUITY');
  assert.equal(bees.instrument_type, 'ETF');
  assert.equal(infy.flow_regime, 'CONVICTION_BREAKOUT');
  approx(infy.delivery_pct, 70, 1e-6);
  approx(infy.delivery_delta, 30, 1e-6);
  approx(infy.relative_turnover, 3.0, 1e-6);
});

test('Phase 3 & 4 & 11: Manual Ground-Truth Forward Returns, MFE/MAE, Split+Dividend Separation & Both Entry Conventions', () => {
  const cal = makeCalendar(12, '2025-03-03');
  const signalDate = cal[0];

  // Hand-crafted path relative to t0 Close = 100:
  // t1: O=102, H=108, L=99, C=105
  // t2: O=105, H=106, L=95, C=96   (MAE=-5% on SIGNAL_CLOSE, -6.862745% on NEXT_OPEN_EXEC=102)
  // t3: O=96,  H=112, L=96, C=110  (MFE=+12% on SIGNAL_CLOSE, +9.803922% on NEXT_OPEN_EXEC=102; recovers above both 100 and 102!)
  // t4: O=110, H=110, L=104, C=107
  // t5: O=107, H=108, L=103, C=105
  // t6: O=105, H=107, L=101, C=103
  // t7: O=103, H=107, L=102, C=106  (Exit 7D Close = 106 -> +6.0% SIGNAL_CLOSE, +3.921569% NEXT_OPEN_EXEC)
  const bars = [
    { date: cal[0], o: 98, h: 101, l: 97, c: 100, prevClose: 98 },
    { date: cal[1], o: 102, h: 108, l: 99, c: 105, prevClose: 100 },
    { date: cal[2], o: 105, h: 106, l: 95, c: 96, prevClose: 105 },
    { date: cal[3], o: 96, h: 112, l: 96, c: 110, prevClose: 96 },
    { date: cal[4], o: 110, h: 110, l: 104, c: 107, prevClose: 110 },
    { date: cal[5], o: 107, h: 108, l: 103, c: 105, prevClose: 107 },
    { date: cal[6], o: 105, h: 107, l: 101, c: 103, prevClose: 105 },
    { date: cal[7], o: 103, h: 107, l: 102, c: 106, prevClose: 103 },
  ];

  // Benchmarks over exact [t0..t7] and [t1..t7]
  const bench50 = new Map([
    [cal[0], { open: 20000, close: 20000 }],
    [cal[1], { open: 20100, close: 20200 }],
    [cal[7], { open: 20300, close: 20400 }], // SIGNAL_CLOSE 7D bench = +2.00%, NEXT_OPEN_EXEC = (20400/20100-1)*100
  ]);
  const bench500 = new Map([
    [cal[0], { open: 10000, close: 10000 }],
    [cal[1], { open: 10050, close: 10100 }],
    [cal[7], { open: 10200, close: 10300 }], // SIGNAL_CLOSE 7D bench = +3.00%
  ]);
  const benchSector = new Map([
    [cal[0], { open: 40000, close: 40000 }],
    [cal[1], { open: 40200, close: 40400 }],
    [cal[7], { open: 41600, close: 41800 }], // SIGNAL_CLOSE 7D sector = +4.50%
  ]);
  const benchmarks = new Map([
    ['NIFTY 50', bench50],
    ['NIFTY 500', bench500],
    ['NIFTY IT', benchSector],
  ]);

  const snap = {
    snapshot_id: 'sig_manual_gt_1',
    symbol: 'INFY',
    instrument_type: 'EQUITY',
    signal_date: signalDate,
    flow_regime: 'CONVICTION_BREAKOUT',
    signal_class: 'CONVICTION_BREAKOUT',
    stealth_score: 65,
    benchmark_symbol: 'NIFTY IT',
  };

  // Truncated calendar ending at cal[7] (7 subsequent sessions after signalDate):
  // 1D, 3D, 5D, 7D MUST be REALIZED; 10D & 20D MUST be PENDING!
  const evalCtx = Fwd.evaluateForwardReturnsForSnapshot(snap, {
    exchangeCalendar: cal.slice(0, 8),
    symbolBars: bars,
    benchmarks,
    opts: { execSlippageBps: 0 }, // exact 0 slip for manual ground truth check
  });
  const excRows = Exc.evaluateExcursionsForSnapshot(snap, evalCtx, { execSlippageBps: 0 });

  const findFwd = (h, conv) => evalCtx.rows.find((r) => r.horizon_sessions === h && r.ref_convention === conv);
  const findExc = (h, conv) => excRows.find((r) => r.horizon_sessions === h && r.ref_convention === conv);

  // Check maturity boundaries
  assert.equal(findFwd(7, 'SIGNAL_CLOSE').status, 'REALIZED');
  assert.equal(findFwd(10, 'SIGNAL_CLOSE').status, 'PENDING');
  assert.equal(findFwd(10, 'SIGNAL_CLOSE').price_return_pct, null);
  assert.equal(findFwd(20, 'SIGNAL_CLOSE').status, 'PENDING');

  // Verify premature 7D block when only 6 subsequent sessions exist
  const prematureCtx = Fwd.evaluateForwardReturnsForSnapshot(snap, {
    exchangeCalendar: cal.slice(0, 7),
    symbolBars: bars.slice(0, 7),
    benchmarks,
  });
  assert.equal(prematureCtx.rows.find((r) => r.horizon_sessions === 7 && r.ref_convention === 'SIGNAL_CLOSE').status, 'PENDING');
  assert.equal(prematureCtx.rows.find((r) => r.horizon_sessions === 7 && r.ref_convention === 'SIGNAL_CLOSE').price_return_pct, null);

  // Check manual ground-truth 7D SIGNAL_CLOSE calculations
  const f7Close = findFwd(7, 'SIGNAL_CLOSE');
  approx(f7Close.price_return_pct, 6.0, 1e-6);
  assert.equal(f7Close.total_return_pct, null, 'Total return must remain null when no adjClose or dividend schedule supplied');
  approx(f7Close.bench_nifty50_ret_pct, 2.0, 1e-6);
  approx(f7Close.excess_nifty50_pct, 4.0, 1e-6);
  approx(f7Close.bench_nifty500_ret_pct, 3.0, 1e-6);
  approx(f7Close.excess_nifty500_pct, 3.0, 1e-6);
  approx(f7Close.bench_sector_ret_pct, 4.5, 1e-6);
  approx(f7Close.excess_sector_pct, 1.5, 1e-6);

  const e7Close = findExc(7, 'SIGNAL_CLOSE');
  approx(e7Close.mfe_pct, 12.0, 1e-6);
  approx(e7Close.mae_pct, -5.0, 1e-6);
  approx(e7Close.return_capture_ratio, 0.5, 1e-6);
  approx(e7Close.adverse_to_favorable_ratio, 5 / 12, 1e-6);
  assert.equal(e7Close.sessions_to_mfe, 3);
  assert.equal(e7Close.sessions_to_mae, 2);
  assert.equal(e7Close.recovered_above_ref, 1);
  assert.equal(e7Close.sessions_to_recover, 1);
  assert.equal(e7Close.intraday_sequence_unknown, 1);

  // Check manual ground-truth 7D NEXT_OPEN_EXEC calculations (entry = 102)
  const f7Open = findFwd(7, 'NEXT_OPEN_EXEC');
  approx(f7Open.price_return_pct, ((106 / 102) - 1) * 100, 1e-6);
  const e7Open = findExc(7, 'NEXT_OPEN_EXEC');
  approx(e7Open.mfe_pct, ((112 / 102) - 1) * 100, 1e-6);
  approx(e7Open.mae_pct, ((95 / 102) - 1) * 100, 1e-6);
});

test('Phase 3: Corporate Action 2:1 Split + Cash Dividend accurately separates Price Return vs Total Return & detects Bhavcopy splits', () => {
  const cal = makeCalendar(10, '2025-04-01');
  // Ex-split 2:1 on cal[3] AND Rs 10/post-split-share cash dividend on cal[5]
  const rawBars = [
    { date: cal[0], o: 990, h: 1010, l: 980, c: 1000, prevClose: 990 },
    { date: cal[1], o: 1000, h: 1020, l: 995, c: 1010, prevClose: 1000 },
    { date: cal[2], o: 1010, h: 1040, l: 1005, c: 1040, prevClose: 1010 },
    { date: cal[3], o: 525, h: 540, l: 515, c: 530, prevClose: 520 }, // 2:1 ex-split day (520 * 2 = 1040!)
    { date: cal[4], o: 530, h: 550, l: 525, c: 540, prevClose: 530 },
    { date: cal[5], o: 540, h: 555, l: 535, c: 545, prevClose: 540 },
    { date: cal[6], o: 545, h: 560, l: 540, c: 550, prevClose: 545 },
    { date: cal[7], o: 550, h: 565, l: 542, c: 550, prevClose: 550 }, // post-split 550 == 1100 pre-split -> +10% price return!
  ];
  const actions = [
    { ex_date: cal[3], action_type: 'SPLIT', ratio_num: 2, ratio_den: 1, cash_dividend: 0 },
    { ex_date: cal[5], action_type: 'DIVIDEND', ratio_num: 1, ratio_den: 1, cash_dividend: 10 },
  ];
  const snap = { snapshot_id: 'sig_split_test', symbol: 'TESTSPLIT', signal_date: cal[0], instrument_type: 'EQUITY', benchmark_symbol: 'NIFTY 500' };

  const ctx = Fwd.evaluateForwardReturnsForSnapshot(snap, {
    exchangeCalendar: cal.slice(0, 8),
    symbolBars: rawBars,
    corporateActions: actions,
  });
  const r7 = ctx.rows.find((r) => r.horizon_sessions === 7 && r.ref_convention === 'SIGNAL_CLOSE');
  assert.equal(r7.corp_action_adjusted, 1);
  approx(r7.price_return_pct, 10.0, 1e-6, 'Split-adjusted Price Return');
  approx(r7.total_return_pct, 12.0, 1e-6, 'Split+Dividend Total Return (1100 + 20)/1000 - 1');

  // Verify automatic Bhavcopy prevClose split detection even WITHOUT explicit SPLIT action!
  const ctxFallback = Fwd.evaluateForwardReturnsForSnapshot(snap, {
    exchangeCalendar: cal.slice(0, 8),
    symbolBars: rawBars,
    corporateActions: [],
  });
  const r7Auto = ctxFallback.rows.find((r) => r.horizon_sessions === 7 && r.ref_convention === 'SIGNAL_CLOSE');
  approx(r7Auto.price_return_pct, 10.0, 1e-6, 'Auto Bhavcopy PREV_CLOSE split inference');
});

test('Phase 3: Suspended / Delisted stocks NEVER get silently interpolated or fabricated closes', () => {
  const cal = makeCalendar(25, '2025-05-01');
  const bars = [
    { date: cal[0], o: 99, h: 102, l: 98, c: 100, prevClose: 99 },
    { date: cal[1], o: 100, h: 105, l: 99, c: 103, prevClose: 100 },
    // cal[2]..cal[20] completely missing -> delisted after cal[1]!
  ];
  const snap = { snapshot_id: 'sig_delist', symbol: 'DEADCO', signal_date: cal[0], instrument_type: 'EQUITY', benchmark_symbol: 'NIFTY 500' };
  const ctx = Fwd.evaluateForwardReturnsForSnapshot(snap, {
    exchangeCalendar: cal,
    symbolBars: bars,
  });
  const r7 = ctx.rows.find((r) => r.horizon_sessions === 7 && r.ref_convention === 'SIGNAL_CLOSE');
  assert.equal(r7.status, 'DELISTED');
  assert.equal(r7.price_return_pct, null);
});

test('Phase 7, 8 & 9: Strict Chronological Purging, >=20D Embargo, & Honest Failure on Noise', () => {
  const cal = makeCalendar(160, '2024-01-02');
  // Deterministic PRNG for zero-alpha noise series
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const joined = [];
  for (let i = 0; i < 120; i++) {
    const score = Math.round((rand() - 0.5) * 140);
    // Pure zero-predictive random return slightly negative after friction!
    const ret7 = (rand() - 0.52) * 8;
    joined.push({
      snapshot: {
        snapshot_id: `sig_${i}`,
        symbol: `SYM${i % 10}`,
        signal_date: cal[i],
        stealth_score: score,
        flow_regime: score > 20 ? 'STEALTH_ACCUMULATION' : 'NEUTRAL',
      },
      fwd: {
        snapshot_id: `sig_${i}`,
        horizon_sessions: 7,
        ref_convention: 'SIGNAL_CLOSE',
        entry_date: cal[i],
        exit_date: cal[i + 7],
        price_return_pct: ret7,
        excess_nifty500_pct: ret7 - 0.25,
        status: 'REALIZED',
      },
    });
  }

  // Verify chronological split, purging, and embargo
  const part = Val.partitionAndPurgeDataset(joined, cal, { embargoSessions: 20 });
  assert.equal(part.status, 'OK');
  assert.ok(part.embargoedCount >= 20, `Expected >=20 embargoed obs across boundary, got ${part.embargoedCount}`);
  for (const t of part.train) {
    assert.ok(t.snapshot.signal_date <= part.boundaries.trainEndDate);
    assert.ok(t.fwd.exit_date < part.boundaries.valStartDate, 'Purging leaked overlapping Train exit into Validation!');
  }
  for (const v of part.validation) {
    assert.ok(v.snapshot.signal_date >= part.boundaries.valStartDate);
    assert.ok(v.fwd.exit_date < part.boundaries.testStartDate, 'Purging leaked overlapping Val exit into Test!');
  }
  for (const te of part.test) {
    assert.ok(te.snapshot.signal_date >= part.boundaries.testStartDate);
  }

  // Random zero-edge data MUST fail validation (never report VALIDATED on pure noise!)
  const noiseReport = Val.buildValidationReport(joined, cal, { horizon: 7 });
  assert.notEqual(noiseReport.verdict, 'VALIDATED', `Random noise must never pass OOS validation! Got ${noiseReport.verdict}`);

  // Small sample (N=10) MUST report NOT_YET_VALIDATED
  const tinyReport = Val.buildValidationReport(joined.slice(0, 10), cal, { horizon: 7 });
  assert.equal(tinyReport.verdict, 'NOT_YET_VALIDATED');
});

test('Phase 4, 9 & 11: Monotonic Signal Validation, Excursion Aggregator, & Leaderboard Equity/ETF Separation', () => {
  const cal = makeCalendar(220, '2024-01-02');
  let seed = 99;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const snaps = [];
  const fwds = [];
  const excs = [];
  const joined = [];

  for (let i = 0; i < 195; i++) {
    const score = i % 2 === 0 ? 75 : -45;
    const noise = (rand() - 0.5) * 6.5;
    const ret7 = (i % 2 === 0 ? 2.4 : -1.4) + noise;
    const snap = {
      snapshot_id: `sig_pos_${i}`,
      symbol: i % 15 === 0 ? 'NIFTYBEES' : `STOCK${i % 15}`,
      instrument_type: i % 15 === 0 ? 'ETF' : 'EQUITY',
      signal_date: cal[i],
      flow_regime: score > 0 ? 'CONVICTION_BREAKOUT' : 'DISTRIBUTION_WARNING',
      signal_class: score > 0 ? 'CONVICTION_BREAKOUT' : 'DISTRIBUTION_WARNING',
      stealth_score: score,
      accumulation_streak: score > 0 ? 3 : 0,
      delivery_pct: score > 0 ? 64 : 38,
      relative_turnover: 2.1,
      sector: 'IT',
      benchmark_symbol: 'NIFTY IT',
    };
    const fwd = {
      snapshot_id: snap.snapshot_id,
      horizon_sessions: 7,
      ref_convention: 'SIGNAL_CLOSE',
      entry_date: cal[i],
      exit_date: cal[i + 7],
      price_return_pct: ret7,
      excess_nifty500_pct: ret7 - 0.3,
      status: 'REALIZED',
    };
    const exc = {
      snapshot_id: snap.snapshot_id,
      horizon_sessions: 7,
      ref_convention: 'SIGNAL_CLOSE',
      mfe_pct: Math.max(0.5, ret7 + 1.8),
      mae_pct: Math.min(-0.4, ret7 - 2.2),
      sessions_to_mfe: 4,
      sessions_to_mae: 1,
      recovered_above_ref: ret7 > 0 ? 1 : 0,
      sessions_to_recover: 2,
      return_capture_ratio: ret7 / Math.max(0.5, ret7 + 1.8),
      adverse_to_favorable_ratio: Math.abs(Math.min(-0.4, ret7 - 2.2)) / Math.max(0.5, ret7 + 1.8),
      status: 'REALIZED',
    };
    snaps.push(snap);
    fwds.push(fwd);
    excs.push(exc);
    joined.push({ snapshot: snap, fwd, ex: exc });
  }

  const report = Val.buildValidationReport(joined, cal, { horizon: 7 });
  assert.equal(report.verdict, 'VALIDATED', `Expected VALIDATED on clean monotonic edge, got ${report.verdict}: ${report.reasons.join('; ')}`);
  assert.ok(report.walkForwardSummary.spearmanScoreVsRet.rho > 0.5);
  assert.ok(report.walkForwardSummary.calibration.brierSkillScore > 0.1);

  const highBucket = report.oosScoreCalibrationTable.find((b) => b.bucket === '60 to 80');
  const lowBucket = report.oosScoreCalibrationTable.find((b) => b.bucket === '-100 to -20');
  assert.ok(highBucket.meanCalibratedProbPct > lowBucket.meanCalibratedProbPct, 'Higher Stealth Score must map to strictly higher calibrated probability');

  // Verify Excursion Aggregator hit thresholds & Equity/ETF separation
  const sumEq = Exc.summarizeExcursions(snaps, fwds, excs, { instrumentType: 'EQUITY', horizon: 7 });
  const sumEtf = Exc.summarizeExcursions(snaps, fwds, excs, { instrumentType: 'ETF', horizon: 7 });
  assert.equal(sumEq.n, 182);
  assert.equal(sumEtf.n, 13);
  assert.ok(sumEq.mfe.hits.ge2Pct > 0);

  const lbEq = Fwd.buildForwardLeaderboard(snaps, fwds, { instrumentFilter: 'EQUITY', sortHorizon: 7 });
  const lbEtf = Fwd.buildForwardLeaderboard(snaps, fwds, { instrumentFilter: 'ETF', sortHorizon: 7 });
  assert.equal(lbEq.length, 182);
  assert.equal(lbEtf.length, 13);
  assert.ok(lbEq[0].horizons[7].priceReturnPct >= lbEq[1].horizons[7].priceReturnPct);
});

