import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';

const assets = path.resolve('hosted-assets');
const read = name => fs.readFileSync(path.join(assets, name), 'utf8');

test('quant-chart.js eliminates ResizeObserver sync loop, formats RVOL to 2dp, caches styles, and bounds trade cache', () => {
  const src = read('quant-chart.js');
  assert.doesNotMatch(src, /new ResizeObserver\(draw\)/);
  assert.match(src, /new ResizeObserver\(\(\) => \{ invalidateStyleCache\(\); queueDraw\(\); \}\)|new ResizeObserver\(\(\)=>\{invalidateStyleCache\(\);queueDraw\(\)\}\)/);
  assert.doesNotMatch(src, /String\(data\[i\]\.rvolStudy\)\+'×'/);
  assert.match(src, /num\((?:bar|data\[i\])\.rvolStudy,2\)\+'×'/);
  assert.match(src, /function cacheAuctionTrades/);
  assert.match(src, /importedAuctionTrades\.size>=3/);
  assert.match(src, /function readStyleTokens/);
});

test('pro.js saves complete chart templates, throttles daily quote polling, removes once:true on pivot, and retries in-place', () => {
  const src = read('pro.js');
  assert.match(src, /aether:chart-template:'\+frame/);
  assert.match(src, /_structureVersion:2/);
  assert.match(src, /_oscillator4/);
  // The timer checks the stream more often than the REST fallback can run.
  const cadence=src.match(/const pollMs=intraday\?(\d+):(\d+)/);
  assert.ok(cadence, 'Missing intraday and daily fallback limits');
  const [,intraday,daily]=cadence.map(Number);
  assert.ok(intraday>=2000 && intraday<daily && daily===5000);
  assert.match(src,/checking\|\|elapsed\+50<nextQuote\|\|\(!closed&&elapsed-lastStream<3000\)/);
  assert.match(src,/nextQuote=elapsed\+\(closed\?\(latest\?300000:60000\):connected\?pollMs:30000\)/);
  assert.doesNotMatch(src, /addEventListener\('equora-pivot',[^)]*\{once:true\}/);
  assert.doesNotMatch(src, /window\.location\.reload\(\)/);
});

test('data.js and terminal-workspaces.js support cross-tab sync, quota resilience, and all workspace routes', () => {
  const dataSrc = read('data.js');
  assert.match(dataSrc, /addEventListener\('storage'/);
  assert.match(dataSrc, /export async function pin\(sym\)\{await refreshWorkspace\(\)/);
  assert.match(dataSrc, /if\(body\.length>2000000\)throw new Error[\s\S]*try\{localStorage\.setItem\(browserKey\+':previous'/);

  const wsSrc = read('terminal-workspaces.js');
  for (const route of ['technicals', 'watch-quotes', 'benchmark', 'trade-planner', 'scenarios', 'rotation', 'connections', 'money-flow']) {
    assert.match(wsSrc, new RegExp(route));
  }
  assert.match(wsSrc, /document\.addEventListener\('pointerdown',outside\)/);
});

test('trade-planner, scenarios, quote-desk, stock-flow-desk, flow-history, and ui maintain persistence and cleanup', () => {
  assert.match(read('trade-planner.js'), /equora:trade-planner:v1/);
  assert.match(read('scenarios.js'), /equora:scenarios:v1/);
  assert.match(read('quote-desk.js'), /equora-watchlist/);
  assert.match(read('quote-desk.js'), /replaceState/);
  assert.match(read('stock-flow-desk.js'), /cleanup\?\.\(stop\)/);
  assert.match(read('flow-history.js'), /catch\{\s*try\{\s*localStorage\.setItem\(ivKey,JSON\.stringify\(rows\.slice\(-500\)\)\)/);
  assert.match(read('ui.js'), /href="#technicals\?symbol=/);
});
