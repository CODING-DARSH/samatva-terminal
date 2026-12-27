# MODEL_VALIDATION_REPORT — EQUORA PROJECT ORACLE

## 1. Validation Design & Anti-Leakage Architecture

All evaluations were executed via `scripts/run_oracle_validation.mjs` on `worker-src/oracle/oracle-validation.cjs` against 5 years of adjusted daily NSE equity histories (`RELIANCE`, `TCS`, `HDFCBANK`, `INFY`, `ICICIBANK`, `SBIN`, `LT`, `SUNPHARMA`; `1,236` daily sessions each) and `NIFTY` (`1,235` sessions) with zero synthetic padding:

- **Chronological Partition:** `60%` expanding causal training base / `20%` validation / `20%` untouched holdout.
- **Purged Embargo:** `embargo = H + 2 = 12` trading sessions separating training estimation cutoffs from out-of-sample entry points ($H = 10$ sessions).
- **Non-Overlapping Evaluation:** Out-of-sample trials stepped strictly by `H = 10` sessions (`47` strictly non-overlapping barrier trials per stock = `376` total OOS trials).
- **Barrier Geometry Evaluated:** Causal Yang-Zhang $H$-session volatility-scaled barriers (`stop = -0.85 * sigma_YZ * sqrt(H)`, `target = +1.15 * sigma_YZ * sqrt(H)`), snapped to exact NSE tick brackets.

## 2. Out-of-Sample Volatility Model Comparison (8 Stocks Aggregate)

Evaluated causally over future realized 10-session variance (step = 10, `49` OOS observations per stock):

| Rank | Model Key | Mean OOS QLIKE (Lower = Better) | Mean RMSE (Ann. Vol %) | Mean Mincer-Zarnowitz $R^2$ | Governance Verdict |
|---:|---|---:|---:|---:|---|
| 1 | `egarch11` | `-7.5381` | `8.57%` | `0.0792` | **APPROVED** (best QLIKE & lowest RMSE) |
| 2 | `yangZhang21` | `-7.5378` | `9.18%` | `0.1163` | **APPROVED** (highest MZ-$R^2$, best on 5/8 stocks) |
| 3 | `gjrGarch11` | `-7.5336` | `8.73%` | `0.0821` | **APPROVED** (asymmetric GJR MC core) |
| 4 | `garch11` | `-7.5306` | `8.83%` | `0.0707` | Baseline GARCH (trails GJR/EGARCH asymmetry) |
| 5 | `ewma94` | `-7.5217` | `8.99%` | `0.0832` | Benchmark EWMA ($\lambda=0.94$) |
| 6 | `closeToClose21` | `-7.4758` | `9.44%` | `0.0685` | **DEMOTED** (weakest QLIKE & highest RMSE `9.44%`) |
| 7 | `rogersSatchell21` | `-7.4753` | `8.64%` | `0.1157` | Diagnostic OHLC range only |
| 8 | `garmanKlass21` | `-7.4751` | `8.62%` | `0.1074` | Diagnostic OHLC range only |
| 9 | `parkinson21` | `-7.4719` | `8.62%` | `0.1043` | Diagnostic OHLC range only |

> [!NOTE]
> `egarch11` (`-7.5381`), `yangZhang21` (`-7.5378`, highest $R^2 = 0.1163$), and `gjrGarch11` (`-7.5336`) all meaningfully outperform symmetric `closeToClose21` (`-7.4758`, RMSE `9.44%`), validating asymmetric and gap-incorporating volatility modeling on NSE equities.

## 3. Out-of-Sample First-Passage Probability Calibration

Across `376` untouched non-overlapping OOS swing windows (`47` per stock):

