const REPORT_BASE = 'https://www.fpi.nsdl.co.in/web/StaticReports/Fortnightly_Sector_wise_FII_Investment_Data/FIIInvestSector_';
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const memCache = { at: 0, data: null };

function candidateFortnightDates(nowMs = Date.now()) {
  const ist = new Date(nowMs + 19800000);
  let y = ist.getUTCFullYear();
  let m = ist.getUTCMonth(); // 0-based
  const day = ist.getUTCDate();
  const out = [];
  // Generate up to 6 most recent fortnight-end dates (last day of month or 15th)
  let half = day >= 16 ? 1 : 0; // start from current month 15th if >=16, else prev month end
  for (let i = 0; i < 6; i++) {
    if (half === 1) {
      const dd = '15';
      out.push({ tag: `${MONTHS_SHORT[m]}${dd}${y}`, iso: `${y}-${String(m + 1).padStart(2, '0')}-15` });
      half = 0;
      m--;
      if (m < 0) { m = 11; y--; }
    } else {
      const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      out.push({ tag: `${MONTHS_SHORT[m]}${String(lastDay).padStart(2, '0')}${y}`, iso: `${y}-${String(m + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}` });
      half = 1;
    }
  }
  return out;
}

const stripHtml = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&amp;/g, ' ').replace(/\s+/g, ' ').trim();
const parseNum = (v) => {
  if (v == null) return null;
  const clean = String(v).replace(/,/g, '').trim();
  if (!clean || clean === '-' || !/^-?\d+(?:\.\d+)?$/.test(clean)) return null;
  return Number(clean);
};

function parseNsdlSectorHtml(html, sourceUrl, reportDateIso) {
  const trMatches = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
  const rows = trMatches
    .map((m) => [...m[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => stripHtml(c[1])))
    .filter((r) => r.length >= 4);

  let period1Label = 'Prior Fortnight';
  let period2Label = 'Latest Fortnight';
  let aucDateLabel = reportDateIso;
  for (const r of rows.slice(0, 6)) {
    const joined = r.join(' | ');
    if (/Net Investment/i.test(joined) && /AUC as on/i.test(joined)) {
      const nets = r.filter((c) => /^Net Investment/i.test(c)).map((c) => c.replace(/^Net Investment\s*/i, '').trim());
      const aucs = r.filter((c) => /^AUC as on/i.test(c)).map((c) => c.replace(/^AUC as on\s*/i, '').trim());
      if (nets[0]) period1Label = nets[0];
      if (nets[1]) period2Label = nets[1];
      if (aucs.at(-1)) aucDateLabel = aucs.at(-1);
      break;
    }
  }

  const sectors = [];
  let totals = null;
  for (const r of rows) {
    if (r.length < 76) continue;
    const idxStr = r[0];
    const name = r[1];
    if (!name) continue;
    if (/^Total$/i.test(name) || /^Grand Total$/i.test(name)) {
      const aucPrevCr = parseNum(r[2]);
      const netPrevHalfCr = parseNum(r[26]);
      const netLatestHalfCr = parseNum(r[50]);
      const aucLatestCr = parseNum(r[74]);
      totals = {
        aucPrevCr,
        netPrevHalfCr,
        netLatestHalfCr,
        netMonthCr: (netPrevHalfCr ?? 0) + (netLatestHalfCr ?? 0),
        aucLatestCr,
      };
      break;
    }
    if (!/^\d+$/.test(idxStr)) continue;
    const aucPrevCr = parseNum(r[2]);
    const netPrevHalfCr = parseNum(r[26]);
    const netLatestHalfCr = parseNum(r[50]);
    const aucLatestCr = parseNum(r[74]);
    if (netLatestHalfCr == null && netPrevHalfCr == null) continue;
    const netMonthCr = (netPrevHalfCr ?? 0) + (netLatestHalfCr ?? 0);
    const aucShiftPct = aucPrevCr > 0 && aucLatestCr != null ? ((aucLatestCr / aucPrevCr) - 1) * 100 : null;
    sectors.push({
      sector: name,
      aucPrevCr,
      netPrevHalfCr,
      netLatestHalfCr,
      netMonthCr,
      aucLatestCr,
      aucShiftPct,
    });
  }

  if (sectors.length < 5) return null;
  const sortedByLatest = [...sectors].sort((a, b) => (b.netLatestHalfCr ?? 0) - (a.netLatestHalfCr ?? 0));
  return {
    available: true,
    source: 'NSDL Fortnightly Sector-wise FPI Report',
    sourceUrl,
    reportDateIso,
    aucDateLabel,
    period1Label,
    period2Label,
    sectorCount: sectors.length,
    totals,
    sectors: sortedByLatest,
    topBuying: sortedByLatest.filter((s) => (s.netLatestHalfCr ?? 0) > 0).slice(0, 8),
    topSelling: [...sortedByLatest].reverse().filter((s) => (s.netLatestHalfCr ?? 0) < 0).slice(0, 8),
  };
}

export async function getFpiSectorFlows(nowMs = Date.now()) {
  if (memCache.data && nowMs - memCache.at < 7200000) return memCache.data;
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request('https://equora-edge-cache.internal/nsdl-fpi-sectors-v1');
  if (cache) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) {
        const parsed = await hit.json();
        memCache.data = parsed;
        memCache.at = nowMs;
        return parsed;
      }
    } catch {}
  }

  for (const cand of candidateFortnightDates(nowMs)) {
    const url = `${REPORT_BASE}${cand.tag}.html`;
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36', Accept: 'text/html' },
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) continue;
      const html = await res.text();
      if (html.length < 15000) continue;
      const parsed = parseNsdlSectorHtml(html, url, cand.iso);
      if (!parsed) continue;
      memCache.data = parsed;
      memCache.at = nowMs;
      if (cache) {
        try {
          await cache.put(cacheKey, new Response(JSON.stringify(parsed), {
            headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=43200' },
          }));
        } catch {}
      }
      return parsed;
    } catch {}
  }

  return {
    available: false,
    reason: 'Official NSDL Fortnightly FPI Sector archive could not be reached right now.',
    sectors: [],
    topBuying: [],
    topSelling: [],
  };
}
