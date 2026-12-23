import {isBrowserOnly,hasPrivateFields} from './sync-keys.mjs';
import crypto from 'node:crypto';
import { signedInUser } from './google-auth.mjs';

const MAX_PAYLOAD_BYTES = 524288;
const ALLOWED_KEY = /^(?:aether|equora|samatva):[a-zA-Z0-9:._-]{1,120}$|^aetherV8Symbol$/;

const json = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  });

function sanitizePayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if(!raw.kv||typeof raw.kv!=='object'||Array.isArray(raw.kv))return null;
  const srcKv=raw.kv;
  const cleanKv = {};
  let count = 0;
  for (const [k, v] of Object.entries(srcKv)) {
    if (!ALLOWED_KEY.test(k) || typeof v !== 'string') return null;
    if(isBrowserOnly(k))continue;
    if(hasPrivateFields(v))return null;
    cleanKv[k] = v;
    if (++count > 1000) return null;
  }
  return {
    version: 1,
    kv: cleanKv,
    clientUpdatedAt: typeof raw.clientUpdatedAt === 'string' ? raw.clientUpdatedAt.slice(0, 40) : new Date().toISOString(),
  };
}

export async function routeCloudState(request, env, url) {
  const user = signedInUser(request, env);
  if (!user) return json({ error: 'Sign in with Google once to enable automatic cross-device cloud sync.' }, 401);

  const db = env?.SAMATVA_DB;
  if (!db) {
    return request.method === 'GET'
      ? json({ enabled: false, empty: true, revision: 0, state: null })
      : json({ error: 'Cloud D1 database binding is not attached yet.' }, 503);
  }

  const userKey = 'google:' + user.sub;

  if (request.method === 'GET') {
    try {
      const row = await db
        .prepare('SELECT payload, revision, updated_at FROM samatva_user_state WHERE user_id = ?1')
        .bind(userKey)
        .first();
      if (!row) return json({ enabled: true, empty: true, revision: 0, updatedAt: null, state: null });
      let parsed = null;
      try { parsed = JSON.parse(row.payload); } catch {}
      const state=sanitizePayload(parsed);
      if(!state)return json({error:'Saved profile could not be read safely.'},503);
      return json({
        enabled: true,
        empty: !parsed,
        revision: Number(row.revision) || 1,
        updatedAt: row.updated_at || null,
        state,
      });
    } catch {
      return json({ error: 'Could not read your Samatva cloud profile.' }, 502);
    }
  }

  if (request.method !== 'PUT' && request.method !== 'POST') {
    return json({ error: 'Method not allowed.' }, 405);
  }
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) {
    return json({ error: 'Same-origin request required.' }, 403);
  }

  let text;
  try {
    if(Number(request.headers.get('content-length'))>MAX_PAYLOAD_BYTES)return json({error:'Synced workspace exceeds 512 KB limit.'},413);
    const reader=request.body?.getReader();
    if(!reader)return json({error:'Missing workspace payload.'},400);
    const decode=new TextDecoder('utf-8',{fatal:true});
    let bytes=0;text='';
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>MAX_PAYLOAD_BYTES){await reader.cancel().catch(()=>{});return json({error:'Synced workspace exceeds 512 KB limit.'},413)}
      text+=decode.decode(value,{stream:true});
    }
    text+=decode.decode();
  } catch {
    return json({ error: 'Unable to read request body.' }, 400);
  }
  if (!text || text.length > MAX_PAYLOAD_BYTES) {
    return json({ error: 'Synced workspace exceeds 512 KB limit.' }, 413);
  }

  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: 'Invalid cloud state JSON.' }, 400);
  }

  if(!Number.isSafeInteger(body?.revision)||body.revision<0)return json({error:'Refresh this workspace before saving.'},409);
  const sanitized = sanitizePayload(body?.state ?? body);
  if (!sanitized) return json({ error: 'Invalid workspace payload.' }, 400);

  const serialized = JSON.stringify(sanitized);
  if (new TextEncoder().encode(serialized).length > MAX_PAYLOAD_BYTES) {
    return json({ error: 'Synced workspace exceeds 512 KB limit.' }, 413);
  }

  const nowIso = new Date().toISOString();
  const emailHash = user.ownerEmail
    ? crypto.createHash('sha256').update(user.ownerEmail).digest('hex').slice(0, 24)
    : null;

  try {
    const out = await db
      .prepare(
        `INSERT INTO samatva_user_state (user_id, email_hash, payload, revision, updated_at)
         SELECT ?1, ?2, ?3, 1, ?4 WHERE ?5=0 OR EXISTS (
           SELECT 1 FROM samatva_user_state WHERE user_id=?1 AND revision=?5
         )
         ON CONFLICT(user_id) DO UPDATE SET
           email_hash = COALESCE(excluded.email_hash, samatva_user_state.email_hash),
           payload = excluded.payload,
           revision = samatva_user_state.revision + 1,
           updated_at = excluded.updated_at
         WHERE samatva_user_state.revision = ?5
         RETURNING revision, updated_at`,
      )
      .bind(userKey, emailHash, serialized, nowIso, body.revision)
      .first();

    if(!out)return json({error:'A newer cloud profile exists. Save paused.'},409);
    return json({
      enabled: true,
      saved: true,
      revision: Number(out?.revision) || 1,
      updatedAt: out?.updated_at || nowIso,
    });
  } catch {
    return json({ error: 'Could not save your Samatva cloud profile.' }, 502);
  }
}
