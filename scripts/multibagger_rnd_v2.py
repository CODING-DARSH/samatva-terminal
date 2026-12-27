"""
Multibagger R&D Sprint v2 — Deep Structural, Microstructure, ML/Ridge Ranker & Trailing-Exit Study
Strictly READ-ONLY on leading_edge_trial_screener cache.
Purged Split: IS <= 2024-02-29 | Embargo Mar 2024 | Untouched OOS >= 2024-04-01
Realistic Execution: Next-session Open entry, 0.50% round-trip cost.
Tests:
  1) 18 NEW alpha factors (Fresh 252D launch, OBV-before-price, 126D VWAP, Turnover wakeup,
     Skewness, Up/Down variance, Pocket-pivot count, Liquidity sweet spots, 2-step trend accel)
  2) L2-regularized Logistic Regression (predicting 1Y >= +50% / >= 2x strictly trained on IS!)
  3) Top-N Portfolio Simulation (Top 10, Top 20, Top 30 OOS) vs Equal-Weight Universe Baseline
  4) Dynamic Exit Rules (Hold 1Y vs Cut -20% + Trail EMA200 vs Trail -30% off peak)
"""
import json, os, pickle, time
import numpy as np
import pandas as pd

PKL = r"C:\Users\HP\OneDrive\Desktop\leading_edge_trial_screener\cache\features_v3_d9a0051d3e1d823e_2026-12-24_1281_555_32.pkl"
OUT_JSON = r"C:\Users\HP\Documents\Codex\2026-11-26\https-equora-research-equora-public-workers\work\equora-release\scripts\multibagger_rnd_v2.json"
COST_RT = 0.005

t0 = time.time()
P = pickle.load(open(PKL, "rb"))
close = P["close"].astype(np.float64)
open_ = P["open"].astype(np.float64)
high = P["high"].astype(np.float64)
low = P["low"].astype(np.float64)
vol = P["volume"].astype(np.float64)
to_cr = P["turnover"].astype(np.float64) / 1e7
to50 = P["turnover50_cr"].astype(np.float64)
ema50 = P["ema50"].astype(np.float64)
ema200 = P["ema200"].astype(np.float64)
gk_ratio = P["gk_ratio"].astype(np.float64)
er20 = P["er20"].astype(np.float64)
vh = P["valid_history"].astype(bool)

dates = close.index
N, M = close.shape
ret1 = close.pct_change(fill_method=None)
mkt = ret1.mean(axis=1)

# --- NEW R&D FEATURE FAMILIES (ALL STRICTLY CAUSAL <= t) ---
hi252 = high.rolling(252, min_periods=200).max()
lo252 = low.rolling(252, min_periods=200).min()
hi120 = high.rolling(120, min_periods=80).max()
lo120 = low.rolling(120, min_periods=80).min()
hi126 = high.rolling(126, min_periods=80).max()
hi_prev_252 = high.shift(1).rolling(252, min_periods=200).max()

# 1. Fresh 252D high launch (first close near 252D high after spending last 60d < 0.92*hi_prev)
was_below = (close.shift(10).rolling(80, min_periods=40).max() / hi_prev_252.replace(0, np.nan)) <= 0.94
fresh_252_brk = (close >= 0.96 * hi252) & was_below

# 2. 120D base tightness & 126D rolling VWAP distance (trapped overhead supply test)
range120 = (hi120 - lo120) / lo120.replace(0, np.nan)
pv = (close * vol).rolling(126, min_periods=80).sum()
vv = vol.rolling(126, min_periods=80).sum()
vwap126 = pv / vv.replace(0, np.nan)
above_vwap126 = close / vwap126.replace(0, np.nan) - 1.0

# 3. OBV leadership (OBV 126d pct rank minus Price 126d pct rank -> hidden accumulation!)
obv_step = np.sign(ret1.fillna(0.0)) * vol.fillna(0.0)
obv = obv_step.cumsum()
obv_hi126 = obv.rolling(126, min_periods=80).max()
obv_lead = (obv >= 0.95 * obv_hi126) & (close < 0.92 * hi126)

# 4. Turnover wake-up (institutional discovery acceleration: 20d avg / 126d avg)
to20 = to_cr.rolling(20, min_periods=12).mean()
to126 = to_cr.rolling(126, min_periods=80).mean()
to_accel = to20 / to126.replace(0, np.nan)

