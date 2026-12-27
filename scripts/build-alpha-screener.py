"""Build a dated NSE discovery snapshot and evaluate the same ranking historically.

Usage from equora-release:
  python scripts/build-alpha-screener.py
Reads the existing exchange archive replay loader from ../../outputs.
Set EQUORA_ARCHIVE to the Leading Edge APP directory to use another installation.
Use --rebuild-cache when exchange files or action records change.
"""
import argparse
import csv
import importlib.util
import json
import os
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
PROJECT = ROOT.parents[1]
MODEL = 'nse-discovery-v1'
SIZE = 20
HORIZONS = (5, 10, 20)
COSTS = (.0035, .005)
MIN_VALUE = 100_000_000
SPLIT = '2025-01-01'

spec = importlib.util.spec_from_file_location('archive', PROJECT / 'outputs/NSE swing backtest.py')
archive = importlib.util.module_from_spec(spec)
spec.loader.exec_module(archive)


def percentiles(x, mask):
    return pd.DataFrame(np.where(mask, x, np.nan)).rank(axis=1, pct=True).to_numpy()


def order(scores, i):
    indexes = np.flatnonzero(np.isfinite(scores[i]))
    return indexes[np.argsort(-scores[i, indexes], kind='stable')]


def features(p, benchmark, industry):
    lag, rolling, divide = archive.lag, archive.window, archive.divide
    adjusted = p['close'] * np.cumprod(p['adjust'], axis=0)
    r = divide(adjusted, lag(adjusted, 1)) - 1
    m = divide(benchmark, lag(benchmark, 1)) - 1
    price_jump = np.abs(r) > .32
    prev_mismatch = (np.abs(divide(p['prev'], lag(p['close'], 1)) - 1) > .05) & (p['adjust'] == 1)
    invalid = p['breaks'] | price_jump | prev_mismatch
    integrity = rolling(invalid.astype(float), 64, 'sum') == 0
    history = np.isfinite(rolling(adjusted, 64))
    median_value = rolling(p['value'], 50, 'median')
    eligible = integrity & history & (median_value >= MIN_VALUE)
    r21 = divide(adjusted, lag(adjusted, 21)) - 1
    r63 = divide(adjusted, lag(adjusted, 63)) - 1
    b21 = divide(benchmark, lag(benchmark, 21)) - 1
    b63 = divide(benchmark, lag(benchmark, 63)) - 1
    ex21, ex63 = r21-b21, r63-b63
    peer = archive.leave_one_out(np.where(eligible, r21, np.nan), industry)
    industry_excess = r21-peer
    industry63 = r63-archive.leave_one_out(np.where(eligible, r63, np.nan), industry)
    beta_mask = np.isfinite(r) & np.isfinite(m) & (m < 0)
    down_count = rolling(beta_mask.astype(float), 63, 'sum')
    down_excess = divide(rolling(np.where(beta_mask, r-m, 0), 63, 'sum'), down_count)
    down_return = divide(rolling(np.where(beta_mask, r, 0), 63, 'sum'), down_count)
    volatility = rolling(r, 63, 'std')
    momentum = divide(ex63, volatility*np.sqrt(63))
    market_rank = (percentiles(ex21, eligible) + percentiles(ex63, eligible))/2
    peer_eligible = eligible & np.isfinite(industry_excess) & np.isfinite(industry63)
    peer_rank = (percentiles(industry_excess, peer_eligible) + percentiles(industry63, peer_eligible))/2
    # Market-relative rank is available to the broader universe. Industry leadership is shown
    # separately so thin or absent industry data cannot masquerade as a strong sector score.
    broad_eligible = eligible & np.isfinite(momentum)
    broad = .50*percentiles(ex21, broad_eligible) + .50*percentiles(momentum, broad_eligible)
    resilient = broad_eligible & (down_count >= 15) & (down_excess > 0) & (ex21 > 0)
    weak = .50*percentiles(down_excess, resilient) + .30*percentiles(ex21, resilient) + .20*percentiles(momentum, resilient)
    # The regime tag describes the tape. It never makes an individual equity ineligible.
    weak_market = ((divide(benchmark, lag(benchmark, 20))-1 < 0)&(benchmark < rolling(benchmark, 50)))[:,0]
    above_mean = adjusted >= rolling(adjusted, 20)
    # An advance requires a positive stock return. Equity losses remain visible as defensive watches.
    advancing = r21>0
    return locals()


