// How each service is asked whether it is up. Each probe gets `fetchUrl`
// (a fetch that times out) so tests can hand in a fake one.

export const TIMEOUT_MS = 15_000;
export const RETRY_AFTER_MS = 10_000;

const APEX = 'https://pushto.host';
const UA = 'pushto-status (+https://status.pushto.host)';

export const timedFetch = async (url) => {
  const res = await fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'user-agent': UA, 'cache-control': 'no-cache' },
  });
  let body = '';
  try {
    body = await res.text();
  } catch {
    // A body that breaks off mid-way still told us the status code.
  }
  return { status: res.status, body };
};

const answers = async (fetchUrl, url, accept) => {
  try {
    return accept(await fetchUrl(url));
  } catch {
    return false;
  }
};

const isOkOrRedirect = (r) => r.status >= 200 && r.status < 400;
const jsonField = (r, field, want) => {
  try {
    return JSON.parse(r.body)[field] === want;
  } catch {
    return false;
  }
};

/**
 * site: the home page loads and the app's own health answer says ok.
 * jobs: the every-minute job timer ran in the last three minutes
 *       (that answer is read from the database, so it also needs the database).
 * sites: at least one of our own hosted sites answers. One project going down
 *        is that project's trouble; none of them answering is the platform's.
 */
export const PROBES = {
  site: async (fetchUrl) =>
    (await answers(fetchUrl, `${APEX}/`, isOkOrRedirect)) &&
    (await answers(fetchUrl, `${APEX}/api/health`, (r) => r.status === 200 && jsonField(r, 'status', 'ok'))),
  jobs: (fetchUrl) =>
    answers(fetchUrl, `${APEX}/api/health/tick`, (r) => r.status === 200 && jsonField(r, 'ok', true)),
  sites: async (fetchUrl, siteUrls) => {
    for (const url of siteUrls) if (await answers(fetchUrl, url, isOkOrRedirect)) return true;
    return false;
  },
};

/**
 * One round: every probe, and a second try after a pause for any that failed,
 * so a dropped packet on the checker's side does not count against pushto.
 */
export const runRound = async ({ fetchUrl = timedFetch, siteUrls, wait }) => {
  const once = async () =>
    Object.fromEntries(
      await Promise.all(
        Object.entries(PROBES).map(async ([key, probe]) => [key, await probe(fetchUrl, siteUrls)]),
      ),
    );
  const first = await once();
  if (Object.values(first).every(Boolean)) return first;
  await wait(RETRY_AFTER_MS);
  const second = await once();
  return Object.fromEntries(Object.keys(first).map((k) => [k, first[k] || second[k]]));
};
