# EQUORA ABYSS — Financial Integrity & Regression Report

> **Mandate:** Zero financial calculation alterations without explicit authorization; zero silent zero-substitutions; complete preservation of all backend mathematical invariants, provenance classifications, and stability fixes through the interface reinvention.

---

## 1. Local Edition `ResizeObserver` Investigation & Resolution

- **Target:** `C:\Users\HP\Downloads\Aether-Terminal-FYERS-Update (1)\aether-fyers-update\public\quant-chart.js` (explicitly authorized narrow modification).
- **Pre-Fix Empirical Reproduction (`scratch/test_local_ro.mjs`):** Executing an automated width-resize storm (`480px..1020px`, crossing the `w < 500` height breakpoint) against unmodified local `quant-chart.js` reproduced **`8` synchronous `ResizeObserver loop completed with undelivered notifications.` browser errors**.
- **Root Cause:** Line 29 bound `new ResizeObserver(draw)` synchronously, while `draw()` on line 13 unconditionally mutated `canvas.style.height = h + 'px'` and `caption.style.top` on the observed subtree during ResizeObserver delivery.
- **Minimal Compatible Fix Applied:** Changed `new ResizeObserver(draw)` -> `new ResizeObserver(queueDraw)` (deferring canvas draw cleanly to `requestAnimationFrame`, already implemented on line 20) and guarded `canvas.style.height` (`const nextH=h+'px';if(canvas.style.height!==nextH)canvas.style.height=nextH;`).
- **Post-Fix Verification:**
  - `node scratch/test_local_ro.mjs`: **`0` ResizeObserver errors**, `0` console errors, `0` uncaught exceptions (`canvasW: 1020`, `canvasH: "560px"`).
  - `node --test tests/*.test.cjs` inside `aether-fyers-update`: **`124 / 124 PASS`, `0` fail**.

---

## 2. Hosted Edition Unit, Worker & Integrity Suites (Post-ABYSS Build `94769a7699be`)

Executed `node --test verify_frontend_integrity.test.mjs verify_worker.test.mjs`: **`8 / 8 PASS`, `0` fail** (`383.4 ms`):
1. `quant-chart.js` preserves async `ResizeObserver`, 2dp RVOL formatting, cached style tokens, bounded `importedAuctionTrades` cache (`<= 3`).
2. `pro.js` preserves frame-scoped `aether:chart-template:<frame>` (`_structureVersion: 2`, `_oscillator2..4`), throttled quote polling (`2000ms` intraday / `5000ms` daily), continuous `equora-pivot` listeners, and in-place retry without `window.location.reload()`.
3. `data.js` & `terminal-workspaces.js` preserve cross-tab `storage` sync, `pin()` refresh, 2MB `:previous` quota safety, all 8 workspace routes, outside `pointerdown`, and `Escape` dismissal.
4. `trade-planner.js`, `scenarios.js`, `quote-desk.js`, `stock-flow-desk.js`, `flow-history.js`, and `ui.js` preserve `localStorage` draft persistence, URL `?symbols=` sync, 5-minute interval cleanup, and `#technicals?symbol=` links.
5. `leading.cjs`, `quant.cjs`, `providers.cjs`, and `hosted-upstox.mjs` preserve StochRSI vs price Stochastic separation, non-circular `blockCI`, 500-entry provider LRU cache, non-March FY accounting support, and separate 5-level vs total order-book imbalance without `null -> 0` coercion.

---

## 3. End-to-End Visual & DOM Regression Suite (`scratch/visual_regression.mjs`)

Executed post-ABYSS build `94769a7699be` in headless Chromium (`1440×900` & `390×844`):
- **11 / 11 Snapshots Matched at `0%` Diff** (`desktop-technicals-dark`, `desktop-multichart-dark`, `desktop-benchmark-dark`, `desktop-trade-planner-dark`, `desktop-rotation-dark`, `desktop-money-flow-dark`, `desktop-connections-dark`, `desktop-theme-black`, `desktop-theme-light`, `desktop-theme-dark`, `mobile-technicals-dark`).
- `consoleErrors: []`, `pageExceptions: []`.
- `rawFloatMatch: false`, `tickerOverflow: 0`, `benchOverflow: 0`, `canvasShiftOnWorkspaceOpen: 0`, `pointerSweepMs: 15.8 ms`.
- Trade Planner (`entry=1350 -> 200 shares`), Scenarios (`account=1000000 | RELIANCE`), and Chart Template (`_structureVersion: 2`) verified persisted across route navigation.
