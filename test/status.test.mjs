import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, applyRound, serviceNow, shareUp, shareUpDays, SAMPLES_KEPT_MS } from '../lib/state.mjs';
import { verdict, percent, howLong, renderPage, summary, utcLabel } from '../lib/render.mjs';
import { runRound } from '../lib/probes.mjs';

const ALL_UP = { site: true, jobs: true, sites: true };
const at = (min) => new Date(Date.UTC(2026, 11, 19, 21, 0) + min * 60000).toISOString();

const rounds = (list, start = emptyState()) =>
  list.reduce((s, [min, r]) => applyRound(s, r, at(min)), start);

test('one failed round is a missed check, not an outage', () => {
  const s = rounds([[0, ALL_UP], [5, { ...ALL_UP, sites: false }]]);
  assert.equal(serviceNow(s, 'sites'), 'trouble');
  assert.equal(s.outages.length, 0);
  assert.equal(verdict(s), 'your sites missed one check. the next one is in 5 minutes.');
});

test('two failed rounds in a row are an outage that began at the first one', () => {
  const s = rounds([[0, ALL_UP], [5, { ...ALL_UP, jobs: false }], [10, { ...ALL_UP, jobs: false }]]);
  assert.equal(serviceNow(s, 'jobs'), 'down');
  assert.deepEqual(s.outages, [{ service: 'jobs', start: at(5), end: null }]);
  assert.equal(verdict(s), 'scheduled jobs are down.');
});

test('an outage ends at the first round that answers, and only one is opened per outage', () => {
  const down = { ...ALL_UP, site: false };
  const s = rounds([[0, down], [5, down], [10, down], [15, down], [20, ALL_UP]]);
  assert.deepEqual(s.outages, [{ service: 'site', start: at(0), end: at(20) }]);
  assert.equal(serviceNow(s, 'site'), 'up');
  assert.equal(verdict(s), 'everything is up.');
});

test('a blip between good rounds never opens an outage', () => {
  const s = rounds([[0, ALL_UP], [5, { ...ALL_UP, site: false }], [10, ALL_UP], [15, { ...ALL_UP, site: false }]]);
  assert.equal(s.outages.length, 0);
});

test('pushto.host alone is down reads "is"', () => {
  const s = rounds([[0, { ...ALL_UP, site: false }], [5, { ...ALL_UP, site: false }]]);
  assert.equal(verdict(s), 'pushto.host is down.');
});

test('several services down read as one sentence', () => {
  const none = { site: false, jobs: false, sites: false };
  const s = rounds([[0, none], [5, none]]);
  assert.equal(verdict(s), 'pushto.host, scheduled jobs and your sites are down.');
});

test('the 24 hour share counts rounds, and old rounds fall away', () => {
  const s = rounds([[0, ALL_UP], [5, { ...ALL_UP, site: false }], [10, ALL_UP], [15, ALL_UP]]);
  assert.equal(shareUp(s, 'site', 24 * 3600e3, at(15)), 0.75);
  const later = applyRound(s, ALL_UP, new Date(Date.parse(at(15)) + SAMPLES_KEPT_MS + 60000).toISOString());
  assert.equal(later.samples.length, 1);
  assert.equal(shareUpDays(later, 'site', 30, later.lastCheck), 4 / 5);
});

test('nothing checked yet says so instead of a number', () => {
  const s = emptyState();
  assert.equal(serviceNow(s, 'site'), 'unknown');
  assert.equal(shareUp(s, 'site', 1, at(0)), null);
  assert.equal(verdict(s), 'no checks yet.');
});

test('percent never rounds a miss up to 100%', () => {
  assert.equal(percent(1), '100%');
  assert.equal(percent(0.99999), '99.99%');
  assert.equal(percent(0.5), '50.00%');
  assert.equal(percent(null), null);
});

test('durations read the way people say them', () => {
  assert.equal(howLong(20 * 1000), '1 min');
  assert.equal(howLong(28 * 60000), '28 min');
  assert.equal(howLong(185 * 60000), '3 h 5 min');
  assert.equal(howLong(180 * 60000), '3 h');
  assert.equal(howLong(25 * 3600e3), '1 day 1 h');
});

test('the long column says "since" until 30 days of checks exist', () => {
  const s = rounds([[0, ALL_UP]]);
  assert.equal(summary(s, at(0)).long_window, 'since dec 19');
  assert.equal(utcLabel(at(5)), 'dec 19, 9:05 pm utc');
});

test('the page carries no em dash, no all-caps word and no outside script', () => {
  const down = { ...ALL_UP, jobs: false };
  const s = rounds([[0, down], [5, down], [10, ALL_UP]]);
  const html = renderPage(s, at(10), { notice: 'we are moving servers tonight.\n\nback by 10 pm.', noticeAt: at(1) });
  assert.ok(!html.includes('—'), 'no em dash');
  assert.ok(!/<script[^>]+src=/.test(html), 'no outside script');
  const text = html.replace(/<style>[\s\S]*?<\/style>|<script>[\s\S]*?<\/script>|<[^>]+>/g, ' ');
  assert.ok(!/\b[A-Z]{2,}\b/.test(text.replace(/\bUTC\b/g, '')), 'no all-caps words in the copy');
  assert.match(html, /note from us/);
  assert.match(html, /scheduled jobs<\/th>/);
});

test('a round retries what failed, once, and keeps a second-try answer', async () => {
  let calls = 0;
  const flaky = async (url) => {
    calls += 1;
    if (url.endsWith('/api/health/tick') && calls < 5) throw new Error('reset');
    if (url.endsWith('/api/health/tick')) return { status: 200, body: '{"ok":true,"tick_age_s":12}' };
    if (url.endsWith('/api/health')) return { status: 200, body: '{"status":"ok"}' };
    return { status: 200, body: '' };
  };
  let waited = 0;
  const r = await runRound({ fetchUrl: flaky, siteUrls: ['https://a.example/'], wait: async (ms) => (waited = ms) });
  assert.deepEqual(r, ALL_UP);
  assert.equal(waited, 10000);
});

test('your sites is up when any one of our sites answers', async () => {
  const fetchUrl = async (url) => {
    if (url.startsWith('https://dead.')) return { status: 503, body: '' };
    if (url.endsWith('/api/health/tick')) return { status: 503, body: '{"ok":false,"tick_age_s":900}' };
    if (url.endsWith('/api/health')) return { status: 200, body: '{"status":"ok"}' };
    return { status: 200, body: '' };
  };
  const r = await runRound({ fetchUrl, siteUrls: ['https://dead.example/', 'https://live.example/'], wait: async () => {} });
  assert.deepEqual(r, { site: true, jobs: false, sites: true });
});
