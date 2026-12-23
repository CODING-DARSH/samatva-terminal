import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHmac } from 'node:crypto';
import worker from '../dist/worker.js';

const origin = 'https://equora-research.equora-public.workers.dev';
const baseEnv = {
  GOOGLE_CLIENT_ID: 'test.apps.googleusercontent.com',
  EQUORA_AUTH_KEY: 'ab'.repeat(32),
  EQUORA_OWNER_EMAIL: 'owner@example.com',
  EQUORA_UPSTOX_SESSION_SECRET: 'upstox-secret-key-for-testing-1234',
  EQUORA_FYERS_APP_ID: 'FYERSAPP123',
  EQUORA_FYERS_APP_SECRET: 'FYERSSECRET456',
  SAMATVA_KITE_COOKIE_SECRET: 'kite-cookie-secret-key-for-testing',
  ASSETS: {
    fetch: async (req) => new Response('asset:' + new URL(req.url).pathname, {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    }),
  },
};

function googleCookie(sub, name, ownerEmail) {
  const payload = Buffer.from(JSON.stringify({
    kind: 'session',
    aud: baseEnv.GOOGLE_CLIENT_ID,
    sub,
    name,
    ...(ownerEmail ? { ownerEmail } : {}),
    exp: Math.floor(Date.now() / 1000) + 300,
  })).toString('base64url');
  const sig = createHmac('sha256', Buffer.from(baseEnv.EQUORA_AUTH_KEY, 'hex')).update(payload).digest('base64url');
  return '__Host-equora-session=' + payload + '.' + sig;
}

async function sealBrokerCookie(cookieName, secretInput, purpose, payloadObj) {
  const enc = new TextEncoder();
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(purpose + '\0' + secretInput));
  const key = await crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = cookieName === '__Host-equora-upstox' ? undefined : enc.encode(cookieName);
  const cipher = await crypto.subtle.encrypt(
    aad ? { name: 'AES-GCM', iv, additionalData: aad } : { name: 'AES-GCM', iv },
    key,
    enc.encode(JSON.stringify(payloadObj)),
  );
  const b64 = (bytes) => Buffer.from(bytes).toString('base64url');
  return cookieName + '=' + b64(iv) + '.' + b64(new Uint8Array(cipher));
}

test('PWA cleanup endpoints & static shell headers disable stale caching across devices', async () => {
  for (const swPath of ['/sw.js', '/service-worker.js']) {
    const res = await worker.fetch(new Request(origin + swPath), baseEnv);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /javascript/);
    assert.equal(res.headers.get('cache-control'), 'no-cache, no-store, must-revalidate');
    const body = await res.text();
    assert.match(body, /unregister/);
  }
  for (const path of ['/', '/index.html', '/startup.js', '/manifest.webmanifest']) {
    const res = await worker.fetch(new Request(origin + path), baseEnv);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-cache, no-store, must-revalidate');
  }
});

test('Data Sources (/connections, /sources, broker /status) are accessible to unauthenticated and non-owner users and never expose secrets or fake status', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input) => {
    const url = typeof input === 'string' ? input : (input?.href || input?.url || String(input));
    if (url.includes('finance.yahoo.com')) {
      return Response.json({
        chart: {
          result: [{
            meta: { regularMarketPrice: 1315.4, regularMarketTime: Math.floor(Date.now() / 1000), currency: 'INR' },
            timestamp: [Math.floor(Date.now() / 1000) - 86400, Math.floor(Date.now() / 1000)],
            indicators: { quote: [{ open: [1300, 1310], high: [1310, 1320], low: [1295, 1305], close: [1302, 1315.4], volume: [1000, 1200] }] },
          }],
        },
      });
    }
    if (url.includes('nseindia.in/api/allIndices')) {
      return new Response('Forbidden', { status: 403 });
    }
    return new Response('Not found', { status: 404 });
  });

  const friendCookie = googleCookie('222222', 'Friend User');
  for (const headers of [{}, { cookie: friendCookie }]) {
    const connRes = await worker.fetch(new Request(origin + '/api/v2/connections', { headers }), baseEnv);
    assert.equal(connRes.status, 200);
    const body = await connRes.json();
    const raw = JSON.stringify(body);
    assert.doesNotMatch(raw, /FYERSSECRET456|upstox-secret-key|ab{10}|owner@example\.com/);
    assert.equal(body.isOwner, false);
    assert.ok(Array.isArray(body.providers) && body.providers.length >= 6);

    const yahooQ = body.providers.find((p) => p.id === 'yahoo-quotes');
    assert.equal(yahooQ.connected, true);
    assert.equal(yahooQ.verified, true);
    assert.ok(yahooQ.lastUpdated);

    const nse = body.providers.find((p) => p.id === 'nse-index');
    assert.equal(nse.connected, false);
    assert.equal(nse.verified, false);
    assert.match(nse.error || '', /403|unavailable/i);

    const upstoxP = body.providers.find((p) => p.id === 'upstox');
    assert.equal(upstoxP.connected, false);
    assert.equal(upstoxP.verified, false);

    assert.equal((await worker.fetch(new Request(origin + '/api/v2/sources', { headers }), baseEnv)).status, 200);
    assert.equal((await worker.fetch(new Request(origin + '/api/v2/upstox/status', { headers }), baseEnv)).status, 200);
    assert.equal((await worker.fetch(new Request(origin + '/api/v2/fyers/status', { headers }), baseEnv)).status, 200);
  }
});

