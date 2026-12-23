'use strict';
const capRanks = require('../cloud/amfi-nse-cap-2026-06.json');
const reportRoot = 'https://nsearchives.nseindia.com';
const rules = {cashMove: 1.5, turnoverLakh: 100, relativeTurnover: 1.5, deliveryPct: 45};
const number = value => value?.trim() && Number.isFinite(Number(value)) ? Number(value) : null;
const pct = (now, prior) => Number.isFinite(now) && now >= 0 && prior > 0 ? 100 * (now / prior - 1) : null;
const capGroup = rank => rank <= 100 ? 'large' : rank <= 250 ? 'mid' : 'small';
const archiveName = date => 'BhavCopy_NSE_FO_0_0_0_' + date.replaceAll('-', '') + '_F_0000.csv';
const archiveUrl = date => reportRoot + '/content/fo/' + archiveName(date) + '.zip';

async function unpackReport(bytes, expectedName) {
  const view = new DataView(bytes);
  if (view.byteLength < 30 || view.byteLength > 6_000_000 || view.getUint32(0, true) !== 0x04034b50) {
    throw Error('NSE F&O response was not a supported report archive.');
  }
  // The official report is a single unencrypted ZIP member. The central directory supplies
  // the sizes even when the local entry uses a trailing data descriptor.
  let footer = view.byteLength - 22;
  const earliest = Math.max(0, footer - 65535);
  while (footer >= earliest && (view.getUint32(footer, true) !== 0x06054b50 ||
    footer + 22 + view.getUint16(footer + 20, true) !== view.byteLength)) footer--;
  if (footer < earliest || view.getUint16(footer + 10, true) !== 1) throw Error('NSE F&O archive directory was unavailable.');
  const central = view.getUint32(footer + 16, true);
  if (central + 46 > footer || view.getUint32(central, true) !== 0x02014b50 ||
      view.getUint32(central + 42, true) !== 0 || view.getUint16(central + 10, true) !== 8 ||
      (view.getUint16(central + 8, true) & 1)) throw Error('Unsupported NSE F&O report compression.');
  const size = view.getUint32(central + 20, true);
  const uncompressed = view.getUint32(central + 24, true);
  const fileLength = view.getUint16(26, true);
  const start = 30 + fileLength + view.getUint16(28, true);
  const filename = new TextDecoder().decode(bytes.slice(30, 30 + fileLength));
  if (filename !== expectedName || !size || start + size > central || !uncompressed || uncompressed > 28_000_000) {
    throw Error('NSE F&O report contents did not match the requested session.');
  }
  const payload = new Blob([bytes.slice(start, start + size)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const report = await new Response(payload).arrayBuffer();
  if (report.byteLength !== uncompressed) throw Error('NSE F&O report did not decompress to the declared size.');
  return new TextDecoder().decode(report);
}

function parseStockFutures(source, date) {
  const headerEnd = source.indexOf('\n');
  const fields = source.slice(0, headerEnd).trim().split(',');
  const col = Object.fromEntries(fields.map((field, index) => [field, index]));
  const required = ['TradDt','FinInstrmTp','TckrSymb','FininstrmActlXpryDt','ClsPric','PrvsClsgPric','OpnIntrst','ChngInOpnIntrst','TtlTradgVol'];
  if (headerEnd < 0 || required.some(field => !Object.hasOwn(col, field))) throw Error('NSE F&O report format changed.');
  const futures = new Map();
  const marker = ',STF,';
  for (let match = source.indexOf(marker, headerEnd); match !== -1; match = source.indexOf(marker, match + marker.length)) {
    const start = source.lastIndexOf('\n', match) + 1;
    const end = source.indexOf('\n', match);
    const row = source.slice(start, end === -1 ? source.length : end).trimEnd().split(',');
    if (row[col.TradDt] !== date || row[col.FinInstrmTp] !== 'STF') continue;
    const symbol = row[col.TckrSymb], expiry = row[col.FininstrmActlXpryDt];
    if (!symbol || !/^\d{4}-\d{2}-\d{2}$/.test(expiry || '') || expiry < date) continue;
    const previous = futures.get(symbol);
    if (previous && previous.expiry <= expiry) continue;
    const close = number(row[col.ClsPric]), prior = number(row[col.PrvsClsgPric]);
    const oi = number(row[col.OpnIntrst]), oiDelta = number(row[col.ChngInOpnIntrst]);
    const traded = number(row[col.TtlTradgVol]) > 0;
    const priceChange = traded && close > 0 ? pct(close, prior) : null;
    const oiChange = oi !== null && oiDelta !== null ? pct(oi, oi - oiDelta) : null;
    const supports = priceChange === null || oiChange === null ? null : priceChange > 0 && oiChange > 0;
    futures.set(symbol, {expiry, priceChange, oiChange, supports});
  }
  if (!futures.size) throw Error('NSE F&O report had no dated stock futures.');
  return futures;
}

async function fetchStockFutures(date) {
  const url = archiveUrl(date);
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(url + '?samatva=stock-futures-v1');
  if (cache) {
    const hit = await cache.match(key).catch(() => null);
    if (hit) return new Map(await hit.json());
  }
  const response = await fetch(url, {
    headers: {Accept: 'application/zip, application/octet-stream', 'User-Agent': 'Mozilla/5.0'},
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error('NSE F&O report unavailable for the cash session.');
  const report = await unpackReport(await response.arrayBuffer(), archiveName(date));
  const futures = parseStockFutures(report, date);
  if (cache) {
    const packed = Response.json([...futures], {headers: {'Cache-Control': 'public, max-age=43200'}});
    await cache.put(key, packed).catch(() => {});
  }
  return futures;
}

function futuresRegime(future) {
  if (!future || future.priceChange == null || future.oiChange == null) return null;
  if (future.priceChange > 0 && future.oiChange > 0) return 'Long buildup';
  if (future.priceChange > 0 && future.oiChange < 0) return 'Short covering';
  if (future.priceChange < 0 && future.oiChange > 0) return 'Short buildup';
  if (future.priceChange < 0 && future.oiChange < 0) return 'Long unwinding';
  return 'Neutral';
}

function qualityScoreFor(item, future, passes) {
  const chg = item.change ?? 0;
  const turnCr = item.turnover == null ? 0 : item.turnover / 100;
  const rel = item.relativeTurnover ?? 0;
  const del = item.deliveryPct ?? 0;
  const streak = item.accumulationStreak ?? 0;
  const bias = item.netDeliveryBiasPct ?? 0;
  if (!(chg > -0.5 && turnCr >= 1)) return 0;
  let score = 0;
  // Steady quality gains rewarded over blow-off spikes
  if (chg >= 0.4 && chg <= 6) score += 16 + Math.min(8, (chg - 0.4) * 1.5);
  else if (chg > 6) score += Math.max(12, 22 - (chg - 6) * 0.8);
  else if (chg >= 0) score += 6;
  // Institutional liquidity depth
  if (turnCr >= 300) score += 22;
  else if (turnCr >= 100) score += 18;
  else if (turnCr >= 25) score += 14;
  else if (turnCr >= 10) score += 9;
  else if (turnCr >= 2) score += 4;
  // Delivery conviction & spike vs own baseline
  if (del >= 60) score += 26;
  else if (del >= 50) score += 21;
  else if (del >= 42) score += 15;
  else if (del >= 35) score += 8;
  if ((item.deliveryDelta ?? 0) >= 8) score += 6;
  // Relative turnover
  if (rel >= 2.0) score += 18;
  else if (rel >= 1.5) score += 15;
  else if (rel >= 1.15) score += 10;
  else if (rel >= 0.9) score += 4;
  // Multi-day accumulation confirmation
  if (streak >= 2) score += 7;
  else if (bias >= 25) score += 4;
  // Futures posture
  if (future?.supports === true) score += 6;
  else if (future && future.priceChange > 0 && future.oiChange < 0) score += 2;
  if (passes) score = Math.max(score, 76);
  return Math.max(0, Math.min(100, Math.round(score)));
}

function buildScreen(cash, futures, issue = null) {
  const scope = {large: 0, mid: 0, small: 0, unclassified: 0};
  const rows = [];
  for (const item of cash.rows) {
    if (!item.available) continue;
    const rank = capRanks.ranks[item.symbol];
    const cap = Number.isInteger(rank) ? capGroup(rank) : 'unclassified';
    scope[cap]++;
    const passes = item.change >= rules.cashMove && item.turnover >= rules.turnoverLakh &&
      item.relativeTurnover >= rules.relativeTurnover && item.deliveryPct >= rules.deliveryPct;
    const future = futures?.get(item.symbol) || null;
    const regime = futuresRegime(future);
    const futureAnnotated = future ? {...future, regime} : null;
    const turnoverCr = item.turnover == null ? null : item.turnover / 100;
    const deliveredValueCr = item.deliveredValueCr ?? (turnoverCr != null && Number.isFinite(item.deliveryPct) ? turnoverCr * (item.deliveryPct / 100) : null);
    const qualityScore = qualityScoreFor(item, futureAnnotated, passes);
    const qualityAccum = !passes && item.change >= 0.35 && (turnoverCr ?? 0) >= 10 &&
      (item.deliveryPct ?? 0) >= 48 && ((item.relativeTurnover ?? 0) >= 1.05 || (item.deliveryDelta ?? 0) >= 6 || (item.accumulationStreak ?? 0) >= 2);
    const tier = passes ? 'confirmed' : qualityAccum ? 'accum' : (qualityScore >= 60 && item.change > 0 && (turnoverCr ?? 0) >= 10) ? 'watch' : 'below';
    rows.push({
      symbol: item.symbol, cap, rank: Number.isInteger(rank) ? rank : null, passes, tier, qualityScore,
      priceChange: item.change, turnoverCr, deliveredValueCr,
      relativeTurnover: item.relativeTurnover, deliveryPct: item.deliveryPct,
      deliveryDelta: item.deliveryDelta ?? null,
      accumulationStreak: item.accumulationStreak ?? 0,
      netDeliveryBiasPct: item.netDeliveryBiasPct ?? null,
      stealthScore: item.stealthScore ?? null,
      flowRegime: item.flowRegime ?? null,
      future: futureAnnotated,
    });
  }
  const tierWeight = t => t === 'confirmed' ? 3 : t === 'accum' ? 2 : t === 'watch' ? 1 : 0;
  rows.sort((a, b) => tierWeight(b.tier) - tierWeight(a.tier) || b.qualityScore - a.qualityScore || (b.deliveredValueCr ?? 0) - (a.deliveredValueCr ?? 0) || a.symbol.localeCompare(b.symbol));
  return {
    cash: {date: cash.date, expected: cash.expected, reports: cash.reports, baselineWindow: cash.baselineWindow, minSessions: cash.minSessions},
    cap: {date: capRanks.date, source: 'https://www.amfiindia.com/otherdata/categorisation-of-stocks', scope},
    derivatives: {date: futures ? cash.date : null, contracts: futures?.size || 0, source: archiveUrl(cash.date), issue},
    rules, rows,
  };
}

async function screen(providers, cashStudy) {
  const cash = await cashStudy();
  try {
    const futures = await providers.cached('bullish:fo:' + cash.date, () => fetchStockFutures(cash.date), 43200000);
    return buildScreen(cash, futures);
  } catch (error) {
    return buildScreen(cash, null, error.message);
  }
}

module.exports = {screen, buildScreen, parseStockFutures, unpackReport};

