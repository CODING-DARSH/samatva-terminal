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
    res.writeHead(wRes.status, Object.fromEntries(wRes.headers.entries()));
    res.end(Buffer.from(await wRes.arrayBuffer()));
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end(err.stack || String(err));
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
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

// 1. Verify SINGULARITY Lab (#singularity)
await page.goto(`${baseUrl}/#singularity?symbol=RELIANCE`, { waitUntil: 'networkidle' });
await page.waitForSelector('#sing-3d-canvas', { timeout: 30000 });
await page.click('#sing-toggle-2d');
await page.click('[data-sing-theme="aurora"]');
const auroraTheme = await page.evaluate(() => document.documentElement.dataset.theme);
await page.click('#sing-cb-toggle');
const cbAttr = await page.evaluate(() => document.documentElement.dataset.cbPalette);
await page.click('[data-sing-theme="paper"]');
const paperTheme = await page.evaluate(() => document.documentElement.dataset.theme);

// Paper kill switch button toggle
await page.click('#sing-kill-btn');
await page.waitForFunction(() => document.querySelector('.sing-paper-banner')?.classList.contains('killed'));

const singDiag = await page.evaluate(() => ({
  title: document.title,
  hasCanvas: Boolean(document.querySelector('#sing-3d-canvas')),
  twoDVisible: !document.querySelector('#sing-2d-alt')?.hidden,
  claimsCount: document.querySelectorAll('.sing-claim').length,
  overflowX: document.documentElement.scrollWidth - window.innerWidth,
}));

// 2. Verify ORACLE (#trade-intelligence) on Dark Dusk theme
await page.click('[data-ab-theme="dark"]');
await page.goto(`${baseUrl}/#trade-intelligence?symbol=RELIANCE`, { waitUntil: 'networkidle' });
await page.waitForSelector('.oracle-kpi-grid', { timeout: 30000 });
const oracleSvgs = await page.evaluate(() => document.querySelectorAll('.oracle-svg').length);

// 3. Mobile 390px overflow check across #singularity
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${baseUrl}/#singularity?symbol=RELIANCE`, { waitUntil: 'networkidle' });
await page.waitForSelector('#sing-3d-canvas', { timeout: 30000 });
const mobileSingOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

await browser.close();
server.close();

console.log(JSON.stringify({
  auroraTheme,
  paperTheme,
  cbAttr,
  singDiag,
  oracleSvgs,
  mobileSingOverflow,
  consoleErrors,
  pageErrors,
  httpErrors,
}, null, 2));

if (consoleErrors.length || pageErrors.length || httpErrors.length || singDiag.overflowX > 0 || mobileSingOverflow > 0 || oracleSvgs < 5) {
  process.exitCode = 1;
}
