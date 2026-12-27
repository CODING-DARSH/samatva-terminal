# PROJECT ORACLE — Mathematical & Econometric Methodology (`ORACLE_METHODOLOGY.md`)

> [!IMPORTANT]
> **Epistemic Charter:** ORACLE is a **probabilistic decision-support and risk-quantification engine**, never a signal generator or profit guarantee. Every probability is conditioned on explicit, point-in-time historical inputs, accompanied by model-disagreement bounds, parameter uncertainty, and out-of-sample calibration evidence. If verified inputs are missing or statistical evidence fails quality gates, the affected calculation is explicitly blocked (`NO TRADE` / `UNAVAILABLE`).

---

## 1. Existing EQUORA Integration & Audit Baseline

ORACLE directly builds upon and reuses validated EQUORA modules in `worker-src/` rather than duplicating logic:
- **Bar Integrity & Session Calendar:** `worker-src/lib/market-data.cjs` (`validate`, `reconcile`, `exchangeFor`, `session`, `interval`) and `worker-src/lib/sector-intelligence.cjs` (`isSession`, `sessionDates`, NSE holidays).
- **Corporate Action & Adjusted Price Guard:** `worker-src/cloud/basis.cjs` (`adjusted`) and `worker-src/lib/action-reconciliation.cjs` (`reconcile`), enforcing complete adjusted-close coverage (`bars.every(b => Number.isFinite(b.ac) && b.ac > 0)`) and blocking silent mixing of unadjusted/adjusted bars.
- **Technical & Structural Feature Extraction:** `worker-src/cloud/quant.cjs` (`PRESETS`, `features`, `quantile`, `blockCI` non-circular moving-block bootstrap, `wilson` 95% binomial CI, `risk`) and `worker-src/cloud/leading.cjs` (`enrich` — separated `stochK` vs `stochRsiK`, `mfi`, `cmf`, `squeeze`, causal pivots with `confirmedAt` lag).
- **Descriptive Metrics:** `worker-src/cloud/analytics.cjs` (`cleanBars`, `returns`, `metrics`).

---

## 2. Empirical Justification from Historical NSE Data (Phase 1 Survey)

Before model selection, we analyzed `1,236` completed daily sessions per symbol across 8 liquid NSE constituents (`RELIANCE`, `TCS`, `HDFCBANK`, `INFY`, `ICICIBANK`, `SBIN`, `LT`, `SUNPHARMA`) and `NIFTY` (`^NSEI`) covering `2021-11-25` through `2026-11-25` via `Public.history` + `Basis.adjusted`:

| Symbol | Bars | Ann. Vol | Skewness | Excess Kurtosis | Jarque-Bera ($\chi^2_2$) | LB $Q(10)$ $r_t$ | LB $Q(10)$ $r_t^2$ | Max Gap Down | Gaps $\ge 2\%$ |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `RELIANCE` | 1,236 | 22.59% | +0.322 | 4.98 | 1,298.1 | 6.61 | 9.19 | -6.02% | 23 |
| `TCS` | 1,236 | 23.00% | -0.012 | 3.47 | 619.0 | 4.71 | 21.95 | -6.04% | 26 |
| `HDFCBANK` | 1,236 | 21.40% | -0.202 | 5.08 | 1,334.8 | 17.18 | 69.94 | -8.66% | 32 |
| `INFY` | 1,236 | 26.42% | -0.297 | 3.49 | 644.0 | 4.80 | 11.06 | -10.00% | 62 |
| `ICICIBANK` | 1,236 | 19.92% | -0.129 | 2.85 | 422.3 | 7.58 | 66.95 | -4.26% | 34 |
| `SBIN` | 1,236 | 24.55% | -0.776 | 10.05 | 5,317.8 | 11.87 | 80.09 | -5.31% | 29 |
| `LT` | 1,236 | 24.48% | -0.547 | 6.76 | 2,410.7 | 10.82 | 53.51 | -6.48% | 30 |
| `SUNPHARMA` | 1,236 | 19.79% | +0.244 | 2.12 | 243.9 | 14.81 | 20.27 | -5.22% | 17 |
| `NIFTY` | 1,235 | 13.98% | -0.414 | 3.79 | 772.6 | 7.90 | 160.79 | -5.00% | 16 |

