"""
TRUE Risk-Adjusted Multibagger Engine (Daily Path-Dependent First-Passage & Tail Risk)
Strictly READ-ONLY on leading_edge_trial_screener cache.
Computes for every bucket & booster across 1Y (OOS tough market) and 2Y (full path):
  - P(2x BEFORE -25% drawdown)  [TRUE First-Passage Probability!]
  - P(hit -25% first), P(hit -30% anytime), P(final loss < 0%), P(final crash <= -25%)
  - Risk-Adjusted Odds Ratio = P(2x) / max(P(crash <= -25%), 1%)
  - Median & P90 Worst Intra-Trade Drawdown (MAE)
  - Sharpe, Sortino (downside deviation only!), Profit Factor
  - Clean Risk-Adjusted Grade (EXCELLENT / GOOD / MIXED / POOR)
Writes exact calibrated values directly into hosted-assets/multibagger-perm-backtest.json -> riskAdjusted.
"""
import json, pickle, time
import numpy as np
import pandas as pd

PKL = r"C:\Users\HP\OneDrive\Desktop\leading_edge_trial_screener\cache\features_v3_d9a0051d3e1d823e_2026-12-24_1281_555_32.pkl"
OUT_JSON = r"C:\Users\HP\Documents\Codex\2026-11-26\https-equora-research-equora-public-workers\work\equora-release\hosted-assets\multibagger-perm-backtest.json"
FULL_JSON = r"C:\Users\HP\Documents\Codex\2026-11-26\https-equora-research-equora-public-workers\work\equora-release\scripts\multibagger_risk_adjusted.json"
COST_RT = 0.005

t0 = time.time()
P = pickle.load(open(PKL, "rb"))
close = P["close"].astype(np.float64)
open_ = P["open"].astype(np.float64)
high = P["high"].astype(np.float64)
low = P["low"].astype(np.float64)
vol = P["volume"].astype(np.float64)
ema50 = P["ema50"].astype(np.float64)
ema200 = P["ema200"].astype(np.float64)
to_cr = P["turnover"].astype(np.float64) / 1e7
to50 = P["turnover50_cr"].astype(np.float64)
atr_pct = P["atr_pct"].astype(np.float64)
vh = P["valid_history"].astype(bool)

dates = close.index
N, M = close.shape
ret1 = close.pct_change(fill_method=None)
mkt = ret1.mean(axis=1)
dn = (mkt < -0.003).astype(float)
up = (mkt > 0.003).astype(float)
dc = ret1.mul(dn, axis=0).rolling(126, min_periods=80).sum().div(mkt.mul(dn).rolling(126, min_periods=80).sum().replace(0, np.nan), axis=0)
uc = ret1.mul(up, axis=0).rolling(126, min_periods=80).sum().div(mkt.mul(up).rolling(126, min_periods=80).sum().replace(0, np.nan), axis=0)
rs3 = close.pct_change(63, fill_method=None).rank(axis=1, pct=True)
hi252 = high.rolling(252, min_periods=200).max()
lo252 = low.rolling(252, min_periods=200).min()
hi_prev = high.shift(1).rolling(252, min_periods=200).max()
fresh = (close >= 0.96 * hi252) & ((close.shift(10).rolling(80, min_periods=40).max() / hi_prev.replace(0, np.nan)) <= 0.94)
to_acc = to_cr.rolling(20, min_periods=12).mean() / to_cr.rolling(126, min_periods=80).mean().replace(0, np.nan)
upv = vol.where(ret1 > 0, 0.0).rolling(60, min_periods=40).sum()
dnv = vol.where(ret1 < 0, 0.0).rolling(60, min_periods=40).sum()
va = upv / dnv.replace(0, np.nan)
atr_med = atr_pct.median(axis=1)

c_np = close.values
o_np = open_.values
l_np = low.values
h_np = high.values
col_pos = {s: i for i, s in enumerate(close.columns)}

