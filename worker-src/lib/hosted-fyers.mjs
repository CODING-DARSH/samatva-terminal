import Intraday from './intraday.cjs';
const origin = 'https://equora-research.equora-public.workers.dev';
export const callback = origin + '/api/v2/fyers/callback';
const broker = 'https://api-t1.fyers.in';
const pendingName = '__Host-equora-fyers-pending';
const sessionName = '__Host-equora-fyers';
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const marketOffset = 19800000;
const expiryHour = 23400000;
const day = 86400000;

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
function decode(value) {
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
}
function configured(env, url) {
  return url.origin === origin && Boolean(env.EQUORA_FYERS_APP_ID && env.EQUORA_FYERS_APP_SECRET);
}
async function key(env) {
  const input = encoder.encode('equora/fyers/session/v1\0' + env.EQUORA_FYERS_APP_SECRET);
  return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', input), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function seal(env, name, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:encoder.encode(name)}, await key(env), encoder.encode(JSON.stringify(value)));
  return encode(iv) + '.' + encode(new Uint8Array(data));
}
async function unseal(request, env, name) {
  const pair = (request.headers.get('Cookie') || '').split(';').map(s => s.trim()).find(s => s.startsWith(name + '='));
  if (!pair || pair.length > 3900) return null;
  try {
    const [iv, data] = pair.slice(name.length + 1).split('.').map(decode);
    const plain = await crypto.subtle.decrypt({name:'AES-GCM', iv, additionalData:encoder.encode(name)}, await key(env), data);
    const value = JSON.parse(decoder.decode(plain));
    return value.app === env.EQUORA_FYERS_APP_ID && value.until > Date.now() ? value : null;
  } catch { return null; }
}
function cookie(name, value, seconds) {
  return name + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + Math.max(0, Math.floor(seconds));
}
function respond(data, status = 200, cookies = []) {
  const headers = new Headers({'Content-Type':'application/json', 'Cache-Control':'no-store', 'Referrer-Policy':'no-referrer', 'X-Content-Type-Options':'nosniff'});
  for (const value of cookies) headers.append('Set-Cookie', value);
  return new Response(JSON.stringify(data), {status, headers});
}
function finish(result, session, diagnostic = {}) {
  const params = new URLSearchParams({fyers:result});
  if (diagnostic.http) params.set('http', String(diagnostic.http));
  if (Number.isInteger(diagnostic.code) && Math.abs(diagnostic.code) < 10000) params.set('code', String(diagnostic.code));
  const headers = new Headers({Location:origin + '/#connections?' + params, 'Cache-Control':'no-store', 'Referrer-Policy':'no-referrer'});
  headers.append('Set-Cookie', cookie(pendingName, '', 0));
  if (session) headers.append('Set-Cookie', session);
  return new Response(null, {status:303, headers});
}
function exchangeFailure(http, data) {
  const message = typeof data?.message === 'string' ? data.message : '';
  if (/app.?id.?hash|app.?secret|invalid app.?id/i.test(message)) return 'credentials';
  if (/redirect.*mismatch/i.test(message)) return 'redirect';
  if (data?.code === -437 || /(?:invalid|expired).*(?:auth|authorization) code/i.test(message)) return 'invalid-code';
  if (http === 429 || data?.code === -429) return 'rate-limit';
  if (http === 403) return 'provider-block';
  if (http >= 500 || !data) return 'provider-response';
  return 'failed';
}
export async function sessionFor(request, env, url) {
  return configured(env, url) ? unseal(request, env, sessionName) : null;
}
export async function verifyFyersSession(request, env, url) {
  const enabled = configured(env, url);
  if (!enabled) {
    return { enabled: false, connected: false, verified: false, apiStatus: 'Server OAuth not configured', error: 'FYERS OAuth app credentials are not configured on the server.', callback };
  }
  const session = await sessionFor(request, env, url);
  if (!session) {
    return { enabled: true, connected: false, verified: false, apiStatus: 'Not signed in', error: null, callback };
  }
  const started = Date.now();
  try {
    const result = await fetch(broker + '/data/quotes?' + new URLSearchParams({ symbols: 'NSE:NIFTY50-INDEX' }), {
      headers: { Authorization: session.app.trim() + ':' + session.token }, redirect: 'error', signal: AbortSignal.timeout(4500)
    });
    const data = await result.json().catch(() => null);
    if (result.status === 401 || result.status === 403) {
      return { enabled: true, connected: false, verified: false, expired: true, latencyMs: Date.now() - started, apiStatus: 'HTTP ' + result.status, error: 'FYERS rejected this browser session. Reconnect FYERS in Data Sources.', callback };
    }
    const ok = result.ok && data?.s === 'ok' && Array.isArray(data.d) && data.d[0]?.v?.lp > 0;
    if (!ok) {
      return { enabled: true, connected: false, verified: false, latencyMs: Date.now() - started, apiStatus: 'HTTP ' + result.status + ' · unverified', error: data?.message || 'FYERS did not return a valid quote during live verification.', callback };
    }
    return { enabled: true, connected: true, verified: true, expiresAt: new Date(session.until).toISOString(), lastUpdated: new Date().toISOString(), latencyMs: Date.now() - started, apiStatus: 'HTTP 200 · Verified', error: null, callback };
  } catch (error) {
    return { enabled: true, connected: false, verified: false, latencyMs: Date.now() - started, apiStatus: error?.name === 'TimeoutError' ? 'Timeout' : 'Error', error: error?.message || 'Could not reach FYERS API.', callback };
  }
}
export async function routeFyers(request, env, url) {
  const action = url.pathname.split('/').at(-1);
  const enabled = configured(env, url);
  if (action === 'status' && request.method === 'GET') {
    if (url.searchParams.get('verify') === '1') return respond(await verifyFyersSession(request, env, url));
    const session = await sessionFor(request, env, url);
    return respond({enabled, connected:Boolean(session), expiresAt:session ? new Date(session.until).toISOString() : null, callback});
  }
  if (!enabled) return respond({error:'Hosted FYERS needs a registered app and its Cloudflare credentials.'}, 503);
  if (action === 'callback' && request.method === 'GET') {
    const pending = await unseal(request, env, pendingName);
    const code = url.searchParams.get('auth_code');
    if (!pending || pending.state !== url.searchParams.get('state')) return finish('expired');
    if (!code || code.length > 5000) return finish('declined');
    try {
      const hash = await crypto.subtle.digest('SHA-256', encoder.encode(env.EQUORA_FYERS_APP_ID.trim() + ':' + env.EQUORA_FYERS_APP_SECRET.trim()));
      const appIdHash = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
      const result = await fetch(broker + '/api/v3/validate-authcode', {
        method:'POST', headers:{'Content-Type':'application/json',Accept:'application/json','User-Agent':'Equora/1.0'}, redirect:'manual',
        body:JSON.stringify({grant_type:'authorization_code', appIdHash, code}),
        signal:AbortSignal.timeout(12000)
      });
      const data = await result.json().catch(()=>null);
      if (!result.ok || data?.s !== 'ok' || typeof data.access_token !== 'string' || !data.access_token) {
        return finish(exchangeFailure(result.status,data),null,{http:result.status,code:data?.code});
      }
      if (data.access_token.length > 2800) return finish('session-size');
      const now = Date.now(), indianTime = now + marketOffset;
      let cutoff = Math.floor(indianTime / day) * day + expiryHour - marketOffset;
      if (cutoff <= now) cutoff += day;
      const value = await seal(env, sessionName, {app:env.EQUORA_FYERS_APP_ID, token:data.access_token, until:cutoff});
      if (value.length > 3700) return finish('session-size');
      return finish('connected', cookie(sessionName, value, (cutoff - now) / 1000));
    } catch (error) { return finish(error.name==='TimeoutError'?'timeout':'exchange-unavailable'); }
  }
  if (request.method !== 'POST' || request.headers.get('Origin') !== origin) return respond({error:'Use the Equora connections page.'}, 403);
  if (action === 'disconnect') return respond({connected:false}, 200, [cookie(sessionName, '', 0), cookie(pendingName, '', 0)]);
  if (action !== 'connect') return respond({error:'Unknown FYERS action.'}, 404);
  const state = encode(crypto.getRandomValues(new Uint8Array(24)));
  const value = await seal(env, pendingName, {app:env.EQUORA_FYERS_APP_ID, state, until:Date.now() + 600000});
  const query = new URLSearchParams({client_id:env.EQUORA_FYERS_APP_ID.trim(), redirect_uri:callback, response_type:'code', state});
  return respond({url:broker + '/api/v3/generate-authcode?' + query}, 200, [cookie(pendingName, value, 600)]);
}