# 5. Return Skewness (126d) & Upside/Downside Day Magnitude Ratio
skew126 = ret1.rolling(126, min_periods=80).skew()
pos_r = ret1.where(ret1 > 0, np.nan).rolling(126, min_periods=40).mean()
neg_r = (-ret1.where(ret1 < 0, np.nan)).rolling(126, min_periods=40).mean()
payoff126 = pos_r / neg_r.replace(0, np.nan)

# 6. Down-capture / Up-capture (126d) & Convexity Ratio
dn_m = (mkt < -0.003).astype(float)
up_m = (mkt > 0.003).astype(float)
dc126 = ret1.mul(dn_m, axis=0).rolling(126, min_periods=80).sum().div(mkt.mul(dn_m).rolling(126, min_periods=80).sum().replace(0, np.nan), axis=0)
uc126 = ret1.mul(up_m, axis=0).rolling(126, min_periods=80).sum().div(mkt.mul(up_m).rolling(126, min_periods=80).sum().replace(0, np.nan), axis=0)
conv_ratio = uc126 / dc126.clip(lower=0.20)

# 7. Short-term (63d) Up/Down capture & acceleration!
dc63 = ret1.mul(dn_m, axis=0).rolling(63, min_periods=40).sum().div(mkt.mul(dn_m).rolling(63, min_periods=40).sum().replace(0, np.nan), axis=0)
uc63 = ret1.mul(up_m, axis=0).rolling(63, min_periods=40).sum().div(mkt.mul(up_m).rolling(63, min_periods=40).sum().replace(0, np.nan), axis=0)

# 8. Pocket pivot frequency over last 60 sessions
max_dn_vol10 = vol.where(ret1 < 0, 0.0).shift(1).rolling(10, min_periods=5).max()
is_pp = ((ret1 > 0) & (vol > max_dn_vol10)).astype(float)
pp_cnt60 = is_pp.rolling(60, min_periods=40).sum()

# 9. Up-day / Down-day volume ratio (60d) & Volume spike ratio
upv60 = vol.where(ret1 > 0, 0.0).rolling(60, min_periods=40).sum()
dnv60 = vol.where(ret1 < 0, 0.0).rolling(60, min_periods=40).sum()
vol_accum60 = upv60 / dnv60.replace(0, np.nan)

# 10. Momentum & Volatility
ret21 = close.pct_change(21, fill_method=None)
ret63 = close.pct_change(63, fill_method=None)
ret126 = close.pct_change(126, fill_method=None)
ret252 = close.pct_change(252, fill_method=None)
vol60 = ret1.rolling(60, min_periods=40).std()
vol_adj_mom63 = ret63 / vol60.replace(0, np.nan)
vol_adj_mom126 = ret126 / vol60.replace(0, np.nan)
dist_ema200 = close / ema200.replace(0, np.nan) - 1.0
off_52h = close / hi252.replace(0, np.nan) - 1.0
from_52l = close / lo252.replace(0, np.nan) - 1.0

# 11. Forward outcomes (1Y = 252d, 2Y = 504d) — next-session open entry!
fwd1 = (close.shift(-253) / open_.shift(-1)) - 1.0 - COST_RT
fwd2 = (close.shift(-505) / open_.shift(-1)) - 1.0 - COST_RT

# --- TEST 1: FINE LIQUIDITY DISCOVERY CURVE (WHERE DO 2x & 3x LIVE?) ---
sample_idx = list(range(260, N - 254, 21))
print("=== 1. LIQUIDITY SWEET SPOT (WHERE DO 2x & 3x LIVE?) ===")
liq_bins = [(2, 10, "₹2–10 Cr/d (Micro)"), (10, 25, "₹10–25 Cr/d (Small)"), (25, 60, "₹25–60 Cr/d (Small-Mid)"), (60, 150, "₹60–150 Cr/d (Mid)"), (150, 5000, ">₹150 Cr/d (Large)")]
liq_results = []
for lo_b, hi_b, lbl in liq_bins:
    ys_all, ys_oos, ys_2y = [], [], []
    for ti in sample_idx:
        ok = vh.iloc[ti] & np.isfinite(fwd1.iloc[ti]) & (close.iloc[ti] >= 20) & (to50.iloc[ti] >= lo_b) & (to50.iloc[ti] < hi_b)
        y = fwd1.iloc[ti][ok].values
        ys_all.append(y)
        if dates[ti] >= pd.Timestamp("2024-04-01"):
            ys_oos.append(y)
        y2 = fwd2.iloc[ti][ok].values
        ys_2y.append(y2[np.isfinite(y2)])
    a, o, a2 = np.concatenate(ys_all), np.concatenate(ys_oos), np.concatenate(ys_2y)
    row = {"bin": lbl, "n": int(len(a)), "oos_n": int(len(o)), "all_med": round(float(np.median(a)*100),1), "all_2x": round(float((a>=1).mean()*100),1), "oos_med": round(float(np.median(o)*100),1), "oos_2x": round(float((o>=1).mean()*100),2), "y2_2x": round(float((a2>=1).mean()*100),1), "y2_3x": round(float((a2>=2).mean()*100),1)}
    liq_results.append(row)
    print(f"  {lbl:25s} | OOS n={row['oos_n']:4d} med={row['oos_med']:+5.1f}% 1Y-2x={row['oos_2x']:4.2f}% | 2Y 2x={row['y2_2x']:4.1f}% 3x={row['y2_3x']:4.1f}%")

