import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBuyerLadder, precisionBattleLevels } from '../hosted-assets/chart-math.js';

test('buildBuyerLadder matches tight Nifty volatility-scaled spacing (not huge OI gaps)', () => {
  const lad = buildBuyerLadder({
    anchor: 25412,
    dailySigma: 210.3,
    confluences: [
      { value: 25800, weight: 3.0, source: 'Distant Call OI Wall', kind: 'oi' },
      { value: 25000, weight: 3.0, source: 'Distant Put OI Wall', kind: 'oi' },
    ],
    sigmaSource: 'ATM IV 13.1%',
  });
  assert.equal(lad.ce.length, 3);
  assert.equal(lad.pe.length, 3);
  // Compare closely to observed intraday ladder (25433-25476-25532 / 25391-25350-25305)
  assert.ok(Math.abs(lad.ce[0].price - 25433) <= 2, `CE1=${lad.ce[0].price}`);
  assert.ok(Math.abs(lad.ce[1].price - 25475) <= 2, `CE2=${lad.ce[1].price}`);
  assert.ok(Math.abs(lad.ce[2].price - 25528) <= 2, `CE3=${lad.ce[2].price}`);
  assert.ok(Math.abs(lad.pe[0].price - 25391) <= 2, `PE1=${lad.pe[0].price}`);
  assert.ok(Math.abs(lad.pe[1].price - 25349) <= 2, `PE2=${lad.pe[1].price}`);
  assert.ok(Math.abs(lad.pe[2].price - 25303) <= 2, `PE3=${lad.pe[2].price}`);
  // Distant ±400pt OI walls must NOT stretch the intraday ladder
  assert.ok(lad.ce[1].price - lad.ce[0].price < 60);
  assert.ok(lad.ce[2].price - lad.ce[1].price < 70);
  assert.ok(lad.pe[0].price - lad.pe[1].price < 60);
  assert.ok(lad.pe[1].price - lad.pe[2].price < 60);
});

test('buildBuyerLadder snaps gently to nearby confluence while preserving spacing', () => {
  const lad = buildBuyerLadder({
    anchor: 25412,
    dailySigma: 210,
    confluences: [
      { value: 25478, weight: 2.2, source: 'Camarilla H3', kind: 'camarilla' },
      { value: 25532, weight: 2.4, source: 'PDH', kind: 'session' },
      { value: 25350, weight: 2.0, source: 'Session Low', kind: 'session' },
    ],
  });
  assert.equal(lad.ce[1].price, 25478);
  assert.ok(lad.ce[1].references.includes('Camarilla H3'));
  assert.equal(lad.ce[2].price, 25532);
  assert.equal(lad.pe[1].price, 25350);
});

test('buildBuyerLadder scales proportionally for BANKNIFTY and individual stocks', () => {
  const bn = buildBuyerLadder({ anchor: 62700, dailySigma: 632 });
  assert.ok(bn.ce[0].price > 62700 && bn.ce[2].price > bn.ce[1].price && bn.ce[1].price > bn.ce[0].price);
  assert.ok(bn.pe[0].price < 62700 && bn.pe[2].price < bn.pe[1].price && bn.pe[1].price < bn.pe[0].price);

  const rel = buildBuyerLadder({ anchor: 1500, dailySigma: 22.5 });
  assert.ok(Math.abs(rel.ce[0].price - 1502.3) <= 0.2);
  assert.ok(Math.abs(rel.ce[1].price - 1506.8) <= 0.2);
  assert.ok(Math.abs(rel.pe[0].price - 1497.8) <= 0.2);
});

test('precisionBattleLevels computes ORB confirmation state and Anchor SL on intraday bars', () => {
  const baseMs = Date.parse('2026-12-23T03:45:00Z'); // 09:15 IST
  const bars = [
    { t: baseMs, o: 25400, h: 25420, l: 25390, c: 25410, v: 1000, atr: 30, sessionVWAP: 25405 },
    { t: baseMs + 15 * 60000, o: 25410, h: 25425, l: 25400, c: 25415, v: 1200, atr: 30, sessionVWAP: 25408 },
    { t: baseMs + 30 * 60000, o: 25415, h: 25455, l: 25412, c: 25450, v: 2000, atr: 30, sessionVWAP: 25415 },
    { t: baseMs + 45 * 60000, o: 25450, h: 25458, l: 25440, c: 25448, v: 1500, atr: 30, sessionVWAP: 25418 },
  ];
  const early = precisionBattleLevels(bars, 1, null);
  assert.equal(early.executionState.status, 'WAIT_ORB');
  const confirmed = precisionBattleLevels(bars, 2, { available: true, summary: { atmIV: 13.1 }, ceWalls: [], peWalls: [] });
  assert.equal(confirmed.executionState.orbHigh, 25425);
  assert.equal(confirmed.executionState.orbLow, 25390);
  assert.ok(['CE_CONFIRMED', 'EXTENDED_CE'].includes(confirmed.executionState.status));
  assert.equal(confirmed.executionState.stopLoss, confirmed.anchor);
});
