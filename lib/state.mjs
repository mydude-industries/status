// What the status page knows, and how one round of checks changes it.
//
// Everything here is pure: no network, no clock, no files. run.mjs hands in
// the round's results and the time; render.mjs reads what comes out.

/** The services, in the order the page lists them. */
export const SERVICES = [
  { key: 'site', name: 'pushto.host', plural: false },
  { key: 'jobs', name: 'scheduled jobs', plural: true },
  { key: 'sites', name: 'your sites', plural: true },
];

/** One failed round is a blip. Two in a row is an outage (the same grace pushto pulse gives). */
export const DOWN_AFTER_FAILED_ROUNDS = 2;

/** Rounds kept one by one, for the 24 hour column. */
export const SAMPLES_KEPT_MS = 48 * 60 * 60 * 1000;

/** Days and outages kept for the long column and the list. */
export const DAYS_KEPT = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

export const emptyState = () => ({
  version: 1,
  firstCheck: null,
  lastCheck: null,
  samples: [],
  days: {},
  outages: [],
  failedRounds: Object.fromEntries(SERVICES.map((s) => [s.key, 0])),
  firstFailAt: Object.fromEntries(SERVICES.map((s) => [s.key, null])),
});

const dayOf = (iso) => iso.slice(0, 10);

/**
 * Fold one round into the state. `results` maps each service key to true
 * (answered) or false (did not). Returns a new state; the old one is untouched.
 */
export const applyRound = (prev, results, nowIso) => {
  const state = structuredClone(prev);
  state.firstCheck ??= nowIso;
  state.lastCheck = nowIso;

  const sample = { t: nowIso, r: {} };
  for (const { key } of SERVICES) {
    const ok = results[key] === true;
    sample.r[key] = ok ? 1 : 0;

    const day = (state.days[dayOf(nowIso)] ??= {});
    const tally = (day[key] ??= [0, 0]);
    tally[1] += 1;
    if (ok) tally[0] += 1;

    if (ok) {
      // An outage ends at the first round that answers again.
      const open = state.outages.find((o) => o.service === key && o.end === null);
      if (open) open.end = nowIso;
      state.failedRounds[key] = 0;
      state.firstFailAt[key] = null;
    } else {
      state.failedRounds[key] += 1;
      state.firstFailAt[key] ??= nowIso;
      // It became an outage this round: it started at the first failed round.
      if (state.failedRounds[key] === DOWN_AFTER_FAILED_ROUNDS) {
        state.outages.push({ service: key, start: state.firstFailAt[key], end: null });
      }
    }
  }
  state.samples.push(sample);

  const now = Date.parse(nowIso);
  state.samples = state.samples.filter((s) => now - Date.parse(s.t) <= SAMPLES_KEPT_MS);
  const oldestDay = dayOf(new Date(now - DAYS_KEPT * DAY_MS).toISOString());
  for (const d of Object.keys(state.days)) if (d < oldestDay) delete state.days[d];
  state.outages = state.outages.filter(
    (o) => o.end === null || now - Date.parse(o.end) <= DAYS_KEPT * DAY_MS,
  );
  return state;
};

/** 'up' | 'trouble' (one failed round) | 'down' | 'unknown' (never checked). */
export const serviceNow = (state, key) => {
  if (!state.lastCheck) return 'unknown';
  const n = state.failedRounds[key] ?? 0;
  if (n === 0) return 'up';
  return n >= DOWN_AFTER_FAILED_ROUNDS ? 'down' : 'trouble';
};

/** Share of rounds that answered in the last `ms`, or null with no rounds. */
export const shareUp = (state, key, ms, nowIso) => {
  const now = Date.parse(nowIso);
  const inWindow = state.samples.filter((s) => now - Date.parse(s.t) <= ms);
  if (inWindow.length === 0) return null;
  return inWindow.reduce((a, s) => a + s.r[key], 0) / inWindow.length;
};

/** Share of rounds that answered over the last `days` days (by utc day), or null. */
export const shareUpDays = (state, key, days, nowIso) => {
  const oldest = dayOf(new Date(Date.parse(nowIso) - (days - 1) * DAY_MS).toISOString());
  let ok = 0;
  let total = 0;
  for (const [d, tallies] of Object.entries(state.days)) {
    if (d < oldest || !tallies[key]) continue;
    ok += tallies[key][0];
    total += tallies[key][1];
  }
  return total === 0 ? null : ok / total;
};
