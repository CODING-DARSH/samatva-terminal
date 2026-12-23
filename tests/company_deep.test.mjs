import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseScreenerDeep,
  parseSchedule,
  parseInvestorHolders,
  computeSeasonality,
} from '../worker-src/lib/company-deep.mjs';

test('parseSchedule parses percentages and INR Cr tooltips cleanly', () => {
  const s = parseSchedule({
    'Material Cost %': {
      'Mar 2024': '65%',
      'Mar 2025': '64%',
      'TTM': '63%',
      tooltips: { 'Mar 2024': '₹585,343 Cr', 'Mar 2025': '₹610,000 Cr' },
    },
    'Employee Cost %': { 'Mar 2024': '4%', 'Mar 2025': '4.2%', 'TTM': '4.1%' },
  }, 6);
  assert.deepEqual(s.periods, ['Mar 2024', 'Mar 2025', 'TTM']);
  assert.equal(s.rows.length, 2);
  assert.equal(s.rows[0].values[0].num, 65);
  assert.equal(s.rows[0].values[0].inr, '₹585,343 Cr');
});

test('parseInvestorHolders sorts descending and computes QoQ/YoY deltas', () => {
  const h = parseInvestorHolders({
    'Family Trust A': { 'Dec 2024': '10.00', 'Mar 2025': '10.20', 'Jun 2025': '10.50', 'Sep 2025': '10.50', 'Dec 2025': '10.80' },
    'Small LLP': { 'Sep 2025': '1.00', 'Dec 2025': '1.25' },
  });
  assert.equal(h.length, 2);
  assert.equal(h[0].name, 'Family Trust A');
  assert.equal(h[0].latestPct, 10.8);
  assert.ok(Math.abs(h[0].qoqDelta - 0.3) < 1e-6);
  assert.ok(Math.abs(h[0].yoyDelta - 0.8) < 1e-6);
  assert.equal(h[1].name, 'Small LLP');
  assert.equal(h[1].yoyDelta, null);
});

test('computeSeasonality flags peak/trough spread properly', () => {
  const sea = computeSeasonality(
    [
      { period: 'Jun 2025', value: 100 },
      { period: 'Sep 2025', value: 105 },
      { period: 'Dec 2025', value: 130 },
      { period: 'Mar 2026', value: 110 },
    ],
    [
      { period: 'Jun 2025', value: 12 },
      { period: 'Sep 2025', value: 13 },
      { period: 'Dec 2025', value: 16 },
      { period: 'Mar 2026', value: 14 },
    ]
  );
  assert.equal(sea.isSeasonal, true);
  assert.equal(sea.peakQuarter, 'Dec');
  assert.equal(sea.troughQuarter, 'Jun');
  assert.equal(sea.spreadPct, 30);
});

test('parseScreenerDeep extracts companyId, about, concalls, ratings & links', () => {
  const html = `
    <div data-company-id="2726"></div>
    <div class="company-profile">
      <div class="sub show-more-box about"><p>Manufactures specialty chemicals and polymers.</p></div>
      <div class="sub commentary"><p>Segments: Polymers 60%, Chemicals 40%. [1]</p></div>
    </div>
    <ul id="top-ratios"></ul>
    <a href="https://example.com">Website</a>
    <a href="https://www.bseindia.com/stock-share-price/x/500325/">BSE: 500325</a>
    <section id="profit-loss"><table><thead><tr><th></th><th>Mar 2024</th><th>Mar 2025</th></tr></thead>
      <tbody><tr><td>Sales</td><td>1000</td><td>1200</td></tr><tr><td>Net Profit</td><td>100</td><td>140</td></tr></tbody></table></section>
    <section id="documents">
      <h3>Concalls</h3><ul><li>Jul 2026 <a href="https://www.bseindia.com/a.pdf">Transcript</a> <a href="https://www.bseindia.com/b.pdf">PPT</a></li></ul>
      <h3>Credit ratings</h3><ul><li><a href="https://www.icra.in/r.pdf">Rating update from ICRA</a></li></ul>
    </section>
  `;
  const parsed = parseScreenerDeep(html, 'TESTCO');
  assert.equal(parsed.companyId, '2726');
  assert.match(parsed.about, /specialty chemicals/);
  assert.match(parsed.keyPoints, /Polymers 60%/);
  assert.equal(parsed.links.bseCode, '500325');
  assert.equal(parsed.links.website, 'https://example.com/');
  assert.equal(parsed.concalls.length, 1);
  assert.equal(parsed.concalls[0].transcriptUrl, 'https://www.bseindia.com/a.pdf');
  assert.equal(parsed.creditRatings.length, 1);
  assert.equal(parsed.fullPnl.rows.length, 2);
});
