# TRADE_OPTIMIZATION_SPEC — EQUORA PROJECT ORACLE

## 1. Decision Problem Formulation

Given NSE equity $S$, causal information set $\mathcal{F}_t$, user capital $C > 0$, hard loss constraints $(L_{\max}, r_{\max})$, holding horizon $H \in \{5, 10, 15, 20, 25\} \cup [1, 120]$, and verified NSE statutory fee schedule $\kappa(\cdot)$, find an admissible trade vector:

$$\theta = (E, D, U, Q) \in \mathcal{A}$$

where:
- $E$ is the NSE-tick-snapped entry price (either reference close or limit/zone fill target within fill window $W$),
- $D \in (0, E)$ is the NSE-tick-snapped hard stop-loss (`floor` snapped),
- $U > E$ is the NSE-tick-snapped target (`ceil` snapped),
- $Q \in \mathbb{Z}_{\ge 0}$ is the exact integer share count.

## 2. Hard Admissibility Constraints ($\mathcal{A}$)

Every candidate $(E, D, U, Q)$ evaluated in `oracle-optimizer.cjs` (`sizeLongPosition` via `oracle-cost.cjs`) satisfies:

1. **Capital Outlay Cap:**
   $$Q \cdot E_{\text{eff}} + \text{Cost}_{\text{buy}}(Q \cdot E_{\text{eff}}) \le C$$
2. **Hard Monetary & Percentage Risk Cap (including buy + sell statutory charges, slippage, & DP debit):**
   $$L_{\text{budget}} = \min\left(L_{\max},\ C \cdot \frac{r_{\max}}{100},\ C\right)$$
   $$Q \cdot (E_{\text{eff}} - D_{\text{eff}}) + \text{Cost}_{\text{buy}}(Q E_{\text{eff}}) + \text{Cost}_{\text{sell}}(Q D_{\text{eff}}) \le L_{\text{budget}}$$
3. **Liquidity & Concentration Caps:**
   $$Q \le \lfloor \text{ADV}_{20} \cdot f_{\text{ADV}} \rfloor, \qquad \text{Exposure}_{\text{existing}} + Q E \le (C + \text{Exposure}_{\text{existing}}) \cdot f_{\text{conc}}$$
4. **Overnight Gap Stress Accounting:** Every candidate records realized loss under $-2\%, -5\%, -10\%, -20\%$ discrete open gaps below $D$.

## 3. Statistically Derived Candidate Grid (No Arbitrary Ratio Rules)

Instead of hardcoding textbook `1:2` / `1:3` targets or percentage guesses:
- **Entry Anchors:** Reference close $C_t$ plus limit pullback $C_t(1 - 0.65 \cdot \text{ATR}\%_t)$ (or user `[min, max]` entry range). Limit entries explicitly evaluate $P(\text{Fill})$ within the fill window and optimize **unconditional expected return** $P(\text{Fill}) \cdot \mathbb{E}[\text{Net Return} \mid \text{Fill}]$.
- **Stop Anchors:** Derived from causal historical **Winning-Trade MAE Quantiles** ($P_{75}, P_{90}$ of adverse excursion among historical winners), ATR daily-noise floor ($1.25\times, 2.0\times \text{ATR}$), and Yang-Zhang / GJR horizon volatility ($0.7\sigma\sqrt{H}, 0.9\sigma\sqrt{H}, 1.25\sigma\sqrt{H}, 1.5\sigma\sqrt{H}$).
- **Target Anchors:** Derived from conditional **MFE Quantiles** ($P_{50}, P_{75}$ scaled across achievable capture fractions) and horizon diffusion scale ($0.75\sigma\sqrt{H}$ to $1.9\sigma\sqrt{H}$).

## 4. Multi-Objective Scoring, Stability Regularization & Strategy Profiles

Candidates are screened via conservative gap-aware first-passage evaluation (`evaluateHistoricalFirstPassage`), checked for local parameter stability across $\pm 0.6\%$ stop and $\pm 1.0\%$ target perturbations (`measureLocalStability`), and filtered for **Pareto non-dominance** over $(\mathbb{E}[\text{Net Return}],\ p_{\text{targetFirst}},\ -\text{GapTailRisk}_{5\%})$.

Six normalized objective profiles are exposed:

| Profile Key | Objective Intent | Weights `(EV, -TailRisk, ProbHit, Stability)` |
|---|---|---|
| `conservative` | High hit probability & shallow drawdown | `(0.25, 0.35, 0.25, 0.15)` |
| `balanced` | Institutional risk-adjusted trade balance | `(0.35, 0.25, 0.20, 0.20)` |
| `aggressive` | Asymmetric payoff maximization | `(0.55, 0.15, 0.10, 0.20)` |
| `min_tail_risk` | Left-tail / gap-risk minimization | `(0.15, 0.55, 0.15, 0.15)` |
| `max_ev` | Maximum net expected return per fill | `(0.70, 0.10, 0.10, 0.10)` |
| `robust` | Maximum neighborhood plateau stability | `(0.25, 0.20, 0.15, 0.40)` |

The balanced finalist undergoes full **GJR-GARCH(1,1) + Student-$t$ Monte Carlo verification** with outer parameter-uncertainty bootstrap and competing-model comparison against Stationary Bootstrap & GBM benchmark.

## 5. Non-Negotiable `NO TRADE` Governance Gates

`evaluateNoTradeGates` refuses approval (`action: 'NO_TRADE'`) whenever any blocker fires:
1. `ZERO_POSITION_SIZE`: Budget or fixed fees admit zero NSE shares.
2. `INSUFFICIENT_SAMPLE`: Conditional non-overlapping setups $< 8$ or total setups $< 15$.
3. `NEGATIVE_EXPECTED_VALUE`: Historical conservative net expectancy $\le 0$, or blended EV below user `minExpectedReturnPct`.
4. `EXCESSIVE_OHLC_AMBIGUITY`: Same-candle stop+target dual hits $\ge 20\%$ of paths.
5. `SEVERE_MODEL_DISAGREEMENT`: Empirical vs GJR-$t$ MC `pTargetFirst` diverges by $> 22\text{ pp}$.
6. `DRAWDOWN_TAIL_BREACH`: Simulated trade net $\text{ES}_{95}$ exceeds user `maxAcceptableDrawdownPct`.
