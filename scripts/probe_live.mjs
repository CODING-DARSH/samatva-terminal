const BASE = 'https://equora-research.equora-public.workers.dev';
const headers = { 'Content-Type': 'application/json', Origin: BASE };

async function probe(name, method, path, body) {
  const t0 = Date.now();
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetch(BASE + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    const txt = await r.text();
    console.log(JSON.stringify({ name, status: r.status, ms: Date.now() - t0, len: txt.length, head: txt.slice(0, 260) }));
  } catch (e) {
    console.log(JSON.stringify({ name, error: e.name + ': ' + e.message, ms: Date.now() - t0 }));
  } finally {
    clearTimeout(id);
  }
}

await probe('home', 'GET', '/', null);
await probe('sing_ai_ind_only', 'POST', '/api/v2/singularity', { symbol: 'RELIANCE', action: 'ask_ai', query: 'Summarize indicators' });
await probe('sing_analyze', 'POST', '/api/v2/singularity', { symbol: 'RELIANCE', action: 'analyze' });
await probe('oracle_opt', 'POST', '/api/v2/oracle', { symbol: 'RELIANCE', mode: 'optimize', horizon: 10, capital: 500000, maxMonetaryLoss: 10000 });
