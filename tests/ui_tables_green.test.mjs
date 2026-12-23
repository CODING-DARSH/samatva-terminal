import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { table, pctTone, signedTone, tone } from '../hosted-assets/ui.js';

test('ui helpers format positive values green, negative red, zero muted, and right-align units', () => {
  assert.equal(tone(1.2), 'positive');
  assert.equal(tone(0), 'muted');
  assert.equal(tone(-0.4), 'negative');
  assert.equal(tone(null), 'muted');

  const p = pctTone(2.5);
  assert.match(p.html, /^<span class="positive">\+2\.5%<\/span>$/);
  const n = pctTone(-1.25);
  assert.match(n.html, /^<span class="negative">-1\.25%<\/span>$/);
  const z = signedTone(0, 'σ', 2);
  assert.match(z.html, /^<span class="muted">0σ<\/span>$/);

  const html = table(
    ['Stock', 'Move', 'Value', 'Del Z', 'Exch Time'],
    [['RELIANCE', pctTone(1.5), '432.62 Cr', signedTone(3.2, 'σ', 2), '15:29 IST']],
  );
  assert.match(html, /<th scope="col">Stock<\/th>/);
  assert.match(html, /<th scope="col" class="num">Move<\/th>/);
  assert.match(html, /<th scope="col" class="num">Value<\/th>/);
  assert.match(html, /<th scope="col" class="num">Del Z<\/th>/);
  assert.match(html, /<th scope="col">Exch Time<\/th>/);
});

test('CSS tokens use pure emerald greens and omit legacy blue overrides', () => {
  const tokens = fs.readFileSync(new URL('../hosted-assets/abyss-tokens.css', import.meta.url), 'utf8');
  const workspaces = fs.readFileSync(new URL('../hosted-assets/abyss-workspaces.css', import.meta.url), 'utf8');

  assert.doesNotMatch(tokens, /#0B6B4B|#2DD4BF|#34C78E|#116948/i);
  assert.match(tokens, /--ab-bull:\s*#22C55E/);
  assert.match(tokens, /--ab-bull:\s*#15803D/);
  assert.match(tokens, /--ab-row-zebra:/);

  assert.doesNotMatch(workspaces, /\.amber\s*\{\s*color:\s*var\(--ab-derived\)/);
  assert.doesNotMatch(workspaces, /#5ea2ff/);
  assert.match(workspaces, /\.positive,\s*\.pos\s*\{\s*color:\s*var\(--ab-bull\)\s*!important;/);
  assert.match(workspaces, /\[data-breadth-indices\] table\s*\{\s*table-layout:\s*auto;/);
});
