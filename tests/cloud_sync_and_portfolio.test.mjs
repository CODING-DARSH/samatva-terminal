import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import worker from '../dist/worker.js';
import { routePortfolioBenchmarks, computeWindowReturn } from '../worker-src/lib/portfolio-benchmarks.mjs';
import {
  estimateLegCharges,
  syncZerodhaOrdersToLedger,
  parseZerodhaTradebookCSV,
  buildPortfolioLedger,
  collectBenchmarkWindows,
  appendTradeFill,
  loadLedger,
  LEDGER_KEY,
} from '../hosted-assets/portfolio-ledger.js';

function createMemoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

function createMockD1() {
  const rows = new Map();
  return {
    prepare(sql) {
      let args = [];
      return {
        bind(...params) {
          args = params;
          return this;
        },
        async first() {
          if (/SELECT payload/i.test(sql)) {
            return rows.get(args[0]) || null;
          }
          if (/INSERT INTO samatva_user_state/i.test(sql)) {
            const [userId, emailHash, payload, updatedAt] = args;
            const prev = rows.get(userId);
            const revision = prev ? prev.revision + 1 : 1;
            const row = { user_id: userId, email_hash: emailHash, payload, revision, updated_at: updatedAt };
            rows.set(userId, row);
            return row;
          }
          return null;
        },
        async run() {
          if (/INSERT INTO samatva_user_state/i.test(sql)) {
            const [userId, emailHash, payload, updatedAt] = args;
            const prev = rows.get(userId);
            const revision = prev ? prev.revision + 1 : 1;
            rows.set(userId, { user_id: userId, email_hash: emailHash, payload, revision, updated_at: updatedAt });
            return { success: true };
          }
          return { success: false };
        },
      };
    },
  };
}

test('Google D1 cloud-state sync requires auth, sanitizes keys, and persists across requests', async (t) => {
  const origin = 'https://equora-local.test';
  const db = createMockD1();
  const env = {
    GOOGLE_CLIENT_ID: 'test.apps.googleusercontent.com',
    EQUORA_AUTH_KEY: 'b2'.repeat(32),
    SAMATVA_DB: db,
  };
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig', alg: 'RS256' }] }),
  );

  // Anonymous request denied
  const anonGet = await worker.fetch(new Request(`${origin}/api/v2/cloud-state`), env);
  assert.equal(anonGet.status, 401);

  // Sign in with Google
  const chalRes = await worker.fetch(new Request(`${origin}/api/v2/auth/challenge`, { method: 'POST', headers: { origin } }), env);
  const { nonce } = await chalRes.json();
  const chalCookie = chalRes.headers.get('set-cookie').split(';')[0];
  const now = Math.floor(Date.now() / 1000);
  const pack = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const headerPayload = `${pack({ alg: 'RS256', kid: 'k1' })}.${pack({
    iss: 'https://accounts.google.com',
    aud: env.GOOGLE_CLIENT_ID,
    sub: '999999000111',
    name: 'Arjun Mehta',
    email: 'arjun@example.com',
    iat: now,
    exp: now + 120,
    nonce,
  })}`;
  const credential = `${headerPayload}.${sign('RSA-SHA256', Buffer.from(headerPayload), privateKey).toString('base64url')}`;

  const loginRes = await worker.fetch(
    new Request(`${origin}/api/v2/auth/google`, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', cookie: chalCookie },
      body: JSON.stringify({ credential }),
    }),
    env,
  );
  assert.equal(loginRes.status, 200);
  const loginJson = await loginRes.json();
  assert.ok(loginJson.expiresAt, 'google sign-in response includes ISO expiresAt');
  const sessionCookie = loginRes.headers.getSetCookie().find((x) => x.startsWith('__Host-equora-session=')).split(';')[0];

  // Empty state initially
  const emptyRes = await worker.fetch(new Request(`${origin}/api/v2/cloud-state`, { headers: { cookie: sessionCookie } }), env);
  assert.equal(emptyRes.status, 200);
  const emptyJson = await emptyRes.json();
  assert.equal(emptyJson.enabled, true);
  assert.equal(emptyJson.empty, true);

  // Reject incomplete saves atomically, then round-trip a valid first revision.
  const putState=(body)=>worker.fetch(new Request(origin+'/api/v2/cloud-state',{
    method:'PUT',headers:{origin,'content-type':'application/json',cookie:sessionCookie},body:JSON.stringify(body)
  }),env);
  assert.equal((await putState({state:{kv:{}}})).status,409);
  assert.equal((await putState({revision:0,state:{kv:{'untracked:evil':'drop-me'}}})).status,400);
  const putRes = await worker.fetch(
    new Request(`${origin}/api/v2/cloud-state`, {
      method: 'PUT',
      headers: { origin, 'content-type': 'application/json', cookie: sessionCookie },
      body: JSON.stringify({
        revision: emptyJson.revision,
        state: {
          version: 1,
          clientUpdatedAt: '2026-11-29T10:00:00.000Z',
          kv: {
            'aether:theme': 'aurora',
            'samatva:portfolio-ledger:v1': JSON.stringify({ version: 1, fills: [{ symbol: 'TCS', side: 'BUY', qty: 5, price: 3600, date: '2026-10-01' }] }),
            aetherV8Symbol: 'RELIANCE',
            'samatva:ticker-cache:v1': 'device only',
          },
        },
      }),
    }),
    env,
  );
  assert.equal(putRes.status, 200);
  const putJson = await putRes.json();
  assert.equal(putJson.saved, true);
  assert.equal(putJson.revision, 1);

  // Subsequent GET hydrates exact state from D1
  const loadRes = await worker.fetch(new Request(`${origin}/api/v2/cloud-state`, { headers: { cookie: sessionCookie } }), env);
  const loadJson = await loadRes.json();
  assert.equal(loadJson.empty, false);
  assert.equal(Object.keys(loadJson.state.kv).length, 3);
  assert.equal(loadJson.state.kv['aether:theme'], 'aurora');
  assert.equal(loadJson.state.kv.aetherV8Symbol, 'RELIANCE');
  assert.equal(loadJson.state.kv['untracked:evil'], undefined);
  assert.equal(loadJson.state.kv['samatva:ticker-cache:v1'],undefined);
});

