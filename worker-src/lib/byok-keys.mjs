/**
 * Per-user encrypted BYOK API key storage (AES-256-GCM keyed per Google account scope).
 * Reuses the existing `private_broker_link` D1 table under prefixed scope keys (`gemini:<scope>`).
 * Raw keys are NEVER returned to the browser.
 */
import { sealAccount, openAccount } from './account-broker.mjs';

const GEMINI_KEY_RE = /^[A-Za-z0-9._:-]{16,180}$/;
let ready = null;

async function ensureTable(db) {
  if (!ready) {
    ready = db.prepare('CREATE TABLE IF NOT EXISTS private_broker_link (scope TEXT PRIMARY KEY, sealed TEXT, expires INTEGER NOT NULL)')
      .run()
      .catch((err) => { ready = null; throw err; });
  }
  return ready;
}

const geminiScope = (userScope) => 'gemini:' + userScope;
const json = (body, status = 200) => Response.json(body, {
  status,
  headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' },
});

export async function loadByokGemini(env, userScope) {
  const db = env?.SAMATVA_DB;
  if (!db || !userScope || !env?.EQUORA_AUTH_KEY) return null;
  try {
    await ensureTable(db);
    const row = await db.prepare('SELECT sealed, expires FROM private_broker_link WHERE scope = ?')
      .bind(geminiScope(userScope))
      .first();
    if (!row?.sealed) return null;
    const raw = openAccount(row.sealed, geminiScope(userScope), env);
    return GEMINI_KEY_RE.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

async function verifyGeminiKey(apiKey) {
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', {
      headers: { 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(6500),
    });
    if (r.status === 400 || r.status === 401 || r.status === 403) {
      return { ok: false, status: 401, error: 'Google rejected this Gemini API key. Check the key in Google AI Studio.' };
    }
    if (r.status === 429) {
      return { ok: true, warning: 'Saved — note your Gemini key is temporarily rate-limited (429). Retry PDF decoding shortly.' };
    }
    return { ok: r.ok, status: r.status >= 500 ? 502 : 400, error: r.ok ? null : `Gemini verification returned HTTP ${r.status}.` };
  } catch {
    return { ok: false, status: 502, error: 'Could not reach Google Gemini API to verify the key. Please retry shortly.' };
  }
}

export async function routeByokGemini(request, env, userScope, isOwnerUser = false) {
  const db = env?.SAMATVA_DB;
  if (!db || !env?.EQUORA_AUTH_KEY) return json({ error: 'Encrypted key storage unavailable.' }, 503);
  const gScope = geminiScope(userScope);
  await ensureTable(db);

  if (request.method === 'GET') {
    const row = await db.prepare('SELECT sealed, expires FROM private_broker_link WHERE scope = ?').bind(gScope).first();
    let configured = false, last4 = null;
    if (row?.sealed) {
      try {
        const raw = openAccount(row.sealed, gScope, env);
        if (GEMINI_KEY_RE.test(raw)) { configured = true; last4 = raw.slice(-4); }
      } catch {}
    }
    return json({
      configured,
      last4,
      updatedAt: configured && row?.expires ? new Date(row.expires).toISOString() : null,
      ownerServerKeyAvailable: Boolean(isOwnerUser && env?.GEMINI_API_KEY),
    });
  }

  const u = new URL(request.url);
  if (request.headers.get('Origin') !== u.origin) return json({ error: 'Same-origin request required.' }, 403);

  if (request.method === 'DELETE') {
    await db.prepare('DELETE FROM private_broker_link WHERE scope = ?').bind(gScope).run();
    return json({ configured: false, last4: null });
  }

  if (request.method !== 'POST') return json({ error: 'Use GET, POST, or DELETE.' }, 405);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid JSON payload.' }, 400); }
  const apiKey = String(body?.apiKey || '').trim().replace(/^["']|["']$/g, '').replace(/\s+/g, '');
  if (!GEMINI_KEY_RE.test(apiKey)) {
    return json({ error: 'Enter a valid Google AI Studio Gemini API key (16–180 characters, no spaces).' }, 400);
  }
  const check = await verifyGeminiKey(apiKey);
  if (!check.ok) return json({ error: check.error }, check.status || 401);

  const now = Date.now();
  await db.prepare(
    'INSERT INTO private_broker_link (scope, sealed, expires) VALUES (?, ?, ?) ON CONFLICT(scope) DO UPDATE SET sealed = excluded.sealed, expires = excluded.expires'
  ).bind(gScope, sealAccount(apiKey, gScope, env), now).run();

  return json({ configured: true, last4: apiKey.slice(-4), updatedAt: new Date(now).toISOString(), warning: check.warning || null });
}
