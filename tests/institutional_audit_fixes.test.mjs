import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');

test('2027 calendar rollover: sector-intelligence & market-data do not freeze at 2026-12-31', () => {
  const cal = require('../worker-src/lib/sector-intelligence.cjs');
  assert.equal(cal.isVerifiedYear('2026'), true);
  assert.equal(cal.isVerifiedYear('2027'), false);
  assert.equal(cal.isSession('2027-01-04'), true, 'Monday 4 Jan 2027 should be a session (provisional)');
  assert.equal(cal.isSession('2027-01-26'), false, 'Republic Day 2027 should be closed');
  assert.equal(cal.isSession('2027-03-26'), false, 'Good Friday 2027 should be closed');
  assert.equal(cal.isSession('2027-01-02'), false, 'Saturday should be closed');

  const md = require('../worker-src/lib/market-data.cjs');
  assert.equal(md.exchangeFor('AAPL.US'), 'US');
  assert.equal(md.exchangeFor('US:NVDA'), 'US');
  assert.equal(md.exchangeFor('RELIANCE'), 'NSE');
  const s = md.session('2027-01-04', 'NSE');
  assert.equal(s.type, 'regular');
  assert.equal(s.provisional, true);
});

test('daily-cron schema parity & fetchRaw unwrapping', async () => {
  const schema = fs.readFileSync(path.join(root, 'worker-src/research/schema.sql'), 'utf8');
  assert.match(schema, /CREATE INDEX IF NOT EXISTS idx_rro_snap/i);
  assert.match(schema, /CREATE INDEX IF NOT EXISTS idx_rro_ref_h/i);
  assert.match(schema, /CREATE INDEX IF NOT EXISTS idx_rvr_lookup/i);
  assert.match(schema, /horizon_sessions/i);

  const cronSrc = fs.readFileSync(path.join(root, 'worker-src/research/daily-cron.mjs'), 'utf8');
  assert.doesNotMatch(cronSrc, /horizon_days\s*=\s*20/);
  assert.match(cronSrc, /horizon_sessions\s*=\s*20/);
  assert.match(cronSrc, /LIVE_EOD_CAPTURE/);
  assert.doesNotMatch(cronSrc, /b\.open\s*\?\?\s*b\.close/);

  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  const cols = db.prepare("PRAGMA table_info(research_forward_returns)").all().map(c => c.name);
  assert.ok(cols.includes('horizon_sessions'));
});

test('breakout-core removes hardcoded drift bias and uses fi.atr', () => {
  const src = fs.readFileSync(path.join(root, 'worker-src/breakout/breakout-core.cjs'), 'utf8');
  assert.doesNotMatch(src, /fi\.atr14/);
  assert.doesNotMatch(src, /\+0\.0007|\+0\.0005/);
  assert.match(src, /oosBrier/);
});

test('oracle-montecarlo shrinks drift and avoids circular modulo wrap', () => {
  const src = fs.readFileSync(path.join(root, 'worker-src/oracle/oracle-montecarlo.cjs'), 'utf8');
  assert.match(src, /mu\s*\*\s*0\.15/);
  assert.match(src, /cur \+ 1 >= nS/);
  assert.doesNotMatch(src, /cur\s*=\s*\(cur\s*\+\s*1\)\s*%\s*nS/);
  const optSrc = fs.readFileSync(path.join(root, 'worker-src/oracle/oracle-optimizer.cjs'), 'utf8');
  assert.match(optSrc, /cond\.allEvents/);
  const volSrc = fs.readFileSync(path.join(root, 'worker-src/oracle/oracle-volatility.cjs'), 'utf8');
  assert.match(volSrc, /0\.5\s*\*\s*Math\.min\(0\.5,\s*cumVarLn\)/);
});

