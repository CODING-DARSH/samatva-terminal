/**
 * Samatva Client-Side Web Worker
 * Offloads heavy quantitative indicator, Monte Carlo, Breakout/Pullback & Purged ML compute
 * off both Cloudflare Edge Workers and the browser main UI thread.
 */
import Pro from '../worker-src/cloud/advanced.cjs';
import Q from '../worker-src/cloud/quant.cjs';
import MarketData from '../worker-src/lib/market-data.cjs';
import OracleCore from '../worker-src/oracle/oracle-core.cjs';
import BreakoutCore from '../worker-src/breakout/breakout-core.cjs';
import SingularityCore from '../worker-src/singularity/singularity-core.cjs';
import ConvictionMath from '../worker-src/conviction/conviction-math.cjs';

const handlers = {
  proBuild({ rawPacket, anchor = null }) {
    const bars = rawPacket.rawBars || [];
    const bench = rawPacket.benchmarkRawBars || [];
    const frame = rawPacket.frame || 'daily';
    const built = Pro.build(bars, bench, { frame, anchor: anchor || undefined });
    let chart = built.chart;
    let quality = rawPacket.quality;
    if (frame !== 'daily') {
      const meta = {
        symbol: rawPacket.symbol,
        frame,
        source: rawPacket.source,
        adjustment: rawPacket.adjustment,
        retrievedAt: rawPacket.quality?.fetchedAt || null,
        cutoff: rawPacket.replay ? rawPacket.calendar?.at(-1) : undefined,
        providerFinalized: false,
      };
      const decorated = MarketData.validate(built.chart, meta);
      chart = decorated.bars;
      quality = { ...decorated.quality, input: rawPacket.quality };
    }
    return {
      symbol: rawPacket.symbol,
      source: rawPacket.source,
      benchmarkSymbol: rawPacket.benchmarkSymbol,
      benchmarkSource: rawPacket.benchmarkSource,
      forming: rawPacket.forming,
      freshness: rawPacket.freshness,
      range: rawPacket.range,
      frame,
      anchor: rawPacket.anchor,
      replay: rawPacket.replay,
      calendar: rawPacket.calendar,
      ...built,
      chart,
      quality,
      benchmarkChart: Q.aggregate(bench, frame).map((x) => ({ t: x.t, c: x.c })),
      adjustment: rawPacket.adjustment,
      corporateActions: rawPacket.corporateActions || null,
    };
  },

  intradayDecorate({ rawPacket }) {
    const bars = rawPacket.rawBars || [];
    return {
      symbol: rawPacket.symbol,
      frame: rawPacket.frame,
      range: rawPacket.range,
      provider: rawPacket.provider,
      source: rawPacket.source,
      forming: rawPacket.forming,
      brokerStatus: rawPacket.brokerStatus,
      upstoxStatus: rawPacket.upstoxStatus,
      benchmarkSymbol: rawPacket.benchmarkSymbol,
      benchmarkChart: rawPacket.benchmarkChart,
      chart: Pro.decorate(bars).chart,
      quality: rawPacket.quality,
      asOf: rawPacket.asOf,
    };
  },

  oracleRun({ symbol, stockHist, benchHist, body }) {
    return OracleCore.computeOracleFromHistories({
      symbol, stockHist, benchHist, body, isEdgeRuntime: false, now: Date.now(),
    });
  },

  breakoutAnalyze({ stockHist, benchHist, symbol, horizon, capital, maxMonetaryLoss, slippageBps, brokerageMode, upcomingEvents = [] }) {
    const res = BreakoutCore.analyzeFromHistories({
      stockHist, benchHist, symbol, horizon, capital, maxMonetaryLoss, slippageBps, brokerageMode, now: Date.now(), deep: true, isEdge: false,
    });
    const events = (upcomingEvents || []).filter((ev) => ev.daysUntil >= -1 && ev.daysUntil <= 14);
    if (res?.status === 'OK' && events.length) {
      const eventWarnings = events.slice(0, 2).map((ev) => `Event Hazard (${ev.hazardLevel}): ${ev.purpose || 'Board Meeting'} on ${ev.displayDate || ev.date} (${ev.daysUntil <= 0 ? 'Today/Recent' : 'in ' + ev.daysUntil + 'd'}) — elevated overnight gap risk`);
      return { ...res, upcomingEvents: events, cautions: [...eventWarnings, ...(res.cautions || [])] };
    }
    return { ...res, upcomingEvents: events };
  },

  breakoutScanBatch({ items, benchHist, spHist, horizon, capital, maxMonetaryLoss, slippageBps, brokerageMode }) {
    const now = Date.now();
    const rows = items.map(({ symbol, stockHist, error }) => {
      if (error || !stockHist?.bars?.length) {
        return { symbol, status: 'ERROR', error: error || 'History unavailable' };
      }
      try {
        const isUs = symbol.endsWith('.US');
        return BreakoutCore.analyzeFromHistories({
          stockHist,
          benchHist: isUs ? spHist : benchHist,
          symbol, horizon, capital, maxMonetaryLoss, slippageBps, brokerageMode, now, deep: false, isEdge: false,
        });
      } catch (e) {
        return { symbol, status: 'ERROR', error: e?.message || 'Calculation failed' };
      }
    });
    const firstOk = rows.find((r) => r.status === 'OK');
    return {
      status: 'OK',
      action: 'scan',
      horizon,
      macroContext: firstOk ? { healthy: firstOk.macroHealthy } : null,
      count: rows.length,
      rows,
    };
  },

  singularityAnalyze({ stockHist, benchHist, symbol, horizon, capital, maxMonetaryLoss }) {
    return SingularityCore.runSingularityLocalFromHistories({
      stockHist, benchHist, symbol, horizon, capital, maxMonetaryLoss,
    });
  },

  convictionAnalyze({ packet }) {
    const result=ConvictionMath.analyzeConvictionDossier(packet);
    const bars=ConvictionMath.cleanCompletedDailyBars(packet.dailyBars,Date.now(),true).filter(b=>b.d<=result.asOfDate).slice(-60);
    if(bars.length<60||bars.some(b=>!(b.v>0))||bars.at(-1).d!==result.asOfDate)return result;
    const avg=(a,k)=>a.reduce((s,b)=>s+b[k],0)/a.length;
    const c=bars.at(-1).c, prior=bars.slice(-21,-1);
    const dry=avg(bars.slice(-5),'v')/avg(bars.slice(-25,-5),'v');
    const depth=a=>1-Math.min(...a.map(b=>b.l))/Math.max(...a.map(b=>b.h));
    const first=depth(bars.slice(-56,-28)),second=depth(bars.slice(-28,-11)),third=depth(bars.slice(-11,-1));
    return {...result,study30:[c/avg(bars.slice(-50),'c')-1,c/bars.at(-21).c-1,c/Math.max(...prior.map(b=>b.h))-1,
      Math.min(5,bars.at(-1).v/avg(prior,'v')),Math.min(4,dry),third,Number(second<first*.9&&third<second*.9&&third<.105),c/bars.at(-6).c-1]};
  },

  convictionBatchAnalyze({ items = [] }) {
    return items.map((item) => {
      if (!item?.packet?.dailyBars?.length) return { symbol: item?.symbol, available: false, error: item?.error || 'History unavailable' };
      try {
        return ConvictionMath.analyzeConvictionDossier(item.packet);
      } catch (e) {
        return { symbol: item.symbol, available: false, error: e?.message || 'Calculation failed' };
      }
    });
  },

  researchLeaderboardSlice({ snapshots = [], forwardRows = [], opts = {} }) {
    const Fwd = require('../worker-src/research/forward-returns.cjs');
    const rows = Fwd.buildForwardLeaderboard(snapshots, forwardRows, opts);
    const sortH = Number(opts.sortHorizon || 7);
    const realized = rows.filter((r) => r.horizons?.[sortH]?.status === 'REALIZED');
    const pending = rows.filter((r) => r.horizons?.[sortH]?.status !== 'REALIZED');
    return {
      rows,
      totalCount: rows.length,
      realizedCount: realized.length,
      pendingCount: pending.length,
      sortHorizon: sortH,
    };
  },

  researchExcursionSummary({ snapshots = [], forwardRows = [], excursionRows = [], filter = {} }) {
    const Exc = require('../worker-src/research/excursion-engine.cjs');
    const summary = Exc.summarizeExcursions(snapshots, forwardRows, excursionRows, filter);
    const horizon = Number(filter.horizon || 7);
    const refConvention = filter.refConvention || 'SIGNAL_CLOSE';
    const instrFilter = (filter.instrumentType || 'ALL').toUpperCase();
    const snapMap = new Map(snapshots.map((s) => [s.snapshot_id, s]));
    const fwdMap = new Map();
    for (const f of forwardRows) {
      if (f.horizon_sessions === horizon && f.ref_convention === refConvention) {
        fwdMap.set(f.snapshot_id, f);
      }
    }
    const scatter = [];
    const timeToMfeBuckets = { 1: 0, 2: 0, 3: 0, '4-5': 0, '6-7': 0, '8+': 0 };
    for (const ex of excursionRows) {
      if (ex.horizon_sessions !== horizon || ex.ref_convention !== refConvention || ex.status !== 'REALIZED') continue;
      const snap = snapMap.get(ex.snapshot_id);
      if (!snap) continue;
      if (instrFilter !== 'ALL' && snap.instrument_type !== instrFilter) continue;
      const fwd = fwdMap.get(ex.snapshot_id);
      scatter.push({
        symbol: snap.symbol,
        instrumentType: snap.instrument_type,
        regime: snap.flow_regime,
        score: snap.stealth_score,
        mae: ex.mae_pct,
        mfe: ex.mfe_pct,
        ret: fwd?.price_return_pct ?? null,
        excessN500: fwd?.excess_nifty500_pct ?? null,
        sessionsToMfe: ex.sessions_to_mfe,
      });
      const stm = ex.sessions_to_mfe;
      if (stm != null) {
        if (stm <= 1) timeToMfeBuckets[1]++;
        else if (stm === 2) timeToMfeBuckets[2]++;
        else if (stm === 3) timeToMfeBuckets[3]++;
        else if (stm <= 5) timeToMfeBuckets['4-5']++;
        else if (stm <= 7) timeToMfeBuckets['6-7']++;
        else timeToMfeBuckets['8+']++;
      }
    }
    return {
      summary,
      scatter: scatter.slice(0, 350),
      timeToMfeBuckets,
    };
  },
};

self.addEventListener('message', (event) => {
  const { id, task, payload } = event.data || {};
  try {
    const fn = handlers[task];
    if (!fn) throw new Error('Unknown compute worker task: ' + String(task));
    const result = fn(payload || {});
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err?.message || 'Web Worker compute failed', status: err?.status || 500 });
  }
});
