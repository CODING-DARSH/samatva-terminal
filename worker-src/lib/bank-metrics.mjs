/**
 * Bank & Financial Institution Disclosure Parser
 * Extracts reported ratios cleanly from Screener/filing key-value HTML/tables.
 * Returns null whenever a disclosure is genuinely absent — never fabricates values.
 */

const plain = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim();
const numeric = (s) => {
  const m = String(s || '').replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  return m && Number.isFinite(Number(m[0])) ? Number(m[0]) : null;
};

const LABEL_MAP = [
  ['nim', ['Net interest margin', 'NIM %', 'NIM']],
  ['credit', ['Credit cost', 'Credit Cost %']],
  ['coverage', ['Provision coverage', 'Provision Coverage Ratio', 'PCR %', 'PCR']],
  ['gnpa', ['Gross NPA %', 'Gross NPA', 'GNPA %', 'GNPA']],
  ['nnpa', ['Net NPA %', 'Net NPA', 'NNPA %', 'NNPA']],
  ['casa', ['CASA %', 'CASA Ratio', 'CASA']],
  ['crar', ['CRAR %', 'CRAR', 'Capital Adequacy Ratio', 'Capital Adequacy', 'CAR %', 'CAR']],
  ['costToIncome', ['Cost to income', 'Cost-to-Income %', 'Cost / Income']],
  ['slippage', ['Slippage ratio', 'Slippages %', 'Slippage %']],
  ['loanGrowth', ['Advances growth', 'Loan growth', 'Advances YoY']],
  ['depositGrowth', ['Deposits growth', 'Deposit growth', 'Deposits YoY']],
];

function findValue(rowsMap, aliases) {
  for (const alias of aliases) {
    const key = alias.toLowerCase();
    for (const [label, val] of rowsMap.entries()) {
      if (label === key || label.startsWith(key)) {
        if (val !== null) return val;
      }
    }
  }
  return null;
}

export function parseBankDisclosures(bankPage = '', annualHtml = '', ratiosTable = null) {
  const map = new Map();
  const collect = (html) => {
    for (const m of String(html || '').matchAll(/<div class="lv">\s*<span>([^<]+)<\/span>\s*<b>([^<]*)<\/b>/gi)) {
      const k = plain(m[1]).toLowerCase();
      const v = numeric(m[2]);
      if (k && v !== null && !map.has(k)) map.set(k, v);
    }
    for (const m of String(html || '').matchAll(/<li\b[^>]*>[\s\S]*?<span class="name">([\s\S]*?)<\/span>[\s\S]*?<span class="number">([^<]+)<\/span>[\s\S]*?<\/li>/gi)) {
      const k = plain(m[1]).toLowerCase();
      const v = numeric(m[2]);
      if (k && v !== null && !map.has(k)) map.set(k, v);
    }
  };
  collect(bankPage);
  collect(annualHtml);

  // Also check quarterly/annual Screener table rows for Gross NPA % / Net NPA %
  if (ratiosTable && Array.isArray(ratiosTable.periods)) {
    for (const [field, rowNames] of [['gnpa', ['Gross NPA %', 'GNPA %']], ['nnpa', ['Net NPA %', 'NNPA %']], ['casa', ['CASA %']], ['crar', ['CRAR %', 'Capital Adequacy %']]]) {
      if (findValue(map, [field, ...rowNames]) !== null) continue;
      for (const rn of rowNames) {
        for (const period of [...ratiosTable.periods].reverse()) {
          const val = ratiosTable.number?.(rn, period);
          if (Number.isFinite(val)) { map.set(rn.toLowerCase(), val); break; }
        }
      }
    }
  }

  const out = {};
  const available = [];
  const missing = [];
  for (const [key, aliases] of LABEL_MAP) {
    const val = findValue(map, aliases);
    out[key] = val;
    if (val !== null) available.push(key);
    else missing.push(key);
  }
  return { metrics: out, availableKeys: available, missingKeys: missing };
}
