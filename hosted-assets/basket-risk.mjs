/**
 * Portfolio-Level Basket Risk & Correlation Guard
 * Checks sector concentration (max 2 / sector), pairwise 63D correlation clusters,
 * aggregate 1R stop risk as % of capital, and India VIX-scaled sizing multiplier.
 */

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

export function pairCorrelation(sigA, sigB) {
  if (!Array.isArray(sigA) || !Array.isArray(sigB) || sigA.length < 20 || sigB.length < 20) return null;
  const mapB = new Map(sigB);
  const pairs = [];
  for (let i = 0; i < sigA.length; i++) {
    const y = mapB.get(sigA[i][0]);
    if (y !== undefined && finite(sigA[i][1]) && finite(y)) pairs.push([sigA[i][1], y]);
  }
  if (pairs.length < 20) return null;
  let mx = 0, my = 0;
  for (const [x, y] of pairs) { mx += x; my += y; }
  mx /= pairs.length; my /= pairs.length;
  let cov = 0, vx = 0, vy = 0;
  for (const [x, y] of pairs) {
    const dx = x - mx, dy = y - my;
    cov += dx * dy; vx += dx * dx; vy += dy * dy;
  }
  return vx > 1e-9 && vy > 1e-9 ? cov / Math.sqrt(vx * vy) : null;
}

export function analyzeBasketRisk(items = [], { indiaVix = null, baseRiskPctPerTrade = 1.0, maxPerSector = 2, corrThreshold = 0.65 } = {}) {
  const sectorCounts = new Map();
  let mappedSectors = 0;
  for (const item of items) {
    const sec = String(item?.sector || '').trim();
    if (!sec || sec === 'Unknown' || sec === 'Unclassified') continue;
    mappedSectors++;
    sectorCounts.set(sec, (sectorCounts.get(sec) || 0) + 1);
  }
  const overweightSectors = [...sectorCounts.entries()]
    .filter(([, count]) => count > maxPerSector)
    .map(([sector, count]) => ({ sector, count }))
    .sort((a, b) => b.count - a.count);

  const highCorrPairs = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const r = pairCorrelation(items[i]?.retSig, items[j]?.retSig);
      if (r != null && r >= corrThreshold) {
        highCorrPairs.push({ a: items[i].symbol, b: items[j].symbol, corr: Number(r.toFixed(2)) });
      }
    }
  }
  highCorrPairs.sort((x, y) => y.corr - x.corr);

  // India VIX-scaled sizing multiplier
  let vixScale = 1.0;
  let vixLabel = 'Unknown (1.0× caution)';
  let vixTone = 'warn';
  if (finite(indiaVix) && indiaVix > 0) {
    if (indiaVix >= 20) { vixScale = 0.5; vixLabel = `0.5× (VIX ${indiaVix.toFixed(1)} ≥ 20)`; vixTone = 'bad'; }
    else if (indiaVix >= 17) { vixScale = 0.75; vixLabel = `0.75× (VIX ${indiaVix.toFixed(1)})`; vixTone = 'warn'; }
    else { vixScale = 1.0; vixLabel = `1.0× (VIX ${indiaVix.toFixed(1)} < 17)`; vixTone = 'good'; }
  }

  const effectiveRiskPerPos = Number((baseRiskPctPerTrade * vixScale).toFixed(2));
  const aggregateRiskPct = Number((items.length * effectiveRiskPerPos).toFixed(2));
  const warnings = [];
  if (overweightSectors.length) {
    warnings.push(`Sector cap (>${maxPerSector}): ${overweightSectors.map((s) => `${s.sector} (${s.count})`).join(', ')}`);
  }
  if (highCorrPairs.length) {
    warnings.push(`${highCorrPairs.length} correlated pair(s) ≥ ${corrThreshold}: ${highCorrPairs.slice(0, 3).map((p) => `${p.a}–${p.b} (${p.corr})`).join(', ')}`);
  }
  if (aggregateRiskPct > 6) {
    warnings.push(`Aggregate 1R stop risk ${aggregateRiskPct}% exceeds 6% heat ceiling`);
  }

  return {
    count: items.length,
    mappedSectors,
    overweightSectors,
    highCorrPairs,
    vixScale,
    vixLabel,
    vixTone,
    effectiveRiskPerPos,
    aggregateRiskPct,
    warnings,
    sectorBreakdown: [...sectorCounts.entries()].map(([sector, count]) => ({ sector, count })).sort((a, b) => b.count - a.count),
  };
}
