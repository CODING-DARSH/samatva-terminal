/**
 * EQUORA — Live Web News, Indian Financial Press RSS & Official NSE Regulatory Filings Collector
 *
 * Strictly extracts real headlines from public RSS (Google News India financial press) and
 * official NSE Corporate Announcements / Corporate Actions APIs. Never fabricates articles.
 */

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const cleanText = (s) =>
  String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const BULLISH_NEWS_RULES = [
  [/\b(beats?\s+estimates?|strong\s+q[1-4]|profit\s+(?:jumps?|surges?|rises?|grows?)|record\s+(?:high|revenue|profit|ebitda|orders?)|margin\s+expan)/i, 2.0, 'Earnings / margin beat'],
  [/\b(order\s+win|wins?\s+order|bags?\s+(?:order|contract|deal)|lo[ai]\b|awarded\s+contract|mega\s+order|work\s+order)/i, 2.0, 'Order win / contract'],
  [/\b(upgrade[ds]?|buy\s+rating|outperform|overweight|target\s+price\s+(?:raised|hiked)|raises?\s+(?:the\s+)?target)/i, 1.5, 'Analyst upgrade / target raise'],
  [/\b(buyback|bonus\s+issue|stock\s+split|special\s+dividend|interim\s+dividend|promoter\s+(?:buys?|increases?\s+stake)|fii\s+buy|acquisition|strategic\s+tie[- ]up|joint\s+venture|expansion|capex|commissioned)/i, 1.4, 'Shareholder-friendly / expansion catalyst'],
  [/\b(approv(?:al|ed)|usfda\s+approv|clearance|patent\s+grant|debt\s+reduc|deleverag|credit\s+rating\s+upgrad)/i, 1.8, 'Regulatory approval / rating upgrade'],
  [/\b(rall(?:y|ies|ied)|surge[sd]?|soar[sd]?|breakout|all[- ]time\s+high|52[- ]week\s+high|gains?\s+\d+%)/i, 0.7, 'Positive market momentum'],
];

const BEARISH_NEWS_RULES = [
  [/\b(miss(?:ed|es)?\s+estimates?|profit\s+(?:falls?|drops?|slumps?|plunges?|declines?|tanks?)|net\s+loss|widens?\s+loss|margin\s+(?:contraction|shrink|pressure)|revenue\s+decline)/i, -2.0, 'Earnings miss / profit drop'],
  [/\b(downgrade[ds]?|underperform|underweight|sell\s+rating|reduce\s+rating|target\s+price\s+(?:cut|lowered|slashed))/i, -1.6, 'Analyst downgrade / target cut'],
  [/\b(sebi\s+(?:order|notice|probe|ban|fine|show[- ]cause)|ed\s+raid|cbi|income\s+tax\s+raid|fraud|default|insolvency|nclt|auditor\s+resign|cfo\s+resign|ceo\s+resign|qualified\s+opinion)/i, -2.6, 'Governance / regulatory enforcement risk'],
  [/\b(usfda\s+(?:warning|observation|form\s+483|oai|import\s+alert)|ban\b|penalty|impose[ds]?\s+penalty|litigation|recall|plant\s+shutdown|fire\s+incident)/i, -1.9, 'Operational / compliance setback'],
  [/\b(block\s+deal\s+sell|promoter\s+(?:sells?|offloads?|pledg)|stake\s+sale\s+at\s+discount|qip\s+discount|rights\s+issue\s+discount|pledge[ds]?\s+shares)/i, -1.3, 'Supply overhang / promoter sale / pledge'],
  [/\b(slump[sd]?|tumble[sd]?|plunge[sd]?|crash(?:es|ed)?|sinks?|52[- ]week\s+low|falls?\s+\d+%)/i, -0.7, 'Negative market price reaction'],
];

