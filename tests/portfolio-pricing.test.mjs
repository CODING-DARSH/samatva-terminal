import assert from 'node:assert/strict';
import test from 'node:test';
import {cashQuoteSymbol, portfolioInstruments, portfolioQuote, pricePortfolio, quoteUsable} from '../hosted-assets/portfolio-pricing.js';

test('timestamped portfolio marks update holdings, signed positions and totals by exchange', () => {
  const now = Date.parse('2026-11-30T06:30:00Z');
  const timestamp = new Date(now-30000).toISOString();
  const holding = {symbol:'TEST', exchange:'NSE', qty:4, lastPrice:140, closePrice:135, invested:500,
    currentValue:560, pnl:60, dayPnl:20};
  const short = {symbol:'TESTFUT', exchange:'NFO', qty:-2, multiplier:50, lastPrice:100, pnl:20, unrealised:15, m2m:8, realised:5};
  const closed = {symbol:'TESTFUT', exchange:'NFO', qty:0, multiplier:50, lastPrice:100, pnl:15, unrealised:0, m2m:7};
  const snapshot = {holdings:[holding], positionsNet:[short,closed], positionsDay:[], summary:{invested:500,availableCash:10}};
  const mark = (price, source) => ({price, source, providerType:'broker', timestamp});
  const marks = new Map([
    ['NSE:TEST', {...mark(145, 'Kite'), previousClose:136}],
    ['BSE:TEST', mark(500, 'Kite')],
    ['NFO:TESTFUT', mark(95, 'Kite')],
  ]);
  const marked = pricePortfolio(snapshot, marks, now);
  assert.equal(snapshot.holdings[0].lastPrice,140);
  assert.deepEqual([marked.holdings[0].lastPrice,marked.holdings[0].pnl,marked.holdings[0].dayPnl], [145,80,36]);
  assert.deepEqual([marked.positionsNet[0].lastPrice,marked.positionsNet[0].unrealised,marked.positionsNet[0].m2m], [95,515,508]);
  assert.equal(marked.positionsNet[0].realised,5);
  assert.equal(marked.positionsNet[1],closed);
  assert.deepEqual([marked.summary.currentValue,marked.summary.holdingsPnl,marked.summary.holdingsDayPnl,marked.summary.unrealised], [580,80,36,515]);
  assert.equal(marked.summary.availableCash,10);
  assert.deepEqual(marked.quoteCoverage,{total:2,priced:2,latest:timestamp,public:false,stale:false});
  assert.deepEqual(portfolioInstruments(marked).map(row=>row.symbol),['TEST','TESTFUT']);
});

test('older or historical marks cannot roll back current quotes', (t) => {
  const now = Date.parse('2026-11-30T06:30:00Z');
  t.mock.method(Date,'now',()=>now);
  const timestamp = new Date(now-30000).toISOString();
  const row = {symbol:'TEST', exchange:'BSE', lastPrice:100};
  const valid = portfolioQuote(null,{price:105, change:5, timestamp, source:'FYERS', providerType:'broker'});
  assert.equal(valid.previousClose,100);
  assert.equal(portfolioQuote(valid,{price:99,timestamp,source:'Public'}),valid);
  assert.equal(portfolioQuote(valid,{price:99,timestamp:new Date(now-120000).toISOString()}),valid);
  assert.equal(portfolioQuote(valid,{price:120,timestamp:new Date(now).toISOString(),providerType:'historical'}),valid);
  assert.equal(quoteUsable(row,valid,now),true);
  assert.equal(quoteUsable(row,valid,now+30*60000),false);
  assert.equal(cashQuoteSymbol(row),'TEST.BO');
  assert.equal(cashQuoteSymbol({...row,exchange:'NFO'}),null);
});