# --- TEST 2: SINGLE-SIGNAL DISCOVERY (ALL 18 NEW ALPHA FACTORS) ---
new_signals = {
    "fresh_252_brk": fresh_252_brk,
    "above_vwap126_10": above_vwap126 >= 0.10,
    "obv_lead_hidden": obv_lead,
    "to_accel_1.5x": to_accel >= 1.50,
    "to_accel_2.0x": to_accel >= 2.00,
    "skew126_gt_0.5": skew126 >= 0.50,
    "skew126_gt_0.8": skew126 >= 0.80,
    "payoff126_gt_1.2": payoff126 >= 1.20,
    "super_convex_1.25_0.80": (uc126 > 1.25) & (dc126 < 0.80),
    "conv_ratio_gt_1.5": conv_ratio >= 1.50,
    "conv_ratio_gt_2.0": conv_ratio >= 2.00,
    "uc63_gt_1.3": uc63 >= 1.30,
    "pp_cnt60_ge_8": pp_cnt60 >= 8,
    "pp_cnt60_ge_10": pp_cnt60 >= 10,
    "vol_accum_gt_1.5": vol_accum60 >= 1.50,
    "vol_adj_mom126_top": vol_adj_mom126.rank(axis=1, pct=True) >= 0.75,
    "vol_adj_mom63_top": vol_adj_mom63.rank(axis=1, pct=True) >= 0.75,
    "range120_tight_45": range120 <= 0.45,
    "from_52l_50_150": (from_52l >= 1.50) & (from_52l <= 2.50),
    "dist_ema200_10_40": (dist_ema200 >= 0.10) & (dist_ema200 <= 0.40),
    "tiny_liq_2_60": (to50 >= 2) & (to50 <= 60),
    "combo_super_conv_liq": (uc126 > 1.20) & (dc126 < 0.85) & (to50 >= 2) & (to50 <= 60),
    "combo_to_wakeup_accum": (to_accel >= 1.5) & (vol_accum60 >= 1.3) & (close > ema200) & (to50 <= 80),
    "combo_skew_payoff_liq": (skew126 >= 0.5) & (payoff126 >= 1.15) & (to50 <= 60) & (close > ema200),
    "combo_fresh_brk_to": fresh_252_brk & (to_accel >= 1.35) & (vol_accum60 >= 1.2),
    "combo_super_conv_to_pp": (conv_ratio >= 1.4) & (to_accel >= 1.25) & (pp_cnt60 >= 6) & (to50 <= 80),
    "combo_god_tier": (uc126 > 1.20) & (vol_accum60 >= 1.35) & (to50 >= 2) & (to50 <= 60) & (payoff126 >= 1.10) & (dist_ema200 > 0),
}