export function scoreHeadlineText(text) {
  const clean = cleanText(text);
  if (!clean) return { score: 0, label: 'Neutral', reasons: [] };
  let score = 0;
  const reasons = [];
  for (const [rx, w, tag] of BULLISH_NEWS_RULES) {
    if (rx.test(clean)) {
      score += w;
      reasons.push(tag);
    }
  }
  for (const [rx, w, tag] of BEARISH_NEWS_RULES) {
    if (rx.test(clean)) {
      score += w;
      reasons.push(tag);
    }
  }
  const clamped = Math.max(-3, Math.min(3, score));
  const label = clamped >= 0.8 ? 'Bullish' : clamped <= -0.8 ? 'Bearish' : 'Neutral';
  return { score: Number(clamped.toFixed(2)), label, reasons: [...new Set(reasons)].slice(0, 3) };
}

export function parseGoogleNewsRss(xml, maxItems = 15) {
  if (!xml || typeof xml !== 'string') return [];
  const items = [];
  const seen = new Set();
  for (const match of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const block = match[1];
    const rawTitle = cleanText(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1]);
    if (!rawTitle) continue;
    const rawLink = cleanText(block.match(/<link>([\s\S]*?)<\/link>/i)?.[1]);
    const pubDate = cleanText(block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1]);
    const rawSource = cleanText(block.match(/<(?:source|News:Source)\b[^>]*>([\s\S]*?)<\/(?:source|News:Source)>/i)?.[1]);
    // Strip trailing " - Source Name" from Google News title when source matches
    const title = rawSource && rawTitle.endsWith(' - ' + rawSource)
      ? rawTitle.slice(0, -(rawSource.length + 3)).trim()
      : rawTitle;
    const key = title.toLowerCase().slice(0, 72);
    if (seen.has(key)) continue;
    seen.add(key);
    const ts = Date.parse(pubDate);
    const publishedIso = Number.isFinite(ts) ? new Date(ts).toISOString() : null;
    const ageDays = Number.isFinite(ts) ? Math.max(0, (Date.now() - ts) / 86400000) : null;
    const sent = scoreHeadlineText(title);
    let safeUrl = null;
    try {
      const u = new URL(rawLink);
      if (u.protocol === 'https:' || u.protocol === 'http:') safeUrl = u.href;
    } catch {}
    items.push({
      title,
      source: rawSource || 'Financial Press',
      publishedAt: pubDate || null,
      publishedIso,
      ageDays: ageDays != null ? Number(ageDays.toFixed(1)) : null,
      url: safeUrl,
      sentimentScore: sent.score,
      sentimentLabel: sent.label,
      tags: sent.reasons,
    });
    if (items.length >= maxItems) break;
  }
  return items;
}

const ddmmyyyyIst = (ms) => {
  const iso = new Date(ms + 19800000).toISOString().slice(0, 10);
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
};

export function classifyNseAnnouncements(rows, symbol, maxItems = 25) {
  if (!Array.isArray(rows)) return [];
  const seen = new Set();
  const out = [];
  for (const r of rows) {
    if (String(r?.symbol || '').toUpperCase() !== symbol) continue;
    const desc = cleanText(r.desc || 'Corporate disclosure');
    const detail = cleanText(r.attchmntText || '');
    const id = String(r.seq_id || desc + '|' + (r.sort_date || ''));
    if (seen.has(id)) continue;
    seen.add(id);
    let safeUrl = null;
    try {
      const u = new URL(r.attchmntFile || '');
      if (u.protocol === 'https:' && ['nsearchives.nseindia.com', 'archives.nseindia.com', 'www.nseindia.com', 'nsearchives.nseindia.in', 'www.nseindia.in'].includes(u.hostname)) {
        safeUrl = u.href;
      }
    } catch {}
    const fullText = `${desc} ${detail}`;
    const sent = scoreHeadlineText(fullText);
    const ts = Date.parse(String(r.sort_date || '').replace(' ', 'T') + '+05:30');
    const ageDays = Number.isFinite(ts) ? Math.max(0, (Date.now() - ts) / 86400000) : null;
    const cat = /financial\s+result|outcome\s+of\s+board/i.test(fullText)
      ? 'Results / Board'
      : /order|contract|award|loa/i.test(fullText)
        ? 'Contract / Order'
        : /transcript|presentation|investor\s+meet|analyst/i.test(fullText)
          ? 'Analyst / Presentation'
          : /action|order\s+passed|penalty|sebi|litigation/i.test(fullText)
            ? 'Regulatory / Action'
            : /dividend|bonus|split|buyback/i.test(fullText)
              ? 'Corporate Action'
              : 'Exchange Filing';
    out.push({
      id,
      category: cat,
      title: desc,
      summary: detail.slice(0, 220),
      sortDate: String(r.sort_date || ''),
      publishedAt: String(r.an_dt || r.sort_date || ''),
      ageDays: ageDays != null ? Number(ageDays.toFixed(1)) : null,
      url: safeUrl,
      sentimentScore: sent.score,
      sentimentLabel: sent.label,
      tags: sent.reasons,
    });
    if (out.length >= maxItems) break;
  }
  return out.sort((a, b) => b.sortDate.localeCompare(a.sortDate));
}

