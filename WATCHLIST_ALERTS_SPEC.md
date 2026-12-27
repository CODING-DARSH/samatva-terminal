# Samatva Terminal — Watchlist Intelligence & Crash Shield Alerts
**Developer Handoff Specification (Design Only — Not Yet Implemented)**

> [!NOTE]
> **Purpose of this document:** Gives the developer every technical detail needed to build per-stock watchlist alerts in Samatva Terminal without guessing architecture, reinventing existing feeds, blowing up Cloudflare free-tier limits, or violating owner-only / security boundaries.

---

## 1. Product Goal (Plain English)
When a signed-in user adds any stock (e.g., `TCS`, `TRENT`, `DIXON`) to their **Watchlist**, Samatva automatically monitors that stock and delivers **calm, high-signal, non-spammy alerts** across 7 categories:
1. **Crash Shield** *(red flags & governance / accounting deterioration)*
2. **Order Wins & Expansion / Commissioning** *(informational corporate events)*
3. **Price Movements** *(52W breakouts, volume wake-ups, sharp dips)*
4. **Derivatives Action** *(OI surges, rollover shifts, abnormal carry, F&O ban proximity)*
5. **India Govt Policies** *(RBI, SEBI, PLI, Budget, DGFT, ministry circulars matched to sector)*
6. **Major Stock & Global News** *(company news + crude/Fed/USD-INR/tariff shocks mapped to sector)*
7. **Management Guidance vs. Reality** *(manual ledger first; optional user BYOK Gemini later)*

**Core UX principle:** Nobody keeps an alerts feature enabled if it spams 40 pings/day. Every alert must be **deduplicated**, **source-linked**, assigned a **priority tier (`CRITICAL` / `HIGH` / `INFO`)**, and show a plain-English **“Why it matters”** line.

---

## 2. Repository & Infrastructure Map (Already Live — Reuse These!)
- **GitHub Repo:** `https://github.com/ronnakrathod-dev/samatva-terminal` (`main` branch)
- **Live URL:** `https://equora-research.equora-public.workers.dev`
- **Runtime:** Cloudflare Workers (`wrangler.jsonc`, `main: "worker-src/review-entry.mjs"`, `nodejs_compat`, `compatibility_date: "2026-10-01"`)
- **Database:** Cloudflare D1 binding `SAMATVA_DB` (`database_name: "samatva-user-db"`)
- **Static Assets:** `./hosted-assets` via `ASSETS` binding (`run_worker_first: true`)
- **Existing Scheduled Cron:** `triggers.crons = ["30 13 * * 1-5"]` (19:00 IST, Mon–Fri) → `worker.mjs` `scheduled()` calls `runDailyResearchIngestion(env, { nowMs })` in `worker-src/research/daily-cron.mjs`

### Exact Existing Code & Data Sources to Reuse
| Need | Existing File / Endpoint / Table | Notes |
| :--- | :--- | :--- |
| **User Watchlist & State** | `worker-src/lib/cloud-state.mjs` (`samatva_user_state` D1 table, `user_id`, `payload`, `revision`) + `hosted-assets/cloud-sync.js` + `hosted-assets/sources.js` | User `watchlist`, `alerts`, `alertHistory`, `guidanceRecords` already live in synced state (`MAX_PAYLOAD_BYTES = 524288`). Note: `worker-src/lib/sync-keys.mjs` blocks secrets from syncing. |
| **Existing Daily EOD Bhavcopy** | `worker-src/research/daily-cron.mjs` (`parseBhavCsvForResearch`) + `conviction_nse` D1 table | Already pulls daily NSE EQ/RR/BE OHLC, turnover, delivery qty/%, plus index close CSVs. **Do not build a second bhavcopy downloader.** |
| **Company Fundamentals & Quality** | `worker-src/lib/company-profile.mjs` (`companyProfile`, `computeMultibaggerSignals`) + `worker-src/lib/compounder-screener.mjs` (`routeCompounders`, cache key `compounders:nse-scan-v3`) | Covers CFO/PAT, debtor days, equity dilution, pledge %, promoter/FII/DII Δ (pp), CWIP, asset base growth, incremental ROIC 3Y, OPM range. |
| **Filings / Disclosures / PIT** | `worker-src/worker.mjs` (`disclosures`, `insiders`, `smart-money`, `pit-equity`) + `worker-src/disclosures.mjs` (`pit_feed` D1 table) + `hosted-assets/filing-watch.js` | Handles NSE corporate announcements and PIT insider trades. **Handle NSE HTTP 403/rate limits gracefully** — never throw unhandled failures or fabricate empty-as-healthy states. |
| **Derivatives & F&O Data** | `worker-src/lib/derivatives-desk.mjs` (`routeDerivativesDesk`, `?view=chain\|participants\|futures\|rollover`) + `worker-src/lib/futures-oi-series.mjs` | Public NSE feeds power all signed-in users. Never touch or expose owner Upstox token in `account-broker.mjs`. |
| **Guidance Ledger (Manual)** | `hosted-assets/guidance-ledger.js` + `hosted-assets/compounders-workspace.js` (`CLAIMS_KEY = 'samatva:mgmt-claims:v1'`) | Reuse this existing structure for manual claims vs. delivered results. |
| **Optional User BYOK AI** | `worker-src/lib/byok-keys.mjs` (`loadByokGemini`, `routeByokGemini`) + `hosted-assets/byok-gemini.js` | Stores each user's Gemini key encrypted with AES-256-GCM in `private_broker_link` under `gemini:<userScope>`. **Zero server AI cost.** Raw keys are never returned to the browser. |
| **Cross-asset / Watchlist Snapshots** | `worker-src/worker.mjs` (`participation-watch`, `company-lens`, `index-ticker`, `market-breadth`) | Note `participation-watch` already enforces `1–20` symbols per request. |