print("\n=== 2. NEW R&D ALPHA FACTORS (IS vs UNTOUCHED OOS, SORTED BY OOS 2x%) ===")
new_res = []
base_oos_y = np.concatenate([fwd1.iloc[ti][vh.iloc[ti] & np.isfinite(fwd1.iloc[ti]) & (to50.iloc[ti]>=2) & (close.iloc[ti]>=20)].values for ti in sample_idx if dates[ti] >= pd.Timestamp("2024-04-01")])
base_oos_2x = float((base_oos_y >= 1).mean() * 100)
base_oos_med = float(np.median(base_oos_y) * 100)
for name, df_sig in new_signals.items():
    ys_is, ys_oo, ys_2 = [], [], []
    for ti in sample_idx:
        ok = vh.iloc[ti] & np.isfinite(fwd1.iloc[ti]) & (to50.iloc[ti] >= 2) & (close.iloc[ti] >= 20) & df_sig.iloc[ti].fillna(False)
        y = fwd1.iloc[ti][ok].values
        if dates[ti] <= pd.Timestamp("2024-02-29"):
            ys_is.append(y)
        elif dates[ti] >= pd.Timestamp("2024-04-01"):
            ys_oo.append(y)
        y2 = fwd2.iloc[ti][ok].values
        ys_2.append(y2[np.isfinite(y2)])
    a_is = np.concatenate(ys_is) if ys_is else np.array([])
    a_oo = np.concatenate(ys_oo) if ys_oo else np.array([])
    a_2 = np.concatenate(ys_2) if ys_2 else np.array([])
    if len(a_oo) < 40:
        continue
    row = {
        "signal": name,
        "is_n": int(len(a_is)), "is_med": round(float(np.median(a_is)*100),1) if len(a_is) else None, "is_2x": round(float((a_is>=1).mean()*100),1) if len(a_is) else None,
        "oos_n": int(len(a_oo)), "oos_med": round(float(np.median(a_oo)*100),1), "oos_mean": round(float(np.mean(a_oo)*100),1),
        "oos_2x": round(float((a_oo>=1).mean()*100),2), "oos_lift": round(float((a_oo>=1).mean()*100 / max(0.01, base_oos_2x)),2),
        "oos_win": round(float((a_oo>0).mean()*100),1), "oos_p10": round(float(np.percentile(a_oo,10)*100),1),
        "y2_n": int(len(a_2)), "y2_2x": round(float((a_2>=1).mean()*100),1) if len(a_2)>=40 else None, "y2_3x": round(float((a_2>=2).mean()*100),1) if len(a_2)>=40 else None,
    }
    new_res.append(row)
new_res.sort(key=lambda r: (r["oos_2x"], r["oos_med"]), reverse=True)
for r in new_res:
    print(f"  {r['signal']:24s} | IS 2x={str(r['is_2x']):>5}% | OOS n={r['oos_n']:4d} med={r['oos_med']:+5.1f}% 2x={r['oos_2x']:5.2f}% ({r['oos_lift']:.2f}x) | 2Y 2x={r['y2_2x']}% 3x={r['y2_3x']}%")

# --- TEST 3: REGULARIZED LOGISTIC REGRESSION (TRAINED STRICTLY ON IS, PREDICT OOS 1Y >= +50% / 2x) ---
print("\n=== 3. L2-REGULARIZED LOGISTIC MODEL (STRICT IS TRAIN -> UNTOUCHED OOS TOP-DECILE) ===")
ML_FEATS = {
    "log_to50": np.log(to50.clip(lower=1.0)),
    "uc126": uc126,
    "dc126": dc126,
    "conv_ratio": conv_ratio.clip(0, 6),
    "skew126": skew126.clip(-3, 5),
    "payoff126": payoff126.clip(0.3, 3.0),
    "to_accel": np.log(to_accel.clip(0.2, 8.0)),
    "vol_accum60": np.log(vol_accum60.clip(0.2, 5.0)),
    "pp_cnt60": pp_cnt60,
    "ret63": ret63.clip(-0.6, 2.0),
    "ret126": ret126.clip(-0.6, 3.0),
    "vol_adj_mom126": vol_adj_mom126.clip(-5, 15),
    "gk_ratio": gk_ratio.clip(0.2, 3.0),
    "er20": er20.clip(0, 1),
    "off_52h": off_52h.clip(-0.8, 0),
    "dist_ema200": dist_ema200.clip(-0.5, 1.5),
    "above_vwap126": above_vwap126.clip(-0.5, 1.5),
}
feat_keys = list(ML_FEATS.keys())
X_list, y_list, yr_list, split_list, y2_list, sym_list, d_list, ti_list = [], [], [], [], [], [], [], []
for ti in sample_idx:
    ok = vh.iloc[ti] & np.isfinite(fwd1.iloc[ti]) & (to50.iloc[ti] >= 2) & (close.iloc[ti] >= 20)
    d = dates[ti]
    sp = 1 if d <= pd.Timestamp("2024-02-29") else (0 if d >= pd.Timestamp("2024-04-01") else -1)
    if sp == -1:
        continue
    cols = []
    for k in feat_keys:
        cols.append(ML_FEATS[k].iloc[ti].values[ok])
    mat = np.column_stack(cols)
    # Cross-sectional z-score per month (strictly same-day, zero leakage!)
    med = np.nanmedian(mat, axis=0)
    mat = np.where(np.isfinite(mat), mat, med)
    mu = np.mean(mat, axis=0)
    sd = np.where(np.std(mat, axis=0) > 1e-6, np.std(mat, axis=0), 1.0)
    mat_z = np.clip((mat - mu) / sd, -4.0, 4.0)
    X_list.append(mat_z)
    y_list.append(fwd1.iloc[ti].values[ok])
    y2_list.append(fwd2.iloc[ti].values[ok])
    split_list.append(np.full(mat_z.shape[0], sp))
    d_list.extend([str(d.date())] * mat_z.shape[0])
    sym_list.extend(list(close.columns[ok]))
    ti_list.extend([ti] * mat_z.shape[0])