export async function fetchStockWebAndFilings(symbol, companyName = '', opts = {}) {
  const nowMs = opts.nowMs ?? Date.now();
  const cleanSym = String(symbol || '').trim().toUpperCase();
  const baseName = String(companyName || '')
    .replace(/\b(limited|ltd\.?|inc\.?|corp\.?|industries)\b/gi, '')
    .replace(/[^a-zA-Z0-9\s&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const queryTerm = baseName && baseName.length >= 3
    ? `"${baseName}" (${cleanSym} OR share OR stock OR NSE OR results) when:30d`
    : `${cleanSym} NSE share news results order when:30d`;
  const rssUrl =
    'https://news.google.com/rss/search?' +
    new URLSearchParams({ q: queryTerm, hl: 'en-IN', gl: 'IN', ceid: 'IN:en' });

  const toDate = ddmmyyyyIst(nowMs);
  const fromDate = ddmmyyyyIst(nowMs - 90 * 86400000);
  const nseUrl =
    'https://www.nseindia.com/api/corporate-announcements?' +
    new URLSearchParams({ index: 'equities', symbol: cleanSym, from_date: fromDate, to_date: toDate });

  const fetcher = opts.fetchFn || fetch;
  const managementUrl = new URL(rssUrl);
  managementUrl.searchParams.set('q', '"' + (baseName || cleanSym) + '" ("earnings call" OR transcript OR "investor presentation" OR management) when:180d');
  const [rssRes, nseRes, managementRes, methodsRes] = await Promise.allSettled([
    fetcher(rssUrl, {
      headers: { 'User-Agent': BROWSER_UA, Accept: 'application/rss+xml, application/xml, text/xml' },
      signal: AbortSignal.timeout(5500),
    }).then(async (r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return parseGoogleNewsRss(await r.text(), 15);
    }).catch(async () => {
      const alternate = new URL('https://www.bing.com/news/search');
      alternate.search = new URLSearchParams({ q: (baseName || cleanSym) + ' India stock earnings', format: 'rss', setlang: 'en-IN' });
      const r = await fetcher(alternate, { headers: { 'User-Agent': BROWSER_UA }, signal: AbortSignal.timeout(3500) });
      if (!r.ok) throw Error(`News feeds unavailable (HTTP ${r.status})`);
      const xml = await r.text();
      if (!/<rss\b/i.test(xml)) throw Error('News feed unavailable');
      return parseGoogleNewsRss(xml, 15);
    }),
    fetcher(nseUrl, {
      headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json', Referer: 'https://www.nseindia.com/' },
      signal: AbortSignal.timeout(6000),
    }).then(async (r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return classifyNseAnnouncements(await r.json(), cleanSym, 25);
    }).catch(async () => {
      const mirror = await fetcher(nseUrl.replace('www.nseindia.com/', 'www.nseindia.in/'), {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json', Referer: 'https://www.nseindia.in/' },
        signal: AbortSignal.timeout(3500),
      });
      if (!mirror.ok) throw new Error(`NSE announcements HTTP ${mirror.status}`);
      return classifyNseAnnouncements(await mirror.json(), cleanSym, 25);
    }),
    fetcher(managementUrl, { signal: AbortSignal.timeout(4500) }).then(async r => {
      if (!r.ok) throw Error('Management coverage unavailable');
      return parseGoogleNewsRss(await r.text(), 6);
    }),
    opts.methods ? opts.methods() : Promise.resolve(null),
  ]);

  const withinWindow = (items, days) => items.filter(item => {
    const stamp = Date.parse(item.publishedIso);
    return Number.isFinite(stamp) && stamp <= nowMs && stamp >= nowMs - days * 86400000;
  });
  const news = rssRes.status === 'fulfilled' ? withinWindow(rssRes.value, 30) : [];
  const filings = nseRes.status === 'fulfilled' ? nseRes.value : [];

  // Exponential decay weighting (7d half-life for news, 21d for NSE filings) -> [-1, +1]
  let wNum = 0, wDen = 0;
  let bullCount = 0, bearCount = 0;
  for (const item of news) {
    const w = Math.pow(0.5, (item.ageDays ?? 14) / 7) * (Math.abs(item.sentimentScore) > 0 ? 1.0 : 0.35);
    wNum += w * (item.sentimentScore / 3);
    wDen += w;
    if (item.sentimentScore >= 0.8) bullCount++;
    else if (item.sentimentScore <= -0.8) bearCount++;
  }
  for (const f of filings) {
    const w = Math.pow(0.5, (f.ageDays ?? 30) / 21) * (Math.abs(f.sentimentScore) > 0 ? 1.4 : 0.25);
    wNum += w * (f.sentimentScore / 3);
    wDen += w;
    if (f.sentimentScore >= 0.8) bullCount++;
    else if (f.sentimentScore <= -0.8) bearCount++;
  }

  const netSentiment = wDen > 0 ? Math.max(-1, Math.min(1, wNum / wDen)) : null;
  return {
    available: rssRes.status === 'fulfilled' || nseRes.status === 'fulfilled',
    newsAvailable: rssRes.status === 'fulfilled',
    filingsAvailable: nseRes.status === 'fulfilled',
    newsError: rssRes.status === 'rejected' ? (rssRes.reason?.message || 'News RSS unavailable') : null,
    filingsError: nseRes.status === 'rejected' ? (nseRes.reason?.message || 'NSE announcements unavailable') : null,
    netSentiment: netSentiment != null ? Number(netSentiment.toFixed(3)) : null,
    bullishCatalysts: bullCount,
    bearishHazards: bearCount,
    newsCount: news.length,
    filingsCount: filings.length,
    news,
    filings,
    management: managementRes.status === 'fulfilled' ? withinWindow(managementRes.value, 180) : null,
    methods: methodsRes.status === 'fulfilled' ? methodsRes.value : null,
    fetchedAt: new Date(nowMs).toISOString(),
  };
}

export async function findResearchMethods() {
  const json = async url => {
    const r = await fetch(url, { headers: { 'User-Agent': 'Samatva-Research/1.0', Accept: 'application/json' }, signal: AbortSignal.timeout(4500) });
    if (!r.ok) throw Error('Source unavailable');
    return r.json();
  };
  const [papers, code] = await Promise.allSettled([
    json('https://api.crossref.org/works?query.bibliographic=stock%20momentum%20India%20transaction%20costs&filter=type:journal-article&rows=3&select=title,DOI'),
    json('https://api.github.com/search/repositories?q=walk-forward+backtest+in:description+stars:%3E20&sort=stars&per_page=3'),
  ]);
  return {
    papers: papers.status === 'fulfilled' ? (papers.value.message?.items || []).filter(x => x.DOI && x.title?.[0]).map(x => ({ title:x.title[0], url:'https://doi.org/'+encodeURI(x.DOI) })) : null,
    code: code.status === 'fulfilled' ? (code.value.items || []).filter(x => /^[\w.-]+\/[\w.-]+$/.test(x.full_name)).map(x => ({ title:x.full_name, url:'https://github.com/'+x.full_name })) : null,
  };
}
