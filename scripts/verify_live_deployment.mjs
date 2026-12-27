import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('C:/Users/HP/Downloads/Aether-Terminal-FYERS-Update (1)/aether-fyers-update/node_modules/playwright');

const BASE_URL = 'https://equora-research.equora-public.workers.dev';

async function safeJson(res) {
  const ct = res.headers.get('content-type') || '';
  const text = await res.text();
  try {
    return { okJson: true, ct, data: JSON.parse(text) };
  } catch {
    return { okJson: false, ct, snippet: text.slice(0, 200) };
  }
}

async function checkHttp() {
  const staticPaths = [
    '/',
    '/abyss-tokens.css',
    '/abyss-workspaces.css',
    '/singularity-workspace.js',
    '/oracle-workspace.js',
    '/workspace.bundle.js?v=0677d0019116',
  ];
  const staticResults = {};
  for (const p of staticPaths) {
    const res = await fetch(`${BASE_URL}${p}`, { cache: 'no-store' });
    const text = p === '/' ? await res.text() : null;
    staticResults[p] = {
      status: res.status,
      hasBundleTag: text ? text.includes('workspace.bundle.js?v=0677d0019116') : undefined,
      hasSingularityNav: text ? text.includes('#singularity') : undefined,
    };
  }

  const headers = { 'Content-Type': 'application/json', Origin: BASE_URL };
  const oracleRes = await fetch(`${BASE_URL}/api/v2/oracle`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ symbol: 'RELIANCE', mode: 'optimize', horizon: 10, capital: 500000, maxMonetaryLoss: 10000 }),
  });
  const oracleParsed = await safeJson(oracleRes);

  const singAnalyzeRes = await fetch(`${BASE_URL}/api/v2/singularity`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ symbol: 'RELIANCE', action: 'analyze' }),
  });
  const singAnalyzeParsed = await safeJson(singAnalyzeRes);

  const singAiRes = await fetch(`${BASE_URL}/api/v2/singularity`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      symbol: 'RELIANCE',
      action: 'ask_ai',
      query: 'Summarize verified analytical claims for RELIANCE.',
    }),
  });
  const singAiParsed = await safeJson(singAiRes);

  const singLiveRes = await fetch(`${BASE_URL}/api/v2/singularity`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      action: 'validate_paper_order',
      liveMode: true,
      symbol: 'RELIANCE',
      side: 'BUY',
      quantity: 1,
    }),
  });
  const singLiveParsed = await safeJson(singLiveRes);

  const oracleJson = oracleParsed.data;
  const singAnalyzeJson = singAnalyzeParsed.data;
  const singAiJson = singAiParsed.data;
  const singLiveJson = singLiveParsed.data;

  return {
    staticResults,
    oracleApi: {
      status: oracleRes.status,
      parsed: oracleParsed.okJson ? undefined : oracleParsed,
      oracleStatus: oracleJson?.status,
      barsCount: oracleJson?.provenance?.barsCount,
      profilesCount: oracleJson?.result?.profiles ? Object.keys(oracleJson.result.profiles).length : 0,
      hasRecommended: Boolean(oracleJson?.result?.primaryRecommendation),
    },
    singAnalyzeApi: {
      status: singAnalyzeRes.status,
      parsed: singAnalyzeParsed.okJson ? undefined : singAnalyzeParsed,
      singStatus: singAnalyzeJson?.status,
      symbol: singAnalyzeJson?.symbol,
      barsCount: singAnalyzeJson?.provenance?.barsCount,
      surfacePointsCount: singAnalyzeJson?.surface3D?.points?.length ?? 0,
      mlActionableAllowed: singAnalyzeJson?.mlResearch?.actionableSignalAllowed,
      claimsCount: Array.isArray(singAnalyzeJson?.ai?.claims) ? singAnalyzeJson.ai.claims.length : 0,
    },
    singAiApi: {
      status: singAiRes.status,
      parsed: singAiParsed.okJson ? undefined : singAiParsed,
      providerStatus: singAiJson?.ai?.providerStatus,
      claimsCount: Array.isArray(singAiJson?.ai?.claims) ? singAiJson.ai.claims.length : 0,
    },
    singLiveGuardApi: {
      status: singLiveRes.status,
      parsed: singLiveParsed.okJson ? undefined : singLiveParsed,
      error: singLiveJson?.error,
    },
  };
}