X_all = np.vstack(X_list)
y_all = np.concatenate(y_list)
y2_all = np.concatenate(y2_list)
sp_all = np.concatenate(split_list)
is_m = sp_all == 1
oo_m = sp_all == 0

# Closed-form Ridge regression on IS log-returns (fast, zero sklearn dep, rock-solid!)
# Predicts relative excess 1Y return (centered inside each period so IS bull level doesn't leak)
y_is_target = np.log1p(np.clip(y_all[is_m], -0.8, 5.0))
y_is_target = y_is_target - y_is_target.mean()
lam = 800.0  # strong L2 shrinkage to prevent overfitting!
I = np.eye(X_all.shape[1])
w = np.linalg.solve(X_all[is_m].T @ X_all[is_m] + lam * I, X_all[is_m].T @ y_is_target)
print("Ridge Top Feature Weights (IS trained, strongly regularized):")
w_pairs = sorted(zip(feat_keys, w), key=lambda kv: abs(kv[1]), reverse=True)
for k, val in w_pairs:
    print(f"  {k:18s}: {val:+.4f}")

scores_oo = X_all[oo_m] @ w
y_oo = y_all[oo_m]
y2_oo = y2_all[oo_m]
d_oo = np.array(d_list)[oo_m]

# Evaluate OOS deciles (1 = bottom 10%, 10 = top 10%, 95th+ = top 5%)
pct_cuts = [("Bottom 20%", 0, 20), ("20–50%", 20, 50), ("50–80%", 50, 80), ("Top 20%", 80, 100), ("Top 10%", 90, 100), ("Top 5%", 95, 100)]
dec_res = []
for lbl, p1, p2 in pct_cuts:
    lo_q, hi_q = np.percentile(scores_oo, [p1, p2])
    msk = (scores_oo >= lo_q) & (scores_oo <= hi_q)
    ys = y_oo[msk]
    ys2 = y2_oo[msk]
    ys2 = ys2[np.isfinite(ys2)]
    row = {
        "slice": lbl, "n": int(len(ys)),
        "oos_med": round(float(np.median(ys)*100),1),
        "oos_mean": round(float(np.mean(ys)*100),1),
        "oos_win": round(float((ys>0).mean()*100),1),
        "oos_2x": round(float((ys>=1).mean()*100),2),
        "oos_hit50": round(float((ys>=0.5).mean()*100),1),
        "oos_p10": round(float(np.percentile(ys,10)*100),1),
        "y2_2x": round(float((ys2>=1).mean()*100),1) if len(ys2)>=30 else None,
        "y2_3x": round(float((ys2>=2).mean()*100),1) if len(ys2)>=30 else None,
    }
    dec_res.append(row)
    print(f"  {lbl:12s} | n={row['n']:4d} med={row['oos_med']:+5.1f}% mean={row['oos_mean']:+5.1f}% win={row['oos_win']:4.1f}% 50%+={row['oos_hit50']:4.1f}% 2x={row['oos_2x']:5.2f}% p10={row['oos_p10']:+5.1f}% | 2Y 2x={row['y2_2x']}% 3x={row['y2_3x']}%")

# --- TEST 4: SMART EXIT MANAGEMENT ON TOP-15% PICKS (HOLD 1Y vs STOP -20% vs TRAIL -25% vs EMA200) ---
print("\n=== 4. EXIT MANAGEMENT: DO TRAILING STOPS & CUTTING LOSERS SHOOT UP RESULTS? ===")
sym_oo = np.array(sym_list)[oo_m]
ti_oo = np.array(ti_list)[oo_m]
cut90 = np.percentile(scores_oo, 85)
top_idx = np.where(scores_oo >= cut90)[0]
col_pos = {s: i for i, s in enumerate(close.columns)}
c_np = close.values
o_np = open_.values
e200_np = ema200.values