**Structural Conclusions:**
1. **Gaussianity is universally violated:** Every symbol yields Jarque-Bera statistics between `243.9` and `5,317.8` ($p \ll 10^{-10}$), with positive excess kurtosis (`2.12`–`10.05`) and material negative tail skewness on `SBIN`, `LT`, `NIFTY`, `INFY`, `HDFCBANK`.
2. **Strong volatility clustering:** Ljung-Box $Q(10)$ on $r_t^2$ reaches `160.79` (`NIFTY`), `80.09` (`SBIN`), `69.94` (`HDFCBANK`), `66.95` (`ICICIBANK`), rejecting homoskedasticity.
3. **Non-negligible overnight gaps:** Overnight open-to-prior-close gaps exceeding `±2%` occurred `16`–`62` times per symbol, with worst single-session gap-downs between `-4.26%` and `-10.00%`. Therefore, continuous stop-loss guarantees fail empirically; discrete gap-aware simulation is mandatory.

---

## 3. Return Distribution & Diagnostic Engine

Let $r_t = \ln(P_t^{\text{adj}} / P_{t-1}^{\text{adj}})$ denote continuously compounded adjusted daily returns over strictly causal estimation window $[0, t_0]$.

### 3.1 Parametric & Semi-Parametric Families
1. **Gaussian Baseline (Benchmark Only):** $r_t \sim \mathcal{N}(\mu, \sigma^2)$.
2. **Lognormal Price Model:** $P_{t+H} = P_t \exp\big(\sum_{k=1}^H r_{t+k}\big)$ under i.i.d. or heteroskedastic drift/vol.
3. **Symmetric Student-t:** $r_t = \mu + s \cdot z_t$ where $z_t \sim t_\nu$ ($\nu > 2$), scaled so $\text{Var}(r_t) = s^2 \frac{\nu}{\nu - 2}$. Estimated by profile maximum likelihood over $\nu \in [2.15, 60]$.
4. **Hansen (1994) Skewed Student-t:** Standardized skewed-t density with shape $\nu \in (2, 60]$ and asymmetry $\lambda \in (-1, 1)$:
   $$g(z \mid \nu, \lambda) = \begin{cases} b c \left(1 + \frac{1}{\nu-2}\left(\frac{bz+a}{1-\lambda}\right)^2\right)^{-(\nu+1)/2}, & z < -a/b \\ b c \left(1 + \frac{1}{\nu-2}\left(\frac{bz+a}{1+\lambda}\right)^2\right)^{-(\nu+1)/2}, & z \ge -a/b \end{cases}$$
   with $c = \frac{\Gamma((\nu+1)/2)}{\sqrt{\pi(\nu-2)}\Gamma(\nu/2)}$, $a = 4\lambda c \frac{\nu-2}{\nu-1}$, $b = \sqrt{1 + 3\lambda^2 - a^2}$. Captures both fat tails and crash asymmetry.
