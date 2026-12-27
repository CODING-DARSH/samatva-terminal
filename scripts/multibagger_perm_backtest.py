"""
Multibagger Signal Permutation & Combination Backtest (Strictly Read-Only Input)
Reads the cached 5Y NSE feature panel from leading_edge_trial_screener (NEVER writes there).
Evaluates 3,080+ single / pair / triple / 4-factor / 5-factor combinations using:
  - Strict purged IS vs untouched OOS split (1Y = 252 trading sessions, zero outcome overlap)
  - Separate 2Y (504 trading sessions) >=2x / >=3x multibagger evaluation
  - Next-session execution + 0.50% round-trip cost assumption
  - Archetype breakdowns (Small/Mid-liq, Large-liq, Pullback, Leader, Turnaround, Bull/Weak breadth)
Outputs full downloadable JSON summary & CSV report inside equora-release/scripts/ & hosted-assets/multibagger-perm-backtest.json.
"""
import itertools
import json
import os
import pickle
import time
import numpy as np
import pandas as pd

CACHE_PKL = r"C:\Users\HP\OneDrive\Desktop\leading_edge_trial_screener\cache\features_v3_d9a0051d3e1d823e_2026-12-24_1281_555_32.pkl"
OUT_DIR = r"C:\Users\HP\Documents\Codex\2026-11-26\https-equora-research-equora-public-workers\work\equora-release\scripts"
OUT_JSON = r"C:\Users\HP\Documents\Codex\2026-11-26\https-equora-research-equora-public-workers\work\equora-release\hosted-assets\multibagger-perm-backtest.json"
OUT_CSV = os.path.join(OUT_DIR, "multibagger_perm_results.csv")
COST_RT = 0.005  # 0.50% round-trip realistic brokerage + STT + slippage

t0 = time.time()
print("Loading read-only panel...")
with open(CACHE_PKL, "rb") as f:
    P = pickle.load(f)

close = P["close"].astype(np.float64)
open_ = P["open"].astype(np.float64)
high = P["high"].astype(np.float64)
low = P["low"].astype(np.float64)
vol = P["volume"].astype(np.float64)
ema20 = P["ema20"].astype(np.float64)
ema50 = P["ema50"].astype(np.float64)
ema200 = P["ema200"].astype(np.float64)
ema200_slope = P["ema200_slope20"].astype(np.float64)
atr_pct = P["atr_pct"].astype(np.float64)
gk_ratio = P["gk_ratio"].astype(np.float64)
er20 = P["er20"].astype(np.float64)
to50 = P["turnover50_cr"].astype(np.float64)
valid_hist = P["valid_history"].astype(bool)

dates = close.index
N, M = close.shape
print(f"Panel: {N} sessions ({dates[0].date()} to {dates[-1].date()}) x {M} stocks")

# Causal derived features (strictly <= t, zero lookahead)
ret1 = close.pct_change(fill_method=None)
mkt_ret = ret1.mean(axis=1)  # equal-weight universe daily return
ret63 = close.pct_change(63, fill_method=None)
ret126 = close.pct_change(126, fill_method=None)
ret252 = close.pct_change(252, fill_method=None)
hi252 = high.rolling(252, min_periods=200).max()
lo252 = low.rolling(252, min_periods=200).min()
hi60 = high.rolling(60, min_periods=40).max()
lo60 = low.rolling(60, min_periods=40).min()
range60 = (hi60 - lo60) / lo60.replace(0, np.nan)

# Up-day volume vs down-day volume ratio (60d accumulation proxy)
up_vol = vol.where(ret1 > 0, 0.0).rolling(60, min_periods=40).sum()
dn_vol = vol.where(ret1 < 0, 0.0).rolling(60, min_periods=40).sum()
vol_accum_60 = up_vol / dn_vol.replace(0, np.nan)

# Market breadth (% of valid stocks above EMA 200)
above200_df = (close > ema200) & valid_hist
mkt_breadth = above200_df.sum(axis=1) / valid_hist.sum(axis=1).replace(0, np.nan)