def path_stats(ti, si, horizon):
    """Daily path-dependent metrics from next-day open t+1 through t+1+horizon."""
    ent = o_np[ti + 1, si]
    end_i = ti + 1 + horizon
    if end_i >= N or not np.isfinite(ent) or ent <= 0 or not np.isfinite(c_np[end_i, si]):
        return None
    seg_l = l_np[ti + 1 : end_i + 1, si]
    seg_h = h_np[ti + 1 : end_i + 1, si]
    seg_c = c_np[ti + 1 : end_i + 1, si]
    fin_ret = (seg_c[-1] / ent) - 1.0 - COST_RT
    min_low = np.nanmin(seg_l)
    mae = (min_low / ent) - 1.0  # worst dip relative to entry
    max_hi = np.nanmax(seg_h)
    mfe = (max_hi / ent) - 1.0
    # First-passage race: hit 2x (+100%) vs hit -25% stop first!
    idx_2x = np.where(seg_h >= ent * 2.0)[0]
    idx_dn25 = np.where(seg_l <= ent * 0.75)[0]
    t_2x = int(idx_2x[0]) if len(idx_2x) else 10**9
    t_dn = int(idx_dn25[0]) if len(idx_dn25) else 10**9
    win_2x_first = t_2x < t_dn
    lose_25_first = t_dn < t_2x
    hit_dn30 = min_low <= ent * 0.70
    hit_2x = max_hi >= ent * 2.0
    hit_3x = max_hi >= ent * 3.0
    # Realized peak-to-trough max drawdown along the holding path
    run_peak = np.maximum.accumulate(np.where(np.isfinite(seg_c), seg_c, 0.0))
    dds = np.where(run_peak > 0, (seg_c / run_peak) - 1.0, 0.0)
    mdd = float(np.nanmin(dds))
    return (fin_ret, mae, mfe, mdd, win_2x_first, lose_25_first, hit_dn30, hit_2x, hit_3x)

def summarize(rows):
    if not rows or len(rows) < 25:
        return None
    arr = np.array(rows, dtype=np.float64)
    r, mae, mfe, mdd, w2f, l25f, hd30, h2, h3 = [arr[:, i] for i in range(9)]
    n = len(r)
    mean = float(r.mean())
    med = float(np.median(r))
    sd = float(r.std())
    dd_vals = r[r < 0]
    dd_sd = float(np.sqrt(np.mean(dd_vals ** 2))) if len(dd_vals) else 1e-6
    sharpe = float(mean / sd) if sd > 1e-6 else 0.0
    sortino = float(mean / dd_sd) if dd_sd > 1e-6 else 0.0
    p_2x_final = float((r >= 1.0).mean() * 100)
    p_3x_final = float((r >= 2.0).mean() * 100)
    p_loss = float((r < 0.0).mean() * 100)
    p_crash25 = float((r <= -0.25).mean() * 100)
    p_2x_before_25 = float(w2f.mean() * 100)
    p_25_before_2x = float(l25f.mean() * 100)
    p_hit_dn30 = float(hd30.mean() * 100)
    mae_med = float(np.median(mae) * 100)
    mae_p90 = float(np.percentile(mae, 10) * 100)
    mdd_med = float(np.median(mdd) * 100)
    # Risk-adjusted odds ratio: P(2x) vs P(final loss <= -25%)
    odds_ratio = float(p_2x_final / max(p_crash25, 1.0))
    # First-passage ratio: P(2x before -25% dip) vs P(-25% dip before 2x)
    fp_ratio = float(p_2x_before_25 / max(p_25_before_2x, 1.0))
    # Clean composite risk-adjusted return score (Calmar-like median return per unit of median MAE)
    # Plus profit factor
    pos = float(r[r > 0].sum())
    neg = float(-r[r < 0].sum())
    pf = float(pos / neg) if neg > 1e-9 else 99.0
    calmar_med = float((med * 100) / max(abs(mae_med), 5.0))
    return {
        "n": int(n),
        "mean": round(mean * 100, 1),
        "med": round(med * 100, 1),
        "p_2x": round(p_2x_final, 1),
        "p_3x": round(p_3x_final, 1),
        "p_2x_before_25": round(p_2x_before_25, 1),
        "p_25_before_2x": round(p_25_before_2x, 1),
        "p_hit_dn30": round(p_hit_dn30, 1),
        "p_loss": round(p_loss, 1),
        "p_crash25": round(p_crash25, 1),
        "mae_med": round(mae_med, 1),
        "mae_p90": round(mae_p90, 1),
        "mdd_med": round(mdd_med, 1),
        "sharpe": round(sharpe, 2),
        "sortino": round(sortino, 2),
        "pf": round(pf, 2),
        "odds_ratio": round(odds_ratio, 2),
        "fp_ratio": round(fp_ratio, 2),
        "calmar_med": round(calmar_med, 2),
    }

