# EQUORA — PROJECT SINGULARITY Final Technical & Empirical Report

**Date:** 2026-11-26  
**Scope:** Advanced Quantitative Indicator Audit, Purged Walk-Forward ML Research Laboratory, Isolated Simulated Paper Engine, Provider-Independent Read-Only AI Research Intelligence, Interactive 3D Risk-Return Surface, Accessible Theme Lab, and Deployment Architecture (paired with **PROJECT ORACLE**).

---

## 1. Executive Summary & Prerequisite Verification

Before developing SINGULARITY modules, EQUORA's existing **ABYSS** + **PROJECT ORACLE** codebase was independently verified:
- **Live Data Ingestion:** `Public.history('RELIANCE', '5y')` returns `1236` daily OHLCV bars from `Yahoo Finance public chart` with explicit adjustment provenance (`Basis.adjusted`).
- **Causality & Anti-Repainting Audit:** Re-running existing `cloud/quant.cjs` (`trend`, `pullback`, `breakout`, `reversion`, `compounder` presets) and `cloud/leading.cjs` across truncated `[0..250]` vs full `[0..1235]` series confirmed zero future look-ahead leakage (`REPAINTING_DIFF_AT_250: []`).
- **Financial Integrity Guardrails:** Missing fields remain `UNAVAILABLE` (never coerced to `0`), missing L2 depth/intraday feeds are never synthesized from daily OHLCV, and live broker order execution is permanently blocked (`HTTP 403`).

---

## 2. Advanced Quantitative Indicator Research & Audit

Implemented in `worker-src/singularity/singularity-indicators.cjs`. Every estimator was tested for strict prefix causality (truncation parity test passes in `tests/singularity_indicators.test.mjs`).

### 2.1 Approved Causal Indicators

| Indicator ID | Category | Definition & Complexity | Repainting Risk | Status |
| :--- | :--- | :--- | :--- | :--- |
| `causalSwingStructure` | Market Structure | Left/right `k=3` confirmed pivots (`confirmedAt = p + 3`); HH/HL vs LH/LL regime (`O(N)`) | None (3-bar confirmation lag enforced) | **APPROVED** |
| `failedBreakoutDetector` | Market Structure | Tests resistance breach followed by close back below prior pivot (`O(N)`) | None | **APPROVED** |
| `mtfWeeklyAlignment` | Market Structure | Aggregates **strictly completed** weekly buckets; checks daily/weekly EMA coherence (`O(N)`) | None | **APPROVED** |
| `amihudIlliquidity21` | Volume & Liquidity | 21-day mean `|r| / Turnover(₹ Cr)` (`O(N)`) | None | **APPROVED** |
| `vwapDispersion20` | Volume & Liquidity | 20-day volume-weighted price dispersion % (`O(N)`) | None | **APPROVED** |
| `loMacKinlayVR` | Statistical | Heteroskedasticity-robust Variance Ratio `VR(5)`, `VR(10)` + Z-stat (`O(W)`) | None | **APPROVED** |
| `hurstRS126` | Statistical | 126-day Rescaled Range persistence exponent (`O(W log W)`) | None | **APPROVED** |
| `rollingBetaResidualMom` | Cross-Sectional / Stat | 63-day OLS Beta vs NIFTY + 21-day idiosyncratic residual momentum Z-score (`O(N)`) | None | **APPROVED** |
| `cusumChangePoint` | Statistical | Online standardized CUSUM mean-shift magnitude (`O(N)`) | None | **APPROVED** |
| `volatilityRegimeYZ` | Volatility | 21-day Yang-Zhang + GJR-GARCH / EGARCH leverage (`O(N)`) | None | **APPROVED** |

### 2.2 Rejected Indicators & Honest Data Boundaries

- **`kalmanPriceSmoother` (`REJECTED_REDUNDANT`):** Exhibits `> 0.98` collinearity with existing causal `EMA20` on daily equity series without adding OOS signal.
- **`shannonReturnEntropy` (`REJECTED_UNSTABLE`):** Histogram discretization below ~500 rolling bars exhibits high finite-sample variance; replaced by Lo-MacKinlay `VR(q)` and Hurst R/S.
- **`microstructureOrderFlow` (`UNAVAILABLE_NO_L2`):** Order-flow imbalance, microprice, queue replenishment, and bid-ask spread are disabled (`UNAVAILABLE`) on delayed EOD Yahoo/public feeds. When a verified L2 snapshot object is explicitly supplied, output is strictly tagged `SNAPSHOT_ONLY` and never interpolated across sessions.

---

## 3. Purged Walk-Forward ML Research Laboratory (`singularity-ml.cjs`)