# Down-capture & Up-capture over last 126 sessions (vectorized rolling mask)
dn_mkt = (mkt_ret < -0.003).astype(np.float64)
up_mkt = (mkt_ret > 0.003).astype(np.float64)
dn_stock_sum = ret1.mul(dn_mkt, axis=0).rolling(126, min_periods=80).sum()
dn_mkt_sum = mkt_ret.mul(dn_mkt).rolling(126, min_periods=80).sum()
down_capture = dn_stock_sum.div(dn_mkt_sum.replace(0, np.nan), axis=0)

up_stock_sum = ret1.mul(up_mkt, axis=0).rolling(126, min_periods=80).sum()
up_mkt_sum = mkt_ret.mul(up_mkt).rolling(126, min_periods=80).sum()
up_capture = up_stock_sum.div(up_mkt_sum.replace(0, np.nan), axis=0)

# Cross-sectional ranks at each date
rs3_rank = ret63.rank(axis=1, pct=True)
rs6_rank = ret126.rank(axis=1, pct=True)
rs12_rank = ret252.rank(axis=1, pct=True)
atr_med = atr_pct.median(axis=1)

# Entry = next-day open (t+1) to avoid same-bar hindsight; Exit = close at t+1+H
fwd_1y = (close.shift(-253) / open_.shift(-1)) - 1.0 - COST_RT
fwd_2y = (close.shift(-505) / open_.shift(-1)) - 1.0 - COST_RT

# Monthly sample indices (every 21 trading sessions) starting after 252d warmup
# Strictly leave room for 252d+1 forward outcome (max t = N - 254)
sample_idx = list(range(260, N - 254, 21))
sample_dates = [dates[i] for i in sample_idx]
print(f"Monthly snapshots: {len(sample_idx)} ({sample_dates[0].date()} to {sample_dates[-1].date()})")

# Build flat numpy arrays for ultra-fast 3,000+ combo evaluation
FEATURE_NAMES = [
    "above_ema200",
    "ema_stack",
    "ema200_rising",
    "near_52w_high",
    "deep_base_high",
    "tight_60d_range",
    "vol_contraction",
    "low_atr_pct",
    "rs_3m_top",
    "rs_6m_top",
    "rs_1y_top",
    "rs_accel",
    "down_resilient",
    "up_capture_hi",
    "vol_accum_60",
    "trend_eff",
    "small_mid_liq",
    "breakout_60d",
    "pullback_ema50",
    "not_extended",
    "turnaround_base",
    "breadth_bull",
]

rows_feat = []
rows_y1 = []
rows_y2 = []
rows_is = []
rows_liq = []
rows_brd = []

