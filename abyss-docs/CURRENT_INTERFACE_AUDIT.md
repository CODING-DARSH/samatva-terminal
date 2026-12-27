# EQUORA — Forensic Current Interface Audit (Pre-ABYSS)

> **Evidence Basis:** Live-bundle telemetry captured locally in headless Chrome (`baseline_audit.mjs`, synthetic isolated fixture) + direct screenshot inspections across Desktop (`1440×900`, `1280×800`) and Mobile (`390×844`) baseline captures (`scratch/visual-baselines/*.png`).

---

## 1. Quantitative Baseline Telemetry

| Metric | `1366×768` (Laptop) | `1440×900` (Desktop) | `390×844` (Mobile) | Diagnosis |
|---|---|---|---|---|
| **Vertical Chrome Above Chart (`canvas.top`)** | **469 px** (61.1%) | **460 px** (51.1%) | **703 px** (83.3%) | Critical failure: 7 stacked horizontal chrome rows bury the candlestick canvas below the fold. |
| **Visible Chart Height Above Fold** | **299 px** | **440 px** | **141 px** | Analysts see barely 141px of chart on phone and <300px on 1366×768 laptop before scrolling. |
| **Chart Screen Area Share** | **31.3%** | **39.8%** | **15.6%** | Institutional research workstations require ≥58–68% primary canvas dominance on desktop. |
| **Horizontal Scroll Containers** | `1` (study pills) | `0` | **`5`** | Severe mobile ergonomic regression: nav strip, index ticker, intervals, studio tabs, and study pills each horizontally scroll independently. |
| **Stylesheet Payload & Cascade** | `14` CSS files / `240,397 B` | `14` CSS files / `240,397 B` | `14` CSS files / `240,397 B` | 14 layered override files (`native-shell.css` 74.7 KB + 13 overrides) across 3 conflicting variable namespaces (`--pro-*`, `--glass-*`, `--desk-*`). |
| **Interactive Targets < 24×24 CSS px** | `1` | `1` | `1` | Fails strict zero-defect WCAG 2.2 SC 2.5.8 target threshold. |
| **DOM Nodes on Chart Route** | `1,106` | `1,106` | `1,106` | Acceptable ceiling, though uncollapsed dialog markup & repeated study pills inflate initial tree. |

---

## 2. Visual & Typographic Forensic Findings

1. **Brand Identity Disconnect:**
   - Top-left brand mark in desktop & mobile screenshots renders a **legacy bull-vs-bear circular clip-art PNG (`equora-ivory.png`)**, visually resembling a retail brokerage meme rather than an institutional quantitative research platform.
   - `brand/equora.svg` / `favicon.svg` uses dated glossy cyan gradients with heavy inner drop shadows rather than clean, timeless Swiss geometry.
2. **Chart Studio Chrome Stacking (Observed in `desktop-technicals-dark.png` & `desktop-technicals-light.png`):**
   - Seven distinct vertical tiers stack before candle bars begin: (1) Search + 4-index top bar, (2) Symbol Hero + `Workspaces`/`Screener queue`/`Watching`, (3) LTP price line + `Data details`, (4) Interval/History/Replay strip, (5) Sub-tab bar (`Chart terminal | Multi-chart | ...`), (6) Chart command toolbar, (7) Active study pills strip + Support/Resistance caption.
   - Multiple nested `1px` rounded rectangles create "box-inside-box" visual noise, severely lowering Tufte's data-ink ratio.
3. **Financial Table & Alignment Flaws (Observed in `desktop-benchmark-dark.png` & `desktop-trade-planner-dark.png`):**
   - Numeric columns (`₹1,351`, `-1.92%`, `3.23%`, `3.49 pp`, `₹2,70,000`, `3×`) are **left-aligned** inside table cells, breaking vertical magnitude scanning across rows.
   - Rightmost column in `Data & settings -> Verified market data` (`desktop-connections-dark.png`) truncates (`Verificatio` / `Unavailab`) inside a horizontal scroll wrapper even on a `1440px` monitor.
   - Native `<input type="file">` shows unstyled browser `Choose Files` chrome right beside high-glare white `Import reports` / `Calculate` / `Update graph and table` primary buttons that overpower data tables.
4. **Feedback & Toast Collision (Observed across `desktop-multichart-dark.png`, `desktop-rotation-dark.png`, `desktop-money-flow-dark.png`):**
   - Fixed bottom-center `#toast` overlays active chart bottoms and scrolled data tables during navigation.
5. **CSS Architecture Debt (`240,397 B` across 14 files):**
   - Sequential cascade of `/app.css`, `/quant.css`, `/pro.css`, `/lens.css`, `/terminal.css`, `/experience.css`, `/native-shell.css`, `/theme.css`, `/workspace.css`, `/stock-desk.css`, `/glass-workspace.css`, `/technical-workspace.css`, `/equora-workspace.css`, and `/frosted.css` introduces fragile specificity battles (`frosted.css?v=7` overriding `technical-workspace.css?v=12` overriding `native-shell.css`).

---

## 3. Preserved Strengths (Must Retain Through ABYSS)

- Deterministic non-repainting technical & market-structure computations (`BOS`/`CHoCH`, `FVG`, `Order Blocks`, `Estimated Profile`, `Trade Planner` math).
- Honest provenance & quality state architecture (explicit `Delayed`, `Stale snapshot`, `Unavailable`, `SYNTHETIC TEST DATA · Fixture` disclosures, NSE official CSV verification, and Upstox/FYERS read-only boundaries).
- Pre-ABYSS runtime stability fixes: async `ResizeObserver(queueDraw)` + cached CSS tokens, bounded `auctionTrades` cache, cross-tab `storage` workspace sync, clean timer cleanup, `localStorage` quota guards, and Escape-dismissible popovers.
