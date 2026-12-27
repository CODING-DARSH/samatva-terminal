# EXECUTION_RISK_REPORT — EQUORA PROJECT ORACLE

## 1. Verified NSE Cash Equity Delivery Tariff & Tick Schedule

Implemented deterministically in `worker-src/oracle/oracle-cost.cjs` (`tariffVersion: 2026-NSE-DELIVERY-V1`):

- **STT:** `0.10%` on Buy and Sell turnover
- **NSE Exchange Transaction Charge:** `0.00297%` on Buy and Sell turnover
- **NSE IPFT (Circular `NSE/FA/56129`):** `0.0001%` (`₹10/crore`) on Buy and Sell turnover
- **SEBI Turnover Fee:** `0.0001%` (`₹10/crore`) on Buy and Sell turnover
- **Stamp Duty:** `0.015%` Buy-side only
- **GST:** `18%` on `(Brokerage + NSE Exchange Txn + IPFT + SEBI Turnover Fee)`
- **DP Debit Charge:** `₹15.34` (`₹13 + 18% GST`) default on Sell delivery (configurable)
- **NSE Price Tick Brackets:** `<₹250: 0.01`, `₹250–1,000: 0.05`, `>₹1,000–5,000: 0.10`, `>₹5,000–10,000: 0.50`, `>₹10,000–20,000: 1.00`, `>₹20,000: 5.00`.

## 2. Transaction Cost & Slippage Sensitivity Matrix

Benchmark NSE long equity swing trade: `Capital = ₹5,00,000`, `Max Risk = ₹10,000`, `Entry = ₹1,500`, `Stop = ₹1,440` (`-4.0%`), `Target = ₹1,605` (`+7.0%`, gross `1.75:1` R:R):

| Cost / Slippage Scenario | Admissible Shares | Round-Trip Statutory + Broker Cost (₹) | Effective Cost Drag (bps) | Net Risk-Reward | Break-Even Target Hit Prob (%) | Realized Loss on `-5%` Gap Below Stop (₹) |
|---|---:|---:|---:|---:|---:|---:|
| Zero Brokerage / `5 bps` slip | `154` | `₹546.23` | `23.63 bps` | `1.547` | `39.27%` | `₹20,952.37` |
| Zero Brokerage / `15 bps` slip | `147` | `₹522.42` | `23.66 bps` | `1.446` | `40.89%` | `₹20,220.87` |
| Flat ₹20 / `5 bps` slip | `153` | `₹590.31` | `25.71 bps` | `1.535` | `39.45%` | `₹20,862.71` |
| Flat ₹20 / `20 bps` slip | `143` | `₹555.16` | `25.83 bps` | `1.387` | `41.90%` | `₹19,825.90` |
| Stressed `35 bps` slip / `10 bps` broker | `129` | `₹933.35` | `48.07 bps` | `1.163` | `46.24%` | `₹18,570.82` |

## 3. Critical Execution Risk Findings

1. **Overnight Gap-Through-Stop Multiplier (`2.1x` Risk Breach):** A hard stop at `₹1,440` sized strictly for a ₹10,000 planned net loss still incurs **₹20,952** (`2.10x` planned budget, `4.19%` of ₹5L capital) if the stock opens `-5%` below the stop trigger following an overnight earnings or macro shock. Historical 5y NSE daily bars verified overnight gap-downs from `-4.26%` (`ICICIBANK`) to `-10.00%` (`LT`, `TCS`).
2. **Break-Even Inflation Under Stressed Execution:** Moving from ideal `5 bps` zero-brokerage to stressed `35 bps` + `10 bps` brokerage shrinks admissible size from `154` to `129` shares and raises required break-even target win rate from **`39.27%`** to **`46.24%`** (`+6.97 pp`).
3. **Daily OHLC Ambiguity Safeguard:** `evaluateHistoricalFirstPassage` checks Open-gap triggers *before* intraday High/Low bounds and refuses target-first assumptions whenever a single daily candle breaches both target and stop simultaneously—reporting exact `[Conservative, Optimistic]` bounds and blocking approval under `NO_TRADE` whenever ambiguity reaches `>= 20%`.
4. **Intraday Realized Variance Honesty:** Because unauthenticated public sessions provide daily OHLCV bars rather than tick/5m intraday history, `computeIntradayRealizedVol` explicitly returns `{ status: "UNAVAILABLE" }` and disables intraday RV rather than fabricating estimates from daily bars.