---

## 3. Exact Alert Matrix (All 7 Categories)

### Tier Definitions (Anti-Spam Rules)
- **`CRITICAL`** — Actionable risk / thesis-break events. Sent immediately when detected (in-app red badge + Web Push / Telegram if opted in).
- **`HIGH`** — Material stock-specific catalyst or market-structure shift. Sent once per event (or batched end-of-day if user chooses *Calm Mode*).
- **`INFO`** — Macro, policy, global news, and minor context. **Always bundled into ONE daily post-close digest** — never fire instant push alerts.

### Category-by-Category Spec
| # | Category | Exact Triggers / Signals | Tier | Data Source (Free vs. Optional BYOK) | Honest Limitation / Rule |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **Crash Shield** | • Mid-term auditor resignation / qualification<br>• CFO / CEO / KMP resignation<br>• Credit rating downgrade / watch negative<br>• Promoter pledge increase (`≥ +2 pp` or crossing `10% / 25%`)<br>• Equity dilution / preferential / QIP alert<br>• Debtor days spike (e.g., `≥ +25% YoY` or sharp jump)<br>• CFO/PAT deteriorating below `0.6` on latest annual/TTM filing<br>• Large insider/promoter open-market sell (context-tagged) | `CRITICAL` (auditor/CFO/rating/pledge jump)<br>`HIGH` (debtor/CFO/dilution) | **100% Free:** `disclosures` + `pit_feed` + `company-profile` + `insiders` | Highest value & reliability. **Note:** Mid-term auditor resignations are *crash-risk defense*, not guaranteed downside; always attach source link + filing date. |
| **2** | **Order Wins & Expansion / Commissioning** | • Reg-30 regex/keyword detection: `order`, `letter of award`, `LoA`, `contract won`, `commercial production`, `commissioned`, `plant expansion`, `capex approval`, `capacity addition`<br>• Extract ₹ value only if clearly parsed in headline/text (never guess) | `HIGH` (large order / commissioning) or `INFO` (routine) | **Free (partial):** `disclosures` headline/desc parsing + `CWIP` Δ from `company-profile` | **Label clearly as informational** — our research has *not* proven order-win headlines boost long-term multibagger odds. Unchecked capex without ROIC (`<15%`) or CFO/PAT (`<0.75`) is a watch flag (Cooper et al. 2008). |
| **3** | **Price Movements** | • Fresh 52-week high / breakout close<br>• Sharp daily move (`|chg%| ≥ 5%` on large/mid, configurable threshold)<br>• Volume wake-up (`volume ≥ 2.5× 20D avg` + price move)<br>• Deep drawdown alert from recent peak or user-defined stop price (`−10% / −15% / −25%`) | `HIGH` (stop breach / ≥5% drop on volume)<br>`INFO` (52W high / wake-up) | **100% Free:** `daily-cron.mjs` bhavcopy + `conviction_nse` + quote endpoint | Evaluated post-close in v1 (free). Intraday tick alerts are **out of scope** unless user enables future broker-session polling. |
| **4** | **Derivatives Action** *(F&O stocks only)* | • F&O Ban entry / exit / MWPL crossing `80%` or `90%`<br>• Abnormal futures OI spike (`≥ ±15%` DoD) paired with price direction (Long Buildup / Short Buildup / Short Covering / Long Unwinding)<br>• Rollover % deviating sharply vs. 3-expiry average during expiry week<br>• Abnormal annualized carry / discount inversion<br>• Expiry-week physical-delivery margin warning | `CRITICAL` (F&O ban / physical-delivery margin trap)<br>`HIGH` (OI spike / abnormal rollover or carry) | **100% Free:** `derivatives-desk.mjs` + `futures-oi-series.mjs` | Only trigger on stocks in the active F&O list; silently skip non-F&O symbols without showing "broken" errors. |
| **5** | **India Govt Policies** | • Official circulars/press releases matching stock's sector/tags: `RBI`, `SEBI`, `PLI`, `DGFT`, `Budget`, `customs duty`, `anti-dumping`, `tariff`, `MSP`, `Ministry of Power/Railways/Defence/Chemicals/IT` | `INFO` (digest)<br>`HIGH` (direct company name or direct PLI/ban mention) | **Free (partial):** Public RSS feeds (`PIB`, `RBI`, `SEBI`, `DGFT` / news RSS) + curated static `sector → keywords` map | Do **not** scrape anti-bot sites. If RSS feed times out, log warning and skip cleanly. Nuanced indirect impact summaries require optional user BYOK Gemini. |
| **6** | **Major Stock & Global News** | • Direct company headline spikes (earnings, litigation, USFDA, recall, M&A, block/stake sale)<br>• Macro/input-cost triggers mapped by sector: **Crude** (paints, tyres, OMCs, airlines, chemicals), **USD/INR & US Fed / US IT spend** (IT, pharma, exporters), **US/China tariffs & global peer shocks** (solar, EMS, APIs, metals) | `CRITICAL` (USFDA import alert / fraud / regulatory halt)<br>`INFO` (digest for macro & general news) | **Free (partial):** Google News RSS (company name + sector macro feeds) + static `symbol/sector → sensitivity` JSON table | Free RSS gives headlines + URLs + timestamps cleanly. *"So what does this mean for `<SYMBOL>`?"* 2-line summary uses **optional BYOK Gemini** only if user configured their own key; otherwise show headline + matched tag + source link. |
| **7** | **Management Guidance vs. Reality** | • **Phase 1 (Free):** Track user-logged claims from `samatva:mgmt-claims:v1` (`metric`, `target`, `deadline`, `source`) and surface reminder alert when a new quarterly/annual filing drops for that stock so the user verifies `Beat / On-Track / Missed`.<br>• **Phase 2 (Optional BYOK Gemini):** Let user click *"Check latest concall vs. guidance"* using their own Gemini key to draft a proposed comparison with PDF quote citations (user confirms before saving). | `HIGH` (deadline filing arrived / verified miss) | **Phase 1 Free** (`guidance-ledger.js`). **Phase 2 BYOK Gemini** (`byok-keys.mjs`). | **Explicitly NOT fully automated for free across 2,200 NSE stocks.** Never invent guidance numbers or auto-save unverified LLM claims. |