test('FIFO portfolio ledger calculates statutory fees, auto-sync, CSV parsing & Nifty 50/500 alpha', async () => {
  const storage = createMemoryStorage();

  // 1. Statutory Indian fees check
  const cncBuy = estimateLegCharges({ side: 'BUY', product: 'CNC', qty: 10, price: 1000 });
  assert.equal(cncBuy.brokerage, 0);
  assert.equal(cncBuy.stt, 10);
  assert.equal(cncBuy.stampDuty, 1.5);
  assert.equal(cncBuy.dpCharge, 0);

  const cncSell = estimateLegCharges({ side: 'SELL', product: 'CNC', qty: 10, price: 1200 });
  assert.equal(cncSell.brokerage, 0);
  assert.equal(cncSell.stt, 12);
  assert.equal(cncSell.dpCharge, 15.34);

  const misBuy = estimateLegCharges({ side: 'BUY', product: 'MIS', qty: 100, price: 500 });
  assert.equal(misBuy.brokerage, 15); // 0.03% of 50,000 = 15 < 20
  assert.equal(misBuy.stt, 0);

  // 2. Append manual buy + Zerodha auto-sync idempotency
  appendTradeFill({ symbol: 'TCS', side: 'BUY', product: 'CNC', qty: 10, price: 3500, date: '2026-08-01' }, storage);
  appendTradeFill({ symbol: 'TCS', side: 'BUY', product: 'CNC', qty: 5, price: 3600, date: '2026-09-01' }, storage);

  const sync1 = syncZerodhaOrdersToLedger(
    [
      { orderId: 'K1001', symbol: 'TCS', side: 'SELL', product: 'CNC', qty: 12, filledQty: 12, price: 3900, status: 'COMPLETE', timestamp: '2026-10-15 11:22:00' },
      { orderId: 'K1002', symbol: 'INFY', side: 'BUY', product: 'CNC', qty: 10, filledQty: 0, price: 1500, status: 'CANCELLED', timestamp: '2026-10-15 11:25:00' },
    ],
    storage,
  );
  assert.equal(sync1.addedCount, 1);

  // Repeating same Zerodha order sync must NOT duplicate
  const sync2 = syncZerodhaOrdersToLedger(
    [{ orderId: 'K1001', symbol: 'TCS', side: 'SELL', product: 'CNC', qty: 12, filledQty: 12, price: 3900, status: 'COMPLETE', timestamp: '2026-10-15 11:22:00' }],
    storage,
  );
  assert.equal(sync2.addedCount, 0);

  // 3. Zerodha Tradebook CSV parse
  const csv = [
    'symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time',
    'RELIANCE,INE002A01018,2026-08-10,NSE,EQ,EQ,buy,false,20,1250.50,T1,ORD1,2026-08-10T10:05:00',
  ].join('\n');
  const parsedCsv = parseZerodhaTradebookCSV(csv);
  assert.equal(parsedCsv.length, 1);
  assert.equal(parsedCsv[0].symbol, 'RELIANCE');
  assert.equal(parsedCsv[0].side, 'BUY');
  assert.equal(parsedCsv[0].qty, 20);
  appendTradeFill(parsedCsv[0], storage);

  // 4. Matched benchmark calculation + FIFO attribution
  const fills = loadLedger(storage).fills;
  assert.ok(storage.getItem(LEDGER_KEY));

  const mockPublic = {
    async history(sym) {
      if (sym === 'NIFTY') {
        return {
          bars: [
            { t: Date.parse('2026-08-01T09:00:00Z'), c: 24000 },
            { t: Date.parse('2026-08-10T09:00:00Z'), c: 24200 },
            { t: Date.parse('2026-09-01T09:00:00Z'), c: 24600 },
            { t: Date.parse('2026-10-15T09:00:00Z'), c: 25200 },
            { t: Date.parse('2026-11-27T09:00:00Z'), c: 25800 },
          ],
        };
      }
      return {
        bars: [
          { t: Date.parse('2026-08-01T09:00:00Z'), c: 22000 },
          { t: Date.parse('2026-08-10T09:00:00Z'), c: 22100 },
          { t: Date.parse('2026-09-01T09:00:00Z'), c: 22500 },
          { t: Date.parse('2026-10-15T09:00:00Z'), c: 22880 },
          { t: Date.parse('2026-11-27T09:00:00Z'), c: 23320 },
        ],
      };
    },
  };
  const cache = new Map();
  const mockP = { cached: async (k, fn) => (cache.has(k) ? cache.get(k) : (cache.set(k, await fn()), cache.get(k))) };

  const preLedger = buildPortfolioLedger(fills, { TCS: 3950, RELIANCE: 1380 }, {}, '2026-11-27');
  const windows = collectBenchmarkWindows(preLedger, '2026-11-27');
  const bmRes = await routePortfolioBenchmarks({ windows }, mockPublic, mockP);
  const fullLedger = buildPortfolioLedger(fills, { TCS: 3950, RELIANCE: 1380 }, bmRes.results, '2026-11-27');

  // Expect 2 FIFO closed legs for TCS (10sh from Aug 1 @ 3500 + 2sh from Sep 1 @ 3600)
  assert.equal(fullLedger.closedTrades.length, 2);
  const augTrade = fullLedger.closedTrades.find((tr) => tr.buyDate === '2026-08-01');
  assert.equal(augTrade.qty, 10);
  assert.equal(augTrade.holdingDays, 75);
  assert.equal(augTrade.grossPnl, 4000);
  assert.ok(augTrade.charges > 0);
  assert.ok(augTrade.netPnl < 4000 && augTrade.netPnl > 3800);
  assert.equal(augTrade.nifty50Pct, 5); // 24000 -> 25200
  assert.equal(augTrade.nifty500Pct, 4); // 22000 -> 22880
  assert.ok(augTrade.alphaN500 > 6, 'TCS trade beat Nifty 500 by > 6 pp');

  // Expect remaining open lots: 3 TCS + 20 RELIANCE
  assert.equal(fullLedger.openHoldings.length, 2);
  assert.equal(fullLedger.summary.beatN500Count, 2);
  assert.ok(fullLedger.summary.overallBenchmark.alphaN500 > 0);

  // Weekend lookup lands safely on prior trading bar
  assert.equal(computeWindowReturn([{ d: '2026-11-20', c: 100 }, { d: '2026-11-27', c: 110 }], '2026-11-22', '2026-11-29'), 10);
});
