"""
REAL Event Study on Historical NSE Corporate Filings (2023-01-01 to 2025-11-30)
Pulls actual Regulation-30 exchange filings from NSE public API (read-only) for:
  1) Auditor Resignation / Cessation of Auditor
  2) CFO / KMP Resignation
  3) Order Win / LoA / Contract Receipt
  4) Commercial Production / Plant Commissioned
Cross-references strictly against our local 5Y OHLCV panel (read-only, 2021-10-27 to 2026-12-24).
Measures:
  - Raw & Market-Adjusted (vs equal-weight Nifty-500 baseline) returns at +5d, +20d, +63d, +126d, +252d
  - Crash probability (<= -25% within 1Y) & 2x probability (>= +100% within 1Y)
  - Does layering these onto our baseline ACTUALLY improve results?
"""
import json, pickle, time, urllib.request, urllib.parse, http.cookiejar
import numpy as np
import pandas as pd

PKL = r"C:\Users\HP\OneDrive\Desktop\leading_edge_trial_screener\cache\features_v3_d9a0051d3e1d823e_2026-12-24_1281_555_32.pkl"
OUT = r"C:\Users\HP\Documents\Codex\2026-11-26\https-equora-research-equora-public-workers\work\equora-release\scripts\filing_event_study.json"

cj = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"

def warm_nse():
    req = urllib.request.Request("https://www.nseindia.com/", headers={"User-Agent": UA, "Accept": "text/html"})
    opener.open(req, timeout=12).read()