---

## 4. Recommended Architecture & Database Schema

### Execution Model (Stay Within Cloudflare Free/Low-Cost Limits)
1. **Batch by *unique symbol*, NOT by *user*** — if 50 users watch `RELIANCE`, fetch `RELIANCE` data **once**, generate the canonical event in `alert_events`, then fan out to matching users in `user_alert_inbox`.
2. **Reuse the existing weekday cron** (`30 13 * * 1-5`, 19:00 IST) for the core daily digest (Prices, Fundamentals deltas, Derivatives EOD, Filings sweep).
3. **Optional lighter cron** (only in Phase 2+): e.g., every 15–30 minutes during NSE market hours (`30 3-10 * * 1-5` UTC) strictly for **unique symbols on active watchlists** checking lightweight disclosures/RSS only — watch Cloudflare Worker subrequest/CPU budgets carefully!
4. **Deduplication:** Every canonical event gets a deterministic `dedupe_key` (e.g., `sha256(symbol + ':' + category + ':' + event_date + ':' + normalized_headline_or_period)`). `INSERT OR IGNORE` guarantees a user **never** receives the same alert twice.

### Proposed D1 Schema (`SAMATVA_DB` — New Tables Only)
Do **not** alter existing `samatva_user_state`, `private_broker_link`, `conviction_nse`, or `pit_feed` schemas.