| Predictor | Mean Brier Score | Climatology Brier | Brier Skill Score (BSS) | Mean Log Loss | Mean ECE | Mean MCE |
|---|---:|---:|---:|---:|---:|---:|
| **`empirical_bayes_shrunk`** | **`0.1703`** | `0.1676` | `-0.0182` | **`0.5236`** | `0.0886` | `0.2840` |
| `analytical_gbm` | `0.1705` | `0.1676` | `-0.0191` | `0.5250` | **`0.0430`** | **`0.0430`** |
| `empirical_unconditional` | `0.1720` | `0.1676` | `-0.0302` | `0.5334` | `0.0985` | `0.3052` |
| `empirical_cond_conservative` | `0.1738` | `0.1676` | `-0.0387` | `0.5348` | `0.0888` | `0.3084` |
| `bridge_mc` | `0.1755` | `0.1676` | `-0.0518` | `0.5370` | `0.1281` | `0.3405` |

### Critical Empirical Findings & Honest Limitations
1. **Why Empirical Bayes Shrinkage Matters:** Raw unshrunk conditional strata (`empirical_cond_conservative`, Brier `0.1738`, LogLoss `0.5348`) overfit small historical sub-samples. Shrinking conditional empirical hit rates toward the zero-drift diffusion + all-history prior (`empirical_bayes_shrunk`, prior weight `20`) achieved the **lowest Brier (`0.1703`) and lowest Log Loss (`0.5236`)** across all tested models.
2. **Negative BSS Honest Disclosure:** Even `empirical_bayes_shrunk` yields `BSS = -0.0182` relative to in-sample climatology, and generic unconditional volatility barriers realized negative to near-zero OOS net returns on naive entries (`INFY -0.84%`, `TCS -0.78%`, `RELIANCE -0.37%`, `HDFCBANK -0.32%`, `SUNPHARMA -0.11%`, `ICICIBANK +0.02%`, `SBIN +0.04%`, `LT +0.04%`). **This proves mathematically why PROJECT ORACLE enforces hard `NO_TRADE` gating whenever post-cost positive edge or sample adequacy is unproven.**
3. **Why Unscaled Empirical `bridge_mc` Lagged (`Brier 0.1755`, `ECE 0.1281`):** Sampling unweighted 5-year daily shocks projects bull-market historical positive drift into zero-alpha windows and ignores current conditional variance, reinforcing `gjr_t` + shrunk conditional evaluation over raw unweighted shock sampling.

## 4. Per-Stock Validation vs Holdout Stability & Monte Carlo Convergence

- **Validation vs Holdout Brier (`empirical_bayes_shrunk`):**
  `RELIANCE` (`0.1962 -> 0.1137`), `TCS` (`0.1132 -> 0.1807`), `HDFCBANK` (`0.1601 -> 0.1714`), `INFY` (`0.1496 -> 0.2127`), `ICICIBANK` (`0.1650 -> 0.1974`), `SBIN` (`0.2310 -> 0.1314`), `LT` (`0.1929 -> 0.2263`), `SUNPHARMA` (`0.1138 -> 0.1721`). Notice performance varies materially across regimes (`HDFCBANK` bear OOS gross `+0.11%` vs `TCS` bull OOS `-2.53%`), mandating regime-aware conditioning and uncertainty intervals.
- **Monte Carlo Convergence Verification (`RELIANCE`, `gjr_t`, seed `161803`):**
  - `M = 500`: `pTarget = 0.1780` (`SE = 0.0171`), `Net EV = -0.054%`, `ES95 = -4.355%`
  - `M = 1,000`: `pTarget = 0.1840` (`SE = 0.0123`), `Net EV = -0.034%`, `ES95 = -4.368%`
  - `M = 2,000`: `pTarget = 0.1815` (`SE = 0.0086`), `Net EV = -0.030%`, `ES95 = -4.356%`
  - `M = 4,000`: `pTarget = 0.1765` (`SE = 0.0060`), `Net EV = -0.065%`, `ES95 = -4.366%`
  Simulation SE scales cleanly as $1/\sqrt{M}$ and `ES95` converges within `0.013%`.
