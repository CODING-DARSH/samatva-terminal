import test from 'node:test';
import assert from 'node:assert/strict';

test('Zerodha Kite API routes enforce input hygiene, session sealing, and portfolio normalization', async () => {
  const workerMod = await import('../dist/worker.js');
  const worker = workerMod.default;
  const mockEnv = {
    EQUORA_AUTH_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    ASSETS: { fetch: async () => new Response('<html></html>', { status: 200, headers: { 'Content-Type': 'text/html' } }) },
  };
  const origin = 'https://equora-research.equora-public.workers.dev';

  // 1. CSP allows offsite Zerodha Kite basket submission cleanly
  const pageRes = await worker.fetch(new Request(origin + '/'), mockEnv);
  assert.match(pageRes.headers.get('Content-Security-Policy') || '', /form-action 'self' https:\/\/kite\.zerodha\.com/);

  // 2. /api/v2/kite/status returns disconnected safe status without secrets
  const statusRes = await worker.fetch(new Request(origin + '/api/v2/kite/status'), mockEnv);
  assert.equal(statusRes.status, 200);
  const status = await statusRes.json();
  assert.equal(status.connected, false);
  assert.equal(status.personalEnabled, true);
  assert.equal(status.callback, origin + '/api/v2/kite/callback');

  // 3. /api/v2/kite/portfolio requires valid sealed browser session cookie
  const portUnauth = await worker.fetch(new Request(origin + '/api/v2/kite/portfolio'), mockEnv);
  assert.equal(portUnauth.status, 401);
  const gttUnauth = await worker.fetch(new Request(origin + '/api/v2/kite/gtt'), mockEnv);
  assert.equal(gttUnauth.status, 401);

  // 4. /api/v2/kite/connect-session rejects invalid apiKey or cross-origin POST
  const badOrigin = await worker.fetch(new Request(origin + '/api/v2/kite/connect-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ apiKey: 'validkey1234', accessToken: 'validaccesstoken123456' }),
  }), mockEnv);
  assert.equal(badOrigin.status, 403);

  const badKey = await worker.fetch(new Request(origin + '/api/v2/kite/connect-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ apiKey: 'bad', accessToken: 'validaccesstoken123456' }),
  }), mockEnv);
  assert.equal(badKey.status, 400);

  // 5. Personal BYOK callback forwards validated request_token into #zerodha for 1-step sync
  const cbRes = await worker.fetch(new Request(origin + '/api/v2/kite/callback?action=login&status=success&request_token=reqTokenAbc123456'), mockEnv);
  assert.equal(cbRes.status, 303);
  assert.equal(cbRes.headers.get('Location'), origin + '/#zerodha?kite=token-ready&request_token=reqTokenAbc123456');

  // 6. Disconnect clears cookies cleanly
  const discRes = await worker.fetch(new Request(origin + '/api/v2/kite/disconnect', {
    method: 'POST',
    headers: { Origin: origin },
  }), mockEnv);
  assert.equal(discRes.status, 200);
  const disc = await discRes.json();
  assert.equal(disc.connected, false);
});