5. **Empirical CDF & Harrell-Davis Quantile Estimator:** Distribution-free order-statistic estimator using regularized incomplete beta weights, providing exact empirical quantiles with bootstrap uncertainty.
6. **Kernel Density Estimation (Gaussian KDE):** $\hat{f}_h(x) = \frac{1}{n h} \sum_{i=1}^n \phi\big(\frac{x - r_i}{h}\big)$ using Silverman-plug-in / IQR-robust bandwidth $h = 0.9 \min(\hat{\sigma}, \text{IQR}/1.34) n^{-1/5}$.
7. **2-Component Mixture Distribution (EM):** $f(r) = \pi \phi(r; \mu_1, \sigma_1^2) + (1-\pi)\phi(r; \mu_2, \sigma_2^2)$ separating calm sessions from stress/earnings sessions.
8. **Extreme Value Theory — Peaks Over Threshold (GPD):** For left-tail losses $Y = L - u \mid L > u$ above threshold $u = q_{0.90}(L)$ (or $q_{0.95}(L)$ where $n \ge 500$), exceedances follow Generalized Pareto $G_{\xi, \beta}(y) = 1 - (1 + \xi y / \beta)_+^{-1/\xi}$. Estimates asymptotic VaR and Expected Shortfall without thin-tail extrapolation error:
   $$\text{VaR}_q = u + \frac{\hat{\beta}}{\hat{\xi}}\left[\left(\frac{n}{N_u}(1-q)\right)^{-\hat{\xi}} - 1\right], \qquad \text{ES}_q = \frac{\text{VaR}_q}{1-\hat{\xi}} + \frac{\hat{\beta} - \hat{\xi} u}{1-\hat{\xi}} \quad (\hat{\xi} < 1).$$

### 3.2 Diagnostics Suite
- Skewness, excess kurtosis, Jarque-Bera statistic, Kolmogorov-Smirnov $D$ against Normal and Skewed-t, QQ coordinates `(theoretical, empirical)` for Normal and Student-t, Ljung-Box $Q(k)$ on $r_t$ and $r_t^2$, and rolling 126-session parameter drift $\Delta \mu, \Delta \sigma$.

---

## 4. Volatility Forecasting Models

Let $O_t, H_t, L_t, C_t$ be verified OHLC bars (corporate-action ratio scaled where complete adjustment exists). Variance estimators ($\sigma^2$ daily):
1. **Close-to-Close ($k$-session):** $\hat{\sigma}^2_{CC} = \frac{1}{k-1}\sum (r_{t-i} - \bar{r})^2$.
2. **Realized Volatility ($RV$):** $\sum r_{\text{intraday}, j}^2$ plus overnight squared jump when verified intraday bars exist (`UNAVAILABLE` otherwise — never fabricated from daily bars).
3. **EWMA (RiskMetrics & Fitted $\lambda$):** $\sigma_t^2 = \lambda \sigma_{t-1}^2 + (1-\lambda) r_{t-1}^2$ ($\lambda = 0.94$ baseline and QLIKE-fitted $\hat{\lambda} \in [0.80, 0.98]$).
4. **GARCH(1,1):** $\sigma_t^2 = \omega + \alpha \epsilon_{t-1}^2 + \beta \sigma_{t-1}^2$, $\omega > 0, \alpha \ge 0, \beta \ge 0, \alpha + \beta < 0.998$.
5. **GJR-GARCH(1,1) (Asymmetric):** $\sigma_t^2 = \omega + (\alpha + \gamma \mathbb{I}_{\epsilon_{t-1} < 0})\epsilon_{t-1}^2 + \beta \sigma_{t-1}^2$, capturing leverage/panic asymmetry.
6. **EGARCH(1,1):** $\ln \sigma_t^2 = \omega + \beta \ln \sigma_{t-1}^2 + \alpha (|z_{t-1}| - \sqrt{2/\pi}) + \gamma z_{t-1}$.
7. **Parkinson (1980):** $\hat{\sigma}^2_P = \frac{1}{4 \ln 2} (\ln(H_t / L_t))^2$.
8. **Garman-Klass (1980):** $\hat{\sigma}^2_{GK} = \frac{1}{2}(\ln(H_t/L_t))^2 - (2\ln 2 - 1)(\ln(C_t/O_t))^2$.
9. **Rogers-Satchell (1991):** $\hat{\sigma}^2_{RS} = \ln(H_t/C_t)\ln(H_t/O_t) + \ln(L_t/C_t)\ln(L_t/O_t)$ (drift-independent).
10. **Yang-Zhang (2000):** $\hat{\sigma}^2_{YZ} = \sigma^2_{\text{overnight}} + k \sigma^2_{\text{open-close}} + (1-k)\bar{\sigma}^2_{RS}$ with $k = \frac{0.34}{1.34 + (N+1)/(N-1)}$, combining overnight gap variance and intraday drift-free variance.