const indexCodes = {NIFTY:'NSE:NIFTY50-INDEX', BANKNIFTY:'NSE:NIFTYBANK-INDEX', SENSEX:'BSE:SENSEX-INDEX', INDIA_VIX:'NSE:INDIAVIX-INDEX'};
function brokerSymbol(symbol) {
  return indexCodes[symbol] || 'NSE:' + symbol + '-EQ';
}
export async function fyersHistory(symbol, frame, range, session) {
  const {size,providerSize,days} = Intraday.intradayRequest(frame,range);
  const aggregateHourly = Intraday.hasShortHourlyClose(size);
  const minutes = aggregateHourly ? 15 : providerSize;
  const now = Date.now(), end = Math.floor(now / 1000) - minutes * 60;
  const maxChunkDays = minutes >= 60 ? 95 : 90;
  const targetStart = end - days * 86400;
  const chunkRanges = [];
  for (let cursorEnd = end; cursorEnd > targetStart; ) {
    const chunkStart = Math.max(targetStart, cursorEnd - maxChunkDays * 86400);
    chunkRanges.push([chunkStart, cursorEnd]);
    cursorEnd = chunkStart - 1;
  }
  const byTime = new Map();
  let gotAny = false;
  for (const [rangeFrom, rangeTo] of chunkRanges) {
    const query = new URLSearchParams({symbol:brokerSymbol(symbol),resolution:String(minutes),date_format:'0',
      range_from:String(rangeFrom),range_to:String(rangeTo),cont_flag:'0'});
    const response = await fetch(broker + '/data/history?' + query, {
      headers:{Authorization:session.app.trim() + ':' + session.token}, redirect:'error', signal:AbortSignal.timeout(9000)
    });
    if (response.status === 401 || response.status === 403) throw Object.assign(Error('FYERS rejected this session. Reconnect FYERS in Data Connections.'), {status:401});
    const payload = await response.json();
    if ([-8,-15,-16,-17].includes(payload?.code)&&/token|authoriz|authentic|session/i.test(payload?.message||'')) {
      throw Object.assign(Error('FYERS rejected this session. Reconnect FYERS in Data Connections.'),{status:401});
    }
    if (!response.ok || payload.s !== 'ok' || !Array.isArray(payload.candles)) {
      if (!gotAny) throw Error('FYERS did not return intraday candles for this symbol and interval.');
      continue;
    }
    gotAny = true;
    for (const candle of payload.candles) {
      if (!Array.isArray(candle)) continue;
      const [seconds,o,h,l,c,v] = candle, t = seconds * 1000;
      if (![seconds,o,h,l,c].every(Number.isFinite) || t <= 0 || t > end * 1000 || l <= 0 || l > Math.min(o,c) || h < Math.max(o,c)) continue;
      byTime.set(t,{t,o,h,l,c,v:Number.isFinite(v) && v >= 0 ? v : null});
    }
  }
  const rows=[...byTime.values()].sort((a,b)=>a.t-b.t);
  if(frame==="m3")return Intraday.sessionBars(rows,size,minutes,days,now).bars;
  return aggregateHourly ? Intraday.sessionBars(rows,size,minutes,days,now,{shortClose:true}).bars : rows;
}
export async function fyersQuotes(symbols, session) {
  if (!session || !symbols.length) return new Map();
  try {
    const lookup = new Map(symbols.map(symbol => [brokerSymbol(symbol), symbol]));
    const result = await fetch(broker + '/data/quotes?' + new URLSearchParams({symbols:[...lookup.keys()].join(',')}), {
      headers:{Authorization:session.app.trim() + ':' + session.token}, redirect:'error', signal:AbortSignal.timeout(4500)
    });
    if (result.status === 401 || result.status === 403) throw Object.assign(Error('FYERS rejected this session. Reconnect FYERS in Data Connections.'), {status:401});
    if (!result.ok) return new Map();
    const data = await result.json(), rows = new Map();
    for (const row of data.d || []) {
      const symbol = lookup.get(row.n), v = row.v;
      if (!symbol || row.s !== 'ok' || !(v?.lp > 0)) continue;
      const stamp = Number(v.tt);
      rows.set(symbol, {symbol,price:Number(v.lp),pct:Number.isFinite(v.chp)?v.chp:null,change:Number.isFinite(v.ch)?v.ch:null,
        timestamp:stamp>0&&stamp<1e13?new Date(stamp*(stamp>1e12?1:1000)).toISOString():null,
        source:'FYERS market-data snapshot',currency:'INR',volume:v.volume??null,high:v.high_price??null,low:v.low_price??null});
    }
    return rows;
  } catch (err) { if (err?.status === 401) throw err; return new Map(); }
}
