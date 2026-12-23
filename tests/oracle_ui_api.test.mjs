import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const OracleService = require('../worker-src/oracle/oracle-service.cjs');

test('OracleService handles Optimize & Evaluate requests cleanly against real NSE history and enforces input validation', async () => {
  await assert.rejects(
    () => OracleService.runOracleRequest({ symbol: 'RELIANCE', capital: -100, maxPctLoss: 2 }),
    (err) => err.status === 400
  );

  const opt = await OracleService.runOracleRequest({
    symbol: 'RELIANCE',
    mode: 'optimize',
    capital: 500000,
    maxMonetaryLoss: 10000,
    maxPctLoss: 2,
    horizon: 10,
    brokerageMode: 'zero',
    slippageBps: 5,
    includeWalkForward: false,
  });

  assert.equal(opt.status, 'OK');
  assert.equal(opt.provenance.symbol, 'RELIANCE');
  assert.equal(opt.provenance.exchange, 'NSE');
  assert.ok(opt.provenance.barsCount > 1000);
  assert.ok(opt.result.primaryRecommendation.sizing.sizing.shares > 0);
  assert.equal(Object.keys(opt.result.profiles).length, 6);
  assert.ok(opt.result.primaryRecommendation.monteCarlo.primary.netHistogram.length >= 10);
  assert.ok(opt.result.primaryRecommendation.recentBars.length <= 65);
  assert.ok(opt.result.primaryRecommendation.qqPlot.length >= 10);

  const lv = opt.result.primaryRecommendation.sizing.levels;
  const evalResp = await OracleService.runOracleRequest({
    symbol: 'RELIANCE',
    mode: 'evaluate',
    capital: 500000,
    maxMonetaryLoss: 10000,
    maxPctLoss: 2,
    horizon: 10,
    entry: lv.entry,
    stop: lv.stop,
    target: lv.target,
    includeWalkForward: true,
  });
  assert.equal(evalResp.status, 'OK');
  assert.equal(evalResp.mode, 'evaluate');
  assert.ok(evalResp.walkForwardValidation.probabilityCalibration.splits.totalNonOverlapOosTrials >= 20);
});

test('Bundled Worker exposes /api/v2/oracle POST route and rejects invalid methods', async () => {
  const workerMod = await import('../dist/worker.js');
  const worker = workerMod.default;
  const mockEnv = {
    ASSETS: {
      fetch: async () => new Response('ok', { status: 200 }),
    },
  };

  // GET /api/v2/oracle must be blocked cleanly (403 read vs compute split)
  const getResp = await worker.fetch(new Request('https://equora-research.equora-public.workers.dev/api/v2/oracle'), mockEnv);
  assert.equal(getResp.status, 403);

  // POST /api/v2/oracle with valid payload returns 200 JSON
  const postResp = await worker.fetch(new Request('https://equora-research.equora-public.workers.dev/api/v2/oracle', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://equora-research.equora-public.workers.dev' },
    body: JSON.stringify({
      symbol: 'TCS',
      mode: 'optimize',
      capital: 500000,
      maxMonetaryLoss: 10000,
      maxPctLoss: 2,
      horizon: 10,
    }),
  }), mockEnv);
  assert.equal(postResp.status, 200);
  const data = await postResp.json();
  assert.equal(data.symbol, 'TCS');
  assert.equal(data.status, 'OK');
  assert.ok(fs.existsSync(new URL('../hosted-assets/oracle-workspace.js', import.meta.url)));
});