test('conviction-math defaults missing macro to UNKNOWN and promotes valid heldOut', () => {
  const src = fs.readFileSync(path.join(root, 'worker-src/conviction/conviction-math.cjs'), 'utf8');
  assert.match(src, /const regimeState = !hasMacro\s*\?\s*'UNKNOWN'/);
  const { analyzeConvictionDossier } = require('../worker-src/conviction/conviction-math.cjs');
  const bars = [];
  let px = 100;
  for (let i = 0; i < 120; i++) {
    px *= 1 + (i % 5 === 0 ? -0.005 : 0.004);
    bars.push({ t: Date.parse('2026-01-01T09:15:00Z') + i * 86400000, o: px * 0.995, h: px * 1.01, l: px * 0.99, c: px, v: 100000 + i * 100 });
  }
  const res = analyzeConvictionDossier({ symbol: 'TESTEQ', dailyBars: bars, macro: null });
  assert.equal(res.available, true);
  assert.equal(res.regimeState, 'UNKNOWN');
});

test('company-profile FX parity and private-entry asset allowlist', () => {
  const cpSrc = fs.readFileSync(path.join(root, 'worker-src/lib/company-profile.mjs'), 'utf8');
  assert.match(cpSrc, /value\(converted\('net_debt_fq'\),\s*converted\('ebitda_ttm'\)\)/);
  assert.match(cpSrc, /value\(fcfVal,\s*marketCap,\s*100\)/);
  const peSrc = fs.readFileSync(path.join(root, 'worker-src/private-entry.mjs'), 'utf8');
  for (const name of ['samatva-surface', 'audit', 'signal', 'research-lab']) {
    assert.ok(peSrc.includes(name), `private-entry allowed regex missing ${name}`);
  }
  const abSrc = fs.readFileSync(path.join(root, 'worker-src/lib/account-broker.mjs'), 'utf8');
  assert.ok(abSrc.includes('conviction-scan'));
  assert.ok(abSrc.includes('conviction-dossier'));
});

test('frontend integrity: install.js stub exists, mojibake removed, bank KPIs present', () => {
  assert.ok(fs.existsSync(path.join(root, 'hosted-assets/install.js')));
  const ofSrc = fs.readFileSync(path.join(root, 'hosted-assets/original-financials.js'), 'utf8');
  assert.doesNotMatch(ofSrc, /Â·|â€¦/);
  const cpUi = fs.readFileSync(path.join(root, 'hosted-assets/company-profile.js'), 'utf8');
  assert.match(cpUi, /Bank Valuation/);
  assert.match(cpUi, /Bank Disclosures Not Supplied by Feed/);
  const mfUi = fs.readFileSync(path.join(root, 'hosted-assets/money-flow.js'), 'utf8');
  assert.doesNotMatch(mfUi, /data-research-validation|data-broker-research/);
  assert.match(mfUi, /import\('\/order-pressure\.js'\)/);
  const appUi = fs.readFileSync(path.join(root, 'hosted-assets/app.js'), 'utf8');
  assert.match(appUi, /'12345678l'/);
  assert.match(appUi, /samatva:active-symbol/);
  assert.match(appUi, /data-cb-choice/);
  assert.match(appUi, /data-motion-choice/);
});

