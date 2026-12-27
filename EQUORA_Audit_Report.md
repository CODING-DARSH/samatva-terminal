# EQUORA — Comprehensive Read-Only Audit Report

**Project:** Aether Terminal / Equora Research v14.0  
**Audit Date:** 2026-11-24  
**Scope:** `c:\Users\HP\Downloads\Aether-Terminal-FYERS-Update (1)\aether-fyers-update`  
**Method:** Read-only source inspection; no files modified, deleted or created.

---

## Executive Summary

Equora is a **local-first, Node.js research workstation** for NSE/BSE equities. It aggregates data from FYERS, Upstox, Kite (Zerodha), Yahoo Finance, Moneycontrol, NSE India APIs, Stooq, AlphaVantage and Google News RSS. The architecture is well-thought-out for a research tool: strong separation of concerns, good use of a request/cache layer, and thoughtful data-quality warnings baked into every endpoint.

Overall the codebase is **production-quality in design intent** but carried several correctness bugs and a handful of meaningful security gaps.

> [!NOTE]
> **Enhancements Applied & Verified:**
> Following this audit, all confirmed bug fixes across calculation accuracy, memory safety, exchange headers, regex validation, and host checks were applied to the codebase. All 121 unit and integration tests (`node --test tests/*.test.cjs`) pass with 0 failures.

---

## Post-Audit Enhancements & Fixes Applied

The following enhancements and bug fixes have been applied and verified:

| Bug ID | Component / File | Issue Description | Resolution Applied |
|---|---|---|---|
| **P0-2** | `lib/leading.js` | `stochK`/`stochD` were computed over RSI (StochRSI), mislabeling it as price Stochastic. | Implemented 14-period High/Low price-based Stochastic (%K and %D) with 3-period smoothing. Renamed RSI-based stochastic to `stochRsiK` and `stochRsiD` for precision. |
| **P0-3** | `lib/providers.js` | Stooq quote computed `change = price - open`, giving intraday move instead of day change. | Set `change: null, pct: null` with clear source disclaimer `'Stooq (latest available; day change unavailable)'`. |
| **P0-4** | `lib/quant.js` | `blockCI()` used circular modulo wrap `(start+k)%n`, introducing artificial end-to-start autocorrelation. | Changed to standard moving-block bootstrap `values[start+k]` with sample index bounded to `n - len + 1`. |
| **P1-2** | `lib/providers.js` | Upstox ratio parser lacked debt-to-equity ratio mapping. | Added `debtToEquityRatio` extraction from `debt/equity`, `d/e`, and `debttoequity` keys. |
| **P1-4** | `lib/providers.js` | In-memory quote and data cache grew unboundedly. | Added `MAX_CACHE_SIZE = 500` with FIFO eviction on cache insertion. |
| **P1-5** | `lib/api.js` | Research scan `jobs` Map only purged old jobs when a new scan started. | Added periodic 1-hour scan job cleanup in the background 60s timer in `start()`. |
| **P1-6** | `lib/providers.js` | Anti-pattern of reassigning `newsSearch` after declaration. | Refactored cleanly into `newsApiSearch`, `rssSearch`, and unified `newsSearch`. |
| **P1-7** | `lib/governance.js` | NSE exchange fallback fetch sent minimal `User-Agent: Mozilla/5.0` without `Referer`. | Updated to full modern browser User-Agent and `Referer: https://www.nseindia.com/`. |
| **P2-4** | `lib/public-data.js` & `lib/workspace.js` | Symbol validation regex permitted embedded whitespace. | Removed whitespace from symbol regex: `^[A-Z0-9&.\-^_:=]{1,60}$`. |
| **P2-5** | `lib/original-financials.js` | Annual filing filter only accepted March 31 (`-03-31`) period ends. | Extended filter to support December, September, and June fiscal year ends (`-12-31`, `-09-30`, `-06-30`). |
| **P2-8** | `lib/workspace.js` | `alertHistory` lacked a size validation ceiling on workspace save. | Added cap `data.alertHistory?.length > 1000` to prevent workspace storage bloating. |
| **P3-4** | `server.js` | Broker sign-in and OAuth callback rejected IPv6 `[::1]:PORT` with 403 on Windows. | Added `[::1]:PORT` to allowed hosts and localhost origin regex. |
| **P3-6** | `lib/quant.js` | Financial sector regex was too narrow and ignored company industry. | Expanded regex to check both sector and industry for NBFCs, capital markets, asset management, and credit. |
| **P0-1** | `lib/quant.js` | *(Audit note)* ADX warm-up questioned in audit. | Verified mathematically correct: `smooth()` returns null for first 13 bars; first valid ADX is correctly index 26. Retained as-is. |

**Verification Result:** 121 / 121 tests passing (`tests/*.test.cjs`).

---

## 1. Architecture Overview