Designed to defeat look-ahead leakage, data snooping, and survivorship illusions:
1. **Protocol:** Strictly chronological **purged expanding-window walk-forward CV** with `embargo = H + 2` trading sessions (`12` sessions for `H = 10`). Zero random shuffling.
2. **In-Fold Scaling:** `fitScaler` computes mean and SD exclusively inside each training slice before transforming the fold's test slice.
3. **Post-Cost Evaluation:** subtracts `0.24%` (`24 bps`) NSE equity delivery round-trip statutory/slippage drag from forward returns prior to binary win labeling (`yReturnPct > 0`).
4. **Climatology Benchmark & Acceptance Gate:** Both **Ridge Logistic Regression** (`fitRidgeLogistic`) and **Shallow GBDT Stumps** (`fitGbdtStumps`) are evaluated against a causal **Climatology Baseline** plus Ridge Linear RMSE and 3-cluster **K-Means Regime Anomaly Distance** (`flag > 3.0σ`). Models are automatically marked `REJECTED_NO_OOS_EDGE` unless BOTH `Brier Skill Score > 0.01` AND `OOS Taken Net Return > 0%`.
5. **Survivorship & Point-in-Time Disclosure:** Cross-sectional Nifty 500 historical constituent tables are **UNAVAILABLE** on free public feeds; single-instrument results explicitly carry this caveat.

### 3.1 Observed Empirical Validation Across 5-Year NSE Data (`H = 10` Sessions)

Measured directly on `2026-11-26` using `scripts/run_singularity_empirical.mjs` (`1,235–1,236` daily bars per instrument, `1,025–1,026` labeled purged observations):

| Symbol | Structure / MTF | `VR(5)` (Z) | Hurst (126d) | 63d Beta | YZ Vol (21d) | Ridge Logistic BSS / Net Ret | GBDT BSS / Net Ret | ML Governance Decision | Features Triggering PSI Drift Alert (`>0.25`) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| **RELIANCE** | `HH_HL_uptrend` / `mixed` | `0.9626` (`-0.016`) | `0.453` | `1.211` | `31.23%` | `-0.0596` / `+0.032%` | `-0.0047` / `+0.142%` | **REJECTED_NO_OOS_EDGE** | All 7 features (`2.020–3.862`) |
| **TCS** | `HH_HL_uptrend` / `aligned_bullish` | `1.0227` (`+0.009`) | `0.629` | `0.517` | `31.79%` | `-0.0133` / `-1.378%` | `+0.0431` / `-0.722%` | **REJECTED_NO_OOS_EDGE** | All 7 features (`3.065–4.967`) |
| **HDFCBANK** | `expanding_chop` / `mixed` | `1.0692` (`+0.024`) | `0.641` | `1.262` | `27.52%` | `-0.0395` / `-0.226%` | `-0.0134` / `-0.275%` | **REJECTED_NO_OOS_EDGE** | All 7 features (`1.906–3.938`) |
| **INFY** | `expanding_chop` / `mixed` | `1.0325` (`+0.013`) | `0.619` | `0.653` | `37.14%` | `-0.0768` / `-0.259%` | `-0.0294` / `-0.513%` | **REJECTED_NO_OOS_EDGE** | All 7 features (`1.787–3.905`) |
| **NIFTY** | `HH_HL_uptrend` / `aligned_bullish` | `1.0144` (`+0.005`) | `0.528` | `—` | `15.35%` | `-0.0618` / `+0.559%` | `-0.0577` / `+0.081%` | **REJECTED_NO_OOS_EDGE** | 6 of 7 features (`2.075–4.013`) |

> [!IMPORTANT]
> Notice **TCS** (`GBDT BSS = +0.0431`, OOS taken net return `-0.722%`) and **RELIANCE** (`Logistic BSS = -0.0596`, net return `+0.032%`): EQUORA's strict dual acceptance gate **refused both** rather than overfitting or cherry-picking a single favorable metric. Elevated PSI across all instruments confirms significant feature-distribution shift between expanding training history and the final fold, justifying continuous drift monitoring and model suppression.

---

## 4. Isolated Paper Execution Simulator (`singularity-paper.cjs`)

- **Strict Sandbox Mode (`SIMULATED_PAPER_ONLY`):** `liveMode: true` is unconditionally blocked with `HTTP 403` at both service and worker boundary.
- **Safety & Risk Controls Verified (`tests/singularity_paper.test.mjs`):**
  - **Emergency Kill Switch:** Blocks all new paper submissions until explicitly reset by the researcher.
  - **Idempotency & Data Guardrails:** Rejects duplicate `clientOrderId`, stale quotes, invalid prices/stops (`stop >= limitPrice`), and caps filled quantity at `2%` of daily ADV.
  - **Realistic Accounting:** Models open-gap-through-stop fills, ratcheting trailing stops, NSE statutory delivery charges via `oracle-cost.cjs`, and exact cash reconciliation (`< ₹0.0001`).

---

## 5. EQUORA AI Research Intelligence Architecture (`singularity-ai.cjs`) & Provider Findings

### 5.1 Provider Evaluation & Environment Blocker

