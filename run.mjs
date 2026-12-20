// One round: check, fold the result into the state, write the site.
//
//   node run.mjs <state.json> <out dir>
//
// SITE_URLS (a repository secret, so the addresses stay out of this public
// repo and its logs): our own hosted sites, one per line, for "your sites".
// NOTICE_AT: commit time of notice.txt, passed in by the workflow.
// Prints one line per service and nothing else, because this repo's logs are public.

import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { emptyState, applyRound, SERVICES } from './lib/state.mjs';
import { runRound } from './lib/probes.mjs';
import { renderPage, renderJson } from './lib/render.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const [statePath, outDir] = process.argv.slice(2);
if (!statePath || !outDir) {
  console.error('usage: node run.mjs <state.json> <out dir>');
  process.exit(2);
}

const siteUrls = (process.env.SITE_URLS ?? '').split(/\s+/).filter(Boolean);
if (siteUrls.length === 0) {
  console.error('SITE_URLS is empty: set the repository secret, or "your sites" would read as down.');
  process.exit(1);
}

let state;
try {
  state = JSON.parse(await readFile(statePath, 'utf8'));
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
  state = emptyState();
}

const results = await runRound({ siteUrls, wait });
const nowIso = new Date().toISOString();
state = applyRound(state, results, nowIso);
for (const { key, name } of SERVICES) console.log(`${name}: ${results[key] ? 'answered' : 'no answer'}`);

let notice = '';
try {
  notice = await readFile(join(here, 'notice.txt'), 'utf8');
} catch {
  // No notice.txt means nothing to say.
}

await writeFile(statePath, JSON.stringify(state) + '\n');
await mkdir(join(outDir, 'fonts'), { recursive: true });
await writeFile(join(outDir, 'index.html'), renderPage(state, nowIso, { notice, noticeAt: process.env.NOTICE_AT || null }));
await writeFile(join(outDir, 'status.json'), renderJson(state, nowIso));
for (const f of ['favicon.svg', 'fonts/jersey-25-400.woff2', 'fonts/inconsolata-variable.woff2']) {
  await copyFile(join(here, f), join(outDir, f));
}
