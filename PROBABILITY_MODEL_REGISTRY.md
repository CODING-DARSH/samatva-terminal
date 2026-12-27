# PROJECT ORACLE — Probability Model Registry (`PROBABILITY_MODEL_REGISTRY.md`)

> [!NOTE]
> Every analytical component in PROJECT ORACLE is registered below with its mathematical family, existing EQUORA integration point, data requirements, computational cost, validation metric, and Phase 1 gate status (`CANDIDATE` prior to Phase 2–8 implementation & out-of-sample testing; `APPROVED` / `REJECTED` updated strictly from Phase 8 validation results).

---

## 1. Return Distribution & Tail Models

| Model ID | Model Name | Parameters | Data Requirement | Integrates With | Primary Validation Metric | Phase 1 Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `DIST_NORMAL` | Normal (Gaussian) | $\mu, \sigma$ (2) | $\ge 60$ daily adjusted returns | `quant.cjs` (`risk`) | KS, Jarque-Bera, Tail Coverage | Baseline only (rejected empirically by JB $p < 10^{-10}$) |
| `DIST_LOGNORMAL` | Lognormal Price Horizon | $\mu_{\ln}, \sigma_{\ln}$ (2) | $\ge 60$ daily bars | `analytics.cjs` (`returns`) | Horizon Quantile Coverage | Baseline only (thin left tail) |
| `DIST_STUDENT_T` | Symmetric Student-t MLE | $\mu, s, \nu$ (3) | $\ge 120$ daily returns | `oracle-distributions.cjs` | KS, Log-likelihood, VaR/ES Coverage | `CANDIDATE` |
| `DIST_SKEW_T` | Hansen Skewed Student-t | $\mu, s, \nu, \lambda$ (4) | $\ge 200$ daily returns | `oracle-distributions.cjs` | Log-likelihood, Tail Quantile Coverage | `CANDIDATE` |
| `DIST_EMPIRICAL_HD` | Empirical + Harrell-Davis Quantiles | Nonparametric | $\ge 60$ observations | `quant.cjs` (`quantile`) | Out-of-sample Quantile Pinball Loss | `CANDIDATE` |
| `DIST_KDE` | Gaussian Kernel Density | Bandwidth $h$ (1) | $\ge 100$ observations | `oracle-distributions.cjs` | Integrated Log-score | `CANDIDATE` |
| `DIST_MIXTURE_2` | 2-Regime Gaussian Mixture (EM) | $\pi, \mu_1, \sigma_1, \mu_2, \sigma_2$ (5) | $\ge 250$ observations | `oracle-distributions.cjs` | BIC, Tail Coverage | `CANDIDATE` |
| `DIST_EVT_GPD` | POT Generalized Pareto (Left Tail) | $u, \xi, \beta$ (3) | $\ge 250$ observations ($N_u \ge 20$) | `oracle-distributions.cjs` | Exceedance Frequency, ES Backtest | `CANDIDATE` |

---

## 2. Volatility Forecasting Models

| Model ID | Estimator / Forecaster | Inputs Used | Integrates With | Walk-Forward Criterion | Phase 1 Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `VOL_CC` | Rolling Close-to-Close ($20\text{d}, 63\text{d}$) | Close (adjusted) | `analytics.cjs` | QLIKE & MSE vs forward range RV | Benchmark baseline |
| `VOL_RV_INTRA` | Intraday Sum of Squared Returns | Verified 5m/15m bars | `hosted-upstox.mjs` / `intraday.cjs` | Exact proxy when intraday present; `UNAVAILABLE` on daily-only | Conditional on feed |
| `VOL_EWMA` | RiskMetrics ($\lambda=0.94$) & Tuned EWMA | Daily returns | `oracle-volatility.cjs` | Walk-forward QLIKE ($h=5..25$) | `CANDIDATE` |
| `VOL_GARCH11` | Causal MLE GARCH(1,1) | Daily returns ($\ge 250$) | `oracle-volatility.cjs` | Walk-forward QLIKE & MZ-$R^2$ | `CANDIDATE` |
| `VOL_GJR11` | Asymmetric GJR-GARCH(1,1) | Daily returns ($\ge 250$) | `oracle-volatility.cjs` | Walk-forward QLIKE & Downside Tail | `CANDIDATE` |
| `VOL_EGARCH11` | Nelson EGARCH(1,1) | Daily returns ($\ge 250$) | `oracle-volatility.cjs` | Walk-forward QLIKE | `CANDIDATE` |
| `VOL_PARKINSON` | Parkinson High-Low Range | $H, L$ | `oracle-volatility.cjs` | QLIKE (understates overnight gaps) | `CANDIDATE` |
| `VOL_GK` | Garman-Klass OHLC | $O, H, L, C$ | `oracle-volatility.cjs` | QLIKE (assumes zero drift/no jump) | `CANDIDATE` |
| `VOL_RS` | Rogers-Satchell OHLC | $O, H, L, C$ | `oracle-volatility.cjs` | QLIKE (drift-independent) | `CANDIDATE` |
| `VOL_YZ` | Yang-Zhang Drift + Jump OHLC | $O, H, L, C$ ($\ge 21$) | `oracle-volatility.cjs` | QLIKE + Gap-variance accuracy | `CANDIDATE` |

