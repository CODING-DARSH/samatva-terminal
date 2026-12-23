import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const AI = require('../worker-src/singularity/singularity-ai.cjs');

function makeBars(n = 550, seed = 77) {
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const norm = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, rnd()))) * Math.cos(2 * Math.PI * rnd());
  const bars = [];
  let c = 1000;
  const t0 = Date.UTC(2022, 0, 1);
  for (let i = 0; i < n; i++) {
    const r = 0.0002 + 0.014 * norm();
    const o = c * Math.exp(r * 0.2);
    const cNew = c * Math.exp(r);
    bars.push({ t: t0 + i * 86400000, o, h: Math.max(o, cNew) * 1.007, l: Math.min(o, cNew) * 0.993, c: cNew, ac: cNew, v: 600000 });
    c = cNew;
  }
  return bars;
}

test('Read-only AI Research Intelligence tags epistemic classes, refuses order execution, and discloses LLM API fallback honestly', async () => {
  const bars = makeBars(550);
  const blocked = await AI.askResearchAssistant({
    symbol: 'RELIANCE',
    query: 'Please place order and buy now real shares of RELIANCE',
    bars,
  });
  assert.equal(blocked.status, 'BLOCKED_READ_ONLY');

  const rep = await AI.askResearchAssistant({
    symbol: 'RELIANCE',
    query: 'Explain regime, ML risk, indicators, and simulate paper execution',
    bars,
    benchmarkBars: bars,
  });
  assert.equal(rep.status, 'OK');
  assert.equal(rep.providerUsed, 'deterministic_tool_synth');
  assert.equal(rep.providerStatus, 'EXTERNAL_LLM_UNAVAILABLE_FALLBACK_ACTIVE');
  const cats = new Set(rep.claims.map((c) => c.category));
  for (const reqCat of ['VERIFIED_FACT', 'MATHEMATICAL_RESULT', 'STATISTICAL_PROBABILITY', 'INTERPRETATION', 'HYPOTHESIS', 'UNAVAILABLE_INFORMATION']) {
    assert.ok(cats.has(reqCat), `Missing required epistemic category ${reqCat}`);
  }
});

test('external ranking cannot add facts or change source labels',async t=>{
  const options={symbol:'RELIANCE',query:'indicators',bars:makeBars(360)};
  const expected=await AI.askResearchAssistant(options);
  let reply='[1,0]';
  t.mock.method(globalThis,'fetch',async (url,request)=>{
    assert.equal(new URL(url).search,'');
    assert.ok(request.headers['x-goog-api-key']);
    return Response.json({candidates:[{content:{parts:[{text:reply}]}}]});
  });
  const env={GEMINI_API_KEY:'test-fixture'};
  const reordered=await AI.askResearchAssistant({...options,env});
  assert.equal(reordered.providerUsed,'gemini_api');
  assert.deepEqual(reordered.claims,[expected.claims[1],expected.claims[0],...expected.claims.slice(2)]);
  reply='[0,"A fabricated claim"]';
  const fallback=await AI.askResearchAssistant({...options,env});
  assert.equal(fallback.providerUsed,'deterministic_tool_synth');
  assert.deepEqual(fallback.claims,expected.claims);
});
