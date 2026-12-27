# EQUORA ABYSS — Empirical Human User-Testing Protocol

> **Honest Disclosure:** No external human participants were recruited or tested during this autonomous engineering build. All pre/post UI findings above derive from **labelled automated telemetry** and **expert heuristic inspection**. The protocol below defines structured validation tasks ready for live quantitative researcher sessions.

---

## 1. Participant Profile & Test Setup
- **Target Cohort ($N = 8\text{–}12$):** Equity research analysts, systematic discretionary traders, and portfolio/risk managers actively analyzing Indian NSE/BSE equities.
- **Devices & Themes:** Primary run on `1366×768` / `1440×900` desktop (`Dusk` default + timed switch to `Canvas`); secondary verification on `390×844` mobile smartphone.

## 2. Three-Stage Measurement Protocol

### Stage A — First Impression (`50 ms` / `5 s` / `60 s`)
- **50 ms / 5 s Flash Recall:** Present unlabelled landing frame (`#technicals?symbol=RELIANCE`) briefly; record (1) perceived software category, (2) credibility score (1–7), (3) whether visual hierarchy distinguishes primary price chart from secondary inspector.
- **60 s Orientation:** Researcher identifies active instrument price, active studies, data-source freshness/classification badge, and opens Command Palette (`Ctrl+K`) without guidance.

### Stage B — Core Workflow Task Efficiency (Timed & Error-Tracked)
1. **Instrument Switch:** Jump from `RELIANCE` to `TCS` via `/` or `Ctrl+K` (target `< 4s`, zero misclicks).
2. **Chart Configuration:** Add Bollinger Bands (`+ Indicators`), toggle inspector (`View -> Hide below-chart panels`), save layout (`Workspaces -> Save layout`).
3. **Benchmark & Peer Audit:** Open `#benchmark`, enter `RELIANCE, HDFCBANK, TCS, INFY`, identify top excess return vs Nifty 50 and verify quote staleness status.
4. **Risk Sizing:** Open `#trade-planner`, compute share count for ₹5,00,000 capital / ₹5,000 max loss / entry ₹1,350 / stop ₹1,325, navigate away and confirm draft recovery.
5. **Sector & Flow Investigation:** Inspect `#rotation` RRG tail position and `#connections` NSE CSV verification coverage gaps.

### Stage C — Financial Comprehension & Safety Checks
1. **Delayed vs Live Distinction:** Ask whether displayed snapshot is live exchange tick print or delayed/synthetic fixture. Success criterion: **100% accurate identification**.
2. **Observed vs Estimated Distinction:** Ask whether Estimated Volume Profile reflects tick-by-tick exchange prints or an OHLCV range proxy. Success criterion: **100% recognize proxy disclosure**.
3. **Missing Data / Unavailable Verification:** Ask what `Unavailable` / `0 / 61 sessions` in `Verified market data` implies for sector FII/DII attribution.
4. **Extended Fatigue Survey (Post-Session):** Subjective visual fatigue, contrast comfort, and keyboard fluency rating after sustained use.