```sql
-- 1. Which symbols each user wants alerts for + per-user preferences
CREATE TABLE IF NOT EXISTS user_watch_alert_prefs (
  user_id TEXT PRIMARY KEY,
  symbols_json TEXT NOT NULL,          -- JSON array of up to 50 uppercase NSE symbols
  enabled_categories TEXT NOT NULL,    -- JSON map: {crash:true, orders:true, price:true, deriv:true, policy:true, news:true, guidance:true}
  min_price_move_pct REAL DEFAULT 5.0,
  mode TEXT DEFAULT 'balanced',        -- 'calm' (daily digest only) | 'balanced' (CRITICAL instant + digest) | 'active'
  telegram_chat_id TEXT,               -- Optional encrypted/private per-user webhook/chat ID (Phase 3)
  web_push_sub_json TEXT,              -- Optional Web Push subscription (Phase 3)
  updated_at INTEGER NOT NULL
);

-- 2. Canonical deduplicated market/company events (fetched ONCE per unique symbol)
CREATE TABLE IF NOT EXISTS alert_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dedupe_key TEXT NOT NULL UNIQUE,
  symbol TEXT NOT NULL,                  -- NSE symbol or 'SECTOR:PHARMA' / 'MACRO:CRUDE'
  category TEXT NOT NULL,              -- 'crash'|'orders'|'price'|'deriv'|'policy'|'news'|'guidance'
  severity TEXT NOT NULL,              -- 'CRITICAL'|'HIGH'|'INFO'
  title TEXT NOT NULL,
  summary TEXT NOT NULL,               -- Short factual line ("Why it matters")
  source_name TEXT NOT NULL,           -- e.g., 'NSE Reg-30', 'NSE Bhavcopy', 'RBI RSS', 'Derivatives Desk'
  source_url TEXT,
  event_date TEXT NOT NULL,            -- YYYY-MM-DD (IST)
  raw_meta_json TEXT,                  -- Structured values (e.g., pledgeDelta, oiChangePct, etc.)
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_alert_events_sym_date ON alert_events(symbol, event_date DESC);

-- 3. Per-user inbox & delivery state
CREATE TABLE IF NOT EXISTS user_alert_inbox (
  user_id TEXT NOT NULL,
  event_id INTEGER NOT NULL,
  matched_symbol TEXT NOT NULL,        -- The user's watchlist stock that triggered this (even for sector/macro alerts)
  delivered_channels TEXT DEFAULT '[]',-- e.g., '["in_app","telegram"]'
  is_read INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, event_id)
);
CREATE INDEX IF NOT EXISTS idx_user_inbox_unread ON user_alert_inbox(user_id, is_read, created_at DESC);
```

### Proposed Worker API Routes (`worker-src/worker.mjs`)
All routes **must require sign-in** (`401` if unauthenticated) and scope strictly to `signedInUser(request, env)` — **never** allow reading or modifying another user's inbox/prefs.
- `GET /api/v2/alerts/prefs` — returns user's watched alert symbols, enabled categories, mode, thresholds.
- `PUT /api/v2/alerts/prefs` — updates prefs (cap symbols per user, e.g., 50 max, validate uppercase NSE symbols).
- `GET /api/v2/alerts/inbox?severity=&category=&symbol=&unread=1&limit=50` — paginated user inbox + unread count for header badge.
- `POST /api/v2/alerts/read` — marks specific `event_id`s or `all: true` as read.
- `GET /api/v2/alerts/digest?date=YYYY-MM-DD` — returns one grouped daily summary (`CRITICAL` → `HIGH` → `INFO`) for the Watchlist Alerts screen.
- *(Phase 2 Optional)* `POST /api/v2/alerts/explain` — uses **caller's own** `loadByokGemini(env, userScope)` to summarize a single alert event + source URL; returns `400` cleanly if user hasn't added a Gemini key.

---

