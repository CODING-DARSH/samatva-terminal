const kiteApi = 'https://api.kite.trade';
const kiteLogin = 'https://kite.zerodha.com/connect/login';
const sessionName = '__Host-samatva-kite';
const pendingName = '__Host-samatva-kite-pending';
const accountCookie = (account) => account === 'secondary' ? sessionName + '-secondary' : sessionName;
const marketOffset = 19800000;
const resetHour = 6 * 3600000;
const day = 86400000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const isLocalhost = (url) => url.hostname === 'localhost' || url.hostname === '127.0.0.1';
const secretOf = (env) => env?.SAMATVA_KITE_COOKIE_SECRET || env?.EQUORA_AUTH_KEY || env?.EQUORA_FYERS_APP_SECRET || '';
const serverOAuthKey = (env) => String(env?.SAMATVA_KITE_API_KEY || '').trim();
const serverOAuthSecret = (env) => String(env?.SAMATVA_KITE_API_SECRET || '').trim();
const oauthEnabled = (env) => Boolean(serverOAuthKey(env) && serverOAuthSecret(env));

function toBase64Url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
function fromBase64Url(value) {
  return Uint8Array.from(atob(String(value || '').replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
}
async function sha256Hex(text) {
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}
async function aesKey(env) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode('samatva/kite/session/v1\0' + secretOf(env)));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function seal(env, name, payload) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(name) },
    await aesKey(env),
    encoder.encode(JSON.stringify(payload)),
  );
  return toBase64Url(iv) + '.' + toBase64Url(new Uint8Array(encrypted));
}
async function unseal(request, env, name) {
  if (!secretOf(env)) return null;
  const pair = (request.headers.get('Cookie') || '').split(';').map((s) => s.trim()).find((s) => s.startsWith(name + '='));
  if (!pair || pair.length > 3950) return null;
  try {
    const [iv, data] = pair.slice(name.length + 1).split('.').map(fromBase64Url);
    if (!iv?.length || !data?.length) return null;
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: encoder.encode(name) },
      await aesKey(env),
      data,
    );
    const parsed = JSON.parse(decoder.decode(plain));
    return parsed && parsed.until > Date.now() ? parsed : null;
  } catch {
    return null;
  }
}

function nextKiteResetMs(now = Date.now()) {
  const ist = now + marketOffset;
  let cutoff = Math.floor(ist / day) * day + resetHour - marketOffset;
  if (cutoff <= now) cutoff += day;
  return cutoff;
}
function makeCookie(name, value, maxAgeSeconds, url) {
  const secure = url && isLocalhost(url) ? '' : '; Secure';
  return `${name}=${value}; Path=/${secure}; HttpOnly; SameSite=Lax; Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`;
}
function json(body, status = 200, cookies = []) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(JSON.stringify(body), { status, headers });
}
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

async function exchangeKiteSession(apiKey, requestToken, apiSecret) {
  const checksum = await sha256Hex(apiKey + requestToken + apiSecret);
  const body = new URLSearchParams({ api_key: apiKey, request_token: requestToken, checksum });
  let res;
  try {
    res = await fetch(kiteApi + '/session/token', {
      method: 'POST',
      headers: {
        'X-Kite-Version': '3',
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
        'User-Agent': 'SamatvaTerminal/1.0',
      },
      body: body.toString(),
      redirect: 'manual',
      signal: AbortSignal.timeout(9000),
    });
  } catch (e) {
    throw fail(e?.name === 'TimeoutError' ? 'Zerodha Kite timed out while validating your token.' : 'Could not reach Zerodha Kite API.', 502);
  }
  const payload = await res.json().catch(() => null);
  if (!res.ok || payload?.status !== 'success' || !payload?.data?.access_token) {
    const msg = payload?.message || 'Zerodha Kite rejected the request_token or API credentials. Check api_key, request_token (single-use), and api_secret.';
    throw fail(msg, res.status === 403 || res.status === 401 ? 401 : 502);
  }
  return payload.data;
}

