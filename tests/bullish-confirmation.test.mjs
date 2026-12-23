
import assert from 'node:assert/strict';
import test from 'node:test';
import Bullish from '../worker-src/lib/bullish-confirmation.cjs';

const session = '2026-11-27';
const header = ['TradDt','FinInstrmTp','TckrSymb','FininstrmActlXpryDt','ClsPric','PrvsClsgPric','OpnIntrst','ChngInOpnIntrst','TtlTradgVol'];
const result = (symbol, expiry, price, oi, oiChange, volume = 30, type = 'STF') =>
  [session,type,symbol,expiry,price,100,oi,oiChange,volume].join(',');

test('futures support uses close and open interest from the same dated front-month contract', () => {
  const report = [
    header.join(','),
    result('RELIANCE','2027-01-25',110,1200,200),
    result('RELIANCE','2026-12-29',102,940,-60),
    result('RELIANCE','2026-11-26',110,1200,200),
    result('INFY','2026-12-29',110,1200,200),
    result('TCS','2026-12-29',103,1200,200,0),
    result('SBIN','2026-12-29',110,100,100),
    result('HDFCBANK','2026-12-29',110,1200,200,1,'STO'),
  ].join('\n');
  const rows = Bullish.parseStockFutures(report, session);
  assert.equal(rows.get('RELIANCE').expiry, '2026-12-29');
  assert.equal(rows.get('RELIANCE').supports, false);
  assert.equal(rows.get('INFY').supports, true);
  assert.equal(rows.get('TCS').supports, null);
  assert.equal(rows.get('SBIN').oiChange, null);
  assert.equal(rows.has('HDFCBANK'), false);
  assert.throws(() => Bullish.parseStockFutures(report, '2026-11-30'), /no dated/);
});

test('cash screen keeps AMFI tiers separate and cash data usable without futures', () => {
  const row = {available:true, change:2, turnover:100, relativeTurnover:1.5, deliveryPct:45};
  const cash = {date: session, expected: session, rows: [
    {...row, symbol:'RELIANCE'},
    {...row, symbol:'TIINDIA'},
    {...row, symbol:'20MICRONS'},
    {...row, symbol:'NEWUNRANKED'},
    {...row, symbol:'LT', relativeTurnover:null},
  ]};
  const screen = Bullish.buildScreen(cash, null, 'Report unavailable');
  assert.deepEqual(screen.cap.scope, {large: 2, mid: 1, small: 1, unclassified: 1});
  assert.equal(screen.rows.find(row => row.symbol === 'LT').passes, false);
  assert.equal(screen.rows.find(row => row.symbol === 'RELIANCE').passes, true);
  assert.equal(screen.derivatives.date, null);
});

