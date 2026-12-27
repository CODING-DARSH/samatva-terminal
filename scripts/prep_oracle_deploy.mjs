import fs from 'node:fs';
import zlib from 'node:zlib';

const { manifest } = JSON.parse(fs.readFileSync('asset_manifest.json', 'utf8'));
fs.writeFileSync('manifest_only.json', JSON.stringify(manifest));

const workerBuf = fs.readFileSync('dist/worker.js');
const gzB64 = zlib.gzipSync(workerBuf, { level: 9 }).toString('base64');
const chunkSize = 20000;
const chunks = [];
for (let i = 0; i < gzB64.length; i += chunkSize) {
  chunks.push(gzB64.slice(i, i + chunkSize));
}
fs.rmSync('deploy_chunks', { recursive: true, force: true });
fs.mkdirSync('deploy_chunks', { recursive: true });
chunks.forEach((c, idx) => fs.writeFileSync(`deploy_chunks/w_${idx}.txt`, c));
console.log(JSON.stringify({
  manifestBytes: fs.statSync('manifest_only.json').size,
  manifestCount: Object.keys(manifest).length,
  workerBytes: workerBuf.length,
  gzB64Length: gzB64.length,
  chunkCount: chunks.length,
}));