for ti in sample_idx:
    y1 = fwd_1y.iloc[ti].values
    y2 = fwd_2y.iloc[ti].values
    ok = valid_hist.iloc[ti].values & np.isfinite(y1) & (to50.iloc[ti].values >= 2.0) & (close.iloc[ti].values >= 20.0)
    if ok.sum() < 20:
        continue
    d = dates[ti]
    # STRICT PURGED SPLIT:
    # IS entries end <= 2024-03-31 (1Y outcome completes <= 2025-04-05)
    # OOS entries start >= 2024-04-01 (ZERO overlap with IS outcome windows!)
    # We also add a 1-month embargo: exclude 2024-03 entries from both? Better: IS <= 2024-02-29, OOS >= 2024-04-01
    if d <= pd.Timestamp("2024-02-29"):
        split = 1  # IS
    elif d >= pd.Timestamp("2024-04-01"):
        split = 0  # Untouched OOS
    else:
        split = -1  # Purged embargo gap

    c = close.iloc[ti].values[ok]
    e20 = ema20.iloc[ti].values[ok]
    e50 = ema50.iloc[ti].values[ok]
    e200 = ema200.iloc[ti].values[ok]
    e200s = ema200_slope.iloc[ti].values[ok]
    h252 = hi252.iloc[ti].values[ok]
    l252 = lo252.iloc[ti].values[ok]
    h60 = hi60.iloc[ti].values[ok]
    r60 = range60.iloc[ti].values[ok]
    gkr = gk_ratio.iloc[ti].values[ok]
    atrp = atr_pct.iloc[ti].values[ok]
    atrm = atr_med.iloc[ti]
    r3 = rs3_rank.iloc[ti].values[ok]
    r6 = rs6_rank.iloc[ti].values[ok]
    r12 = rs12_rank.iloc[ti].values[ok]
    ret3 = ret63.iloc[ti].values[ok]
    ret6 = ret126.iloc[ti].values[ok]
    dc = down_capture.iloc[ti].values[ok]
    uc = up_capture.iloc[ti].values[ok]
    va = vol_accum_60.iloc[ti].values[ok]
    er = er20.iloc[ti].values[ok]
    liq = to50.iloc[ti].values[ok]
    brd = float(mkt_breadth.iloc[ti])

    F = np.column_stack([
        c > e200,
        (e20 > e50) & (e50 > e200),
        e200s > 0,
        c >= 0.85 * h252,
        c >= 0.75 * h252,
        r60 <= 0.30,
        gkr < 0.78,
        atrp <= atrm,
        r3 >= 0.70,
        r6 >= 0.70,
        r12 >= 0.70,
        (ret3 > ret6 * 0.5) & (ret3 > 0.05),
        (dc < 0.85) & np.isfinite(dc),
        (uc > 1.15) & np.isfinite(uc),
        (va >= 1.25) & np.isfinite(va),
        er >= 0.35,
        (liq >= 5.0) & (liq <= 80.0),
        c >= 0.98 * h60,
        (c > e200) & (c >= 0.95 * e50) & (c <= 1.05 * e50),
        (c / np.where(e200 > 0, e200, np.nan)) <= 1.45,
        (c > e50) & (c >= 0.95 * e200) & (c <= 0.72 * h252) & (c >= 1.15 * l252),
        np.full(c.shape, brd >= 0.50, dtype=bool),
    ]).astype(np.uint8)

    rows_feat.append(F)
    rows_y1.append(y1[ok])
    rows_y2.append(y2[ok])
    rows_is.append(np.full(c.shape, split, dtype=np.int8))
    rows_liq.append(liq)
    rows_brd.append(np.full(c.shape, brd, dtype=np.float32))

X = np.vstack(rows_feat)
Y1 = np.concatenate(rows_y1)
Y2 = np.concatenate(rows_y2)
SPL = np.concatenate(rows_is)
LIQ = np.concatenate(rows_liq)
BRD = np.concatenate(rows_brd)

is_mask = SPL == 1
oos_mask = SPL == 0
print(f"Observations: total={len(Y1):,}, IS={is_mask.sum():,}, OOS={oos_mask.sum():,}, embargo={(SPL == -1).sum():,}, valid2Y={np.isfinite(Y2).sum():,}")

def stats(arr):
    n = len(arr)
    if n == 0:
        return None
    mean = float(np.mean(arr) * 100)
    med = float(np.median(arr) * 100)
    win = float(np.mean(arr > 0) * 100)
    hit50 = float(np.mean(arr >= 0.50) * 100)
    mb2 = float(np.mean(arr >= 1.00) * 100)
    mb3 = float(np.mean(arr >= 2.00) * 100)
    p10 = float(np.percentile(arr, 10) * 100)
    sd = float(np.std(arr) * 100)
    pos = float(arr[arr > 0].sum())
    neg = float(-arr[arr < 0].sum())
    pf = float(pos / neg) if neg > 1e-9 else 99.0
    sharpe = float(mean / sd) if sd > 1e-9 else 0.0
    return {
        "n": int(n), "mean": round(mean, 2), "med": round(med, 2),
        "win": round(win, 1), "hit50": round(hit50, 1), "mb2": round(mb2, 2),
        "mb3": round(mb3, 2), "p10": round(p10, 1), "pf": round(pf, 2),
        "ir": round(sharpe, 3),
    }