def snapshot(p, tri, industry, f):
    i=len(p['dates'])-1
    day=str(p['dates'][i])
    observed=np.isfinite(p['close'][i])
    reasons={
        'history': observed & ~f['history'][i],
        'actions': observed & f['history'][i] & ~f['integrity'][i],
        'liquidity': observed & f['history'][i] & f['integrity'][i] & ~f['eligible'][i],
        
    }
    rows=[]
    weak_rank={j:k for k,j in enumerate(order(f['weak'],i),1)}
    for k,j in enumerate(order(f['market_rank'],i),1):
        def number(item):
            value=f[item][i,j]
            return round(float(value),5) if np.isfinite(value) else None
        advancing=bool(f['advancing'][i,j])
        above_mean=bool(f['above_mean'][i,j])
        rows.append({
            'symbol':str(p['symbol'][j]),'isin':str(p['isin'][j]),'industry':str(industry[j]) or None,
            'rank':k,'score':number('market_rank'),'weakRank':weak_rank.get(j),'weakScore':number('weak'),
            'status':('Advancing' if advancing else 'Defensive watch') if j in weak_rank else None,
            'structure':'Above 20-session mean' if above_mean else 'Below 20-session mean',
            'return21':number('r21'),'marketExcess21':number('ex21'),'industryExcess21':number('industry_excess'),
            'downDayExcess':number('down_excess'),'downDays':number('down_count'),'medianTradedValue':number('median_value'),
        })
    return {
        'model':MODEL,'asOf':day,'market':'Weak' if f['weak_market'][i] else 'Weakness test clear',
        'source':'NSE cash equity closing reports and Nifty 500 TRI',
        'observed':int(observed.sum()),'ranked':len(rows),'weakQualified':len(weak_rank),
        'excluded':{key:int(mask.sum()) for key,mask in reasons.items()},
        'rows':rows,
    }


