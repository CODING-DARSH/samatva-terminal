'use strict';

/**
 * EQUORA PROJECT ORACLE — API Service Layer
 * Connects Worker HTTP routes to validated NSE historical data & OracleCore quantitative engine.
 */

const Public = require('../cloud/public-data.cjs');
const Symbols = require('../cloud/symbols.cjs');
const OracleCore = require('./oracle-core.cjs');

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const isEdgeWorker = () => (typeof caches !== 'undefined' && Boolean(caches?.default)) || (typeof navigator !== 'undefined' && /Cloudflare/i.test(navigator.userAgent || ''));
const ORACLE_RESULT_CACHE = new Map();
const ORACLE_CACHE_TTL_MS = 300000;

function getCachedOracle(key) {
  const hit = ORACLE_RESULT_CACHE.get(key);
  if (hit && Date.now() - hit.at < ORACLE_CACHE_TTL_MS) return hit.value;
  if (hit) ORACLE_RESULT_CACHE.delete(key);
  return null;
}
function setCachedOracle(key, value) {
  if (ORACLE_RESULT_CACHE.size >= 40) {
    const oldest = ORACLE_RESULT_CACHE.keys().next().value;
    if (oldest !== undefined) ORACLE_RESULT_CACHE.delete(oldest);
  }
  ORACLE_RESULT_CACHE.set(key, { at: Date.now(), value });
}

async function runOracleRequest(body = {}) {
  const symbol = Symbols.resolve(String(body.symbol || 'RELIANCE').trim());
  const mode = body.mode === 'evaluate' ? 'evaluate' : 'optimize';
  const horizon = Math.trunc(Number(body.horizon) || 10);
  if (!Number.isInteger(horizon) || horizon < 1 || horizon > 120) {
    throw Object.assign(new Error('Holding horizon must be an integer between 1 and 120 sessions.'), { status: 400 });
  }
  const capital = Number(body.capital);
  const maxMonetaryLoss = body.maxMonetaryLoss != null && body.maxMonetaryLoss !== '' ? Number(body.maxMonetaryLoss) : null;
  const maxPctLoss = body.maxPctLoss != null && body.maxPctLoss !== '' ? Number(body.maxPctLoss) : null;
  if (!finite(capital) || capital <= 0) {
    throw Object.assign(new Error('Available capital must be a positive INR amount.'), { status: 400 });
  }
  if (maxMonetaryLoss == null && maxPctLoss == null) {
    throw Object.assign(new Error('Specify at least one loss cap: Maximum Monetary Loss or Maximum % Loss.'), { status: 400 });
  }

  const [stockHist, benchHist] = await Promise.all([
    Public.history(symbol, '5y'),
    symbol === 'NIFTY' ? Promise.resolve(null) : Public.history('NIFTY', '5y').catch(() => null),
  ]);

  const isEdgeRuntime = isEdgeWorker();
  const lastBarT = stockHist?.bars?.at(-1)?.t || 0;
  const cacheKey = isEdgeRuntime && body.includeWalkForward !== true
    ? JSON.stringify([mode, symbol, horizon, capital, maxMonetaryLoss, maxPctLoss, body.slippageBps ?? 5, body.brokerageMode || 'zero', body.dgp || 'gjr_t', lastBarT, body.entry ?? null, body.stop ?? null, body.target ?? null, body.entryMin ?? null, body.entryMax ?? null, body.maxAcceptableDrawdownPct ?? null, body.minExpectedReturnPct ?? 0])
    : null;
  const cached = cacheKey ? getCachedOracle(cacheKey) : null;
  if (cached) return cached;

  const out = OracleCore.computeOracleFromHistories({ symbol, stockHist, benchHist, body, isEdgeRuntime, now: Date.now() });
  if (cacheKey && out?.status === 'OK') setCachedOracle(cacheKey, out);
  return out;
}

module.exports = {
  runOracleRequest,
};