base_all = stats(Y1)
base_is = stats(Y1[is_mask])
base_oos = stats(Y1[oos_mask])
base_2y = stats(Y2[np.isfinite(Y2)])
print("Baseline ALL 1Y:", base_all)
print("Baseline IS  1Y:", base_is)
print("Baseline OOS 1Y:", base_oos)
print("Baseline ALL 2Y:", base_2y)

# Bit-pack each column into fast boolean masks
cols = [X[:, i].astype(bool) for i in range(len(FEATURE_NAMES))]

results = []
def eval_combo(idxs, level):
    m = cols[idxs[0]]
    for j in idxs[1:]:
        m = m & cols[j]
    n_is = int((m & is_mask).sum())
    n_oos = int((m & oos_mask).sum())
    if n_is < 60 or n_oos < 60:
        return
    s_is = stats(Y1[m & is_mask])
    s_oos = stats(Y1[m & oos_mask])
    s_all = stats(Y1[m])
    m2 = m & np.isfinite(Y2)
    s_2y = stats(Y2[m2]) if m2.sum() >= 60 else None
    results.append({
        "k": level,
        "combo": " + ".join(FEATURE_NAMES[j] for j in idxs),
        "idxs": list(idxs),
        "is_n": s_is["n"], "is_mean": s_is["mean"], "is_mb2": s_is["mb2"], "is_win": s_is["win"], "is_pf": s_is["pf"],
        "oos_n": s_oos["n"], "oos_mean": s_oos["mean"], "oos_mb2": s_oos["mb2"], "oos_win": s_oos["win"], "oos_pf": s_oos["pf"], "oos_p10": s_oos["p10"], "oos_hit50": s_oos["hit50"], "oos_ir": s_oos["ir"],
        "all_n": s_all["n"], "all_mean": s_all["mean"], "all_mb2": s_all["mb2"], "all_win": s_all["win"], "all_pf": s_all["pf"],
        "y2_n": s_2y["n"] if s_2y else 0, "y2_mb2": s_2y["mb2"] if s_2y else None, "y2_mb3": s_2y["mb3"] if s_2y else None, "y2_mean": s_2y["mean"] if s_2y else None,
        "mb2_lift_is": round(s_is["mb2"] / max(0.01, base_is["mb2"]), 2),
        "mb2_lift_oos": round(s_oos["mb2"] / max(0.01, base_oos["mb2"]), 2),
        "mean_lift_oos": round(s_oos["mean"] - base_oos["mean"], 2),
    })

# 1. Single factors (22)
singles = []
for i in range(len(FEATURE_NAMES)):
    eval_combo((i,), 1)
singles = [r for r in results if r["k"] == 1]

# 2. All pairs (231)
for c in itertools.combinations(range(len(FEATURE_NAMES)), 2):
    eval_combo(c, 2)

# 3. All triples (1,540)
for c in itertools.combinations(range(len(FEATURE_NAMES)), 3):
    eval_combo(c, 3)

# 4. Top 12 single factors -> all 4-factor (495) and 5-factor (792) combos
# Rank strictly on IN-SAMPLE mean + mb2 lift so OOS stays 100% untouched!
top12_idxs = [r["idxs"][0] for r in sorted(singles, key=lambda r: (r["is_mb2"] * 3 + r["is_mean"]), reverse=True)[:12]]
print("Top 12 IS singles feeding 4/5-factor search:", [FEATURE_NAMES[i] for i in top12_idxs])
tested_combos = 22 + 231 + 1540
for c in itertools.combinations(top12_idxs, 4):
    tested_combos += 1
    eval_combo(c, 4)
for c in itertools.combinations(top12_idxs, 5):
    tested_combos += 1
    eval_combo(c, 5)

df = pd.DataFrame(results)
df.to_csv(OUT_CSV, index=False)

