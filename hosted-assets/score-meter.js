/**
 * Unified 0–100 Samatva Benchmark Meter — strict all-aspects completeness gating.
 * Maps evaluated aspect statuses onto one layman-friendly benchmark bar:
 *   80–100 EXCELLENT (green) · 60–79 GOOD (green) · 40–59 AVERAGE / MIXED (amber) · 0–39 WEAK (red)
 * By default (requireAll=true), a score is withheld as INCOMPLETE whenever any required aspect
 * is missing/unavailable — so a stock NEVER gets a misleading 100/100 from partial data.
 * Structurally inapplicable items (e.g. cash-only F&O or Bank D/E) should pass status 'exempt'.
 */
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function scoreChecks(items = [], { requireAll = true } = {}) {
  let clear = 0, watch = 0, high = 0, na = 0, exempt = 0, pts = 0;
  const missing = [];
  for (let i = 0; i < items.length; i++) {
    const entry = items[i];
    const isObj = entry && typeof entry === 'object';
    const raw = isObj ? entry.status : entry;
    const label = isObj && entry.label ? String(entry.label) : `Aspect ${i + 1}`;
    const st = String(raw || '').toLowerCase();
    if (st === 'clear' || st === 'pass' || st === 'good') { clear++; pts += 100; }
    else if (st === 'watch' || st === 'warn' || st === 'partial' || st === 'mixed') { watch++; pts += 50; }
    else if (st === 'high' || st === 'fail' || st === 'bad' || st === 'red') { high++; pts += 0; }
    else if (st === 'exempt' || st === 'info') { exempt++; }
    else { na++; missing.push(label); }
  }
  const available = clear + watch + high;
  const requiredTotal = available + na;
  if (!available) {
    return {
      score: null, band: 'na', label: 'INSUFFICIENT DATA', cls: '',
      meaning: 'Not enough verified aspects yet to score this stock fairly.',
      clear, watch, high, na, exempt, available, requiredTotal, missing, total: items.length,
    };
  }
  if (requireAll && na > 0) {
    return {
      score: null, band: 'incomplete', label: `INCOMPLETE (${available}/${requiredTotal})`, cls: 'warn',
      meaning: `Score withheld until all aspects are evaluated. Missing: ${missing.slice(0, 4).join(', ')}${missing.length > 4 ? ` +${missing.length - 4} more` : ''}.`,
      clear, watch, high, na, exempt, available, requiredTotal, missing, total: items.length,
    };
  }
  const score = Math.round(pts / available);
  let band = 'weak', label = 'WEAK / CAUTION', cls = 'bad', meaning = 'Doing poorly across evaluated aspects — high caution before acting.';
  if (score >= 80) {
    band = 'excellent'; label = 'EXCELLENT'; cls = 'good';
    meaning = 'Strong alignment across all evaluated aspects — high research quality.';
  } else if (score >= 60) {
    band = 'good'; label = 'GOOD'; cls = 'good';
    meaning = 'Doing well overall — only minor watch item(s) to verify.';
  } else if (score >= 40) {
    band = 'average'; label = 'AVERAGE / MIXED'; cls = 'warn';
    meaning = 'Partial pass — neither clearly strong nor weak; review flagged items.';
  }
  return { score, band, label, cls, meaning, clear, watch, high, na, exempt, available, requiredTotal, missing, total: items.length };
}

export function renderScoreMeter(res, heading = 'Samatva Benchmark Score', note = '') {
  if (!res || res.score === null) {
    const isInc = res?.band === 'incomplete';
    return `<div class="sm-meter ${isInc ? 'sm-average' : ''}" role="region" aria-label="${esc(heading)}: ${esc(res?.label || 'Insufficient data')}">
      <div class="sm-head">
        <div class="sm-title-wrap">
          <small>${esc(heading)}</small>
          <div class="sm-score-line"><strong>—</strong><span>/ 100</span><span class="pill ${esc(res?.cls || '')}">${esc(res?.label || 'INSUFFICIENT DATA')}</span></div>
        </div>
        ${res?.requiredTotal ? `<div class="sm-counts">${res.available}/${res.requiredTotal} aspects ready · ${res.clear} strong · ${res.watch} watch · ${res.high} weak</div>` : ''}
      </div>
      <p class="sm-meaning">${esc(res?.meaning || 'All required aspects must be evaluated before scoring.')}</p>
    </div>`;
  }
  const pos = Math.max(2, Math.min(98, res.score));
  const counts = `${res.available}/${res.requiredTotal} evaluated · ${res.clear} strong · ${res.watch} watch · ${res.high} weak` + (res.exempt ? ` · ${res.exempt} exempt` : '');
  return `<div class="sm-meter sm-${esc(res.band)}" role="region" aria-label="${esc(heading)}: ${res.score} out of 100, ${esc(res.label)}">
    <div class="sm-head">
      <div class="sm-title-wrap">
        <small>${esc(heading)}</small>
        <div class="sm-score-line"><strong>${res.score}</strong><span>/ 100</span><span class="pill ${esc(res.cls)}">${esc(res.label)}</span></div>
      </div>
      <div class="sm-counts">${esc(counts)}</div>
    </div>
    <div class="sm-track" aria-hidden="true">
      <div class="sm-seg weak"><span>0–39 Weak</span></div>
      <div class="sm-seg avg"><span>40–59 Mixed</span></div>
      <div class="sm-seg good"><span>60–79 Good</span></div>
      <div class="sm-seg exc"><span>80–100 Excellent</span></div>
      <i class="sm-marker" style="left:${pos}%"></i>
    </div>
    <p class="sm-meaning">${esc(res.meaning)}${note ? ` <span class="sm-note">${esc(note)}</span>` : ''}</p>
  </div>`;
}
