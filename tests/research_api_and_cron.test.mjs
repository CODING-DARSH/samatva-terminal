import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker-src/worker.mjs';
import { runDailyResearchIngestion, parseBhavCsvForResearch, parseIndexCsvForResearch } from '../worker-src/research/daily-cron.mjs';

function makeMockDb({
  snapshots = [],
  forwardRows = [],
  excursions = [],
  reportRow = null,
  ohlcRows = [],
  benchRows = [],
} = {}) {
  const inserts = [];
  const prepare = (sql) => {
    const stmt = {
      _args: [],
      bind(...args) {
        this._args = args;
        return this;
      },
      async all() {
        const s = sql.toLowerCase();
        if (s.includes('from research_signal_snapshots') && s.includes('not exists')) {
          return { results: snapshots };
        }
        if (s.includes('from research_signal_snapshots')) {
          return { results: snapshots };
        }
        if (s.includes('from research_forward_returns')) {
          return { results: forwardRows };
        }
        if (s.includes('from research_excursions')) {
          return { results: excursions };
        }
        if (s.includes('from research_validation_reports')) {
          return { results: reportRow ? [reportRow] : [] };
        }
        if (s.includes('distinct trade_date from research_ohlc_daily')) {
          return { results: [...new Set(ohlcRows.map((r) => r.trade_date))].map((d) => ({ trade_date: d })) };
        }
        if (s.includes('from research_ohlc_daily')) {
          return { results: ohlcRows };
        }
        if (s.includes('from research_benchmark_daily')) {
          return { results: benchRows };
        }
        return { results: [] };
      },
      async first() {
        const { results } = await this.all();
        return results[0] || null;
      },
      async run() {
        inserts.push({ sql, args: this._args });
        return { success: true, meta: { changes: 1 } };
      },
    };
    return stmt;
  };
  return {
    prepare,
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
    _inserts: inserts,
  };
}

describe('Research Forward API & Daily Cron Integration', () => {
  it('GET /api/v2/research-forward serves summary, leaderboard, excursions, and validation from D1', async () => {
    const db = makeMockDb({
      snapshots: [
        {
          snapshot_id: 'sig_INFY_2026-11-20',
          symbol: 'INFY',
          instrument_type: 'EQUITY',
          signal_date: '2026-11-20',
          flow_regime: 'CONVICTION_BREAKOUT',
          signal_class: 'CONVICTION_BREAKOUT',
          stealth_score: 72.5,
          benchmark_symbol: 'NIFTY IT',
          close_price: 1800,
        },
      ],
      forwardRows: [
        {
          snapshot_id: 'sig_INFY_2026-11-20',
          horizon_sessions: 7,
          ref_convention: 'SIGNAL_CLOSE',
          entry_date: '2026-11-20',
          exit_date: '2026-12-01',
          price_return_pct: 4.2,
          excess_nifty500_pct: 2.1,
          status: 'REALIZED',
        },
      ],
      excursions: [
        {
          snapshot_id: 'sig_INFY_2026-11-20',
          horizon_sessions: 7,
          ref_convention: 'SIGNAL_CLOSE',
          mfe_pct: 6.0,
          mae_pct: -1.5,
          sessions_to_mfe: 4,
          sessions_to_mae: 1,
          recovered_above_ref: 1,
          return_capture_ratio: 0.7,
          adverse_to_favorable_ratio: 0.25,
          status: 'REALIZED',
        },
      ],
      reportRow: {
        report_id: 'rep_cfg_samatva_v1_SIGNAL_CLOSE_7',
        created_at: '2026-12-03T12:00:00Z',
        report_json: JSON.stringify({
          verdict: 'FAILED_VALIDATION',
          reasons: ['Honest empirical disclosure'],
          oosScoreCalibrationTable: [],
        }),
      },
    });

    const res = await worker.fetch(new Request('https://example.test/api/v2/research-forward?view=summary&horizon=7'), { SAMATVA_DB: db });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.available, true);
    assert.equal(body.primaryHorizon, 7);
    assert.equal(body.snapshots.length, 1);
    assert.equal(body.forwardRows.length, 1);
    assert.equal(body.excursions.length, 1);
    assert.equal(body.validation.report.verdict, 'FAILED_VALIDATION');
  });

  it('runDailyResearchIngestion skips weekends and missing NSE holidays without fabricating data', async () => {
    const db = makeMockDb();
    const wknd = await runDailyResearchIngestion({ SAMATVA_DB: db }, { dateIso: '2026-12-05' });
    assert.equal(wknd.ok, true);
    assert.equal(wknd.skipped, true);
    assert.match(wknd.reason, /Weekend/i);

    const hol = await runDailyResearchIngestion(
      { SAMATVA_DB: db },
      { dateIso: '2026-12-03', fetchRaw: async () => null }
    );
    assert.equal(hol.ok, true);
    assert.equal(hol.skipped, true);
    assert.equal(db._inserts.length, 0);
  });

  it('parseBhavCsvForResearch & parseIndexCsvForResearch parse official NSE headers cleanly', () => {
    const rows = ['SYMBOL,SERIES,DATE1,PREV_CLOSE,OPEN_PRICE,HIGH_PRICE,LOW_PRICE,CLOSE_PRICE,TTL_TRD_QNTY,TURNOVER_LACS,DELIV_QTY,DELIV_PER'];
    for (let i = 0; i < 60; i++) {
      rows.push(`SYM${i},EQ,03-Dec-2026,100,101,105,99,104,500000,520,300000,60.0`);
    }
    const parsedEq = parseBhavCsvForResearch(rows.join('\n'), '2026-12-03');
    assert.ok(parsedEq);
    assert.equal(parsedEq.size, 60);
    assert.equal(parsedEq.get('SYM0').delivery_pct, 60);

    const idxCsv = [
      'Index Name,Index Date,Open Index Value,High Index Value,Low Index Value,Closing Index Value',
      'Nifty 50,03-12-2026,24000,24200,23950,24150',
      'Nifty 500,03-12-2026,22000,22100,21950,22080',
      'Nifty IT,03-12-2026,41000,41500,40900,41400',
    ].join('\n');
    const parsedIdx = parseIndexCsvForResearch(idxCsv, '2026-12-03');
    assert.ok(parsedIdx);
    assert.equal(parsedIdx.get('NIFTY 50').close, 24150);
  });
});