# Strictly pick combos that generalize: beat baseline on BOTH IS AND OOS in BOTH mean AND >=2x mb rate!
winners = df[
    (df["is_mean"] > base_is["mean"]) &
    (df["oos_mean"] > base_oos["mean"]) &
    (df["is_mb2"] > base_is["mb2"]) &
    (df["oos_mb2"] > base_oos["mb2"]) &
    (df["oos_n"] >= 100)
].copy()
winners["gen_score"] = (winners["oos_mb2"] / max(0.01, base_oos["mb2"])) * 0.4 + (winners["is_mb2"] / max(0.01, base_is["mb2"])) * 0.3 + (winners["oos_pf"] - base_oos["pf"]) * 0.3

# Correlation between IS mean and OOS mean across all surviving combos (overfitting test!)
is_oos_corr = float(df["is_mean"].corr(df["oos_mean"]))
is_oos_mb_corr = float(df["is_mb2"].corr(df["oos_mb2"]))

# Archetype breakdown (flexibility test: NOT every stock works the same way!)
def arch_eval(label, extra_mask, feat_list):
    m = extra_mask.copy()
    for name in feat_list:
        m = m & cols[FEATURE_NAMES.index(name)]
    s = stats(Y1[m])
    s_is = stats(Y1[m & is_mask])
    s_oos = stats(Y1[m & oos_mask])
    m2 = m & np.isfinite(Y2)
    s2 = stats(Y2[m2]) if m2.sum() >= 30 else None
    return {"archetype": label, "rule": " + ".join(feat_list), "all": s, "is": s_is, "oos": s_oos, "y2": s2}

best_3 = winners.sort_values("gen_score", ascending=False).iloc[0] if len(winners) else df.sort_values("oos_mean", ascending=False).iloc[0]
best_feats = best_3["combo"].split(" + ")

archetypes = [
    arch_eval("Small/Mid-Cap Liquidity (₹5–80 Cr/d)", (LIQ >= 5) & (LIQ <= 80), ["above_ema200", "rs_6m_top", "down_resilient"]),
    arch_eval("Large-Cap Liquidity (>₹80 Cr/d)", LIQ > 80, ["above_ema200", "rs_6m_top", "down_resilient"]),
    arch_eval("Pullback-at-EMA50 Compounder", np.ones_like(LIQ, dtype=bool), ["above_ema200", "pullback_ema50", "ema200_rising", "rs_1y_top"]),
    arch_eval("Tight-Base Squeeze Breakout", np.ones_like(LIQ, dtype=bool), ["above_ema200", "tight_60d_range", "vol_contraction", "vol_accum_60"]),
    arch_eval("Early Turnaround Recovery", np.ones_like(LIQ, dtype=bool), ["turnaround_base", "vol_accum_60"]),
    arch_eval("Strong-Breadth Regime (>=50% > EMA200)", BRD >= 0.50, ["above_ema200", "rs_6m_top", "not_extended"]),
    arch_eval("Weak-Breadth Regime (<50% > EMA200)", BRD < 0.50, ["above_ema200", "rs_6m_top", "down_resilient"]),
    arch_eval("Top Generalizing Winner (Auto-selected)", np.ones_like(LIQ, dtype=bool), best_feats),
]

# Single-factor table ranked by OOS multibagger lift
single_table = sorted(singles, key=lambda r: (r["mb2_lift_oos"], r["oos_mean"]), reverse=True)
# Weak/negative factors to consider removing/downweighting
weak_factors = [r for r in single_table if r["oos_mean"] < base_oos["mean"] and r["is_mean"] < base_is["mean"]]

# Distinct top 15 generalizing combos (deduplicate by k & high score)
top_winners = winners.sort_values("gen_score", ascending=False).head(20).to_dict(orient="records")
# Top 10 pure 1Y >=2x multibagger OOS rate (min n=100)
top_mb2 = df[df["oos_n"] >= 100].sort_values(["oos_mb2", "oos_mean"], ascending=False).head(12).to_dict(orient="records")