## 5. Strict Guardrails (Do Not Violate!)
1. **No paid APIs or server-funded LLM calls** without explicit owner approval. AI summaries = **BYOK Gemini only** (`worker-src/lib/byok-keys.mjs`).
2. **Never leak secrets or owner broker tokens.** Keep `account-broker.mjs` `isOwner(user, env)` intact; never store raw API keys or Telegram bot tokens in `localStorage` or `samatva_user_state` (enforced by `sync-keys.mjs`).
3. **Do NOT touch `leading_edge_trial_screener`** (separate project folder on desktop).
4. **Do NOT revert or break existing Classic UI**, **mobile scroll fixes**, **Derivatives Desk visibility** (all signed-in users), or **removed Conviction Engine UI**.
5. **No fake certainty / no fabricated alerts:** Every alert must carry a real `source_name`, `event_date`, and ideally `source_url`. If an upstream feed (like NSE or RSS) fails or returns 403, surface a small *"Feed delayed/unavailable"* status pill — **never** claim *"0 red flags verified"* when the check didn't run.
6. **Do NOT bypass CAPTCHAs or anti-bot gates** on NSE or any news site. Use official/public feeds and standard headers with graceful backoff.
7. **Keep UI lightweight & Classic:** Add one clean **Alerts** inbox view (plus subtle unread count badge on Watchlist / header). Avoid cluttering existing Compounders, Breakout, or Derivatives tabs.
8. **Respect Cloudflare Worker budgets:** Cap RSS fetches, use `AbortSignal.timeout(6000)`, process unique symbols in small batches, and wrap every source fetch in `try/catch` so one flaky feed never crashes `daily-cron.mjs`.

---

## 6. Recommended Phased Rollout

| Phase | Scope | Delivery | Est. Complexity |
| :--- | :--- | :--- | :--- |
| **Phase 1 — MVP (Post-Close Free Core)** | D1 tables + unique-symbol watcher hooked into existing `daily-cron.mjs` (`19:00 IST`). Covers **Crash Shield** (`disclosures` + `company-profile` + `insiders`), **Price Movements** (bhavcopy), **Derivatives Action** (`derivatives-desk`), **Order Wins / Expansion** (Reg-30 keywords), and **Guidance Filing Reminders** (`samatva:mgmt-claims:v1`). Clean **In-App Alerts Inbox + Header Badge + Daily Digest**. | In-app only | Low–Medium |
| **Phase 2 — Macro, Policy & News Mapping** | Add static `sector_sensitivity_map.json` (sectors → raw materials / export exposure / ministries / keywords) + free RSS ingestion (`PIB`, `RBI`, `SEBI`, `Google News RSS`) bundled strictly into the daily `INFO` digest. Optional *"Explain with my Gemini key"* button per alert using `byok-keys.mjs`. | In-app digest (+ optional BYOK) | Medium |
| **Phase 3 — Out-of-App Push + Faster Polling** | Add Web Push (free VAPID keys in CF secrets) and/or per-user Telegram Bot notifications (`CRITICAL` instant, daily summary at 7:30 PM IST). Optionally add a separate lightweight intraday market-hours cron for `CRITICAL` Reg-30 filings only. | In-app + Web Push / Telegram | Medium |

---

## 7. Acceptance Criteria ("Definition of Done")
Before merging Phase 1, the developer should verify:
- [ ] All new D1 queries use parameterized bindings (`?`) and enforce `user_id` isolation on inbox/prefs routes.
- [ ] Adding `TCS` and `RELIANCE` to 2 different test users' watchlists fetches upstream data **once** per symbol (not twice).
- [ ] Running the cron job twice on the same day creates **zero duplicate rows** (`dedupe_key` enforced).
- [ ] Non-F&O stocks skip derivatives checks cleanly with zero errors.
- [ ] Simulated RSS / NSE 403 timeout logs a warning and shows feed status *"unavailable"* rather than crashing the Worker or reporting false-green *"all clear"*.
- [ ] Unauthenticated requests to `/api/v2/alerts/*` return `401`.
- [ ] `node build_all.mjs`, `node test-private.mjs`, and existing unit tests (`38/38`) stay green, plus new unit tests cover deduplication, keyword classification, severity tiering, and `user_id` isolation.
- [ ] Manual browser check on **mobile + desktop** confirms no scroll lock regression and readable alert cards (severity chip, symbol, title, 1-line "why it matters", source link, IST date).