test('the secondary Zerodha slot connects, reads and disconnects independently', async (t) => {
  const { default: worker } = await import('../dist/worker.js');
  const env = { EQUORA_AUTH_KEY: 'test-seal-key' };
  const origin = 'https://example.test';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const user = options.headers.Authorization?.includes('second') ? 'SECOND' : 'FIRST';
    if (options.method === 'DELETE') return new Response(null, { status: 204 });
    let data;
    if (url.endsWith('/user/profile')) data = { user_id: user };
    else if (url.endsWith('/gtt/triggers')) data = [{
      id: 42, type: 'two-leg', status: 'active', updated_at: '2026-11-27 09:45:00', expires_at: '2027-11-27 09:45:00',
      condition: { tradingsymbol: user, exchange: 'NSE', trigger_values: [90, 115] },
      orders: [
        {transaction_type: 'SELL', quantity: 2, order_type: 'LIMIT', price: 89},
        {transaction_type: 'SELL', quantity: 2, order_type: 'LIMIT', price: 114},
      ],
    }];
    else if (url.endsWith('/portfolio/holdings')) data = [{ tradingsymbol: user, quantity: 2, last_price: 100 }];
    else if (url.endsWith('/portfolio/positions')) data = { net: [{tradingsymbol: 'OPT', exchange: 'NFO', quantity: -2, multiplier: 50, last_price: 100}], day: [] };
    else if (url.includes('/quote?')) {
      const symbols = new URL(url).searchParams.getAll('i');
      assert.deepEqual(symbols, ['NSE:' + user, 'NFO:OPT']);
      if (user === 'SECOND') return Response.json({ status: 'error', error_type: 'PermissionException' }, { status: 403 });
      const quoteTime = new Date(Date.now() + 19800000 - 30000).toISOString().slice(0, 19).replace('T', ' ');
      data = {
        ['NSE:' + user]: { last_price: 110, last_trade_time: quoteTime, ohlc: { close: 98 } },
        'NFO:OPT': { last_price: 95, last_trade_time: quoteTime },
      };
    }
    else data = [];
    return Response.json({ status: 'success', data });
  });
  const request = (path, options) => worker.fetch(new Request(origin + '/api/v2/kite/' + path, {
    method: options?.body || options?.method ? 'POST' : 'GET',
    headers: { Origin: origin, Cookie: options?.cookie || '', 'Content-Type': 'application/json' },
    body: options?.body ? JSON.stringify(options.body) : undefined,
  }), env);
  const primary = await request('connect-session', { body: { apiKey: 'primarykey1', accessToken: 'firstaccess0001' } });
  assert.equal(primary.status, 200);
  const first = primary.headers.get('Set-Cookie').split(';')[0];
  const secondary = await request('connect-session?account=secondary', {
    cookie: first, body: { apiKey: 'secondkey222', accessToken: 'secondaccess002' },
  });
  assert.equal(secondary.status, 200);
  const second = secondary.headers.get('Set-Cookie').split(';')[0];
  assert.match(second, /^__Host-samatva-kite-secondary=/);
  const cookie = first + '; ' + second;
  for (const [suffix, symbol] of [['','FIRST'],['?account=secondary','SECOND']]) {
    const response = await request('portfolio' + suffix, { cookie });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Set-Cookie'), null);
    const payload = await response.json();
    assert.equal(payload.user.userId, symbol);
    assert.equal(payload.holdings[0].symbol, symbol);
    assert.equal(payload.positionsNet[0].multiplier, 50);
    const gtt = await request('gtt' + suffix, { cookie });
    assert.equal(gtt.status, 200);
    assert.match(gtt.headers.get('Cache-Control'), /no-store/);
    const [trigger] = (await gtt.json()).items;
    assert.equal(trigger.symbol, symbol);
    assert.equal(trigger.type, 'two-leg');
    assert.deepEqual(trigger.legs.map(leg => [leg.trigger, leg.price]), [[90, 89], [115, 114]]);

    if (symbol === 'FIRST') {
      const mark = payload.marketQuotes['NSE:FIRST'];
      assert.equal(mark.price, 110);
      assert.equal(mark.previousClose, 98);
      assert.ok(Math.abs(Date.now() - Date.parse(mark.timestamp) - 30000) < 2000);
      assert.equal(payload.marketQuotes['NFO:OPT'].price, 95);
    } else {
      assert.deepEqual(payload.marketQuotes, {});
    }
  }
  const duplicate = await request('connect-session?account=secondary', {
    cookie, body: { apiKey: 'primarykey1', accessToken: 'firstaccess0001' },
  });
  assert.equal(duplicate.status, 409);
  const disconnect = await request('disconnect?account=secondary', { method: 'POST', cookie });
  assert.equal(disconnect.status, 200);
  assert.equal(disconnect.headers.getSetCookie().length, 1);
  assert.match(disconnect.headers.get('Set-Cookie'), /^__Host-samatva-kite-secondary=;/);
  assert.equal((await (await request('status', { cookie: first })).json()).connected, true);
  assert.equal((await (await request('status?account=secondary', { cookie: first })).json()).connected, false);
});