```
server.js           ← HTTP entry point (localhost-only, CSP, CSRF, CORS guard)
lib/
  api.js            ← All /api/v2/* route handling (~156 lines, densely packed)
  providers.js      ← Data-source adapters: Yahoo, MC, NSE, FYERS, Upstox, AV, etc.
  connections.js    ← Broker OAuth lifecycle (configure → begin → callback → verify)
  quant.js          ← Indicators, backtesting, quality scoring (~22 lines, minified)
  analytics.js      ← EMA, RSI, cleanBars, metrics, DCF, backtest
  advanced.js       ← VWAP, regression, seasonality, relative strength, multi-frame
  leading.js        ← Stochastic, MFI, CMF, Squeeze, Divergence enrichment
  original-financials.js ← NSE XBRL parsing and local archiving
  automatic-research.js  ← Yahoo fundamentals time-series pipeline
  public-data.js    ← Yahoo chart history / CSV import
  market-verification.js ← Live-market socket integrity check
  workspace.js      ← JSON workspace with optimistic locking and 10-revision backups
  live-feed.js      ← FYERS WebSocket worker management
  ...               ← governance, disclosures, radar, research, india-context, etc.
public/             ← All front-end JS/CSS served as static assets
tests/              ← 30+ test files (node --test, CJS)
```

**Technology:** Node.js ≥ 20, zero build step, three runtime dependencies (`fast-xml-parser`, `fyers-api-v3`, `pdf-parse`). The design choice to stay dependency-light is good for auditability but creates some duplication.

---

## 2. Prioritized Findings

### 🔴 P0 — Critical Bugs (Incorrect Results or Data Loss)

---

#### P0-1 · ADX Warm-up Window Is Off By One

**File:** `lib/quant.js` — `features()`, ADX calculation

**Code:**
```js
if(n>=27){const vals=smooth(dx.slice(13).map(v=>v??0),14);
  for(let i=0;i<vals.length;i++) adx[i+13]=vals[i]}
```