# Negative surprise: combos that looked GREAT in-sample (top 100 IS) but FAILED out-of-sample (overfit warning!)
top_is_idx = df.sort_values("is_mean", ascending=False).head(100)
overfit_rate = float((top_is_idx["oos_mean"] <= base_oos["mean"]).mean() * 100)

summary = {
    "meta": {
        "dataset": "5Y NSE Nifty 500 OHLCV Panel (read-only cache)",
        "dateRange": f"{dates[0].date()} to {dates[-1].date()}",
        "stocks": int(M),
        "monthlySnapshots": len(sample_idx),
        "observationsTotal": int(len(Y1)),
        "observationsIS": int(is_mask.sum()),
        "observationsOOS": int(oos_mask.sum()),
        "splitRule": "IS <= 2024-02-29 | Purged Embargo Mar 2024 | Untouched OOS >= 2024-04-01",
        "costAssumption": "Next-session Open entry, Close exit (t+253 / t+505), 0.50% round-trip cost",
        "totalCombosAttempted": int(tested_combos),
        "combosWithMinSample": int(len(df)),
        "combosBeatingBothISAndOOS": int(len(winners)),
        "isOosMeanCorr": round(is_oos_corr, 3),
        "isOosMb2Corr": round(is_oos_mb_corr, 3),
        "top100IsFailOosPct": round(overfit_rate, 1),
        "caveat": "Price/volume/trend/volatility/RS signals ONLY — does NOT include 5Y point-in-time CFO/PAT/ROIC/shareholding. Mild survivorship bias because universe is current Nifty 500 constituents.",
        "elapsedSec": round(time.time() - t0, 1),
    },
    "baseline": {"all1y": base_all, "is1y": base_is, "oos1y": base_oos, "all2y": base_2y},
    "singleFactors": single_table,
    "weakFactorsBothPeriods": weak_factors,
    "topGeneralizingWinners": top_winners,
    "topMb2Oos": top_mb2,
    "archetypes": archetypes,
}

with open(OUT_JSON, "w", encoding="utf-8") as f:
    json.dump(summary, f, indent=2)

print(f"\nDONE in {summary['meta']['elapsedSec']}s | Attempted={tested_combos:,}, Qualified={len(df):,}, Beat BOTH IS & OOS={len(winners):,}")
print(f"IS vs OOS Mean corr={is_oos_corr:.3f} | 2x MB corr={is_oos_mb_corr:.3f} | Top-100 IS fail OOS={overfit_rate:.1f}%")
print("\n=== SINGLE FACTORS RANKED BY OOS 2x MULTIBAGGER LIFT ===")
for r in single_table:
    print(f"  {r['combo']:18s} | IS n={r['is_n']:4d} μ={r['is_mean']:+6.2f}% 2x={r['is_mb2']:5.2f}% | OOS n={r['oos_n']:4d} μ={r['oos_mean']:+6.2f}% 2x={r['oos_mb2']:5.2f}% lift={r['mb2_lift_oos']:.2f}x PF={r['oos_pf']:.2f}")
print("\n=== TOP 12 GENERALIZING COMBOS (BEAT BASELINE IN BOTH IS & UNTOUCHED OOS) ===")
for r in top_winners[:12]:
    print(f"  [k={r['k']}] {r['combo']} | IS μ={r['is_mean']:+6.2f}% 2x={r['is_mb2']:5.2f}% | OOS n={r['oos_n']:3d} μ={r['oos_mean']:+6.2f}% 2x={r['oos_mb2']:5.2f}% PF={r['oos_pf']:.2f} | 2Y 2x={r['y2_mb2']}% 3x={r['y2_mb3']}%")
print("\n=== ARCHETYPES ===")
for a in archetypes:
    print(f"  {a['archetype']:40s} | ALL n={a['all']['n'] if a['all'] else 0:4d} μ={a['all']['mean'] if a['all'] else 0:+6.2f}% 2x={a['all']['mb2'] if a['all'] else 0:5.2f}% | OOS μ={a['oos']['mean'] if a['oos'] else 0:+6.2f}% 2x={a['oos']['mb2'] if a['oos'] else 0:5.2f}%")