test('Broker verification refuses connected status on rejected/expired tokens and enforces per-browser isolation', async (t) => {
  const ownerCookie = googleCookie('111111', 'Owner User', 'owner@example.com');
  const validUpstox = await sealBrokerCookie(
    '__Host-equora-upstox',
    baseEnv.EQUORA_UPSTOX_SESSION_SECRET,
    'equora/upstox/browser-session/v1',
    { token: 'upstox_token_valid_12345678901234567890', until: Date.now() + 86400000 },
  );
  const expiredKite = await sealBrokerCookie(
    '__Host-samatva-kite',
    baseEnv.SAMATVA_KITE_COOKIE_SECRET,
    'samatva/kite/session/v1',
    { apiKey: 'kitekey12345', accessToken: 'expiredtoken123456', userId: 'PRIV999', userName: 'Owner Private', until: Date.now() + 86400000 },
  );

  t.mock.method(globalThis, 'fetch', async (input) => {
    const url = typeof input === 'string' ? input : (input?.href || input?.url || String(input));
    if (url.includes('api.upstox.com/v3/market-quote/ltp')) {
      return Response.json({ status: 'success', data: { 'NSE_EQ:RELIANCE': { last_price: 1320.5 } } });
    }
    if (url.includes('api.kite.trade/user/profile')) {
      return Response.json({ status: 'error', error_type: 'TokenException', message: 'Invalid api_key or access_token.' }, { status: 403 });
    }
    if (url.includes('finance.yahoo.com')) {
      return Response.json({ chart: { error: { description: 'Rate limited' } } }, { status: 429 });
    }
    return new Response('Error', { status: 502 });
  });

  // Owner with verified Upstox + rejected Kite
  const ownerConn = await (await worker.fetch(new Request(origin + '/api/v2/connections', {
    headers: { cookie: [ownerCookie, validUpstox, expiredKite].join('; ') },
  }), baseEnv)).json();
  assert.equal(ownerConn.isOwner, true);
  assert.equal(ownerConn.providers.find((p) => p.id === 'upstox').connected, true);
  assert.equal(ownerConn.providers.find((p) => p.id === 'upstox').verified, true);
  const kiteState = ownerConn.providers.find((p) => p.id === 'kite');
  assert.equal(kiteState.connected, false);
  assert.equal(kiteState.verified, false);
  assert.match(kiteState.error || '', /expired|invalid/i);

  // Friend without cookies NEVER sees Owner's verified Upstox or Owner's userId
  const friendConn = await (await worker.fetch(new Request(origin + '/api/v2/connections'), baseEnv)).json();
  assert.equal(friendConn.providers.find((p) => p.id === 'upstox').connected, false);
  assert.doesNotMatch(JSON.stringify(friendConn), /PRIV999|Owner Private|upstox_token/);
});

test('Quotes API returns observedAt/serverTime and surfaces upstream errors instead of fabricating prices', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('Rate limited by upstream', { status: 429 }));
  const res = await worker.fetch(new Request(origin + '/api/v2/quotes?symbols=TCS'), baseEnv);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(Number.isSafeInteger(body.observedAt));
  assert.ok(body.serverTime);
  assert.equal(body.results.TCS.ok, false);
  assert.match(body.results.TCS.error, /429|unavailable|Retry/i);
});

test('Frontend shell exposes Data sources nav and uses AbortSignal-safe live fetch helper', () => {
  const html = fs.readFileSync(new URL('../hosted-assets/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /id="owner-navigation"[^>]*(?:hidden|display:\s*none)/i);
  assert.match(html, /href="#connections"[^>]*data-destination="connections"/);

  const ticker = fs.readFileSync(new URL('../hosted-assets/market-ticker.js', import.meta.url), 'utf8');
  assert.doesNotMatch(ticker, /AbortSignal\.timeout\(/);

  const startup = fs.readFileSync(new URL('../hosted-assets/startup.js', import.meta.url), 'utf8');
  assert.match(startup, /AbortSignal\.timeout=/);
  const mobile=fs.readFileSync(new URL('../worker-src/mobile.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(startup,/\.unregister\(/);
  assert.match(mobile,/serviceWorker\.register/);
  assert.match(mobile,/cache:'no-store'/);
  assert.doesNotMatch(mobile,/caches\.open/);
});