async function checkBrowser() {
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

  try {
    await page.goto(`${BASE_URL}/#singularity?symbol=RELIANCE`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#sing-3d-canvas', { timeout: 30000 });
    await page.click('#sing-toggle-2d');
    await page.click('[data-sing-theme="aurora"]');
    const auroraTheme = await page.evaluate(() => document.documentElement.dataset.theme);
    await page.click('#sing-cb-toggle');
    const cbAttr = await page.evaluate(() => document.documentElement.dataset.cbPalette);
    await page.click('[data-sing-theme="paper"]');
    const paperTheme = await page.evaluate(() => document.documentElement.dataset.theme);

    await page.click('#sing-kill-btn');
    await page.waitForFunction(() => document.querySelector('.sing-paper-banner')?.classList.contains('killed'));

    const singDiag = await page.evaluate(() => ({
      title: document.title,
      hasCanvas: Boolean(document.querySelector('#sing-3d-canvas')),
      twoDVisible: !document.querySelector('#sing-2d-alt')?.hidden,
      claimsCount: document.querySelectorAll('.sing-claim').length,
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
    }));

    await page.click('[data-ab-theme="dark"]');
    await page.goto(`${BASE_URL}/#trade-intelligence?symbol=RELIANCE`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.oracle-kpi-grid', { timeout: 30000 });
    const oracleSvgs = await page.evaluate(() => document.querySelectorAll('.oracle-svg').length);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE_URL}/#singularity?symbol=RELIANCE`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#sing-3d-canvas', { timeout: 30000 });
    const mobileSingOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

    return {
      auroraTheme,
      paperTheme,
      cbAttr,
      singDiag,
      oracleSvgs,
      mobileSingOverflow,
      consoleErrors,
      pageErrors,
      httpErrors,
    };
  } catch (err) {
    const domDiag = await page.evaluate(() => ({
      hash: location.hash,
      bodySnippet: (document.body?.innerText || '').slice(0, 1200),
      singContentHtml: (document.querySelector('#sing-content')?.innerHTML || '').slice(0, 600),
    })).catch(() => null);
    return {
      error: err.message,
      domDiag,
      consoleErrors,
      pageErrors,
      httpErrors,
    };
  } finally {
    await browser.close();
  }
}

const httpReport = await checkHttp();
console.log('HTTP_REPORT:', JSON.stringify(httpReport, null, 2));
const browserReport = await checkBrowser();
console.log('BROWSER_REPORT:', JSON.stringify(browserReport, null, 2));

const failed =
  Boolean(browserReport.error) ||
  Object.values(httpReport.staticResults).some((r) => r.status !== 200) ||
  !httpReport.staticResults['/'].hasBundleTag ||
  !httpReport.staticResults['/'].hasSingularityNav ||
  httpReport.oracleApi.status !== 200 ||
  httpReport.singAnalyzeApi.status !== 200 ||
  httpReport.singAiApi.status !== 200 ||
  httpReport.singLiveGuardApi.status !== 403 ||
  browserReport.consoleErrors.length > 0 ||
  browserReport.pageErrors.length > 0 ||
  browserReport.httpErrors.length > 0 ||
  (browserReport.singDiag?.overflowX ?? 1) > 0 ||
  (browserReport.mobileSingOverflow ?? 1) > 0 ||
  (browserReport.oracleSvgs ?? 0) < 5;

if (failed) {
  process.exitCode = 1;
}