async function fetchKiteGet(path, apiKey, accessToken, timeout = 8500) {
  let res;
  try {
    res = await fetch(kiteApi + path, {
      method: 'GET',
      headers: {
        'X-Kite-Version': '3',
        Authorization: `token ${apiKey}:${accessToken}`,
        Accept: 'application/json',
        'User-Agent': 'SamatvaTerminal/1.0',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(timeout),
    });
  } catch (e) {
    throw fail(e?.name === 'TimeoutError' ? `Zerodha Kite timed out on ${path}.` : `Could not reach Zerodha Kite on ${path}.`, 502);
  }
  const payload = await res.json().catch(() => null);
  if (res.status === 401 || res.status === 403 || payload?.error_type === 'TokenException') {
    throw fail('Zerodha Kite session expired or invalid. Please reconnect for today.', 401);
  }
  if (res.status === 429) throw fail('Zerodha Kite rate limit reached. Retry in a few seconds.', 429);
  if (!res.ok || payload?.status !== 'success') {
    throw fail(payload?.message || `Zerodha Kite returned an error on ${path}.`, 502);
  }
  return payload.data;
}

function kiteQuoteTime(value) {
  const text = String(value || '').trim();
  const iso = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(text)
    ? text.replace(' ', 'T') + '+05:30'
    : text;
  const at = Date.parse(iso);
  return at > 0 && at <= Date.now() + 60000 ? new Date(at).toISOString() : null;
}

async function kitePortfolioQuotes(rows, session) {
  const quotes = new Map();
  const keys = [...new Set(rows.map(row => row.exchange + ':' + row.symbol))];
  const batches = [];
  let query = new URLSearchParams();
  for (const key of keys) {
    if (query.size === 500 || query.toString().length + encodeURIComponent(key).length + 3 > 6800) {
      batches.push(query);
      query = new URLSearchParams();
    }
    query.append('i', key);
  }
  if (query.size) batches.push(query);
  const deadline = Date.now() + 7000;
  for (const batch of batches) {
    const started = Date.now();
    if (started >= deadline) break;
    let result;
    try {
      result = await fetchKiteGet('/quote?' + batch, session.apiKey, session.accessToken, Math.min(4500, deadline - started));
    } catch {
      // The Personal plan can read the account even when its market-data request is denied.
      break;
    }
    for (const key of batch.getAll('i')) {
      const row = result?.[key];
      const timestamp = kiteQuoteTime(row?.last_trade_time) || kiteQuoteTime(row?.timestamp);
      if (!(Number.isFinite(row?.last_price) && row.last_price > 0) || !timestamp) continue;
      quotes.set(key, {
        price: row.last_price, timestamp, source: 'Zerodha Kite',
        previousClose: Number.isFinite(row.ohlc?.close) && row.ohlc.close > 0 ? row.ohlc.close : null,
        providerType: 'broker',
      });
    }
    if (batch !== batches.at(-1) && Date.now() < deadline - 1050) {
      const remaining = 1050 - (Date.now() - started);
      if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
    } else break;
  }
  return quotes;
}

export async function kiteSession(request, env) {
  return unseal(request, env, sessionName);
}

function normalizePortfolio(holdingsRaw, positionsRaw, ordersRaw, marginsRaw) {
  const holdings = (Array.isArray(holdingsRaw) ? holdingsRaw : []).map((h) => {
    const qty = Number(h.quantity || 0) + Number(h.t1_quantity || 0);
    const avg = Number(h.average_price || 0);
    const ltp = Number(h.last_price || 0);
    const invested = avg * qty;
    const current = ltp * qty;
    const pnl = Number.isFinite(Number(h.pnl)) ? Number(h.pnl) : current - invested;
    const pnlPct = invested > 0 ? (pnl / invested) * 100 : null;
    const dayChg = Number(h.day_change || 0) * qty;
    return {
      symbol: String(h.tradingsymbol || '').toUpperCase(),
      exchange: h.exchange || 'NSE',
      isin: h.isin || '',
      product: h.product || 'CNC',
      qty,
      t1Qty: Number(h.t1_quantity || 0),
      collateralQty: Number(h.collateral_quantity || 0),
      avgPrice: avg,
      lastPrice: ltp,
      closePrice: Number(h.close_price || 0),
      invested,
      currentValue: current,
      pnl,
      pnlPct,
      dayPnl: dayChg,
      dayChangePct: Number.isFinite(Number(h.day_change_percentage)) ? Number(h.day_change_percentage) : null,
    };
  });

  const mapPos = (p) => {
    const qty = Number(p.quantity || 0);
    const buyVal = Number(p.buy_value || 0);
    const sellVal = Number(p.sell_value || 0);
    const pnl = Number(p.pnl ?? p.m2m ?? 0);
    return {
      symbol: String(p.tradingsymbol || '').toUpperCase(),
      exchange: p.exchange || 'NSE',
      product: p.product || 'MIS',
      qty,
      overnightQty: Number(p.overnight_quantity || 0),
      multiplier: Number(p.multiplier) > 0 ? Number(p.multiplier) : (['NSE','BSE'].includes(p.exchange) ? 1 : null),
      avgPrice: Number(p.average_price || 0),
      lastPrice: Number(p.last_price || 0),
      buyQty: Number(p.buy_quantity || 0),
      sellQty: Number(p.sell_quantity || 0),
      buyValue: buyVal,
      sellValue: sellVal,
      pnl,
      unrealised: Number(p.unrealised ?? pnl),
      realised: Number(p.realised ?? 0),
      m2m: Number(p.m2m ?? pnl),
    };
  };

  const positionsNet = (Array.isArray(positionsRaw?.net) ? positionsRaw.net : []).map(mapPos);
  const positionsDay = (Array.isArray(positionsRaw?.day) ? positionsRaw.day : []).map(mapPos);

  const orders = (Array.isArray(ordersRaw) ? ordersRaw : [])
    .slice()
    .sort((a, b) => String(b.order_timestamp || '').localeCompare(String(a.order_timestamp || '')))
    .slice(0, 60)
    .map((o) => ({
      orderId: o.order_id,
      symbol: String(o.tradingsymbol || '').toUpperCase(),
      exchange: o.exchange || 'NSE',
      side: o.transaction_type || '',
      orderType: o.order_type || '',
      variety: o.variety || 'regular',
      validity: o.validity || '',
      parentOrderId: o.parent_order_id || null,
      product: o.product || '',
      qty: Number(o.quantity || 0),
      filledQty: Number(o.filled_quantity || 0),
      price: Number(o.average_price || o.price || 0),
      triggerPrice: Number(o.trigger_price || 0),
      status: o.status || '',
      statusMessage: o.status_message || '',
      timestamp: o.order_timestamp || o.exchange_timestamp || '',
    }));

  const eq = marginsRaw?.equity || {};
  const availableCash = Number(eq.available?.live_balance ?? eq.available?.cash ?? eq.net ?? 0);
  const usedMargin = Number(eq.utilised?.debits ?? 0);

  const invested = holdings.reduce((s, h) => s + (Number.isFinite(h.invested) ? h.invested : 0), 0);
  const currentValue = holdings.reduce((s, h) => s + (Number.isFinite(h.currentValue) ? h.currentValue : 0), 0);
  const holdingsPnl = holdings.reduce((s, h) => s + (Number.isFinite(h.pnl) ? h.pnl : 0), 0);
  const holdingsDayPnl = holdings.reduce((s, h) => s + (Number.isFinite(h.dayPnl) ? h.dayPnl : 0), 0);
  const positionsPnl = positionsNet.reduce((s, p) => s + (Number.isFinite(p.pnl) ? p.pnl : 0), 0);
  const unrealised = positionsNet.reduce((s, p) => s + (Number.isFinite(p.unrealised) ? p.unrealised : 0), 0);
  const realised = positionsNet.reduce((s, p) => s + (Number.isFinite(p.realised) ? p.realised : 0), 0);

  return {
    summary: {
      holdingsCount: holdings.length,
      openPositionsCount: positionsNet.filter((p) => p.qty !== 0).length,
      totalPositionsCount: positionsNet.length,
      ordersCount: orders.length,
      invested,
      currentValue,
      holdingsPnl,
      holdingsPnlPct: invested > 0 ? (holdingsPnl / invested) * 100 : null,
      holdingsDayPnl,
      positionsPnl,
      unrealised,
      realised,
      availableCash,
      usedMargin,
    },
    holdings,
    positionsNet,
    positionsDay,
    orders,
    fetchedAt: new Date().toISOString(),
  };
}

export async function kiteConnectionSummary(request, env, url, { verify = false } = {}) {
  const account = url.searchParams.get('account') === 'secondary' ? 'secondary' : 'primary';
  const cookieName = accountCookie(account);
  const personalEnabled = Boolean(secretOf(env));
  const serverOAuth = oauthEnabled(env);
  const session = await unseal(request, env, cookieName);
  if (!session) {
    return {
      oauthEnabled: account === 'primary' && serverOAuth,
      personalEnabled,
      connected: false,
      verified: false,
      userId: null,
      userName: null,
      broker: null,
      expiresAt: null,
      apiStatus: personalEnabled ? 'Not signed in' : 'Cookie secret missing',
      error: personalEnabled ? null : 'Zerodha session sealing key is unavailable on server.',
    };
  }
  if (!verify) {
    return {
      oauthEnabled: account === 'primary' && serverOAuth,
      personalEnabled,
      connected: true,
      verified: false,
      userId: session.userId || null,
      userName: session.userName || null,
      broker: session.broker || 'ZERODHA',
      expiresAt: new Date(session.until).toISOString(),
      apiStatus: 'Session cookie present',
      error: null,
    };
  }
  const started = Date.now();
  try {
    const profile = await fetchKiteGet('/user/profile', session.apiKey, session.accessToken, 4500);
    return {
      oauthEnabled: account === 'primary' && serverOAuth,
      personalEnabled,
      connected: true,
      verified: true,
      userId: profile?.user_id || session.userId || null,
      userName: profile?.user_name || session.userName || null,
      broker: profile?.broker || session.broker || 'ZERODHA',
      expiresAt: new Date(session.until).toISOString(),
      lastUpdated: new Date().toISOString(),
      latencyMs: Date.now() - started,
      apiStatus: 'HTTP 200 · Verified',
      error: null,
    };
  } catch (err) {
    return {
      oauthEnabled: account === 'primary' && serverOAuth,
      personalEnabled,
      connected: false,
      verified: false,
      expired: err?.status === 401,
      userId: session.userId || null,
      userName: session.userName || null,
      broker: session.broker || 'ZERODHA',
      latencyMs: Date.now() - started,
      apiStatus: err?.status ? 'HTTP ' + err.status : 'Error',
      error: err?.message || 'Zerodha Kite verification failed.',
    };
  }
}

export async function routeKite(request, env, url, alternateQuotes) {
  const action = url.pathname.split('/').at(-1);
  const callback = url.origin + '/api/v2/kite/callback';
  const selected = url.searchParams.get('account');
  if (selected && !['primary', 'secondary'].includes(selected)) return json({ error: 'Unknown portfolio account.' }, 400);
  const account = selected || 'primary';
  const cookieName = accountCookie(account);
  const otherCookie = accountCookie(account === 'primary' ? 'secondary' : 'primary');
  const session = await unseal(request, env, cookieName);
  const personalEnabled = Boolean(secretOf(env));
  const serverOAuth = oauthEnabled(env);

  if (action === 'status' && request.method === 'GET') {
    const pubKey = String(session?.apiKey || env?.SAMATVA_KITE_PUBLISHER_KEY || serverOAuthKey(env) || '').trim();
    return json({
      oauthEnabled: account === 'primary' && serverOAuth,
      account,
      personalEnabled,
      publisherApiKey: pubKey,
      connected: Boolean(session),
      userId: session?.userId || null,
      userName: session?.userName || null,
      email: session?.email || null,
      broker: session?.broker || null,
      expiresAt: session ? new Date(session.until).toISOString() : null,
      callback,
    });
  }

  if (action === 'callback' && request.method === 'GET') {
    const reqToken = url.searchParams.get('request_token') || '';
    const status = url.searchParams.get('status') || '';
    const state = url.searchParams.get('state');
    if (!state || !serverOAuth || !personalEnabled) {
      if (status === 'success' && /^[A-Za-z0-9]{12,128}$/.test(reqToken)) {
        const p = new URLSearchParams({ kite: 'token-ready', request_token: reqToken });
        if (account === 'secondary') p.set('account', account);
        return new Response(null, { status: 303, headers: { Location: url.origin + '/#zerodha?' + p.toString(), 'Cache-Control': 'no-store' } });
      }
      return new Response(null, { status: 303, headers: { Location: url.origin + '/#zerodha?kite=not-configured', 'Cache-Control': 'no-store' } });
    }
    const pending = await unseal(request, env, pendingName);
    if (!pending || pending.state !== state || account !== 'primary') {
      return new Response(null, { status: 303, headers: { Location: url.origin + '/#zerodha?kite=expired', 'Cache-Control': 'no-store' } });
    }
    if (status !== 'success' || !/^[A-Za-z0-9]{12,128}$/.test(reqToken)) {
      return new Response(null, { status: 303, headers: { Location: url.origin + '/#zerodha?kite=declined', 'Cache-Control': 'no-store' } });
    }
    try {
      const data = await exchangeKiteSession(serverOAuthKey(env), reqToken, serverOAuthSecret(env));
      const other = await unseal(request, env, otherCookie);
      if (data.user_id && other?.userId === data.user_id) {
        return new Response(null, {
          status: 303,
          headers: { Location: url.origin + '/#zerodha?kite=duplicate-account', 'Cache-Control': 'no-store',
            'Set-Cookie': makeCookie(pendingName, '', 0, url) },
        });
      }
      const until = nextKiteResetMs();
      const sealed = await seal(env, sessionName, {
        apiKey: serverOAuthKey(env),
        accessToken: data.access_token,
        userId: data.user_id || '',
        userName: data.user_name || data.user_shortname || '',
        email: data.email || '',
        broker: data.broker || 'ZERODHA',
        until,
      });
      return new Response(null, {
        status: 303,
        headers: [
          ['Location', url.origin + '/#zerodha?kite=connected'],
          ['Cache-Control', 'no-store'],
          ['Set-Cookie', makeCookie(pendingName, '', 0, url)],
          ['Set-Cookie', makeCookie(sessionName, sealed, (until - Date.now()) / 1000, url)],
        ],
      });
    } catch {
      return new Response(null, {
        status: 303,
        headers: { Location: url.origin + '/#zerodha?kite=failed', 'Cache-Control': 'no-store', 'Set-Cookie': makeCookie(pendingName, '', 0, url) },
      });
    }
  }

  if (action === 'gtt' && request.method === 'GET') {
    if (!session) return json({error:'Connect Zerodha to view this account’s GTT orders.'},401);
    try {
      const data = await fetchKiteGet('/gtt/triggers', session.apiKey, session.accessToken);
      if (!Array.isArray(data)) throw fail('Kite did not return a GTT order book.',502);
      const amount = value => Number.isFinite(value) ? value : null;
      const items = data.map(row => {
        const condition = row.condition || {};
        const triggers = Array.isArray(condition.trigger_values) ? condition.trigger_values : [];
        return {
          id: row.id, symbol: condition.tradingsymbol || '', exchange: condition.exchange || '',
          type: row.type, state: row.status, updatedAt: row.updated_at || '', expiresAt: row.expires_at || '',
          legs: (Array.isArray(row.orders) ? row.orders : []).map((leg, index) => ({
            side: leg.transaction_type, quantity: amount(leg.quantity), orderType: leg.order_type,
            price: amount(leg.price), trigger: amount(triggers[index]),
            result: leg.result?.order_result?.status || leg.result?.status || null,
          })),
        };
      });
      return json({items, fetchedAt:new Date().toISOString()});
    } catch (error) {
      return json({error:error.message},error.status||502);
    }
  }

  if (action === 'portfolio' && request.method === 'GET') {
    if (!session) return json({ error: 'Connect your Zerodha Kite session to view live holdings and positions.' }, 401);
    const [hRes, pRes, oRes, mRes] = await Promise.allSettled([
      fetchKiteGet('/portfolio/holdings', session.apiKey, session.accessToken),
      fetchKiteGet('/portfolio/positions', session.apiKey, session.accessToken),
      fetchKiteGet('/orders', session.apiKey, session.accessToken),
      fetchKiteGet('/user/margins', session.apiKey, session.accessToken),
    ]);
    const expired = [hRes, pRes, oRes, mRes].find((r) => r.status === 'rejected' && r.reason?.status === 401);
    if (expired) {
      return json({ error: expired.reason.message }, 401, [makeCookie(cookieName, '', 0, url)]);
    }
    const allFailed = [hRes, pRes].every((r) => r.status === 'rejected');
    if (allFailed) {
      return json({ error: hRes.reason?.message || 'Unable to load Zerodha portfolio right now.' }, 502);
    }
    const normalized = normalizePortfolio(
      hRes.status === 'fulfilled' ? hRes.value : [],
      pRes.status === 'fulfilled' ? pRes.value : { net: [], day: [] },
      oRes.status === 'fulfilled' ? oRes.value : [],
      mRes.status === 'fulfilled' ? mRes.value : {},
    );
    const instruments = [...normalized.holdings, ...normalized.positionsNet, ...normalized.positionsDay]
      .filter(row => row.qty !== 0 && /^[A-Z]{2,8}$/.test(row.exchange) && row.symbol);
    const [quotes, alternate] = await Promise.all([
      kitePortfolioQuotes(instruments, session),
      instruments.length && alternateQuotes ? alternateQuotes(instruments).catch(() => new Map()) : new Map(),
    ]);
    for (const [key, quote] of alternate) {
      if (Date.parse(quote.timestamp) > (Date.parse(quotes.get(key)?.timestamp) || 0)) quotes.set(key, quote);
    }
    return json({
      ...normalized,
      marketQuotes: Object.fromEntries(quotes),
      ordersUnavailable: oRes.status === 'rejected',
      incomplete: [hRes, pRes, oRes, mRes].some(result => result.status === 'rejected'),
      user: { userId: session.userId, userName: session.userName, email: session.email, broker: session.broker },
      expiresAt: new Date(session.until).toISOString(),
    });
  }

  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return json({ error: 'Same-origin request required.' }, 403);

  if (action === 'disconnect') {
    if (session) {
      await fetch(`${kiteApi}/session/token?${new URLSearchParams({ api_key: session.apiKey, access_token: session.accessToken })}`, {
        method: 'DELETE',
        headers: { 'X-Kite-Version': '3' },
        signal: AbortSignal.timeout(4000),
      }).catch(() => {});
    }
    return json({ connected: false }, 200, [makeCookie(cookieName, '', 0, url)]);
  }

  if (action === 'connect') {
    if (account !== 'primary' || !serverOAuth || !personalEnabled) {
      return json({ error: 'Server Kite OAuth keys are not set. Use Personal API Key sync below instead.' }, 503);
    }
    const state = toBase64Url(crypto.getRandomValues(new Uint8Array(24)));
    const sealed = await seal(env, pendingName, { state, until: Date.now() + 600000 });
    const loginUrl = `${kiteLogin}?${new URLSearchParams({ v: '3', api_key: serverOAuthKey(env), redirect_params: `state=${state}` })}`;
    return json({ url: loginUrl }, 200, [makeCookie(pendingName, sealed, 600, url)]);
  }

  if (action === 'connect-session') {
    if (!personalEnabled) {
      return json({ error: 'Server session sealing key is unavailable.' }, 503);
    }
    const body = await request.json().catch(() => null);
    const apiKey = String(body?.apiKey || '').trim();
    const requestToken = String(body?.requestToken || '').trim();
    const apiSecret = String(body?.apiSecret || '').trim();
    let accessToken = String(body?.accessToken || '').trim();

    if (!/^[A-Za-z0-9]{8,64}$/.test(apiKey)) {
      return json({ error: 'Enter a valid Zerodha Kite API Key (8–64 alphanumeric chars).' }, 400);
    }

    let profile;
    if (requestToken && apiSecret) {
      if (!/^[A-Za-z0-9]{12,128}$/.test(requestToken) || apiSecret.length > 128) {
        return json({ error: 'Enter a valid request_token and api_secret from your Zerodha redirect.' }, 400);
      }
      const data = await exchangeKiteSession(apiKey, requestToken, apiSecret);
      accessToken = data.access_token;
      profile = data;
    } else if (accessToken) {
      if (!/^[A-Za-z0-9]{12,128}$/.test(accessToken)) {
        return json({ error: 'Enter a valid daily access_token (12–128 alphanumeric chars).' }, 400);
      }
      profile = await fetchKiteGet('/user/profile', apiKey, accessToken);
    } else {
      return json({ error: 'Provide either (request_token + api_secret) or access_token.' }, 400);
    }

    const until = nextKiteResetMs();
    const user = {
      apiKey,
      accessToken,
      userId: profile?.user_id || '',
      userName: profile?.user_name || profile?.user_shortname || '',
      email: profile?.email || '',
      broker: profile?.broker || 'ZERODHA',
      until,
    };
    const other = await unseal(request, env, otherCookie);
    if (user.userId && user.userId === other?.userId) {
      return json({ error: 'That Zerodha account is already connected in the other portfolio slot.' }, 409);
    }
    const sealed = await seal(env, cookieName, user);
    if (sealed.length > 3800) return json({ error: 'Kite session token exceeded cookie size limits.' }, 400);
    return json(
      {
        connected: true,
        apiKey,
        userId: user.userId,
        userName: user.userName,
        email: user.email,
        broker: user.broker,
        expiresAt: new Date(until).toISOString(),
      },
      200,
      [makeCookie(cookieName, sealed, (until - Date.now()) / 1000, url)],
    );
  }

  return json({ error: 'Unknown Zerodha action.' }, 404);
}