Walk-forward selection evaluates multi-horizon $h \in \{5, 10, 15, 20, 25\}$ QLIKE loss $\frac{\sigma^2_{\text{realized}}}{\hat{\sigma}^2} - \ln\frac{\sigma^2_{\text{realized}}}{\hat{\sigma}^2} - 1$ and MSE on strictly out-of-sample folds.

---

## 5. Historical Conditional Probability & MAE/MFE

Every historical setup evaluation at index $i$ uses ONLY bars $[0, i]$ to classify state:
- **Trend Regime:** `Bull` ($C_i > \text{EMA}_{50} > \text{EMA}_{200}$), `Recovery/Pullback` ($C_i > \text{EMA}_{200}$, $C_i \le \text{EMA}_{50}$), `Bear` ($C_i < \text{EMA}_{200}$).
- **Volatility Regime:** Low / Normal / Elevated terciles of trailing 21d Yang-Zhang vol vs trailing 252d rolling history.
- **Market Structure & Liquidity:** 55d breakout vs pullback vs range, RVOL ($\ge 1.2\times$, $< 1.2\times$), relative strength vs `NIFTY` ($21\text{d}$), 20d median rupee turnover liquidity floor.

**Adaptive Hierarchical Conditioning:** Rather than letting 6 simultaneous filters collapse to $n = 2$ (high variance / data mining), conditioning walks an explicit specificity ladder `(Exact Multi-Factor -> Trend x Vol -> Trend Only -> Unconditional)`, automatically choosing the finest stratum with $n \ge 30$ (or $15 \le n < 30$ flagged `SMALL_SAMPLE`), and explicitly marking `INSUFFICIENT_SAMPLE` when $n < 15$.

**Dependence & Overlapping Observation Correction:**
For overlapping $H$-session windows, effective sample size is estimated by autocorrelation adjustment:
$$N_{\text{eff}} = \max\!\left(1,\; \frac{N}{1 + 2\sum_{k=1}^{H-1} \left(1 - \frac{k}{H}\right)\hat{\rho}_k}\right)$$
and 95% confidence intervals combine:
- `Quant.wilson(k, N_non_overlap)` on greedily non-overlapping events, AND
- `Quant.blockCI(values)` non-circular moving-block bootstrap on full conditioned observations.

For each window $[i+1, i+H]$ following signal $i$:
- $\text{MFE}_i = \frac{\max_{1 \le k \le H} H_{i+k} - E_i}{E_i}$, $\quad \text{MAE}_i = \frac{\min_{1 \le k \le H} L_{i+k} - E_i}{E_i} \le 0$.

---

## 6. First-Passage Competing-Risk & Barrier Probabilities

For long-only trade entered at $E > 0$ with stop-loss $D < E$, profit target $U > E$, and finite horizon $H$ sessions, daily outcome space is strictly partitioned into mutually exclusive, collectively exhaustive competing risks:
$$\Omega = \{\tau_U < \tau_D \land \tau_U \le H\} \;\sqcup\; \{\tau_D < \tau_U \land \tau_D \le H\} \;\sqcup\; \{\min(\tau_U, \tau_D) > H\}, \qquad p_U + p_D + p_N = 1.$$

### 6.1 Continuous-Time Analytical Double-Barrier Benchmark (Eigenfunction Expansion)
Under log-price $X_t = \ln(S_t / E)$ with drift $\mu_X = \mu - \frac{1}{2}\sigma^2$, absorbing lower barrier $0$ (shifted by $a = \ln(D/E) < 0$), upper barrier $L = \ln(U/D) > 0$, starting at $x_0 = \ln(E/D) \in (0, L)$ and maturity $T = H$:
- Solving $\partial_t u = \frac{1}{2}\sigma^2 \partial_{xx} u + \mu_X \partial_x u$ by separation of variables ($k_n = n\pi / L$) yields survival density, closed-form hitting probabilities $p_U^{\text{cont}}, p_D^{\text{cont}}, p_N^{\text{cont}}$, and conditional expected stopping time $E[\min(\tau_U, \tau_D, H)]$.