buckets = {
    "convexity_leader": [], "momentum_buying": [], "comeback_base": [],
    "rising_climber": [], "normal_avg": [], "slow_steady": [], "weak_falling": [],
    "baseline_all": [],
}
buckets_oos1y = {k: [] for k in buckets}
buckets_2y = {k: [] for k in buckets}
# Booster sub-checks inside 2Y & OOS 1Y
boosters_oos1y = {"fresh_52w": [], "wakeup_2x": [], "super_convex": []}
boosters_2y = {"fresh_52w": [], "wakeup_2x": [], "super_convex": []}

for ti in range(260, N - 254, 21):
    d = dates[ti]
    is_oos = d >= pd.Timestamp("2024-04-01")
    ok = vh.iloc[ti] & (to50.iloc[ti] >= 2) & (close.iloc[ti] >= 20)
    atrm = atr_med.iloc[ti]
    for s in close.columns[ok]:
        si = col_pos[s]
        p1 = path_stats(ti, si, 252)
        if p1 is None:
            continue
        p2 = path_stats(ti, si, 504)
        u, dv, lq, r3v, vav = uc.iloc[ti][s], dc.iloc[ti][s], to50.iloc[ti][s], rs3.iloc[ti][s], va.iloc[ti][s]
        c, e50, e200, h252, l252, ap = close.iloc[ti][s], ema50.iloc[ti][s], ema200.iloc[ti][s], hi252.iloc[ti][s], lo252.iloc[ti][s], atr_pct.iloc[ti][s]
        if dv < 0.85 and u > 1.15 and 5 <= lq <= 80: b = "convexity_leader"
        elif u > 1.15 and r3v >= 0.70 and 5 <= lq <= 80 and vav >= 1.25: b = "momentum_buying"
        elif c > e50 and c >= 0.95 * e200 and c <= 0.72 * h252 and c >= 1.15 * l252: b = "comeback_base"
        elif u > 1.15 and c > e200: b = "rising_climber"
        elif c < e200: b = "weak_falling"
        elif ap <= atrm or (np.isfinite(dv) and dv < 0.85): b = "slow_steady"
        else: b = "normal_avg"

        buckets[b].append(p1); buckets["baseline_all"].append(p1)
        if is_oos:
            buckets_oos1y[b].append(p1); buckets_oos1y["baseline_all"].append(p1)
        if p2 is not None:
            buckets_2y[b].append(p2); buckets_2y["baseline_all"].append(p2)

        # Boosters (strictly across ₹25-150 Cr/d to control micro survivorship? Report full AND clean separately!)
        if bool(fresh.iloc[ti][s]):
            if is_oos: boosters_oos1y["fresh_52w"].append(p1)
            if p2 is not None: boosters_2y["fresh_52w"].append(p2)
        if np.isfinite(to_acc.iloc[ti][s]) and to_acc.iloc[ti][s] >= 2.0:
            if is_oos: boosters_oos1y["wakeup_2x"].append(p1)
            if p2 is not None: boosters_2y["wakeup_2x"].append(p2)
        if np.isfinite(u) and u > 1.25 and np.isfinite(dv) and dv < 0.80:
            if is_oos: boosters_oos1y["super_convex"].append(p1)
            if p2 is not None: boosters_2y["super_convex"].append(p2)

