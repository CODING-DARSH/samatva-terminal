const IST_OFFSET = 19800000;

const toIstDate = (ms) => new Date(ms + IST_OFFSET).toISOString().slice(0, 10);

function indexSeries(bars) {
  if (!Array.isArray(bars)) return [];
  return bars
    .filter((b) => Number.isFinite(b?.t) && Number.isFinite(b?.c) && b.c > 0)
    .map((b) => ({ t: b.t, d: toIstDate(b.t), c: Number(b.c) }))
    .sort((a, b) => a.d.localeCompare(b.d));
}

function findOnOrBefore(series, targetDate) {
  if (!series.length) return null;
  let lo = 0;
  let hi = series.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid].d <= targetDate) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best >= 0 ? series[best] : series[0];
}

export function computeWindowReturn(series, fromDate, toDate) {
  if (!series.length || !/^\d{4}-\d{2}-\d{2}$/.test(fromDate || '')) return null;
  const startBar = findOnOrBefore(series, fromDate);
  const effectiveTo = /^\d{4}-\d{2}-\d{2}$/.test(toDate || '') ? toDate : series.at(-1).d;
  const endBar = findOnOrBefore(series, effectiveTo);
  if (!startBar || !endBar || !(startBar.c > 0) || !(endBar.c > 0)) return null;
  if (endBar.d < startBar.d) return null;
  return Number((((endBar.c / startBar.c) - 1) * 100).toFixed(2));
}

export async function routePortfolioBenchmarks(args, Public, P) {
  const rawWindows = Array.isArray(args?.windows) ? args.windows.slice(0, 250) : [];
  const todayIso = toIstDate(Date.now());

  const [n50Res, n500Res] = await Promise.allSettled([
    P.cached('bench-series:NIFTY:max', () => Public.history('NIFTY', '5y'), 1800000),
    P.cached('bench-series:NIFTY500:max', () => Public.history('NIFTY500', '5y'), 1800000),
  ]);

  const n50 = n50Res.status === 'fulfilled' ? indexSeries(n50Res.value?.bars) : [];
  const n500 = n500Res.status === 'fulfilled' ? indexSeries(n500Res.value?.bars) : [];

  const results = {};
  for (const w of rawWindows) {
    const id = String(w?.id || '').slice(0, 80);
    const fromDate = String(w?.fromDate || '').slice(0, 10);
    const toDate = String(w?.toDate || todayIso).slice(0, 10);
    if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) continue;
    results[id] = {
      fromDate,
      toDate,
      nifty50Pct: computeWindowReturn(n50, fromDate, toDate),
      nifty500Pct: computeWindowReturn(n500, fromDate, toDate),
    };
  }

  return {
    asOfNifty50: n50.at(-1)?.d || null,
    asOfNifty500: n500.at(-1)?.d || null,
    nifty50Close: n50.at(-1)?.c || null,
    nifty500Close: n500.at(-1)?.c || null,
    results,
  };
}