### 6.2 Empirical Historical Gap- & Ambiguity-Aware Resolution
Across historical path windows $k = 1 \dots H$:
1. **Gap at Open:** Check $O_{i+k}$ BEFORE intraday $[L_{i+k}, H_{i+k}]$. If $O_{i+k} \le D$: stop triggers at $O_{i+k}$ (recording gap slippage!). Else if $O_{i+k} \ge U$: target triggers at $O_{i+k}$.
2. **Intraday Crossing Without Gap:**
   - Only $H_{i+k} \ge U$: target-first at $U$.
   - Only $L_{i+k} \le D$: stop-first at $D$.
   - **Both $H_{i+k} \ge U$ and $L_{i+k} \le D$ on same candle (daily ambiguity):** If verified higher-resolution intraday bars exist for date $i+k$, resolve exact chronological timestamp order. Otherwise NEVER guess `target-first`: report conservative bound $p_U^{\text{min}}$ (assuming stop-first on ambiguous bars), optimistic bound $p_U^{\text{max}}$ (assuming target-first), and exact ambiguity width $\Delta_{\text{amb}} = p_U^{\text{max}} - p_U^{\text{min}}$.
3. **Time Expiry:** If neither barrier triggers by bar $H$, exit at $C_{i+H}$ (adjusted for exit costs).

### 6.3 Discrete-Time Gap + Brownian Bridge Monte Carlo First-Passage
Daily path splits session $k$ into **Overnight Gap** $O_k = C_{k-1} \exp(g_k)$ and **Intraday Session** $C_k = O_k \exp(d_k)$, with empirical overnight/intraday variance share $\theta = \sigma^2_{\text{gap}} / \sigma^2_{\text{total}}$. Whenever neither open gap breaches a barrier and $C_k$ remains inside $(D, U)$, intraday excursion crossing probability via Brownian bridge between $\ln O_k$ and $\ln C_k$ with intraday variance $\sigma_{\text{intra}, k}^2$ is:
$$P(\sup_{s \in [0,1]} W(s) \ge u \mid W(0)=o, W(1)=c) = \exp\!\left(-\frac{2(u - o)(u - c)}{\sigma_{\text{intra}, k}^2}\right) \quad (o,c < u),$$
and symmetrically for lower barrier $d$. When BOTH bridge draws cross on the same simulated day, random sub-period/conservative tie-breaking bounds are preserved.

### 6.4 Limit-Entry Order Execution Conditioning
When user specifies a limit entry $E_{\text{lim}} < S_0$:
1. Estimate $p_{\text{fill}} = P(\inf_{1 \le k \le H_{\text{entry}}} L_k \le E_{\text{lim}})$.
2. Simulate/evaluate post-fill barrier outcomes ONLY over remaining horizon $[k_{\text{fill}}, H]$.
3. Report **Conditional EV (given fill)** AND **Unconditional EV** $= p_{\text{fill}} \cdot \mathbb{E}[\text{Net P\&L} \mid \text{filled}] + (1 - p_{\text{fill}})\cdot 0$, preventing illusory limit-price inflation.

---

## 7. Monte Carlo Engine & Uncertainty Separation

ORACLE evaluates 7 path DGPs side-by-side:
1. `gbm` (normal baseline)
2. `iid_bootstrap`
3. `block_bootstrap` (circular-free moving blocks)
4. `stationary_bootstrap` (Politis-Romano geometric block lengths)
5. `garch_t` / `gjr_t` (Student-t innovations + leverage volatility dynamics)
6. `jump_diffusion` (compound Poisson jumps calibrated to $|r_t - \bar{r}| > 3\hat{\sigma}$ empirical shocks)
7. `regime_conditioned` (2-state volatility/trend regime resampling)

