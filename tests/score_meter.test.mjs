import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreChecks, renderScoreMeter } from '../hosted-assets/score-meter.js';

test('scoreChecks requires ALL required aspects before emitting a score (default requireAll=true)', () => {
  const incomplete = scoreChecks([
    { label: 'Liquidity', status: 'clear' },
    { label: 'Event Risk', status: 'clear' },
    { label: 'Fundamentals', status: 'na' },
  ]);
  assert.equal(incomplete.score, null);
  assert.equal(incomplete.band, 'incomplete');
  assert.match(incomplete.label, /INCOMPLETE \(2\/3\)/);
  assert.deepEqual(incomplete.missing, ['Fundamentals']);

  // Structurally exempt aspects (e.g., cash-only F&O or Bank D/E) do NOT block scoring
  const withExempt = scoreChecks([
    { label: 'Liquidity', status: 'clear' },
    { label: 'Event Risk', status: 'clear' },
    { label: 'F&O', status: 'exempt' },
    { label: 'Extension', status: 'watch' },
  ]);
  assert.equal(withExempt.score, 83); // (100+100+50)/3
  assert.equal(withExempt.band, 'excellent');
  assert.equal(withExempt.exempt, 1);
  assert.equal(withExempt.available, 3);
  assert.equal(withExempt.requiredTotal, 3);
});

test('scoreChecks maps all 4 benchmark bands cleanly', () => {
  assert.equal(scoreChecks(['clear', 'clear', 'clear', 'watch']).band, 'excellent');
  assert.equal(scoreChecks(['clear', 'clear', 'watch', 'watch']).band, 'good');
  assert.equal(scoreChecks(['clear', 'watch', 'fail']).band, 'average');
  assert.equal(scoreChecks(['fail', 'high', 'watch']).band, 'weak');
  assert.equal(scoreChecks(['na', 'unknown']).label, 'INSUFFICIENT DATA');
});

test('renderScoreMeter shows missing aspects when incomplete and visual bar when complete', () => {
  const incHtml = renderScoreMeter(scoreChecks([{ label: 'Fundamentals', status: 'na' }, { label: 'Liquidity', status: 'clear' }]), 'TCS Benchmark');
  assert.match(incHtml, /INCOMPLETE/);
  assert.match(incHtml, /Fundamentals/);

  const okHtml = renderScoreMeter(scoreChecks(['clear', 'clear', 'watch']), 'TCS · Conviction Benchmark');
  assert.match(okHtml, /TCS · Conviction Benchmark/);
  assert.match(okHtml, /83/);
  assert.match(okHtml, /EXCELLENT/);
  assert.match(okHtml, /sm-marker/);
});