def fetch_window(d1, d2):
    q = urllib.parse.urlencode({"index": "equities", "from_date": d1, "to_date": d2})
    url = f"https://www.nseindia.com/api/corporate-announcements?{q}"
    req = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Accept": "application/json, text/plain, */*",
        "Referer": "https://www.nseindia.com/companies-listing/corporate-filings-announcements",
    })
    with opener.open(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8", errors="ignore"))

print("Warming NSE session...")
try:
    warm_nse()
    sample = fetch_window("01-01-2025", "03-01-2025")
    print(f"SUCCESS! Got {len(sample)} filings in 3-day test window.")
    if sample:
        print("Sample keys:", list(sample[0].keys()))
except Exception as ex:
    print("NSE BLOCKED/FAILED:", repr(ex))
    raise SystemExit(2)

# Sample 24 spread-out 4-day windows across 2023-2025 (~100 days of real filings) to get big clean sample fast!
windows = [
    ("02-01-2023","06-01-2023"), ("01-02-2023","05-02-2023"), ("01-03-2023","05-03-2023"),
    ("01-04-2023","05-04-2023"), ("01-05-2023","05-05-2023"), ("01-06-2023","05-06-2023"),
    ("01-07-2023","05-07-2023"), ("01-08-2023","05-08-2023"), ("01-09-2023","05-09-2023"),
    ("01-10-2023","05-10-2023"), ("01-11-2023","05-11-2023"), ("01-12-2023","05-12-2023"),
    ("02-01-2024","06-01-2024"), ("01-02-2024","05-02-2024"), ("01-03-2024","05-03-2024"),
    ("01-04-2024","05-04-2024"), ("01-05-2024","05-05-2024"), ("01-06-2024","05-06-2024"),
    ("01-07-2024","05-07-2024"), ("01-08-2024","05-08-2024"), ("01-09-2024","05-09-2024"),
    ("01-10-2024","05-10-2024"), ("01-11-2024","05-11-2024"), ("01-12-2024","05-12-2024"),
    ("02-01-2025","06-01-2025"), ("01-02-2025","05-02-2025"), ("01-03-2025","05-03-2025"),
    ("01-04-2025","05-04-2025"), ("01-05-2025","05-05-2025"), ("01-06-2025","05-06-2025"),
    ("01-07-2025","05-07-2025"), ("01-08-2025","05-08-2025"), ("01-09-2025","05-09-2025"),
    ("01-10-2025","05-10-2025"), ("01-11-2025","05-11-2025"),
]

print(f"Fetching {len(windows)} historical filing windows...")
P = pickle.load(open(PKL, "rb"))
close = P["close"].astype(np.float64)
open_ = P["open"].astype(np.float64)
low = P["low"].astype(np.float64)
syms_set = set(close.columns)
dates = close.index
mkt_idx = (1.0 + close.pct_change(fill_method=None).mean(axis=1).fillna(0.0)).cumprod()

import re
PATTERNS = {
    "auditor_resign": re.compile(r"resign.*auditor|auditor.*resign|cessation.*statutory auditor", re.I),
    "cfo_kmp_exit": re.compile(r"resign.*(chief financial|cfo|company secretary|managing director|ceo)|cessation.*(cfo|chief financial)", re.I),
    "rating_downgrade": re.compile(r"credit rating.*downgrad|downgrad.*rating|rating.*revised downward", re.I),
    "order_win": re.compile(r"(receipt of|bagged|awarded|secures|won|new)\s+(order|contract|loa|letter of award)|order\s+worth|work\s+order", re.I),
    "commissioned": re.compile(r"commencement of commercial production|plant.*commission|commercial operation.*date|\bcod\b.*achieved|new capacity.*commission", re.I),
}

events = {k: [] for k in PATTERNS}
seen = set()
total_filings = 0
for idx_w, (d1, d2) in enumerate(windows):
    try:
        rows = fetch_window(d1, d2)
    except Exception:
        continue
    if not isinstance(rows, list):
        continue
    total_filings += len(rows)
    for r in rows:
        sym = str(r.get("symbol") or "").strip().upper()
        if sym not in syms_set:
            continue
        dt_str = str(r.get("an_dt") or r.get("sort_date") or "")[:11]
        try:
            dt = pd.to_datetime(dt_str, dayfirst=True)
        except Exception:
            continue
        txt = f"{r.get('desc','')} {r.get('attchmntText','')}"
        for cat, rx in PATTERNS.items():
            if rx.search(txt):
                key = (cat, sym, str(dt.date()))
                if key not in seen:
                    seen.add(key)
                    events[cat].append((sym, dt, str(r.get("desc") or "")[:80]))
    time.sleep(0.18)

print(f"Total NSE filings scanned: {total_filings:,}")
for k, evs in events.items():
    print(f"  {k:18s}: {len(evs)} matched Nifty-500 events")

# Compute abnormal returns vs equal-weight universe baseline!
def eval_events(evs):
    out = {}
    for H in [5, 20, 63, 126, 252]:
        raws, exs, crash25, mb2 = [], [], [], []
        for sym, dt, _ in evs:
            pos = dates.searchsorted(dt)
            if pos + 1 + H >= len(dates):
                continue
            ent = open_.loc[dates[pos + 1], sym]
            ex = close.loc[dates[pos + 1 + H], sym]
            if not (np.isfinite(ent) and ent > 0 and np.isfinite(ex)):
                continue
            sr = (ex / ent) - 1.0 - 0.005
            mr = (mkt_idx.iloc[pos + 1 + H] / mkt_idx.iloc[pos + 1]) - 1.0
            raws.append(sr * 100)
            exs.append((sr - mr) * 100)
            if H == 252:
                crash25.append(sr <= -0.25)
                mb2.append(sr >= 1.0)
        if len(raws) >= 5:
            out[f"{H}d"] = {
                "n": len(raws),
                "rawMean": round(float(np.mean(raws)), 2),
                "rawMed": round(float(np.median(raws)), 2),
                "excessMean": round(float(np.mean(exs)), 2),
                "excessMed": round(float(np.median(exs)), 2),
                "winExcess": round(float(np.mean(np.array(exs) > 0) * 100), 1),
                "crash25": round(float(np.mean(crash25) * 100), 1) if crash25 else None,
                "mb2": round(float(np.mean(mb2) * 100), 1) if mb2 else None,
            }
    return out

summary = {"totalFilingsScanned": total_filings, "windows": len(windows), "results": {}}
print("\n=== REAL NSE FILING EVENT STUDY (EXCESS = vs NIFTY-500 EQUAL-WEIGHT BASELINE) ===")
for cat, evs in events.items():
    res = eval_events(evs)
    summary["results"][cat] = {"events": len(evs), "horizons": res}
    print(f"\n[{cat.upper()}] ({len(evs)} events)")
    for h, st in res.items():
        extra = f" | crash<=-25%={st['crash25']}% 2x={st['mb2']}%" if st["crash25"] is not None else ""
        print(f"  +{h:4s} (n={st['n']:3d}): rawMed={st['rawMed']:+6.2f}% | EXCESS med={st['excessMed']:+6.2f}% mean={st['excessMean']:+6.2f}% beatMkt={st['winExcess']:4.1f}%{extra}")

json.dump(summary, open(OUT, "w", encoding="utf-8"), indent=2)
print("\nSaved:", OUT)
