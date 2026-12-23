import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { routeByokGemini, loadByokGemini } from '../worker-src/lib/byok-keys.mjs';

function makeMockDb() {
  const rows = new Map();
  return {
    rows,
    prepare(sql) {
      return {
        _args: [],
        bind(...args) { this._args = args; return this; },
        async run() {
          if (/INSERT INTO private_broker_link/i.test(sql)) {
            rows.set(this._args[0], { scope: this._args[0], sealed: this._args[1], expires: this._args[2] });
          } else if (/DELETE FROM private_broker_link/i.test(sql)) {
            rows.delete(this._args[0]);
          }
          return { success: true };
        },
        async first() {
          return rows.get(this._args[0]) || null;
        },
      };
    },
  };
}

test('BYOK Gemini key rejects invalid format and cross-origin requests', async () => {
  const env = { EQUORA_AUTH_KEY: randomBytes(32).toString('hex'), SAMATVA_DB: makeMockDb() };
  const badFmt = await routeByokGemini(new Request('https://app.test/api/v2/byok/gemini', {
    method: 'POST',
    headers: { Origin: 'https://app.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ apiKey: 'not-a-valid-key' }),
  }), env, 'scopeA', false);
  assert.equal(badFmt.status, 400);

  const xOrig = await routeByokGemini(new Request('https://app.test/api/v2/byok/gemini', {
    method: 'POST',
    headers: { Origin: 'https://evil.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ apiKey: 'AIza' + 'a'.repeat(35) }),
  }), env, 'scopeA', false);
  assert.equal(xOrig.status, 403);
});

test('BYOK Gemini key accepts newer non-AIza Google key formats when Google verifies 200', async () => {
  const env = { EQUORA_AUTH_KEY: randomBytes(32).toString('hex'), SAMATVA_DB: makeMockDb() };
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('{}', { status: 200 });
  const altKey = 'AQ.Ab8RN6TestModernGeminiKey_0123456789ABCDEF9999';
  try {
    const save = await routeByokGemini(new Request('https://app.test/api/v2/byok/gemini', {
      method: 'POST',
      headers: { Origin: 'https://app.test', 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: altKey }),
    }), env, 'scopeAlt', false);
    assert.equal(save.status, 200);
    const body = await save.json();
    assert.equal(body.configured, true);
    assert.equal(body.last4, '9999');
    assert.equal(await loadByokGemini(env, 'scopeAlt'), altKey);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('BYOK Gemini key encrypts per user scope and isolates User A from User B', async () => {
  const env = { EQUORA_AUTH_KEY: randomBytes(32).toString('hex'), SAMATVA_DB: makeMockDb(), GEMINI_API_KEY: 'AIzaOWNERSECRETKEY012345678901234567890' };
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('{}', { status: 200 });
  const fakeKey = 'AIzaTestKeyForUserA_1234567890abcdefWXYZ';
  try {
    const save = await routeByokGemini(new Request('https://app.test/api/v2/byok/gemini', {
      method: 'POST',
      headers: { Origin: 'https://app.test', 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: fakeKey }),
    }), env, 'scopeA', false);
    assert.equal(save.status, 200);
    const savedJson = await save.json();
    assert.equal(savedJson.configured, true);
    assert.equal(savedJson.last4, 'WXYZ');
    assert.ok(!JSON.stringify(savedJson).includes(fakeKey));

    // Stored ciphertext must NOT contain raw key
    const stored = env.SAMATVA_DB.rows.get('gemini:scopeA');
    assert.ok(stored.sealed && !stored.sealed.includes(fakeKey));

    // User A reads status (masked) & server loads decrypted key
    assert.equal(await loadByokGemini(env, 'scopeA'), fakeKey);
    const statusA = await (await routeByokGemini(new Request('https://app.test/api/v2/byok/gemini'), env, 'scopeA', false)).json();
    assert.equal(statusA.configured, true);
    assert.equal(statusA.last4, 'WXYZ');
    assert.equal(statusA.ownerServerKeyAvailable, false);

    // User B is completely isolated from User A and owner server key
    assert.equal(await loadByokGemini(env, 'scopeB'), null);
    const statusB = await (await routeByokGemini(new Request('https://app.test/api/v2/byok/gemini'), env, 'scopeB', false)).json();
    assert.equal(statusB.configured, false);
    assert.equal(statusB.last4, null);
    assert.equal(statusB.ownerServerKeyAvailable, false);

    // Owner sees ownerServerKeyAvailable = true
    const statusOwner = await (await routeByokGemini(new Request('https://app.test/api/v2/byok/gemini'), env, 'scopeOwner', true)).json();
    assert.equal(statusOwner.ownerServerKeyAvailable, true);

    // Delete wipes User A key cleanly
    const del = await routeByokGemini(new Request('https://app.test/api/v2/byok/gemini', {
      method: 'DELETE',
      headers: { Origin: 'https://app.test' },
    }), env, 'scopeA', false);
    assert.equal((await del.json()).configured, false);
    assert.equal(await loadByokGemini(env, 'scopeA'), null);
  } finally {
    globalThis.fetch = origFetch;
  }
});