def evaluate(p, tri, f):
    price=f['adjusted']
    opened=p['open']*np.cumprod(p['adjust'],axis=0)
    dates=pd.DatetimeIndex(p['dates']).strftime('%Y-%m-%d')
    arms={name:f[name] for name in ('market_rank','peer_rank','broad','weak')}
    dates_to_run=range(70,len(dates)-max(HORIZONS))
    out=[]
    daily=[]
    for i in dates_to_run:
        picks={name:order(score,i)[:SIZE] for name,score in arms.items()}
        # Same count, same dates and same maturity when comparing downside resilience with broad strength.
        if len(picks['weak']):
            picks['market_rank_matched']=picks['market_rank'][:len(picks['weak'])]
        for name,selected in picks.items():
            if not len(selected):
                continue
            entry=opened[i+1,selected]
            for h in HORIZONS:
                end=i+h
                valid=(np.isfinite(price[i+1:end+1,selected]).all(axis=0)&
                       ~f['invalid'][i+1:end+1,selected].any(axis=0)&np.isfinite(entry)&(entry>0))
                bench=float(tri[end,0]/tri[i,0]-1)
                for cost in COSTS:
                    net=price[end,selected[valid]]*(1-cost)/(entry[valid]*(1+cost))-1
                    if len(net):
                        daily.append((dates[i],name,h,cost,bool(f['weak_market'][i]),len(selected),
                                      len(net),float(net.mean()),float((net>0).mean()),bench))
                    else:
                        daily.append((dates[i],name,h,cost,bool(f['weak_market'][i]),len(selected),
                                      0,np.nan,np.nan,bench))
    rows=pd.DataFrame(daily,columns=['date','model','horizon','cost','weak_market','signals','fills','return','win','benchmark'])
    for name,g in [('all',rows),('later',rows[rows.date>=SPLIT]),('weak',rows[rows.weak_market]),
                   ('later_weak',rows[rows.weak_market & (rows.date>=SPLIT)])]:
        for (model,h,cost),sample in g.groupby(['model','horizon','cost']):
            ok=sample.dropna(subset=['return'])
            out.append(dict(sample=name,model=model,horizon=int(h),cost=float(cost),days=len(sample),
                            signals=int(sample.signals.sum()),fills=int(sample.fills.sum()),
                            net_pct=None if ok.empty else 100*float(ok['return'].mean()),
                            win_pct=None if ok.empty else 100*float(ok.win.mean()),
                            excess_pp=None if ok.empty else 100*float((ok['return']-ok.benchmark).mean())))
    paired=[]
    primary=rows[(rows.horizon==10)&(rows.cost==.005)]
    for label,g in [('all',primary),('later',primary[primary.date>=SPLIT]),
                    ('weak',primary[primary.weak_market]),('later_weak',primary[primary.weak_market&(primary.date>=SPLIT)])]:
        pivot=g.pivot(index='date',columns='model',values='return')
        for m,b in [('broad','market_rank'),('weak','market_rank_matched')]:
            if m not in pivot or b not in pivot: continue
            delta=(pivot[m]-pivot[b]).dropna().to_frame('delta')*100
            paired.append(dict(sample=label,model=m,comparator=b,days=len(delta),
                               difference_pp=float(delta.delta.mean()) if len(delta) else None,
                               block_interval_pp=archive.date_blocks(delta,['delta'])))
    return dict(model=MODEL,archive_from=dates[0],archive_through=dates[-1],sessions=len(dates),
                ever_eligible=int(f['eligible'][70:].any(axis=0).sum()),later_start=SPLIT,
                method='Average of dated equal-weight completed trades; next open to horizon close, overlapping research cohorts, no order simulation. Nifty 500 TRI measured from prior close as a reference. Current industry map only; retrospective. Gap or action ambiguity excluded and counted.',
                results=out,paired=paired)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--rebuild-cache',action='store_true')
    options=parser.parse_args()
    archive.APP=Path(os.environ.get('EQUORA_ARCHIVE',str(archive.APP)))
    cache=PROJECT/'work/swing-backtest-cache.npz'
    # A cache is safe for repeatable analysis only when it contains the last exchange report.
    latest=max((archive.APP/'bhavcopy_cache').glob('????????.csv')).stem
    action_data=archive.APP/'official_data/corporate_actions.csv'
    if cache.exists():
        with np.load(cache,allow_pickle=False) as old:
            previous=str(old['dates'][-1]).replace('-','')
        if options.rebuild_cache or previous!=latest or action_data.stat().st_mtime>cache.stat().st_mtime:
            cache.unlink()
    p=archive.load_panel()
    dates=pd.DatetimeIndex(p['dates'])
    tri=pd.read_csv(archive.APP/'official_data/nifty500_tri.csv',parse_dates=['date']).set_index('date').tri.reindex(dates).to_numpy()[:,None]
    if not np.isfinite(tri).all():
        raise ValueError('Nifty 500 TRI series has missing report dates; retain the previous dated snapshot.')
    master=pd.read_csv(archive.APP/'nifty500.csv').drop_duplicates('ISIN Code').set_index('ISIN Code')
    industry=master.Industry.reindex(p['isin']).fillna('').to_numpy()
    f=features(p,tri,industry)
    packet=snapshot(p,tri,industry,f)
    research=evaluate(p,tri,f)
    packet['validation']={
        'sessions':research['sessions'],'from':research['archive_from'],'through':research['archive_through'],
        'weakComparison':next(r for r in research['paired'] if r['sample']=='weak' and r['model']=='weak'),
        'volatilityComparison':next(r for r in research['paired'] if r['sample']=='all' and r['model']=='broad'),
    }
    research_path=PROJECT/'outputs/EQUORA screener validation.json'
    research_path.write_text(json.dumps(research,indent=2,allow_nan=False),encoding='utf-8')
    target=ROOT/'worker-src/cloud/alpha-snapshot.json'
    temp=target.with_suffix('.tmp')
    temp.write_text(json.dumps(packet,ensure_ascii=False,allow_nan=False,separators=(',',':')),encoding='utf-8')
    os.replace(temp,target)
    print({k:packet[k] for k in ('asOf','market','observed','ranked','weakQualified','excluded')})
    for row in research['paired']: print(row)


if __name__=='__main__':
    main()