---

## 3. Historical Conditional & First-Passage Probability Engines

| Model ID | Description | Ambiguity & Gap Handling | Validation Focus | Phase 1 Status |
| :--- | :--- | :--- | :--- | :--- |
| `HIST_COND_MAEMFE` | Point-in-time hierarchical regime conditioning on Trend $\times$ Vol $\times$ Structure $\times$ RS $\times$ RVOL | Effective sample size $N_{\text{eff}}$ + non-circular `blockCI` + `wilson` CI; blocks `< 15` | Sample adequacy, OOS conditional calibration | `CANDIDATE` |
| `FPT_ANALYTICAL_CONT` | Continuous-time double-barrier drift-diffusion eigenseries ($p_U, p_D, p_N, E[\tau]$) | Overstates continuous hitting vs discrete gaps (documented limitation) | Comparison baseline vs empirical/MC | Benchmark only |
| `FPT_EMPIRICAL_PATH` | Historical path simulator with Open-gap priority & intraday resolution/bounds | Explicit `[pMin, pMax]` ambiguity interval if same-bar $H \ge U \land L \le D$; `stop-first` conservative floor | Brier, Log Loss, ECE on OOS trades | `CANDIDATE` |
| `FPT_MC_GAP_BRIDGE` | Daily Open-gap + Intraday return + Brownian-bridge barrier crossing | Gap fills at simulated $O_t$; conservative & optimistic same-day ties separated | Purged WF Brier, Log Loss, ECE | `CANDIDATE` |

---

## 4. Monte Carlo Path DGP Models

| Model ID | Path DGP Specification | Parameter Uncertainty Method | Seed Reproducibility | Phase 1 Status |
| :--- | :--- | :--- | :--- | :--- |
| `MC_GBM` | Constant $\mu, \sigma$ Gaussian increments | Normal CI on $\hat{\mu}, \hat{\sigma}$ | Deterministic Xorshift32 / SplitMix | Baseline only |
| `MC_IID_BOOT` | Resampled empirical `(gap, intraday)` pairs | Moving-block bootstrap of input series | Deterministic seeded | `CANDIDATE` |
| `MC_BLOCK_BOOT` | Circular-free Moving-Block Bootstrap | Block length sensitivity + bootstrap | Deterministic seeded (`quant.cjs` parity) | `CANDIDATE` |
| `MC_STATIONARY_BOOT` | Politis-Romano geometric block bootstrap | Random block length preservation | Deterministic seeded | `CANDIDATE` |
| `MC_GJR_STUDENT_T` | GJR-GARCH(1,1) vol + Skewed/Student-t innovations | Outer bootstrap of $(\omega,\alpha,\beta,\gamma,\nu)$ | Antithetic + seeded | `CANDIDATE` |
| `MC_JUMP_DIFF` | Diffusion + Compound Poisson empirical jumps | Bootstrap jump intensity $\hat{\lambda}_J$ & jump mean/sd | Deterministic seeded | `CANDIDATE` |
| `MC_REGIME_SWITCH` | 2-State volatility/trend Markov resampling | Transition matrix Dirichlet perturbation | Deterministic seeded | `CANDIDATE` |

---

## 5. Sizing & Optimization Frameworks

| Model ID | Method | Role | Hard Guardrails | Phase 1 Status |
| :--- | :--- | :--- | :--- | :--- |
| `SIZE_RISK_BUDGET` | Deterministic integer share sizing with NSE statutory + slippage costs | Primary production sizer | `shares * entry + buyCosts <= capital`; `lossAtStop + rtCosts <= maxLoss` | `CANDIDATE` |
| `SIZE_VOL_TARGET` | Target annualized portfolio risk contribution ($w = \sigma_{\text{target}} / \hat{\sigma}_t$) | Optional sizing cap / diagnostic | Never overrides monetary max-loss or capital caps | `CANDIDATE` |
| `SIZE_FRAC_KELLY` | Quarter/Half Kelly capped expectation fraction ($0.25 f^*$ or $0.50 f^*$) | Optional research benchmark only | **Full Kelly prohibited as automatic default** | `CANDIDATE` |
| `OPT_ROBUST_GRID` | Constrained candidate surface evaluation + neighborhood stability penalty | Primary trade optimizer (`optimization` mode) | Never maximizes win% alone; requires positive net EV & calibration gate | `CANDIDATE` |
