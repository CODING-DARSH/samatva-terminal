'use strict';

/**
 * SAMATVA FOUNDATION — Phase 2/3 Instrument Type & Sector Benchmark Classifier
 *
 * Strictly separates ETFs from individual equities even though NSE Bhavcopy tags both `SERIES=EQ`.
 * Uses official NSE ETF catalog (`eq_etfseclist.csv` -> `nse-etfs.json`) and equity catalog (`nse-equities.json`).
 */

const equitiesCatalog = require('../cloud/nse-equities.json');
const etfCatalog = require('./nse-etfs.json');
const rotationSectors = require('../cloud/rotation-sectors.json');
const { INSTRUMENT_TYPES, BENCHMARK_SYMBOLS } = require('./constants.cjs');

const equitySet = new Set(
  (equitiesCatalog?.symbols || []).map((r) => String(r.symbol || '').toUpperCase()).filter(Boolean)
);

const etfMap = new Map();
for (const e of etfCatalog || []) {
  if (e?.symbol) etfMap.set(String(e.symbol).toUpperCase(), e);
}

// Build fast static symbol -> sector index lookup from bundled rotation-sectors / alpha-snapshot if available
let sectorSnapshotMap = null;
function getStaticSectorMap() {
  if (sectorSnapshotMap) return sectorSnapshotMap;
  sectorSnapshotMap = new Map();
  try {
    const snap = require('../cloud/alpha-snapshot.json');
    for (const row of snap?.rows || snap?.symbols || []) {
      const sym = String(row?.symbol || '').toUpperCase();
      const ind = row?.sector || row?.industry || null;
      if (sym && ind) sectorSnapshotMap.set(sym, String(ind));
    }
  } catch {
    // Optional snapshot
  }
  return sectorSnapshotMap;
}

const VALID_SECTOR_BENCHMARKS = new Set(
  (rotationSectors || []).map((s) => String(s.name || '').toUpperCase())
);

/**
 * Classifies an NSE symbol cleanly into EQUITY | ETF | UNKNOWN.
 * @param {string} symbol
 * @param {Set<string>} [extraEtfSet] Optional dynamically refreshed ETF symbol set
 */
function classifyInstrument(symbol, extraEtfSet = null) {
  const sym = String(symbol || '').trim().toUpperCase();
  if (!sym) return INSTRUMENT_TYPES.UNKNOWN;
  if (etfMap.has(sym) || (extraEtfSet && extraEtfSet.has(sym))) return INSTRUMENT_TYPES.ETF;
  if (equitySet.has(sym)) return INSTRUMENT_TYPES.EQUITY;
  // Heuristic fallback ONLY for clearly named BEES/ETF tickers not yet in static catalog
  if (/BEES$|ETF$/.test(sym)) return INSTRUMENT_TYPES.ETF;
  return INSTRUMENT_TYPES.UNKNOWN;
}

function getEtfMetadata(symbol) {
  return etfMap.get(String(symbol || '').trim().toUpperCase()) || null;
}

/**
 * Maps an instrument / sector classification to its research benchmark index.
 * Explicitly discloses static classification provenance so point-in-time limits remain transparent.
 */
function resolveBenchmarkAssignment(symbol, opts = {}) {
  const sym = String(symbol || '').trim().toUpperCase();
  const instType = opts.instrumentType || classifyInstrument(sym, opts.extraEtfSet);

  if (instType === INSTRUMENT_TYPES.ETF) {
    const meta = getEtfMetadata(sym);
    const underlyingKey = String(meta?.key || meta?.underlying || '').toUpperCase();
    // Match underlying index against NSE sector/market benchmarks if exact name exists
    const matched = VALID_SECTOR_BENCHMARKS.has(underlyingKey)
      ? underlyingKey
      : /NIFTY 50\b/i.test(underlyingKey)
        ? BENCHMARK_SYMBOLS.NIFTY50
        : BENCHMARK_SYMBOLS.NIFTY500;
    return {
      instrumentType: instType,
      sector: meta?.assetClass || 'ETF',
      benchmarkSymbol: matched,
      classificationProvenance: 'LIVE_SNAPSHOT',
    };
  }

  const sector = opts.sector || getStaticSectorMap().get(sym) || null;
  let benchmarkSymbol = BENCHMARK_SYMBOLS.NIFTY500;
  if (sector) {
    const sUpper = sector.toUpperCase();
    if (/BANK|FINANC/.test(sUpper)) benchmarkSymbol = 'NIFTY BANK';
    else if (/IT\b|SOFTWARE|TECH/.test(sUpper)) benchmarkSymbol = 'NIFTY IT';
    else if (/PHARMA|HEALTH/.test(sUpper)) benchmarkSymbol = 'NIFTY PHARMA';
    else if (/AUTO/.test(sUpper)) benchmarkSymbol = 'NIFTY AUTO';
    else if (/FMCG|CONSUMER/.test(sUpper)) benchmarkSymbol = 'NIFTY FMCG';
    else if (/METAL|MINING/.test(sUpper)) benchmarkSymbol = 'NIFTY METAL';
    else if (/REALTY/.test(sUpper)) benchmarkSymbol = 'NIFTY REALTY';
    else if (/ENERGY|OIL|POWER|GAS/.test(sUpper)) benchmarkSymbol = 'NIFTY ENERGY';
  }

  return {
    instrumentType: instType,
    sector,
    benchmarkSymbol,
    classificationProvenance: opts.pointInTimeSector ? 'POINT_IN_TIME_ARCHIVED' : sector ? 'STATIC_SNAPSHOT' : 'UNCLASSIFIED',
  };
}

module.exports = {
  classifyInstrument,
  getEtfMetadata,
  resolveBenchmarkAssignment,
  etfMap,
  equitySet,
};
