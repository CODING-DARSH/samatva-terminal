import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const csvPath = 'worker-src/research/eq_etfseclist.csv';
execFileSync('curl.exe', [
  '-sS', '--max-time', '10',
  '-A', 'Mozilla/5.0',
  'https://nsearchives.nseindia.com/content/equities/eq_etfseclist.csv',
  '-o', csvPath,
]);

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (q && line[i + 1] === '"') { cur += '"'; i++; }
      else q = !q;
    } else if (ch === ',' && !q) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

const lines = fs.readFileSync(csvPath, 'utf8').split(/\r?\n/).filter(Boolean);
const etfs = [];
for (let i = 1; i < lines.length; i++) {
  const cols = parseCsvLine(lines[i]);
  const sym = (cols[0] || '').toUpperCase();
  if (sym) {
    etfs.push({
      symbol: sym,
      underlying: cols[1] || '',
      assetClass: (cols[7] || '').toUpperCase() || 'EQUITY',
      key: cols[8] || '',
    });
  }
}
fs.writeFileSync('worker-src/research/nse-etfs.json', JSON.stringify(etfs));
fs.unlinkSync(csvPath);
console.log('Saved nse-etfs.json entries:', etfs.length);