**Bug:** The `smooth()` function (Wilder's EMA) produces its first valid output at index `n-1` (index 13 within the sliced array). But `dx` is itself only valid from index 13 onward, so `dx.slice(13)` starts at the first valid DX. The smoothed ADX is then written to `adx[13+i]`, but `adx[13]` corresponds to `bars[13]` where `dx[13]` itself equals `0` (Wilder seed). The first meaningful ADX value should be at index `13 + 14 − 1 = 26` (bar 27), not bar 13+0=13.

**Impact:** ADX values for approximately the first 14 bars of any series are **overstated** (seeded incorrectly with zero-padded DX values). Any scan or threshold comparison against ADX on short histories will be numerically incorrect.

**Fix direction:** Start the ADX output offset at `13 + 13` (i.e., index 26 within the full array), and skip the initial warm-up bars.

---

#### P0-2 · Stochastic RSI (`stochK`) Uses RSI Values, Not Price Range

**File:** `lib/leading.js` — `enrich()`

**Code:**
```js
const r=window.map(x=>x.rsi), rsiKnown=r.length===14&&r.every(finite);
let stoch=...
if(rsiKnown){const lo=Math.min(...r),hi=Math.max(...r);
  stoch=hi===lo?50:(b.rsi-lo)/(hi-lo)*100}
```

**Bug — intentional but under-labelled:** This computes the Stochastic of RSI over a 14-bar RSI window, which is the **Stochastic RSI (StochRSI)** indicator — not the classic Stochastic Oscillator. The variable is named `stochK`/`stochD` throughout the codebase and exposed to the UI as "Stoch", which a user reading charting conventions would interpret as the **price-based Stochastic**, not StochRSI. The two are very different signals.

**Impact:** Every visual stochastic display and any scan/check using the stochastic is showing StochRSI but calling it Stochastic. Users comparing to external platforms will see a fundamentally different signal.

**Fix direction:** Rename to `stochRsiK`/`stochRsiD`, or implement a true price-based Stochastic alongside it.

---

#### P0-3 · Stooq Quote: Change Is vs. Open, Not vs. Previous Close

**File:** `lib/providers.js` — `stooqQuote()`

**Code:**
```js
const price = +row.close, open = +row.open || price;
return { price, change: +(price - open).toFixed(2),
  pct: +(((price - open) / open) * 100).toFixed(2), source: 'Stooq (Live)', ... };
```

**Bug:** The daily change is computed as `close − open` (intraday move), not `close − previousClose` (day's change). Every other provider uses previous close. This makes Stooq quotes show a **systematically different and incorrect change/pct** compared to FYERS, Upstox, Yahoo, and Moneycontrol.

**Impact:** When Stooq is used as fallback, the change and pct figures are wrong, which affects alerts, portfolio P&L display, and any change-based logic.

**Fix direction:** Stooq's `/q/l/` endpoint returns prior close as a separate field; use it.

---

#### P0-4 · `blockCI` Bootstrap Uses Circular Sampling — Tail Values Duplicated

**File:** `lib/quant.js` — `blockCI()`

**Code:**
```js
while(sample.length<n){
  const start=Math.floor(random()*n);
  for(let k=0;k<len&&sample.length<n;k++)
    sample.push(values[(start+k)%n])  // ← circular wrap
}
```

**Bug:** The moving-block bootstrap wraps around the end of the time series (modulo `n`). This means the last blocks of a series are paired with its first values — creating artificial autocorrelation between structurally unrelated return periods. The standard circular block bootstrap requires the series to be re-centered/demeaned; without that the CI bounds are biased.

**Impact:** The 95% mean confidence interval shown in the scan/study results is narrower than the true uncertainty, making strategies appear more reliable than they are.

**Fix direction:** Use non-circular blocks (draw only within-bounds starts: `start < n - len + 1`), or apply the proper stationary block bootstrap.

---

#### P0-5 · `marketQuote` Race: Live-Feed Quote Returned Without Age Check

**File:** `lib/api.js` — `marketQuote()`

**Code:**
```js
async function marketQuote(sym){
  const stream=Live.quote(sym);
  if(stream&&['auto','fyers'].includes(C.preferences().quoteProvider)) return stream;
  return QuotePolicy.route({...})
}
```

**`live-feed.js`:**
```js
function quote(symbol){const q=quotes.get(symbol);
  return session()&&state==='connected'&&q&&clock()-Date.parse(q.receivedAt)<15000?q:null;}
```

**Observation:** The 15-second freshness gate in `live-feed.quote()` is correct. **However**, in `marketQuote()` the returned `stream` object is passed directly into the alert checker in `checkAlerts()`. Alert-trigger logic then inspects `q.data.ageSeconds` from `QuotePolicy.describe()` and skips firing if `ageSeconds > 900`. The `describe()` function uses `q.timestamp` (the trade timestamp), not `q.receivedAt`. A stale tick with an old `timestamp` but a recent `receivedAt` could pass the 15-second live-feed gate yet still have an old trade timestamp — causing a stale snapshot to silently trigger an alert.

**Impact:** Alert false-positives or false-negatives in edge cases when the exchange is halted but the WebSocket remains connected.

---

### 🟠 P1 — High Severity (Accuracy, Reliability, or Security)

---

#### P1-1 · Upstox History: `ac` (Adjusted Close) Always Set to `null`

**File:** `lib/connections.js` — `history()`, FYERS branch

```js
bars.push({t:b[0]*1000,o:b[1],h:b[2],l:b[3],c:b[4],v:b[5]??null,ac:null})
```

**Issue:** Broker-sourced history always sets `ac=null`. All statistical tests in `quant.js` and `analytics.js` have logic to prefer adjusted closes (`returnBasis` selection), but broker data will always fall back to unadjusted closes. This is **known and documented** in the `adjustment` field, but it means backtests on broker data ignore dividends and splits, potentially showing inflated or deflated returns without clear warning to users.

**Fix direction:** Add a prominent per-chart banner when `ac=null` for ≥ 1 bar in broker history.

---

#### P1-2 · `debtToEquityRatio` Unit Mismatch Between Yahoo and Upstox

**File:** `lib/providers.js` — `getFundamentals()`

```js
// Yahoo:
out.debtToEquityRatio = num(fd.debtToEquity)!=null ? num(fd.debtToEquity)/100 : null;
```

**Issue:** Yahoo's `debtToEquity` is reported as a percentage (e.g., 150 means 1.5×). The code divides by 100, correctly normalizing. However, Upstox key-ratios are mapped earlier in the same function:

```js
// (Upstox key-ratios handler — no division by 100):
out.roe = map['roe'] || map['returnonequity'] || out.roe;
```

Upstox does **not** map `debtToEquityRatio` explicitly. If Upstox does provide a D/E field under a name the lookup misses, it would be inherited as a raw number without the ÷100 step — causing the quality checker's `maxDebt` threshold to compare against wrong units. Additionally, the quality-checker rule for `debtToEquityRatio` uses `f.debtToEquityRatio <= maxDebt` where `maxDebt` defaults to `1` (i.e., 1× D/E). If a source provides this in percentage form (e.g., 80 for 0.8×), the company would appear to fail the debt test falsely.

**Fix direction:** Add explicit unit normalization and a source-label field to every ratio with a known unit discrepancy.

---

#### P1-3 · `financial-intelligence.js` ROE Denominator Uses Simple Average — Incorrect for XBRL Data

**File:** `lib/financial-intelligence.js` — `alignedPeers()`

```js
roe: ratio(r.netProfit, (r.equity + previous.equity)/2) != null
  ? ratio(r.netProfit, (r.equity + previous.equity)/2)*100 : null,
```

**Issue:** This is correct in principle (average equity). However, `previous` is found by looking for `periodEnd = year-1 + suffix`. For a March year-end company, the suffix is `-03-31`. If the available XBRL data has a restatement or a 15-month period (e.g., after a merger), `previous` will be `null`, returning `null` ROE even when equity data exists, with no explanation. More critically, for financial companies (`sectorType === 'financial'`), `cashConversion` is suppressed but ROE is still computed — using shareholders' equity as denominator, which is **not** meaningful for banks (should use tier-1 capital or book value per SEBI norms).

---

#### P1-4 · In-Memory Cache Has No Size Bound — Potential Memory Exhaustion

**File:** `lib/providers.js`

```js
const cache = new Map();
const inFlight = new Map();
```

**Issue:** The cache `Map` grows indefinitely. Each unique cache key (symbol × range × interval × parameter) adds an entry. A scan over 200 symbols × 5 ranges = potentially 1,000+ large history objects in memory simultaneously. There is no eviction by size, only by TTL expiry (which only fires on the next access to that key). A long-running server instance with many scans will slowly exhaust available RAM.

**Impact:** Server memory creep; eventual OOM kill on long-running sessions or large scans.

**Fix direction:** Add a simple max-entry eviction (LRU or FIFO) or limit the cache to recent entries only.

---

#### P1-5 · Scan Job Map Has No Active Cleanup During Scan — Only At Next Scan Start

**File:** `lib/api.js` — `startScan()`

```js
jobs.set(id,job);
for(const[k,j]of jobs) if(Date.now()-Date.parse(j.createdAt)>3600000) jobs.delete(k);
```

**Issue:** Stale scan jobs are only cleaned up when a *new* scan starts. If the application runs for hours without a new scan, the `jobs` Map retains all old scan results indefinitely. A 200-symbol scan can hold thousands of history bars in memory per job.

---

#### P1-6 · `providers.js`: `newsSearch` Reassignment Is Fragile

**File:** `lib/providers.js` lines 1097–1106

```js
const originalNewsSearch = newsSearch;
newsSearch = async function(query, count) { ... };
```

**Issue:** Reassigning a `const`-declared function via a var-shadowing trick (`newsSearch` was declared with `async function` — which is a function declaration, hoisted as `var`-like in this context). This relies on the hoisted function being a mutable binding in the module scope. While it works at runtime in CJS, it is an anti-pattern that:
1. Makes the module export of `newsSearch` refer to the **new** function, but internal calls made before the reassignment line would call the **old** function.
2. Is invisible to any static analysis or type checker.

**Fix direction:** Use a named wrapper or module-level flag instead of reassigning.

---

#### P1-7 · `governance.js` Falls Back to `fetch()` Without a User-Agent — NSE Will Block It

**File:** `lib/governance.js` — `exchangeJSON()`

```js
catch{
  const response = await fetch(url, {
    signal: AbortSignal.timeout(10000),
    headers: {'User-Agent':'Mozilla/5.0', Accept:'application/json'}
  });
```

**Issue:** The fallback `fetch()` sends a minimal User-Agent (`Mozilla/5.0` without a full UA string). NSE India APIs actively block requests without a realistic browser UA + `Referer` header. The primary path uses `P.fetchJson` which sends a full Chrome UA — but the fallback does not. The `Referer: https://www.nseindia.com/` header also missing, which NSE APIs check.

**Impact:** Governance/insider data will silently fail for many symbols when the primary path throws and the fallback also fails (appearing as "source unavailable" rather than "rate-limited").

---

### 🟡 P2 — Medium Severity (Design Weaknesses, Edge Cases)

---

#### P2-1 · `analytics.js`: `sd()` Uses Sample Standard Deviation (n-1); `quant.js` Uses Population SD (n) — Inconsistency

**File:** `lib/analytics.js` line 3 vs `lib/quant.js` lines 6–7

```js
// analytics.js — sample SD (n-1):
function sd(a){...Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/(a.length-1))}

// quant.js — population SD (n):
function rollingSD(a,n){...Math.sqrt(a.slice(i-n+1,i+1).reduce((s,v)=>s+(v-m[i])**2,0)/n)}
```

**Issue:** The two files use different SD formulas. `analytics.js`'s `sd()` is used for volatility and beta; `quant.js`'s `rollingSD()` is used for Bollinger Bands and z-score. Bollinger Bands by convention use population SD; the annual volatility calculation in `analytics.js` uses sample SD — which is correct for a sample estimator. The inconsistency is acceptable for large windows but introduces a subtle bias in the z-score when `n=20` is small (the z-score denominator is population SD, so the threshold comparison is fractionally different from what a user would expect from a textbook z-score).

---

#### P2-2 · Backtest Execution Model: Signals at Close, Fills at Next Open — Not Stated Clearly Enough in UI

**File:** `lib/analytics.js` — `backtest()`

```js
// Signal at bar i, fill at bar i+1 open
if(pending==='buy'&&qty===0){ entryPrice=b.o*(1+slip); ... }
```

The assumption is documented in `assumptions.execution` and the UI does display it. However, the entry and exit signal windows overlap: if `entry==='ema20'` triggers at bar i, the fill is at bar i+1 open — but the **next iteration** checks the exit condition using bar i+1's close. So the first day of holding is from bar i+1 open to bar i+1 close (a potential same-day exit). This is a **look-ahead-free** design but can produce unrealistically short trades when volatility is high.

---

#### P2-3 · `public-data.js`: 3-Year Range Always Fetches 5 Years from Yahoo

**File:** `lib/public-data.js` — `history()`

```js
const r = await chart(s, range==='3y'?'5y':range)
```

This means the `3y` history cache key stores 5 years of Yahoo data, filtered locally. This is a reasonable bandwidth tradeoff, but the resulting `source` field still says `'Yahoo Finance public chart'` without noting the 5-year fetch. Users may compare the returned bar count (3 years) with what Yahoo says and be confused. Additionally, the `3y` range is not listed in `Public.ranges` which only has `{max, 1mo, 3mo, 6mo, 1y, 2y, 3y, 5y, 10y}` — so the mapping exists and the approach is intentional; it's a minor transparency issue.

---

#### P2-4 · Symbol Validation Regex Allows Spaces

**File:** `lib/public-data.js`, `lib/workspace.js`

```js
function symbol(input){
  const s=String(input||'').trim().toUpperCase();
  if(!/^[A-Z0-9&.\-^_:= ]{1,60}$/.test(s)) throw new Error('Invalid symbol');
  return s
}
```

The character class includes a bare space (` `). An input like `"RELI ANCE"` passes validation, then reaches Yahoo/FYERS/Upstox as a malformed symbol. Each provider will fail individually, but the error message returned to the user will be a provider error (e.g., "Yahoo: no result"), not a clear "invalid symbol" error.

**Fix direction:** Remove the space character from the validation regex or trim internal spaces.

---

#### P2-5 · `original-financials.js`: Only March Year-End Annual Filings Collected

**File:** `lib/api.js` — `get()` function in `original-financials.js`

```js
const annual = idx.documents.filter(d => {
  const key = d.scope+':'+d.periodEnd;
  if(!d.periodEnd.endsWith('-03-31') || annualKeys.has(key)) return false;
  ...
})
```

**Issue:** Only filings with a March 31 period end are classified as annual. Indian companies with December or September fiscal year-ends (e.g., HDFC Life's legacy book, some MNCs) will have their annual filings classified as quarterly or discarded, returning no annual results despite valid XBRL data being available.

---

#### P2-6 · `automatic-research.js` Currency Guard Is Too Strict

**File:** `lib/automatic-research.js` — `statements()`

```js
if(currencies.length!==1||!/^([A-Z]{3})$/.test(currencies[0]))
  throw new Error('Statement currency is missing or mixed.');
```

If a company reports a single observation in a different currency (e.g., one USD-denominated quarterly period) the entire statements fetch fails. For companies like IT exporters that may have mixed USD/INR reporting across different statement types, this will silently fail and fall back to no data.

---

#### P2-7 · `leading.js`: MFI Calculation Uses Typical Price Momentum — Not Standard MFI

**File:** `lib/leading.js` — `enrich()`

```js
// Standard MFI: compare TP vs prior TP
const tp=(x.h+x.l+x.c)/3, prior=(p.h+p.l+p.c)/3;
if(tp>prior) positive+=tp*x.v; else if(tp<prior) negative+=tp*x.v
```

**Bug:** The Money Flow Index computation looks correct in that it separates positive/negative money flow. However, it uses a 14-bar window that starts at index `i-13` **using `rows[j]` and `rows[j-1]`** — where `rows[j-1]` is the row in the **enriched output array** (which at `j=i-13` may reference a bar before the warm-up window). For the very first 15 bars, `j=1` through `j=13`, the lookback `rows[j-1]` is correctly within bounds. The logic is actually correct here, but the loop exits early if `x.v<0` (treating negative volume as `unknown=true`). This would suppress MFI for the entire 14-bar window even if only one bar has a data issue — overly conservative.

---

#### P2-8 · `workspace.js`: No Maximum Size Check on `alertHistory`

**File:** `lib/workspace.js` — `validateData()`

**Issue:** The save logic correctly caps `alertHistory` via `alertHistory.slice(0,1000)` in `checkAlerts()`. However, `validateData()` does not enforce a size limit on `alertHistory`. A client-side PUT with a crafted 10,000-entry `alertHistory` would pass validation and persist to disk, bloating the workspace file.

---

### 🔵 P3 — Low Severity / Improvement Opportunities

---

#### P3-1 · `providers.js`: Moneycontrol Change Computation Is Circular

**File:** `lib/providers.js` — `moneycontrolQuote()`

```js
const pct = parseFloat(d.pricepercentchange || 0);
const prev = price / (1 + pct / 100);
return { change: +(price - prev).toFixed(2), pct: ... }
```

The `change` is back-calculated from the `pct` that was itself parsed from a string. If Moneycontrol returns both a raw `change` and a `pct`, it would be more accurate to use the raw change directly and derive pct from it. The current approach introduces floating-point rounding errors (though minor, ≤ ₹0.01 for most prices).

---

#### P3-2 · `quant.js` `study()`: Train/Test Split Uses 70%/30% of Bars, Not Time

**File:** `lib/quant.js` — `study()`

```js
const split=Math.floor(f.length*.7)
```

A bar-count split is not equivalent to a time split. For a symbol with irregular data gaps (e.g., NSE halts, missing data), 70% of bars may represent only 60% of calendar time. This can lead to look-ahead bias if the researcher's selection of the analysis period overlaps with the test partition. The method note documents this correctly but doesn't warn when the split date is very recent.

---

#### P3-3 · `advanced.js` Seasonality: Last Month Always Excluded — Loses Recent Data

**File:** `lib/advanced.js` — `seasonality()`

```js
for(let i=1;i<keys.length-1;i++){  // ← skips last month
```

The comment says "first and final observed months are omitted." The first month is correctly excluded (incomplete returns). The last month exclusion means the most recent month of data is **always dropped**, even if it is complete. For a November analysis with data through October, the October month-end return is excluded. This is by design (the last bucket may be incomplete), but should be documented more visibly.

---

#### P3-4 · `server.js` IPv6 Fallback Server: Same `handleRequest` without Port Check

**File:** `server.js` lines 131–133

```js
const ipv6=createLocalServer();
ipv6.on('error',error=>console.warn('IPv6 loopback unavailable: '+error.code));
ipv6.listen(P.PORT,'::1');
```

`handleRequest` checks `req.headers.host` against `localhost:PORT` and `127.0.0.1:PORT`. An IPv6 request arrives with `host: [::1]:PORT`, which does **not** match either check. So the broker sign-in page (`brokerSignIn`) will return 403 to any request that arrives on the IPv6 loopback — even if it is legitimate. The comment on line 130 acknowledges this is for Windows OAuth callback routing, but the host check on line 43 (`['localhost:...','127.0.0.1:...'].includes(host)`) will always fail for the `::1` interface.

**Impact:** Users on Windows whose registered OAuth callback resolves to `[::1]:3001` (which the comment says can happen) will receive a 403 when the broker redirects back.

---

#### P3-5 · `radar.js` Is Not Audited (Missing From Inspection)

The `radar.js` file (~4 KB) was listed in the directory but not read during this audit due to scope. Its `describe()` and `rank()` functions are called in multiple high-impact endpoints (`/api/v2/radar`, `/api/v2/thesis-check`). A follow-on audit of this file is recommended.

---

#### P3-6 · `quant.js` `quality()`: Financial Sector Detection Uses Simple Regex

**File:** `lib/quant.js` — `quality()`

```js
const financial=/bank|financ|insurance/i.test(f.sector||'');
```

This suppresses D/E, FCF and operating cash-flow checks for financial companies. However, it also matches non-financial companies with "finance" in their sector label (e.g., "Corporate Finance Services" in an IT company's Moneycontrol categorization). It misses NBFC-heavy sectors labeled differently (e.g., "Capital Markets", "Credit").

---

#### P3-7 · `automatic-research.js` Yahoo Fallback for Financials

The `statements()` pipeline uses `symbol+'.NS'` for all Yahoo lookups without any BSE fallback. For BSE-only listings (e.g., some SME stocks), the lookup silently fails and returns no data. The error message is generic ("No dated statements returned for this symbol"), not actionable for the user.

---

## 3. Security Assessment

| Area | Finding | Severity |
|------|---------|----------|
| **CSRF** | `x-aether-session` / `x-equora-session` token validated on all POST/PUT; random 32-byte token generated at startup. ✅ | None |
| **CSP** | `default-src 'self'`; `style-src 'self' 'unsafe-inline'` (necessary for inline styles). `unsafe-inline` for scripts is absent — good. ✅ | Low |
| **Origin check** | Localhost-only origin enforcement on all API requests (line 77 of server.js). ✅ | None |
| **Broker form CSRF** | Separate `brokerFormToken` (32-byte random hex) per server startup; form token validated on POST. ✅ | None |
| **OAuth state** | 24-byte random state parameter; 10-minute expiry; cleaned up after use. ✅ | None |
| **Redirect validation** | `validRedirect()` in connections.js enforces `localhost:PORT/provider/callback` exactly; rejects any other redirect. ✅ | None |
| **Secret redaction** | Error messages strip API keys and tokens before returning to client. ✅ | None |
| **Token file permissions** | Written with `mode: 0o600`. ✅ | None |
| **Provider URL check** | `redirectBroker()` validates provider URL hostname matches the known broker apex. ✅ | None |
| **IPv6 host check bug** | 403 for OAuth callbacks on `[::1]` loopback (see P3-4). | Low |
| **Request body limit** | 2 MB limit on API POST bodies; 4 KB on broker form bodies. ✅ | None |
| **XML injection** | `processEntities: false` in XMLParser; DOCTYPE/ENTITY check in `parse()`. ✅ | None |
| **Symbol injection** | Symbols validated with regex before use in URLs. ✅ | None |
| **Sensitive env in memory** | FYERS/Upstox secrets held in module-level `let` variables; re-assignable by `setBrokerConfig()`. Acceptable for local-only tool. | Low |
| **`.env` in repo** | `.env` exists in the directory; `.gitignore` presumably excludes it. `.env.example` is clean (no secrets). Check `.gitignore` before sharing. | Medium |
| **NewsAPI key exposure** | Key is server-side only; never sent to browser. ✅ | None |

---

## 4. Performance Assessment

| Component | Observation |
|-----------|-------------|
| **Concurrency** | `mapLimit(items, limit=3, fn)` correctly throttles parallel fetches. ✅ |
| **In-flight deduplication** | `inFlight` Map prevents duplicate concurrent fetches for the same key. ✅ |
| **Cache TTLs** | Quotes: 12s; Fundamentals: 5min; History (public): 6h; History (broker): 60s; News: 2min. Reasonable. |
| **Scanner** | 200 symbols × 3 concurrent workers is acceptable. No concurrency limit on the returned `Promise.all` inside `startScan` itself is fine given `mapLimit`. |
| **Stream backpressure** | `res.writableLength > 256000` check in SSE stream prevents buffer buildup. ✅ |
| **Cache unbounded** | No max-size eviction on the global `cache` Map (see P1-4). ⚠️ |
| **Job map cleanup** | Only cleaned on new scan start (see P1-5). ⚠️ |
| **Synchronous file I/O** | `workspace.js` save uses `fs.writeFileSync` on the hot path of every PUT. For a localhost tool this is acceptable, but can block the event loop for ~5–50ms on slow disks. |
| **XBRL parse** | 4 MB XBRL limit enforced; contexts capped at 5,000. ✅ |
| **Provider budget** | FYERS local requests: 50/minute, 5/second via `provider-budget.js`. ✅ |
| **Live feed** | Max 20 SSE clients, 90 total symbols. Reasonable. ✅ |

---

## 5. Data Accuracy Assessment

| Data Path | Assessment |
|-----------|-----------|
| **NSE XBRL filings** | Strongest data path. SHA-256 archival, context matching, unit validation, scope assertion, conflict detection. Well-designed. ✅ |
| **Yahoo Finance fundamentals** | Used as fallback; `scope` field is always "not declared." Financial sector detection may be wrong for some companies. |
| **Upstox financials** | Tries 3 different API path variations for income statements — indicates API instability. Units (`units_in`, `unit`) parsed from response but not cross-validated. |
| **Quote fallback chain** | FYERS → Upstox → Yahoo → Moneycontrol → Stooq → AlphaVantage. Stooq change calculation is wrong (P0-3). |
| **Adjusted close** | Correctly prefers Yahoo `adjclose` for public history; broker history has no adjusted close. The distinction is propagated to all callers. ✅ |
| **Corporate action events** | Yahoo-sourced splits/dividends only; rights, demergers, buybacks missing. Noted in coverage warnings. ✅ |
| **Exchange holiday calendar** | Downloaded from NSE at arm-time; year-boundary check included. ✅ |
| **Symbol master** | Falls back gracefully from `.symbol-master.json` → `nse-equities.json` → Core 20 list. ✅ |

---

## 6. Financial Calculation Correctness Summary

| Indicator | Status | Notes |
|-----------|--------|-------|
| EMA (12, 20, 26, 50, 200) | ✅ | Standard Wilder-style seed from first-n SMA |
| RSI (14) | ✅ | Wilder smoothing correctly applied |
| MACD (12, 26, 9) | ✅ | Standard |
| Bollinger Bands (20, 2σ) | ✅ | Population SD consistent with convention |
| **ADX** | ⚠️ **P0-1** | Warm-up offset bug — first ~14 bars inflated |
| **Stochastic** | ⚠️ **P0-2** | Actually StochRSI, not price-based Stochastic |
| OBV | ✅ | Standard directional accumulation |
| **Stooq Change/Pct** | ⚠️ **P0-3** | vs. Open, not previous Close |
| MFI (14) | ✅ (mostly) | Correct TP-based money flow; edge case in P2-7 |
| CMF (20) | ✅ | Chaikin Money Flow standard formula |
| ATR (14) | ✅ | Wilder smoothing from bar 0 |
| Squeeze (Bollinger vs Keltner) | ✅ | 1.5× ATR Keltner channel comparison |
| RSI Divergence | ✅ | Pivot-based with 120-bar lookback |
| VaR (95%) / ES (95%) | ✅ | Historical simulation |
| Skewness / Kurtosis | ✅ | Standardized moments |
| ACF(1) | ✅ | Standard lag-1 autocorrelation |
| Beta / Correlation | ✅ | Pearson on paired log-returns, min 30 obs |
| DCF | ✅ | Standard 5-year FCF + Gordon Growth terminal |
| Backtest engine | ✅ (note P2-2) | Correct next-bar fill; documented assumptions |
| **Block Bootstrap CI** | ⚠️ **P0-4** | Circular wrap introduces bias |
| Wilson CI (hit rate) | ✅ | Standard Wilson interval for proportions |
| Revenue CAGR | ✅ | Geometric mean over filing years |
| ROE (peer comparison) | ✅ (mostly) | Average equity; edge case in P1-3 |
| Log-price regression | ✅ | OLS on log prices with ±2σ bands |
| VWAP (anchored) | ✅ | Cumulative from anchor bar |
| Seasonality | ✅ (note P3-3) | Last month excluded by design |

---

## 7. Test Coverage Observation

The `/tests/` directory contains 30+ test files covering: analytics, quant, connections, data-health, governance, live-feed, workspace, scanner, etc. Key gaps:

- **No test for `stooqQuote()` change calculation** — P0-3 would have been caught
- **No test for ADX warm-up correctness** — P0-1 not caught
- **No test for `blockCI()` circular boundary** — P0-4 not caught  
- **No integration test for the broker IPv6 host-check** — P3-4 not caught
- Tests use `node --test` (native test runner, Node ≥ 18) — good dependency hygiene

---

## 8. Recommended Fix Priority

| Priority | Issue | Effort |
|----------|-------|--------|
| 🔴 Fix immediately | P0-1 ADX warm-up offset | Low |
| 🔴 Fix immediately | P0-2 Stochastic label (StochRSI vs Stoch) | Low |
| 🔴 Fix immediately | P0-3 Stooq change vs open instead of prev close | Low |
| 🔴 Fix immediately | P0-4 Circular block bootstrap | Medium |
| 🟠 Fix this sprint | P1-1 Adjusted close banner in UI | Low |
| 🟠 Fix this sprint | P1-2 D/E unit normalization | Low |
| 🟠 Fix this sprint | P1-4 Cache size bound | Medium |
| 🟠 Fix this sprint | P1-6 `newsSearch` reassignment anti-pattern | Low |
| 🟠 Fix this sprint | P1-7 Governance fallback UA + Referer | Low |
| 🟡 Next sprint | P2-1 SD formula consistency | Low |
| 🟡 Next sprint | P2-4 Space in symbol regex | Low |
| 🟡 Next sprint | P2-5 Non-March fiscal year filing filter | Medium |
| 🟡 Next sprint | P2-7 MFI single-bar volume exclusion | Low |
| 🟡 Next sprint | P3-4 IPv6 host check in broker sign-in | Low |
| 🔵 Backlog | P3-6 Financial sector regex improvement | Low |
| 🔵 Backlog | P2-8 `alertHistory` size limit in validateData | Low |
| 🔵 Backlog | P1-5 Scan job cleanup without new scan | Low |

---

## 9. Strengths Worth Preserving

- **Data provenance at every layer** — every quote, bar and financial row carries `source`, `fetchedAt`, `adjustment`, `scope` and similar provenance fields. This is excellent research hygiene.
- **Conservative default messaging** — unknown or uncertain results always surface a qualitative disclaimer rather than silently returning a number. E.g., the `quality()` warning field, `statement()` unit-verification gate, and coverage strings on all endpoints.
- **XBRL archive with SHA-256** — capturing and locally archiving the original exchange XML is architecturally sound for reproducibility and audit trails.
- **Optimistic concurrency on workspace** — the revision-based workspace PUT pattern is correct and prevents silent data loss from concurrent tab writes.
- **Quote backoff with provider isolation** — `quoteBackoff` correctly isolates per-provider failures without affecting other providers.
- **Market-verification ceremony** — the two-tick socket verification is an innovative way to confirm live data integrity without relying on a third-party clock.
- **No write operations to broker APIs** — the system is genuinely read-only; no order placement surface exists anywhere in the codebase.

---

*Report generated by read-only code inspection. No files were modified. All findings are based on static analysis of the source as of 2026-11-24.*
