import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SingService = require('../worker-src/singularity/singularity-service.cjs');

test('SingularityService executes full analyze, read-only AI ask_ai, and safe paper validation with liveMode blocked', async () => {
  await assert.rejects(
    () => SingService.runSingularityRequest({ symbol: 'RELIANCE', liveMode: true }),
    (e) => e.status === 403
  );

  const paperRes = await SingService.runSingularityRequest({
    action: 'validate_paper_order',
    symbol: 'RELIANCE',
    order: { clientOrderId: 'T-1', symbol: 'RELIANCE', side: 'BUY', shares: 10, limitPrice: 1300, stopPrice: 1240, targetPrice: 1400 },
  });
  assert.equal(paperRes.status, 'OK');
  assert.equal(paperRes.order.status, 'FILLED');

  const an = await SingService.runSingularityRequest({ action: 'analyze', symbol: 'RELIANCE', horizon: 10 });
  assert.equal(an.status, 'OK');
  assert.equal(an.indicators.status, 'OK');
  assert.equal(an.mlResearch.status, 'OK');
  assert.equal(an.paperReplay.reconciled, true);
  assert.equal(an.paperReplay.executionMode, 'SIMULATED_PAPER_ONLY');
  assert.equal(an.ai.providerUsed, 'deterministic_tool_synth');
});

test('Bundled Worker exposes /api/v2/singularity POST route and includes SINGULARITY modules in bundle', async () => {
  const workerMod = await import('../dist/worker.js');
  const worker = workerMod.default;
  const mockEnv = { ASSETS: { fetch: async () => new Response('ok', { status: 200 }) } };

  const res = await worker.fetch(new Request('https://equora-research.equora-public.workers.dev/api/v2/singularity', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://equora-research.equora-public.workers.dev' },
    body: JSON.stringify({ action: 'validate_paper_order', symbol: 'TCS', killSwitchAction: 'trigger' }),
  }), mockEnv);

  assert.equal(res.status, 200);
  const d = await res.json();
  assert.equal(d.state.killSwitchActive, true);
  assert.ok(fs.existsSync(new URL('../hosted-assets/singularity-workspace.js', import.meta.url)));
});
