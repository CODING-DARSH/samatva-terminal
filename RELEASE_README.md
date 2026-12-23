# EQUORA release snapshot

This snapshot includes the Cloudflare Worker, public frontend, research modules, tests, and supporting reports. The public asset directory is `hosted-assets`. `dist/worker.js` is the prebuilt Worker specified in `wrangler.jsonc`.

## Rebuild and test

Run from this directory with Node.js and npm.

```shell
npm ci --prefix builder
npm install --prefix worker-src --no-save fast-xml-parser@5.12.0
node build_all.mjs
node --test --test-concurrency=2 "tests/*.test.mjs" "verify_*.test.mjs"
```

The integration suite queries Yahoo Finance for public NSE history. Older browser checks under `scripts` reference the original development machine’s Playwright and Chrome installation paths. `SINGULARITY_REPORT.md` records the locally verified Trade Planner and Lab work. `historical-reports` preserves prior release verification and research.