test('all 6 upgrades: scoreboard gate, orthogonal pills, basket risk, bank parser, corp-action confidence, 2027 slot & triage', async () => {
  const { computeFilterScoreboard } = await import('../worker-src/lib/filter-scoreboard.mjs');
  const sb0 = computeFilterScoreboard([], { horizon: 20 });
  assert.equal(sb0.available, true);
  assert.equal(sb0.cohorts[0].gateStatus, 'COLLECTING_EVIDENCE');
  assert.equal(sb0.cohorts[0].n, 0);

  const synthetic = Array.from({ length: 45 }, (_, i) => ({
    symbol: 'SYM' + i,
    signal_date: '2026-06-' + String((i % 28) + 1).padStart(2, '0'),
    signal_class: i % 2 === 0 ? 'PULLBACK_RECLAIM' : 'BREAKOUT',
    flow_regime: 'STEALTH_ACCUMULATION',
    delivery_zscore: i % 2 === 0 ? 1.5 : 0.3,
    price_return_pct: i % 2 === 0 ? 4.2 : 1.0,
  }));
  const sb1 = computeFilterScoreboard(synthetic, { horizon: 20 });
  assert.equal(sb1.cohorts[0].n, 45);
  assert.equal(sb1.cohorts[0].gateStatus, 'BASELINE_POSITIVE');
  const del = sb1.cohorts.find(c => c.id === 'delivery_z');
  assert.equal(del.gateStatus, 'COLLECTING_EVIDENCE');

  const { classifyOrthogonal } = await import('../hosted-assets/orthogonal-pills.mjs');
  const pills = classifyOrthogonal({ rs63Pct: 18, setupClass: 'CONFIRMED_PULLBACK_RECLAIM', regimeState: 'RISK_ON' });
  assert.equal(pills.rs.label, 'Strong RS');
  assert.equal(pills.timing.label, 'Healthy Pullback');
  assert.equal(pills.regime.label, 'Open');

  const { analyzeBasketRisk } = await import('../hosted-assets/basket-risk.mjs');
  const risk = analyzeBasketRisk(
    [
      { symbol: 'A', sector: 'Banks', retSig: Array.from({ length: 25 }, (_, i) => ['d' + i, i % 2 ? 0.01 : -0.01]) },
      { symbol: 'B', sector: 'Banks', retSig: Array.from({ length: 25 }, (_, i) => ['d' + i, i % 2 ? 0.01 : -0.01]) },
      { symbol: 'C', sector: 'Banks' },
    ],
    { indiaVix: 22.4 }
  );
  assert.equal(risk.vixScale, 0.5);
  assert.equal(risk.overweightSectors.length, 1);
  assert.equal(risk.highCorrPairs.length, 1);

  const { parseBankDisclosures } = await import('../worker-src/lib/bank-metrics.mjs');
  const parsed = parseBankDisclosures('<div class="lv"><span>Gross NPA %</span><b>1.28%</b></div><div class="lv"><span>CASA Ratio</span><b>38.2%</b></div><div class="lv"><span>CRAR</span><b>18.7%</b></div>');
  assert.equal(parsed.metrics.gnpa, 1.28);
  assert.equal(parsed.metrics.casa, 38.2);
  assert.equal(parsed.metrics.crar, 18.7);
  assert.equal(parsed.metrics.nnpa, null);

  const { buildAdjustedPath } = require('../worker-src/research/corporate-adjuster.cjs');
  const adj = buildAdjustedPath(
    [{ date: '2026-01-01', o: 100, h: 102, l: 99, c: 100 }, { date: '2026-01-02', o: 50, h: 52, l: 49, c: 51 }],
    0,
    [{ ex_date: '2026-01-02', action_type: 'SPLIT', ratio_num: 2, ratio_den: 1 }]
  );
  assert.equal(adj[1].adjustmentConfidence, 'VERIFIED_ACTIONS');
  assert.equal(adj[1].verifiedActionsCount, 1);

  const cal = require('../worker-src/lib/sector-intelligence.cjs');
  assert.ok(cal.verified2027Holidays instanceof Set);
  assert.match(cal.PROVISIONAL_2027_NOTICE, /2027/);

  const appSrc = fs.readFileSync(path.join(root, 'hosted-assets/app.js'), 'utf8');
  assert.match(appSrc, /samatva:palette-reset-v2/);
  assert.match(appSrc, /samatva-quick-note/);
  const cpUi = fs.readFileSync(path.join(root, 'hosted-assets/company-profile.js'), 'utf8');
  assert.match(cpUi, /missingBank/);
  const boSrc = fs.readFileSync(path.join(root, 'hosted-assets/breakout-workspace.js'), 'utf8');
  assert.match(boSrc, /data-exp-lab/);
});
