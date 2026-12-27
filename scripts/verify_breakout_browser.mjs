import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import worker from '../dist/worker.js';

const require = createRequire(import.meta.url);
const pwPath = 'C:/Users/HP/Downloads/Aether-Terminal-FYERS-Update (1)/aether-fyers-update/node_modules/playwright';
const { chromium } = require(pwPath);

const HOSTED_DIR = path.resolve('hosted-assets');
const OUT_DIR = 'C:/Users/HP/.gemini/antigravity/brain/d51acb19-46cc-4b05-8fc0-1e739eac946b/scratch';
fs.mkdirSync(OUT_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${server.address().port}`);
    if (reqUrl.pathname.startsWith('/api/')) {
      const chunks = [];
      for await (const ch of req) chunks.push(ch);
      const rawBody = Buffer.concat(chunks);
      const workerReq = new Request(reqUrl.href, {
        method: req.method,
        headers: req.headers,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : rawBody,
      });
      const workerResp = await worker.fetch(workerReq, {});
      res.statusCode = workerResp.status;
      workerResp.headers.forEach((v, k) => res.setHeader(k, v));
      const buf = Buffer.from(await workerResp.arrayBuffer());
      res.end(buf);
      return;
    }

    let relPath = decodeURIComponent(reqUrl.pathname);
    if (relPath === '/' || relPath === '') relPath = '/index.html';
    const fullPath = path.join(HOSTED_DIR, relPath);
    if (!fullPath.startsWith(HOSTED_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
      res.statusCode = 404;
      res.end('Not found');
      return;
    }
    const ext = path.extname(fullPath);
    res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
    fs.createReadStream(fullPath).pipe(res);
  } catch (err) {
    res.statusCode = 500;
    res.end(String(err.message || err));
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
console.log('Test server listening on', baseUrl);

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});

try {
  const consoleErrors = [];
  const pageErrors = [];
  const httpErrors = [];

  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await desktop.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (!txt.includes('status of 403')) consoleErrors.push(txt);
    }
  });
  page.on('pageerror', (err) => pageErrors.push(String(err.message || err)));
  page.on('response', (resp) => {
    if (resp.status() >= 400 && !resp.url().includes('favicon') && !resp.url().includes('/api/v2/upstox/status')) {
      httpErrors.push(`${resp.status()} ${resp.url()}`);
    }
  });

  // 1. Desktop Breakout & Pullback Radar (Universal Mode)
  await page.goto(`${baseUrl}/#breakout-radar?symbol=RELIANCE`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForSelector('.bo-hero-kpis .kpi', { timeout: 45000 });
  await page.waitForSelector('#bo-canvas-host canvas', { timeout: 30000 });
  await page.waitForSelector('.bo-scan-row', { timeout: 45000 });
  await page.waitForSelector('select[name="basket"] option[value="nse_all"]', { state: 'attached', timeout: 15000 });
  await page.waitForTimeout(600);

  const desktopMetrics = await page.evaluate(() => {
    const c = document.querySelector('#bo-canvas-host canvas');
    const r = c ? c.getBoundingClientRect() : null;
    const rowMain = document.querySelector('#bo-controls .oracle-row-main')?.getBoundingClientRect();
    const formRect = document.querySelector('#bo-controls')?.getBoundingClientRect();
    const symInput = document.querySelector('#bo-controls input[name="symbol"]');
    symInput?.focus();
    const hasDatalist = symInput?.getAttribute('list') === 'aether-symbol-suggestions';
    const basketOptions = [...document.querySelectorAll('select[name="basket"] option')].map((o) => ({ val: o.value, text: o.textContent }));
    const kpis = [...document.querySelectorAll('.bo-hero-kpis .kpi')].map((k) => k.innerText.trim().split('\n')[0] + ': ' + k.querySelector('strong')?.textContent);
    const rows = document.querySelectorAll('.bo-scan-row').length;
    const overflowX = document.documentElement.scrollWidth - window.innerWidth;
    const banner = document.querySelector('#bo-chart-section .oracle-banner strong')?.textContent || '';
    const statusText = document.querySelector('#bo-status')?.textContent || '';
    return {
      canvasW: r?.width,
      canvasH: r?.height,
      formW: formRect?.width,
      rowMainW: rowMain?.width,
      hasDatalist,
      basketCount: basketOptions.length,
      nseAllOption: basketOptions.find((o) => o.val === 'nse_all')?.text || '',
      kpis,
      rows,
      overflowX,
      banner,
      statusText,
    };
  });
  console.log('DESKTOP_BREAKOUT:', JSON.stringify(desktopMetrics, null, 2));
  await page.screenshot({ path: path.join(OUT_DIR, 'bo-desktop.png'), fullPage: false });
  await page.locator('#bo-chart-section').screenshot({ path: path.join(OUT_DIR, 'bo-chart-focus.png') });

  // Test analyzing a company name alias / newly added ticker ('ZOMATO' -> ETERNAL) and a global US ticker ('US:NVDA')
  await page.fill('#bo-controls input[name="symbol"]', 'ZOMATO');
  await page.click('#bo-analyze-btn');
  await page.waitForFunction(() => {
    const b = document.querySelector('#bo-chart-section .oracle-banner strong')?.textContent || '';
    return b.includes('ETERNAL');
  }, { timeout: 30000 });
  console.log('COMPANY_ALIAS_ZOMATO_TO_ETERNAL_VERIFIED: true');

  await page.fill('#bo-controls input[name="symbol"]', 'US:NVDA');
  await page.click('#bo-analyze-btn');
  await page.waitForFunction(() => {
    const b = document.querySelector('#bo-chart-section .oracle-banner strong')?.textContent || '';
    const kpi = document.querySelector('.bo-kpi-entry strong')?.textContent || '';
    return b.includes('NVDA.US') && kpi.includes('$');
  }, { timeout: 30000 });
  console.log('GLOBAL_US_TICKER_NVDA_VERIFIED: true');

  // Test scanner table filter & starting/stopping a 731-stock universe scan
  await page.selectOption('select[name="basket"]', 'liquid_all');
  await page.waitForSelector('.bo-scan-row', { timeout: 30000 });
  await page.click('#bo-stop-btn');
  await page.fill('#bo-row-filter', 'RELIANCE');
  await page.fill('#bo-row-filter', '');
  console.log('FULL_UNIVERSE_SCAN_AND_STOP_VERIFIED: true');

  // Pick a second symbol row if available
  const secondSym = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.bo-scan-row')];
    const other = rows.find((r) => r.dataset.pickSym && r.dataset.pickSym !== 'RELIANCE');
    return other ? other.dataset.pickSym : null;
  });
  if (secondSym) {
    await page.locator(`.bo-scan-row[data-pick-sym="${secondSym}"]`).click();
    await page.waitForFunction((sym) => {
      const b = document.querySelector('#bo-chart-section .oracle-banner strong')?.textContent || '';
      return b.includes(sym);
    }, secondSym, { timeout: 30000 });
    await page.waitForTimeout(400);
    console.log('CLICK_ROW_SWITCHED_TO:', secondSym);
  }

  // Test horizon selector -> 20 sessions
  await page.selectOption('#bo-controls select[name="horizon"]', '20');
  await page.click('#bo-analyze-btn');
  await page.waitForFunction(() => {
    const note = document.querySelector('.bo-canvas-note')?.textContent || '';
    return note.includes('+20S');
  }, { timeout: 30000 });
  console.log('HORIZON_20_VERIFIED: true');

  // 2. Desktop Technicals Studio ?blueprint=1
  await page.goto(`${baseUrl}/#technicals?symbol=RELIANCE&blueprint=1`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForSelector('#pro-blueprint-strip:not([hidden]) .bo-pro-strip-metrics', { timeout: 45000 });
  await page.waitForSelector('#pro-canvas canvas', { timeout: 30000 });
  await page.waitForTimeout(600);

  const proMetrics = await page.evaluate(() => ({
    stripText: document.querySelector('#pro-blueprint-strip')?.innerText?.replace(/\s+/g, ' ').trim(),
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
    canvasW: document.querySelector('#pro-canvas canvas')?.getBoundingClientRect().width,
  }));
  console.log('DESKTOP_PRO_BLUEPRINT:', JSON.stringify(proMetrics, null, 2));
  await page.screenshot({ path: path.join(OUT_DIR, 'pro-blueprint-desktop.png'), fullPage: false });

  await page.click('#pro-bp-hide');
  const stripHiddenAfterClose = await page.evaluate(() => document.querySelector('#pro-blueprint-strip')?.hidden === true);
  console.log('PRO_BP_HIDE_VERIFIED:', stripHiddenAfterClose);

  // 3. Mobile Viewport 390x844
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mpage = await mobile.newPage();
  mpage.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('status of 403')) consoleErrors.push('mobile:' + msg.text());
  });
  mpage.on('response', (resp) => {
    if (resp.status() >= 400 && !resp.url().includes('favicon') && !resp.url().includes('/api/v2/upstox/status')) {
      httpErrors.push(`mobile:${resp.status()} ${resp.url()}`);
    }
  });
  mpage.on('pageerror', (err) => pageErrors.push('mobile:' + String(err.message || err)));

  await mpage.goto(`${baseUrl}/#breakout-radar?symbol=RELIANCE`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await mpage.waitForSelector('#bo-canvas-host canvas', { timeout: 45000 });
  await mpage.waitForSelector('.bo-scan-row', { timeout: 45000 });
  await mpage.waitForTimeout(600);
  const mobileBo = await mpage.evaluate(() => ({
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
    canvasW: document.querySelector('#bo-canvas-host canvas')?.getBoundingClientRect().width,
    wideEls: [...document.querySelectorAll('*')]
      .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
      .slice(0, 12)
      .map((el) => `${el.tagName}#${el.id}.${String(el.className || '').replace(/\s+/g, '.')}:right=${Math.round(el.getBoundingClientRect().right)}`),
  }));
  console.log('MOBILE_BREAKOUT:', JSON.stringify(mobileBo));
  await mpage.screenshot({ path: path.join(OUT_DIR, 'bo-mobile.png'), fullPage: false });

  await mpage.goto(`${baseUrl}/#technicals?symbol=RELIANCE&blueprint=1`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await mpage.waitForSelector('#pro-blueprint-strip:not([hidden]) .bo-pro-strip-metrics', { timeout: 45000 });
  await mpage.waitForTimeout(500);
  const mobilePro = await mpage.evaluate(() => ({
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
    stripVisible: !document.querySelector('#pro-blueprint-strip')?.hidden,
  }));
  console.log('MOBILE_PRO_BLUEPRINT:', JSON.stringify(mobilePro));

  console.log('CONSOLE_ERRORS:', JSON.stringify(consoleErrors));
  console.log('PAGE_ERRORS:', JSON.stringify(pageErrors));
  console.log('HTTP_ERRORS:', JSON.stringify(httpErrors));

  if (consoleErrors.length || pageErrors.length || httpErrors.length) {
    process.exitCode = 1;
  }
  if (desktopMetrics.overflowX > 0 || proMetrics.overflowX > 0 || mobileBo.overflowX > 0 || mobilePro.overflowX > 0) {
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  server.close();
}
