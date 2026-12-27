import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('C:/Users/HP/Downloads/Aether-Terminal-FYERS-Update (1)/aether-fyers-update/node_modules/playwright');
const workerMod = await import('../dist/worker.js');
const worker = workerMod.default;

const ASSETS_DIR = path.resolve('hosted-assets');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url, 'http://127.0.0.1');
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const bodyBuf = Buffer.concat(chunks);

    const env = {
      ASSETS: {
        fetch: async (r) => {
          const u = new URL(typeof r === 'string' ? r : r.url);
          const rel = u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\/+/, '');
          const filePath = path.join(ASSETS_DIR, rel);
          if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
            return new Response('Not found', { status: 404 });
          }
          const ext = path.extname(filePath);
          return new Response(fs.readFileSync(filePath), {
            status: 200,
            headers: { 'Content-Type': MIME[ext] || 'application/octet-stream' },
          });
        },
      },
    };

    const webReq = new Request(`http://127.0.0.1:${server.address().port}${reqUrl.pathname}${reqUrl.search}`, {
      method: req.method,
      headers: req.headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : bodyBuf,
    });
    const wRes = await worker.fetch(webReq, env);
    const outHeaders = Object.fromEntries(wRes.headers.entries());
    // Strip strict TLS/HTTPS-only CSP or keep local http clean
    res.writeHead(wRes.status, outHeaders);
    res.end(Buffer.from(await wRes.arrayBuffer()));
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end(err.stack || String(err));
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({
  headless: true,
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
});
const consoleErrors = [];
const pageErrors = [];
const httpErrors = [];

const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
page.on('pageerror', (err) => pageErrors.push(err.message));
page.on('response', (res) => { if (res.status() >= 400) httpErrors.push(`${res.status()} ${res.url()}`); });

await page.goto(`${baseUrl}/#trade-intelligence?symbol=RELIANCE`, { waitUntil: 'networkidle' });
await page.waitForSelector('.oracle-kpi-grid', { timeout: 25000 });
await page.waitForSelector('.oracle-svg', { timeout: 10000 });

const desktopDiag = await page.evaluate(() => ({
  title: document.title,
  kpis: document.querySelectorAll('.oracle-kpi-grid .kpi').length,
  svgs: document.querySelectorAll('.oracle-svg').length,
  heatCells: document.querySelectorAll('.oracle-heat-cell').length,
  profilesRows: document.querySelectorAll('.oracle-section table tbody tr').length,
  bannerText: document.querySelector('.oracle-banner-top')?.textContent?.trim() || '',
  overflowX: document.documentElement.scrollWidth - window.innerWidth,
}));

// Click heatmap cell or profile Inspect button to switch into Evaluate Mode & verify re-render
await page.click('[data-load-eval]');
await page.waitForSelector('.oracle-banner-top', { timeout: 20000 });
await page.waitForFunction(() => document.querySelector('.oracle-banner-top')?.textContent?.includes('EVALUATE'));
const evalDiag = await page.evaluate(() => ({
  bannerText: document.querySelector('.oracle-banner-top')?.textContent?.trim() || '',
  modeVal: document.querySelector('#oracle-form select[name="mode"]')?.value,
  svgs: document.querySelectorAll('.oracle-svg').length,
}));

// Switch themes (Black OLED & Atlas Light Canvas)
await page.click('[data-ab-theme="light"]');
const lightTheme = await page.evaluate(() => document.documentElement.dataset.theme);
await page.click('[data-ab-theme="dark"]');

// Mobile viewport check
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(200);
const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

// Check Ctrl+K Palette opens & lists ORACLE
await page.setViewportSize({ width: 1440, height: 900 });
await page.click('#ab-cmdk-trigger');
const cmdkHasOracle = await page.evaluate(() => document.querySelector('#ab-cmdk-list')?.textContent?.includes('ORACLE'));
await page.click('#ab-cmdk-close');

await browser.close();
server.close();

console.log(JSON.stringify({
  desktopDiag,
  evalDiag,
  lightTheme,
  mobileOverflow,
  cmdkHasOracle,
  consoleErrors,
  pageErrors,
  httpErrors,
}, null, 2));

if (consoleErrors.length || pageErrors.length || httpErrors.length || desktopDiag.overflowX > 0 || mobileOverflow > 0 || desktopDiag.svgs < 5) {
  process.exitCode = 1;
}
