import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const esbuild = require('./builder/node_modules/esbuild');

const assetsDir = path.resolve('hosted-assets');
const workerSrc = path.resolve('worker-src');
// Only the decorative sign-in layer is public. The workspace remains behind the session check.
const welcome = await esbuild.build({entryPoints:[path.join(workerSrc,'public','signin-visual.js')],bundle:true,format:'iife',minify:true,write:false,target:'es2021'});
fs.writeFileSync(path.join(workerSrc,'lib','signin-visual.json'),JSON.stringify(welcome.outputFiles[0].text));
const terminalStyles = ['abyss-tokens.css', 'abyss-shell.css', 'abyss-workspaces.css', 'terminal-shell.css', 'modular-desk.css', 'workbench.css', 'market-desk.css', 'workspace-layout.css'];
const css = terminalStyles.map(file => fs.readFileSync(path.join(assetsDir, file), 'utf8')).join('\n');
const sheet = await esbuild.transform(css, { loader: 'css', minify: true, target: ['chrome91','safari15','firefox90'] });
// Preserve the cascade and relative URL base while serving a single authenticated stylesheet.
const overlays=['terminal-tables.css','reading.css','chart-coach.css','decision-review.css','company-research.css','research-lab.css','samatva-surface.css','audit.css','signal.css','s2p-ui.css','derivatives-compounder.css','signature-ui.css'];
const extraCssRaw=overlays.map(file=>fs.readFileSync(path.join(assetsDir,file),'utf8').replace(/^\uFEFF/,'')).join('\n');
const extraSheet = await esbuild.transform(extraCssRaw, { loader: 'css', minify: true, target: ['chrome91','safari15','firefox90'] });
fs.writeFileSync(path.join(assetsDir, 'market.bundle.css'), sheet.code+'\n'+extraSheet.code);
const distDir = path.resolve('dist');
fs.mkdirSync(distDir, { recursive: true });

fs.copyFileSync(path.join(workerSrc, 'public', 'upstox-wire.js'), path.join(assetsDir, 'upstox-wire.js'));

const rootPlugin = {
  name: 'root-slash-and-lib',
  setup(b) {
    b.onResolve({ filter: /^\// }, args => ({ path: path.join(assetsDir, args.path.slice(1)) }));
    b.onResolve({ filter: /^\.\.\/lib\// }, args => ({ path: path.join(workerSrc, 'lib', args.path.slice('../lib/'.length)) }));
  }
};

const bundlePath = path.join(assetsDir, 'workspace.bundle.js');
const chunksDir = path.join(assetsDir, 'chunks');
fs.rmSync(chunksDir, { recursive: true, force: true });
await esbuild.build({
  entryPoints: { 'workspace.bundle': path.join(assetsDir, 'app.js') },
  bundle: true,
  minify: true,
  splitting: true,
  format: 'esm',
  target: ['es2021', 'chrome91', 'safari15', 'firefox90'],
  plugins: [rootPlugin],
  outdir: assetsDir,
  entryNames: '[name]',
  chunkNames: 'chunks/[name]-[hash]'
});

const workerBundlePath = path.join(assetsDir, 'compute-worker.bundle.js');
await esbuild.build({
  entryPoints: [path.join(assetsDir, 'compute-worker.js')],
  bundle: true,
  minify: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2021', 'chrome91', 'safari15', 'firefox90'],
  plugins: [rootPlugin],
  outfile: workerBundlePath
});

const fileHash = rel => crypto.createHash('sha256').update(fs.readFileSync(path.join(assetsDir, rel))).digest('hex').slice(0, 12);
const bundleBuf = fs.readFileSync(bundlePath);
const workerBuf = fs.readFileSync(workerBundlePath);
const hash12 = fileHash('workspace.bundle.js');
const workerHash12 = fileHash('compute-worker.bundle.js');
const indexPath = path.join(assetsDir, 'index.html');
const idxHtml = fs.readFileSync(indexPath, 'utf8');
let updatedIdx = idxHtml
  .replace(/\/workspace\.bundle\.js(?:\?v=[a-z0-9._-]+)?/, '/workspace.bundle.js?v=' + hash12)
  .replace(/\/compute-worker\.bundle\.js(?:\?v=[a-z0-9._-]+)?/, '/compute-worker.bundle.js?v=' + workerHash12);
for (const asset of ['market.bundle.css', 'startup.js', 'manifest.webmanifest']) {
  const escaped = asset.replace('.', '\\.');
  updatedIdx = updatedIdx.replace(new RegExp(`/${escaped}(?:\\?v=[a-z0-9._-]+)?`), `/${asset}?v=${fileHash(asset)}`);
}
fs.writeFileSync(indexPath, updatedIdx);

const nodeBuiltinShim = {
  name: 'node-builtin-esm',
  setup(b) {
    b.onResolve({ filter: /^node:crypto$/ }, args => args.namespace==='node-crypto-shim'
      ? { path: 'node:crypto', external: true }
      : { path: 'node:crypto', namespace: 'node-crypto-shim' });
    b.onLoad({ filter: /.*/, namespace: 'node-crypto-shim' }, () => ({
      contents: "import * as m from 'node:crypto'; export default m; export * from 'node:crypto';",
      loader: 'js',
      resolveDir: process.cwd()
    }));
  }
};

const workerOut = path.join(distDir, 'worker.js');
await esbuild.build({
  entryPoints: [path.join(workerSrc, 'worker.mjs')],
  bundle: true,
  minify: true,
  format: 'esm',
  platform: 'node',
  plugins: [nodeBuiltinShim],
  outfile: workerOut
});

const privateOut = path.join(distDir, 'private.js');
await esbuild.build({
  entryPoints: [path.join(workerSrc, 'private-entry.mjs')],
  bundle: true,
  minify: true,
  format: 'esm',
  platform: 'node',
  plugins: [nodeBuiltinShim],
  outfile: privateOut
});
const privateCode = fs.readFileSync(privateOut, 'utf8');
for (const key of ['private_broker_link', 'filing-watch', 'Conflicting daily bars', 'Conflicting intraday bars']) {
  if (!privateCode.includes(key)) throw new Error('dist/private.js missing expected marker: ' + key);
}

const chunkFiles = fs.existsSync(chunksDir) ? fs.readdirSync(chunksDir).filter(f => f.endsWith('.js')) : [];
const allClientCode = [
  bundleBuf.toString('utf8'),
  ...chunkFiles.map(f => fs.readFileSync(path.join(chunksDir, f), 'utf8'))
].join('\n');
const chunkBytes = chunkFiles.reduce((s, f) => s + fs.statSync(path.join(chunksDir, f)).size, 0);

console.log('Built workspace.bundle.js:', bundleBuf.length, 'bytes, hash:', hash12);
console.log('Built compute-worker.bundle.js:', workerBuf.length, 'bytes, hash:', workerHash12);
console.log('Built ESM chunks:', chunkFiles.length, 'files,', chunkBytes, 'bytes');
console.log('Updated index.html:', idxHtml !== updatedIdx);
console.log('Built dist/worker.js:', fs.statSync(workerOut).size, 'bytes');
console.log('Built dist/private.js:', fs.statSync(privateOut).size, 'bytes');
console.log('Contains 5-level imb.:', allClientCode.includes('5-level imb.'));
console.log('Contains stochRsiK:', allClientCode.includes('stochRsiK'));
