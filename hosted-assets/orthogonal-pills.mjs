/**
 * Orthogonal 3-Pill Research Classification (RS | Timing | Regime)
 * Keeps stock selection quality, entry timing, and market environment strictly separate.
 */

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

export function classifyOrthogonal({ rs63Pct = null, rs126Pct = null, setupClass = '', vcpStage = '', extended = false, regimeState = '' } = {}) {
  // 1. Relative Strength / Stock Quality
  let rs = { label: 'RS n/a', tone: '' };
  const refRs = finite(rs126Pct) ? rs126Pct : finite(rs63Pct) ? rs63Pct : null;
  if (refRs != null) {
    if (refRs >= 15) rs = { label: 'Strong RS', tone: 'good' };
    else if (refRs > 0) rs = { label: 'Positive RS', tone: 'good' };
    else if (refRs > -8) rs = { label: 'Neutral RS', tone: 'warn' };
    else rs = { label: 'Weak RS', tone: 'bad' };
  }

  // 2. Entry Timing / Structure
  const sc = String(setupClass || '').toUpperCase();
  const vs = String(vcpStage || '').toLowerCase();
  let timing = { label: 'Developing', tone: '' };
  if (sc.includes('FAILED') || sc.includes('TRAP') || sc.includes('INVALID')) timing = { label: 'Failed', tone: 'bad' };
  else if (extended || sc.includes('EXTENDED')) timing = { label: 'Extended', tone: 'warn' };
  else if (sc.includes('PULLBACK_RECLAIM') || sc.includes('PULLBACK')) timing = { label: 'Healthy Pullback', tone: 'good' };
  else if (sc.includes('CONFIRMED_EARLY_BREAKOUT') || sc.includes('STAGE1_BASE_BREAKOUT') || vs.includes('confirmed')) timing = { label: 'Pivot Break', tone: 'good' };
  else if (sc.includes('COIL') || vs.includes('dry') || vs.includes('coil')) timing = { label: 'Coiling', tone: 'warn' };
  else if (sc === 'NO_SETUP_CHOP') timing = { label: 'No Setup', tone: '' };

  // 3. Market Regime Gate
  const rg = String(regimeState || '').toUpperCase();
  let regime = { label: 'Unknown', tone: '' };
  if (rg === 'RISK_ON' || rg === 'OPEN' || rg === 'POSITIVE' || rg === 'BULL') regime = { label: 'Open', tone: 'good' };
  else if (rg === 'CAUTIOUS' || rg === 'SELECTIVE' || rg === 'MIXED') regime = { label: 'Selective', tone: 'warn' };
  else if (rg === 'DEFENSIVE' || rg === 'CLOSED' || rg === 'RISK_OFF' || rg === 'BEAR') regime = { label: 'Defensive', tone: 'bad' };

  return { rs, timing, regime };
}

export function renderOrthogonalPills(input, escFn = (s) => String(s ?? '')) {
  const { rs, timing, regime } = classifyOrthogonal(input);
  const pill = (p, title) => `<span class="pill ${p.tone}" title="${escFn(title)}">${escFn(p.label)}</span>`;
  return `<span class="orth-pills" style="display:inline-flex;flex-wrap:wrap;gap:4px">${pill(rs, 'Relative strength vs benchmark')}${pill(timing, 'Setup timing state')}${pill(regime, 'Broad market regime gate')}</span>`;
}