**Two Orthogonal Error Bars:**
- **Monte Carlo Simulation Error:** $\text{SE}_{\text{MC}}(\hat{p}) = \sqrt{\hat{p}(1-\hat{p})/M}$ reduced via antithetic variates and verified across $M/4, M/2, M$. Increasing $M$ reduces $\text{SE}_{\text{MC}} \to 0$ **without reducing model/parameter risk**.
- **Parameter Estimation Uncertainty:** Outer bootstrap of historical parameter vector $\hat{\Theta}^{(b)}$ ($b = 1 \dots B$), yielding 95% parameter uncertainty band around $p_U$, $E[\text{Net P\&L}]$, $\text{VaR}_{95}$, and $\text{ES}_{95}$.

---

## 8. Indian Market (NSE Equity Delivery) Execution & Cost Model

Verified statutory schedule for long-only NSE Cash Market Delivery (2025/2026 tariffs):
- **Brokerage:** Configurable (default `₹0` delivery preset OR `0.03%` capped at `₹20/order` OR custom flat/bps).
- **STT (Securities Transaction Tax):** `0.10%` (`0.001`) on Buy turnover + `0.10%` (`0.001`) on Sell turnover.
- **NSE Exchange Transaction Charge:** `0.00297%` (`0.0000297`) on Buy + Sell turnover.
- **NSE IPFT (Investor Protection Fund Trust):** `0.0001%` (`₹10/crore`, Circular `NSE/FA/56129`) on Buy + Sell turnover.
- **SEBI Turnover Fee:** `0.0001%` (`₹10/crore`) on Buy + Sell turnover.
- **Stamp Duty:** `0.015%` (`0.00015`) on **Buy** turnover only (Indian Stamp Act, 1899).
- **GST:** `18%` on `(Brokerage + NSE Txn + IPFT + SEBI)`.
- **DP (CDSL/NSDL) Charge:** `₹13 + 18% GST = ₹15.34` on **Sell** side when shares are debited (configurable to custom tariff or `₹0`).
- **Tick Size Ladder (NSE Cash):** Price-banded (`< ₹250: 0.01`, `₹250–1,000: 0.05`, `> ₹1,000–5,000: 0.10`, `> ₹5,000–10,000: 0.50`, `> ₹10,000–20,000: 1.00`, `> ₹20,000: 5.00`).
- **Liquidity & Price Bands:** Integer share quantities $Q \in \mathbb{Z}_{\ge 0}$, capped by capital, risk budget (planned stop + round-trip costs + slippage), 20d ADV participation limit (default `<= 1%`–`5%` of median daily volume), and concentration limit; warns when stop/target violates active daily circuit band (`2%, 5%, 10%, 20%`).

---

## 9. Constrained Trade Optimization & `NO TRADE` Governance

Candidate `(E, D, U, Q, H)` tuples maximize risk-adjusted objectives under strict feasibility constraints (never maximizing win rate alone):
- Hard constraints: Capital $\ge E \cdot Q + \text{BuyCosts}$, $\text{PlannedLossAtStop} \le \text{MaxLoss}$, $\text{ExpectedNetReturn} \ge \text{MinReturn}$, $|\text{ES}_{95}| \le \text{MaxDrawdownBudget}$, liquidity feasible, sample size $n \ge 15$.
- **Robustness Penalty:** Subtract local sensitivity penalty across perturbed neighbors $(E \pm \delta, D \pm \delta, U \pm \delta)$ so brittle historical spikes lose to flat high-EV plateaus.
- **Mandatory `NO TRADE` Triggers:** Insufficient historical sample, poor walk-forward Brier/ECE calibration, negative expected net value after realistic Indian costs & gap slippage, model disagreement (`|p_hist - p_MC| > 0.15`), tail risk breach, or unviable limit-fill probability.