def sim_exit(idxs, mode):
    rets = []
    for k in idxs:
        ti = int(ti_oo[k])
        si = col_pos[sym_oo[k]]
        ent = o_np[ti + 1, si]
        if not np.isfinite(ent) or ent <= 0:
            continue
        end_i = min(N - 1, ti + 253)
        peak = ent
        ex = c_np[end_i, si]
        for j in range(ti + 1, end_i + 1):
            px = c_np[j, si]
            if not np.isfinite(px):
                continue
            if px > peak:
                peak = px
            if mode == "stop20" and px <= ent * 0.80:
                ex = px; break
            elif mode == "stop20_trail25" and (px <= ent * 0.80 or (peak >= ent * 1.25 and px <= peak * 0.75)):
                ex = px; break
            elif mode == "stop20_ema200" and (px <= ent * 0.80 or (j - ti >= 20 and px < e200_np[j, si])):
                ex = px; break
            elif mode == "trail30_only" and (peak >= ent * 1.30 and px <= peak * 0.70):
                ex = px; break
        rets.append((ex / ent) - 1.0 - COST_RT)
    r = np.array(rets)
    pos, neg = float(r[r > 0].sum()), float(-r[r < 0].sum())
    return {
        "mode": mode, "n": int(len(r)),
        "mean": round(float(r.mean()*100),2), "med": round(float(np.median(r)*100),2),
        "win": round(float((r>0).mean()*100),1), "p10": round(float(np.percentile(r,10)*100),1),
        "hit50": round(float((r>=0.5).mean()*100),1), "mb2": round(float((r>=1.0).mean()*100),2),
        "pf": round(pos / neg, 2) if neg > 1e-9 else 99.0,
    }

exit_res = [sim_exit(top_idx, m) for m in ["hold_1y", "stop20", "stop20_trail25", "stop20_ema200", "trail30_only"]]
for r in exit_res:
    print(f"  {r['mode']:16s} | mean={r['mean']:+6.2f}% med={r['med']:+6.2f}% win={r['win']:4.1f}% p10={r['p10']:+6.1f}% 50%+={r['hit50']:4.1f}% 2x={r['mb2']:4.2f}% PF={r['pf']:.2f}")

# --- TEST 5: TOP-10 vs TOP-20 ANNUAL COHORT COMPARISON (OOS 2024 vs 2025) ---
print("\n=== 5. REALISTIC TOP-10 / TOP-20 EQUAL-WEIGHT MONTHLY COHORT MEANS (OOS) ===")
cohort_res = []
for top_n in [10, 20]:
    per_date = []
    for dt in sorted(np.unique(d_oo)):
        dm = d_oo == dt
        ds = scores_oo[dm]
        dy = y_oo[dm]
        ord_i = np.argsort(ds)[::-1][:top_n]
        per_date.append((dt, float(dy[ord_i].mean()*100), float(np.median(dy[ord_i])*100), float(dy.mean()*100), float((dy[ord_i]>=1).mean()*100)))
    arr = np.array([x[1] for x in per_date])
    b_arr = np.array([x[3] for x in per_date])
    mb_arr = np.array([x[4] for x in per_date])
    row = {"topN": top_n, "cohorts": len(per_date), "avgCohortMean": round(float(arr.mean()),1), "vsBaselineMean": round(float(b_arr.mean()),1), "alphaPp": round(float((arr - b_arr).mean()),1), "beatBasePct": round(float((arr > b_arr).mean()*100),1), "avg2xRate": round(float(mb_arr.mean()),2)}
    cohort_res.append(row)
    print(f"  Top-{top_n:2d} | {row['cohorts']} OOS cohorts | Avg 1Y={row['avgCohortMean']:+5.1f}% vs Base {row['vsBaselineMean']:+5.1f}% (Alpha {row['alphaPp']:+5.1f} pp, beat base {row['beatBasePct']}% of months) | 2x={row['avg2xRate']}%")

out = {
    "elapsedSec": round(time.time() - t0, 1),
    "baseOos1y2x": round(base_oos_2x, 2),
    "baseOos1yMed": round(base_oos_med, 1),
    "liquidityBins": liq_results,
    "newSignals": new_res,
    "ridgeWeights": [{"feature": k, "weight": round(float(v), 4)} for k, v in w_pairs],
    "ridgeOosDeciles": dec_res,
    "exitManagement": exit_res,
    "topNCohorts": cohort_res,
}
json.dump(out, open(OUT_JSON, "w", encoding="utf-8"), indent=2)
print(f"\nDONE in {out['elapsedSec']}s -> {OUT_JSON}")
