import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('C:/Users/HP/Downloads/Aether-Terminal-FYERS-Update (1)/aether-fyers-update/node_modules/playwright');
const origin = new URL(process.argv[2]).origin;
const capture = process.argv.includes('--capture');
const hash = '27bf70457d87';
const root = await fetch(origin, { cache: 'no-store' });
assert.equal(root.status, 200);
const html = await root.text();
assert.ok(html.includes(`/workspace.bundle.js?v=${hash}`), 'Expected frontend release fingerprint');
for (const path of ['/abyss-shell.css?v=2', '/abyss-workspaces.css?v=2', `/workspace.bundle.js?v=${hash}`]) {
  const response = await fetch(origin + path, { cache: 'no-store' });
  assert.equal(response.status, 200, path);
  await response.arrayBuffer();
}

const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const results = [];
try {
  for (const width of [1440, 390]) {
    const mobile = width === 390;
    const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 900 },
      colorScheme: 'dark', isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem('aether:theme', 'black'));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + '/#technicals?symbol=INDHOTEL&frame=daily&range=5y', { waitUntil: 'domcontentloaded' });
    await page.locator('.aether-chart-host[data-visible-bars] canvas').waitFor({ timeout: 25000 });
    const info = await page.evaluate(() => {
      const nav = document.querySelector('.terminal-nav');
      const chart = document.querySelector('.aether-chart-host');
      const tabs = document.querySelector('.pro-navigation');
      return { pageWidth: document.documentElement.scrollWidth, navHeight: nav.clientHeight,
        bars: Number(chart.dataset.visibleBars), tabRows: new Set([...tabs.children].map(tab => tab.offsetTop)).size,
        caption: document.querySelector('#chart-caption').textContent };
    });
    assert.equal(info.pageWidth, width);
    assert.equal(info.tabRows, 1);
    assert.ok(info.bars >= 28 && info.bars <= 160);
    if (mobile) assert.ok(info.navHeight <= 60);
    if (capture) await page.screenshot({ path: `../../outputs/EQUORA-chart-${mobile ? 'mobile' : 'desktop'}.jpg`, type: 'jpeg', quality: 92 });
    await page.goto(origin + '/#singularity?symbol=INDHOTEL', { waitUntil: 'domcontentloaded' });
    await page.locator('#sing-3d-canvas').waitFor({ timeout: 25000 });
    await page.locator('#sing-toggle-2d').click();
    await page.locator('#sing-2d-alt').waitFor();
    assert.ok(await page.locator('.sing-claim').count() >= 5);
    await page.getByText(/SIMULATED PAPER EXECUTION ONLY/).waitFor();
    if (!mobile) {
      await page.goto(origin + '/#trade-intelligence?symbol=INDHOTEL', { waitUntil: 'domcontentloaded' });
      await page.locator('.oracle-kpi-grid').waitFor({ timeout: 25000 });
    }
    assert.deepEqual(errors, []);
    results.push({ width, ...info });
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(JSON.stringify({ origin, hash, results }, null, 2));