| Provider / Runtime | API Cost Model | Privacy / Residency | Observed Environment Availability | Decision |
| :--- | :--- | :--- | :--- | :--- |
| **Local Ollama (`127.0.0.1:11434`)** | `$0` local compute | Full local privacy | **UNAVAILABLE** (no Ollama daemon / local weights present) | Supported cleanly when user supplies endpoint (`OLLAMA_URL`) |
| **Google Gemini API (`GEMINI_API_KEY`)** | Free tier / PAYG token billing | Hosted Google API | **UNAVAILABLE** (`env.GEMINI_API_KEY` not provisioned) | Provider-independent REST adapter implemented; inactive without key |
| **OpenAI API (`OPENAI_API_KEY`)** | PAYG token billing | Hosted OpenAI API | **UNAVAILABLE** (`env.OPENAI_API_KEY` not provisioned) | Architecture decouples LLM summarization from deterministic tool output |
| **EQUORA Deterministic Evidence Synthesizer** | `$0` | 100% on-worker edge | **ACTIVE FALLBACK** | Active default; formats verified tool telemetry directly |

> [!WARNING]
> **Explicit Blocker Disclosure:** External LLM credentials (`GEMINI_API_KEY`, `OPENAI_API_KEY`) and local Ollama weights are absent in this deployment environment. Consumer AI subscriptions do not confer API credentials. Rather than fabricating LLM prose or mocking AI responses, EQUORA runs its provider-independent read-only tool dispatcher (`planReadOnlyTools`) with the deterministic `deterministic_tool_synth` backend and reports `providerStatus: "FALLBACK_NO_LLM_CREDENTIALS"`.

### 5.2 Epistemic Grounding & Read-Only Safety

- **Refusal Guarantee:** Queries requesting live or automated order placement (`buy`/`sell`/`execute`/`place order`) trigger `BLOCKED_READ_ONLY`.
- **Epistemic Taxonomy:** Every AI output item is explicitly tagged as one of: `VERIFIED_FACT`, `MATHEMATICAL_RESULT`, `STATISTICAL_PROBABILITY`, `INTERPRETATION`, `HYPOTHESIS`, or `UNAVAILABLE_INFORMATION`, linked to its computing module (`Ind.analyzeAdvancedIndicators`, `ML.runPurgedMLResearch`, `Opt.optimizeTradeSetups`).

---

## 6. 3D Risk-Return Surface & Accessible Theme Lab (`singularity-workspace.js`, `abyss-tokens.css`)

- **Interactive 3D Canvas Surface (`render3DSurface`):** Projects **genuine PROJECT ORACLE optimization grid coordinates** `(Stop Loss %, Target Gain %, Net EV %)` onto an interactive drag-rotatable isometric/perspective 3D HTML5 `<canvas>` alongside a synchronized **2D Slice Table fallback** for screen readers and stationary reading. Zero synthetic/interpolated fake grid points.
- **Accessible Themes & Ergonomics:**
  - `Aurora` (**Midnight Science**, default dark scientific theme)
  - `Paper` (**Warm Archival**, high-legibility daylight reading theme)
  - `Dark` & `Light` preserved from PROJECT ABYSS
  - `data-cb-palette="cb"`: **Okabe-Ito Blue / Vermilion** colorblind-safe mode
  - `data-motion="reduced"`: Disables decorative transitions cleanly

---

## 7. Independent Test & Browser Verification Results

1. **Automated Unit & Integration Suite (`node --test --test-concurrency=2 tests/*.test.mjs verify_*.test.mjs`):**
   - **31 / 31 PASS (0 failed, 0 skipped)** covering:
     - All **PROJECT ORACLE** Phase 2–8 suites (`oracle_phase2..8`, `oracle_ui_api`: `16/16 PASS`)
     - All **PROJECT SINGULARITY** suites (`singularity_indicators`, `singularity_ml`, `singularity_paper`, `singularity_ai`, `singularity_ui_api`: `7/7 PASS`)
     - Core regression & ABYSS suites (`verify_worker`, `verify_frontend_integrity`: `8/8 PASS`)
2. **Local Headless Chrome Verification (`scripts/verify_all_browser.mjs`):**
   - Verified `#singularity?symbol=RELIANCE` and `#trade-intelligence?symbol=RELIANCE`, switching between `aurora`, `paper`, and `cb` colorblind themes:
     - `hasCanvas: true`, `twoDVisible: true`, `claimsCount: 8`, `oracleSvgs: 6`
     - `overflowX: 0` (desktop), `mobileSingOverflow: 0` (mobile 390px viewport)
     - `consoleErrors: []`, `pageErrors: []`, `httpErrors: []`

---

## 8. Residual Risks, Limitations & Recommended Next Steps

1. **Survivorship Bias on Cross-Sectional Scans:** Free NSE feeds lack point-in-time historical constituent lists (delisted/merged tickers absent). Users researching multi-stock screeners must treat historical breadth as survivorship-biased until NSE EOD PIT databases are licensed.
2. **LLM Narrative Fluency:** Provisioning `GEMINI_API_KEY` via `wrangler secret put GEMINI_API_KEY` or running a local Ollama instance immediately upgrades `deterministic_tool_synth` to full natural-language synthesis while preserving strict read-only tool grounding.
3. **Production Deployment Target:** Bundled artifacts (`workspace.bundle.js` + `dist/worker.js`) containing both **PROJECT ORACLE** and **PROJECT SINGULARITY** are validated locally and scheduled for synchronized live deployment to `https://equora-research.equora-public.workers.dev/`.
