import test from 'node:test';
import assert from 'node:assert/strict';
import API from '../worker-src/cloud/api.cjs';
import Providers from '../worker-src/cloud/providers.cjs';
import Intraday from '../worker-src/lib/intraday.cjs';

const timestamp = (date, time = '09:15') => Date.parse(date + 'T' + time + ':00+05:30');
const current = '2026-11-27';
const dates = ['2026-11-13', '2026-11-16', '2026-11-20', '2026-11-25', '2026-11-26'];
const toYahoo = (times, prices, granularity) => ({
 meta: {dataGranularity: granularity, exchangeTimezoneName: 'Asia/Kolkata'},
 timestamp: times.map(t => t / 1000),
 indicators: {quote: [{
  open: prices, high: prices.map(p => p + 3), low: prices.map(p => p - 3),
  close: prices.map(p => p + 1), volume: prices.map(() => 100),
 }], adjclose: [{adjclose: prices.map(p => p + 1)}]},
});
const route = (path) => API.route({method: 'GET'}, new URL('https://equora.example/api/v2/' + path));

test('chart tail shows same-day OHLC without promoting it into replay or research', async t => {
 t.mock.timers.enable({apis: ['Date'], now: timestamp(current, '12:00')});
 t.mock.method(Providers, 'fetchJson', async input => {
  const recent = new URL(input).searchParams.get('range') === '5d';
  const sessions = recent ? [...dates.slice(-3), current] : dates;
  const prices = sessions.map(d => d === current ? 137 : 100 + dates.indexOf(d));
  return {chart: {result: [toYahoo(sessions.map(d => timestamp(d)), prices, '1d')]}};
 });
 const params = 'symbol=RELIANCE&benchmark=RELIANCE&range=1y';
 const daily = await route('pro?' + params + '&frame=daily&preview=1');
 assert.equal(daily.freshness.confirmedSession, '2026-11-26');
 assert.equal(daily.forming.t, timestamp(current));
 assert.equal(daily.forming.c, 138);
 assert.equal(daily.forming.replacesLast, false);
 assert.equal(daily.forming.candle.finalized, false);
 const weekly = await route('pro?' + params + '&frame=weekly&preview=1');
 assert.equal(weekly.forming.replacesLast, true);
 assert.equal(weekly.forming.o, 103);
 assert.equal(weekly.forming.c, 138);
 assert.equal(weekly.forming.v, 300);
 assert.equal(weekly.chart.at(-1).t, timestamp('2026-11-26'));
 const history = await route('history?symbol=RELIANCE&range=1y');
 assert.equal(history.bars.at(-1).t, timestamp('2026-11-26'));

 t.mock.timers.setTime(timestamp(current, '15:41'));
 const close = await route('pro?' + params + '&frame=daily&preview=1');
 assert.equal(close.forming, null);
 assert.equal(close.freshness.confirmedSession, current);
 assert.equal(close.chart.at(-1).candle.finalized, true);
 assert.equal(close.chart.at(-1).c, 138);
});

test('public intraday includes provisional provider candles and keeps them separate from completed bars', () => {
 const times = ['12:00','12:05','12:10','12:15'].map(time => timestamp(current, time));
 const source = toYahoo(times, [100,102,105,111], '5m');
 const now = timestamp(current, '12:17');
 const packet = Intraday.publicCandles(source, 15, 5, now, 5);
 assert.equal(packet.bars.length, 1);
 assert.equal(packet.bars[0].v, 300);
 assert.equal(packet.forming.t, times[3]);
 assert.equal(packet.forming.c, 112);
 assert.equal(packet.forming.v, 100);
 assert.equal(packet.forming.partialVolume, true);
 assert.equal(Intraday.publicCandles(source, 15, 5, timestamp(current, '12:31'), 5).forming, null);
});