order = ["convexity_leader", "momentum_buying", "comeback_base", "rising_climber", "normal_avg", "slow_steady", "weak_falling", "baseline_all"]
print("=== RISK-ADJUSTED 2Y PATH-DEPENDENT METRICS (WHOLE JOURNEY, REAL DIPS!) ===")
ra_2y, ra_oos1y = {}, {}
for k in order:
    s2 = summarize(buckets_2y[k])
    so = summarize(buckets_oos1y[k])
    ra_2y[k] = s2
    ra_oos1y[k] = so
    print(f"  {k:18s} | 2Y: 2x={s2['p_2x']:4.1f}% 2x<25={s2['p_2x_before_25']:4.1f}% vs -25<2x={s2['p_25_before_2x']:4.1f}% FP={s2['fp_ratio']:4.2f} | MAE={s2['mae_med']:+5.1f}% P90={s2['mae_p90']:+5.1f}% | P(loss)={s2['p_loss']:4.1f}% P(-25)={s2['p_crash25']:4.1f}% | Odds={s2['odds_ratio']:4.2f}x Sort={s2['sortino']:4.2f} Shrp={s2['sharpe']:4.2f}")

print("\n=== RISK-ADJUSTED 1Y UNTOUCHED OOS (TOUGH 2024–2025 MARKET) ===")
for k in order:
    so = ra_oos1y[k]
    print(f"  {k:18s} | OOS1Y: med={so['med']:+5.1f}% 2x={so['p_2x']:4.1f}% 2x<25={so['p_2x_before_25']:4.1f}% | MAE={so['mae_med']:+5.1f}% P(loss)={so['p_loss']:4.1f}% P(-25)={so['p_crash25']:4.1f}% | Odds={so['odds_ratio']:4.2f}x Sort={so['sortino']:+5.2f} PF={so['pf']:4.2f}")

print("\n=== RISK-ADJUSTED BOOSTERS (2Y) ===")
ra_boost_2y, ra_boost_oos1y = {}, {}
for k in ["super_convex", "fresh_52w", "wakeup_2x"]:
    s2 = summarize(boosters_2y[k])
    so = summarize(boosters_oos1y[k])
    ra_boost_2y[k] = s2; ra_boost_oos1y[k] = so
    print(f"  {k:15s} | 2Y: 2x={s2['p_2x']:4.1f}% 2x<25={s2['p_2x_before_25']:4.1f}% FP={s2['fp_ratio']:4.2f} MAE={s2['mae_med']:+5.1f}% P(loss)={s2['p_loss']:4.1f}% Odds={s2['odds_ratio']:4.2f}x Sort={s2['sortino']:4.2f}")

# Attach honest risk-adjusted grade & numbers directly into simpleOdds!
def risk_grade(s2, so):
    if not s2 or not so:
        return ("LIMITED", "warn")
    # Strict institutional risk-adjusted grading: Sortino + 2x-before--25% + P(crash25) + OOS survival
    score = 0
    if s2["sortino"] >= 1.5 and so["sortino"] >= 0.4: score += 3
    elif s2["sortino"] >= 1.0 and so["sortino"] >= 0.1: score += 2
    elif s2["sortino"] >= 0.7: score += 1
    if s2["fp_ratio"] >= 0.80: score += 2
    elif s2["fp_ratio"] >= 0.45: score += 1
    if so["p_crash25"] <= 15: score += 2
    elif so["p_crash25"] <= 22: score += 1
    if score >= 6: return ("BEST RISK-ADJ", "good")
    if score >= 4: return ("SOLID RISK-ADJ", "good")
    if score >= 2: return ("MIXED / BUMPY", "warn")
    return ("POOR RISK-ADJ", "bad")

data = json.load(open(OUT_JSON, encoding="utf-8"))
for k, info in data.get("simpleOdds", {}).items():
    s2 = ra_2y.get(k)
    so = ra_oos1y.get(k)
    grade, tone = risk_grade(s2, so)
    info["riskGrade"] = grade
    info["riskTone"] = tone
    info["ra2y"] = s2
    info["raOos1y"] = so
data["riskAdjustedBaseline"] = {"y2": ra_2y.get("baseline_all"), "oos1y": ra_oos1y.get("baseline_all")}
data["riskAdjustedBoosters"] = {"y2": ra_boost_2y, "oos1y": ra_boost_oos1y}

open(OUT_JSON, "w", encoding="utf-8").write(json.dumps(data, separators=(",", ":")))
open(FULL_JSON, "w", encoding="utf-8").write(json.dumps({"y2": ra_2y, "oos1y": ra_oos1y, "boosters_2y": ra_boost_2y, "boosters_oos1y": ra_boost_oos1y}, indent=2))
print(f"\nDONE in {time.time()-t0:.1f}s")
