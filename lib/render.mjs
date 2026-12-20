// The page and its json, drawn from the state. Pure: state and time in, text out.

import { SERVICES, serviceNow, shareUp, shareUpDays } from './state.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;
const LONG_DAYS = 30;

// The power glyph and the tripped glyph, path for path from pushto's own
// status marks (apps/web/components/ui/power-glyph.tsx), so a state reads the
// same here as in the dashboard: lit green is up, lit straw is a missed check,
// tripped red is down, unlit is not known.
const POWER =
  'M186 156H206V236H186V156ZM176 186H186V196H176V186ZM206 186H216V196H206V186ZM156 196H166V206H156V196ZM166 196H176V206H166V196ZM176 196H186V206H176V196ZM206 196H216V206H206V196ZM216 196H226V206H216V196ZM226 196H236V206H226V196ZM146 206H156V216H146V206ZM156 206H166V216H156V206ZM166 206H176V216H166V206ZM216 206H226V216H216V206ZM226 206H236V216H226V206ZM236 206H246V216H236V206ZM146 216H156V226H146V216ZM156 216H166V226H156V216ZM226 216H236V226H226V216ZM236 216H246V226H236V216ZM136 226H146V236H136V226ZM146 226H156V236H146V226ZM236 226H246V236H236V226ZM246 226H256V236H246V226ZM136 236H146V246H136V236ZM146 236H156V246H146V236ZM236 236H246V246H236V236ZM246 236H256V246H246V236ZM136 246H146V256H136V246ZM146 246H156V256H146V246ZM236 246H246V256H236V246ZM246 246H256V256H246V246ZM136 256H146V266H136V256ZM146 256H156V266H146V256ZM236 256H246V266H236V256ZM246 256H256V266H246V256ZM146 266H156V276H146V266ZM156 266H166V276H156V266ZM226 266H236V276H226V266ZM236 266H246V276H236V266ZM146 276H156V286H146V276ZM156 276H166V286H156V276ZM166 276H176V286H166V276ZM216 276H226V286H216V276ZM226 276H236V286H226V276ZM236 276H246V286H236V276ZM156 286H166V296H156V286ZM166 286H176V296H166V286ZM176 286H186V296H176V286ZM186 286H196V296H186V286ZM196 286H206V296H196V286ZM206 286H216V296H206V286ZM216 286H226V296H216V286ZM226 286H236V296H226V286ZM176 296H186V306H176V296ZM186 296H196V306H186V296ZM196 296H206V306H196V296ZM206 296H216V306H206V296Z';
const TRIPPED = [
  [136, 176], [246, 176], [146, 186], [236, 186], [156, 196], [226, 196], [166, 206], [216, 206],
  [176, 216], [206, 216], [186, 226], [196, 226], [196, 236], [186, 236], [206, 246], [176, 246],
  [216, 256], [166, 256], [226, 266], [156, 266], [236, 276], [146, 276], [246, 286], [136, 286],
]
  .map(([x, y]) => `M${x} ${y}h10v10h-10z`)
  .join('');

const glyph = (state) => {
  const d = state === 'down' ? TRIPPED : POWER;
  return `<svg class="mark" viewBox="131 151 130 160" aria-hidden="true"><path d="${d}"/></svg>`;
};

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "dec 19, 9:05 pm utc". The page's script rewrites it into the reader's own time. */
export const utcLabel = (iso) => {
  const d = new Date(iso);
  const h = d.getUTCHours();
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${h % 12 || 12}:${m} ${h < 12 ? 'am' : 'pm'} utc`;
};

const time = (iso) => `<time datetime="${esc(iso)}">${esc(utcLabel(iso))}</time>`;

/** "100%" only when every round answered; otherwise rounded down, so 99.996% never shows as 100%. */
export const percent = (share) => {
  if (share === null) return null;
  if (share === 1) return '100%';
  return `${(Math.floor(share * 10000) / 100).toFixed(2)}%`;
};

/** "4 min", "3 h 5 min", "2 days 1 h". */
export const howLong = (ms) => {
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
  const days = Math.floor(h / 24);
  return h % 24 ? `${days} ${days === 1 ? 'day' : 'days'} ${h % 24} h` : `${days} ${days === 1 ? 'day' : 'days'}`;
};

const NOW_WORD = { up: 'up', trouble: 'missed a check', down: 'down', unknown: 'not checked yet' };

const joinNames = (names) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** The one sentence at the top. */
export const verdict = (state) => {
  if (!state.lastCheck) return 'no checks yet.';
  const by = (want) => SERVICES.filter((s) => serviceNow(state, s.key) === want);
  const down = by('down');
  const trouble = by('trouble').map((s) => s.name);
  if (down.length) {
    const verb = down.length > 1 || down[0].plural ? 'are' : 'is';
    return `${joinNames(down.map((s) => s.name))} ${verb} down.`;
  }
  if (trouble.length) return `${joinNames(trouble)} missed one check. the next one is in 5 minutes.`;
  return 'everything is up.';
};

/** The current state and numbers, for status.json and for the page. */
export const summary = (state, nowIso) => {
  const spanDays = state.firstCheck ? (Date.parse(nowIso) - Date.parse(state.firstCheck)) / DAY_MS : 0;
  return {
    checked_at: state.lastCheck,
    checks_began: state.firstCheck,
    long_window: spanDays >= LONG_DAYS ? `${LONG_DAYS} days` : state.firstCheck ? `since ${utcLabel(state.firstCheck).split(',')[0]}` : `${LONG_DAYS} days`,
    services: SERVICES.map(({ key, name }) => {
      const now = serviceNow(state, key);
      const open = state.outages.find((o) => o.service === key && o.end === null);
      return {
        key,
        name,
        now,
        down_since: open ? open.start : null,
        up_24h: shareUp(state, key, DAY_MS, nowIso),
        up_30d: shareUpDays(state, key, LONG_DAYS, nowIso),
      };
    }),
    outages: state.outages
      .filter((o) => o.end === null || Date.parse(nowIso) - Date.parse(o.end) <= LONG_DAYS * DAY_MS)
      .map((o) => ({ ...o, name: SERVICES.find((s) => s.key === o.service)?.name ?? o.service }))
      .reverse(),
  };
};

export const renderJson = (state, nowIso) => JSON.stringify(summary(state, nowIso), null, 2) + '\n';

/** `notice` is the text of notice.txt (empty when there is none); `noticeAt` its commit time. */
export const renderPage = (state, nowIso, { notice = '', noticeAt = null } = {}) => {
  const s = summary(state, nowIso);
  const worst = s.services.some((x) => x.now === 'down')
    ? 'down'
    : s.services.some((x) => x.now === 'trouble')
      ? 'trouble'
      : state.lastCheck
        ? 'up'
        : 'unknown';

  const rows = s.services
    .map((x) => {
      const p24 = percent(x.up_24h);
      const p30 = percent(x.up_30d);
      const since = x.down_since ? `<span class="since"> since ${time(x.down_since)}</span>` : '';
      return `<tr class="${x.now}">
          <th scope="row">${esc(x.name)}</th>
          <td class="now">${glyph(x.now)}<span>${NOW_WORD[x.now]}${since}</span></td>
          <td class="num">${p24 ?? '<span class="faint">not yet</span>'}</td>
          <td class="num">${p30 ?? '<span class="faint">not yet</span>'}</td>
        </tr>`;
    })
    .join('\n');

  const outages = s.outages.length
    ? `<table class="outages">
        <thead><tr><th scope="col">what</th><th scope="col">from</th><th scope="col">to</th><th scope="col" class="num">how long</th></tr></thead>
        <tbody>
        ${s.outages
          .map((o) => {
            const end = o.end ?? nowIso;
            return `<tr><th scope="row">${esc(o.name)}</th><td>${time(o.start)}</td><td>${o.end ? time(o.end) : 'still down'}</td><td class="num">${howLong(Date.parse(end) - Date.parse(o.start))}</td></tr>`;
          })
          .join('\n')}
        </tbody>
      </table>`
    : `<p class="soft">${
        s.long_window.startsWith('since')
          ? `nothing has gone down since <time class="day" datetime="${esc(state.firstCheck)}">${esc(s.long_window.slice(6))}</time>, when these checks began.`
          : `nothing went down in the last ${LONG_DAYS} days.`
      }</p>`;

  const noticeBlock = notice.trim()
    ? `<section class="notice" aria-labelledby="notice-h">
        <h2 id="notice-h">note from us${noticeAt ? `, ${time(noticeAt)}` : ''}</h2>
        ${notice
          .trim()
          .split(/\n\s*\n/)
          .map((para) => `<p>${esc(para.trim())}</p>`)
          .join('\n')}
      </section>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>pushto.host status</title>
<meta name="description" content="is pushto.host up right now? checked every 5 minutes from outside pushto.">
<meta property="og:title" content="pushto.host status">
<meta property="og:description" content="is pushto.host up right now? checked every 5 minutes from outside pushto.">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="alternate" type="application/json" href="/status.json">
<link rel="preload" href="/fonts/jersey-25-400.woff2" as="font" type="font/woff2" crossorigin>
<style>
@font-face{font-family:jersey25;src:url(/fonts/jersey-25-400.woff2) format("woff2");font-display:swap}
@font-face{font-family:inconsolata;src:url(/fonts/inconsolata-variable.woff2) format("woff2");font-weight:400 700;font-display:swap}
:root{--bg:#090a0c;--text:#e6e4de;--soft:#c4c2ba;--muted:#8b9096;--rule:rgba(230,228,222,.09);
  --up:#68da7c;--trouble:#daba68;--down:#e95460;--link:#60bad6;color-scheme:dark}
*{box-sizing:border-box;margin:0;padding:0}
html{background:var(--bg);color:var(--text);font:16px/1.5 inconsolata,ui-monospace,monospace;-webkit-text-size-adjust:100%}
main{width:fit-content;max-width:100%;margin:0 auto;padding:48px 16px 64px}
header{display:flex;align-items:center;gap:12px;margin-bottom:32px}
header img{width:32px;height:32px}
h1,h2{font-family:jersey25,inconsolata,sans-serif;font-weight:400}
h1{font-size:24px;line-height:1}
h2{font-size:20px;line-height:1.2;margin:48px 0 16px}
.verdict{font-family:jersey25,inconsolata,sans-serif;font-size:36px;line-height:1.1;max-width:20ch;margin-bottom:8px}
.verdict.up{color:var(--up)} .verdict.trouble{color:var(--trouble)} .verdict.down{color:var(--down)}
.checked{color:var(--muted);margin-bottom:32px}
.late{color:var(--trouble);margin-bottom:32px;max-width:52ch}
table{border-collapse:collapse;width:auto}
th,td{text-align:left;padding:8px 24px 8px 0;vertical-align:top;font-weight:400}
th:last-child,td:last-child{padding-right:0}
thead th{color:var(--muted)}
thead .num{white-space:normal}
tbody tr{border-top:1px solid var(--rule)}
tbody th{color:var(--text);white-space:nowrap}
.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.now{display:flex;gap:8px;align-items:flex-start}
.mark{width:13px;height:16px;flex:none;margin-top:4px;fill:currentColor}
tr.up .now{color:var(--up)} tr.up .mark{filter:drop-shadow(0 0 4px currentColor)}
tr.trouble .now{color:var(--trouble)} tr.trouble .mark{filter:drop-shadow(0 0 4px currentColor)}
tr.down .now{color:var(--down)}
tr.unknown .now{color:var(--muted)}
.faint{color:var(--muted)}
.visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.soft{color:var(--soft);max-width:52ch}
.notice{margin-bottom:32px;max-width:52ch}
.notice h2{margin:0 0 8px;color:var(--trouble)}
.notice p+p{margin-top:8px}
footer{margin-top:48px;color:var(--muted);max-width:52ch}
footer p+p{margin-top:8px}
a{color:var(--link);text-underline-offset:3px}
@media (max-width:560px){.since{display:none}}
@media (max-width:480px){.verdict{font-size:30px} th,td{padding-right:12px}}
</style>
</head>
<body>
<main>
  <header><img src="/favicon.svg" alt="" width="32" height="32"><h1>pushto.host status</h1></header>
  ${noticeBlock}
  <p class="verdict ${worst}" data-checked="${esc(state.lastCheck ?? '')}">${esc(verdict(state))}</p>
  <p class="checked">${state.lastCheck ? `last checked ${time(state.lastCheck)}` : 'the first check has not run yet.'}</p>
  <table class="services">
    <thead><tr><th scope="col"><span class="visually-hidden">service</span></th><th scope="col">now</th><th scope="col" class="num">24 hours</th><th scope="col" class="num">${s.long_window.startsWith('since') ? `since <time class="day" datetime="${esc(state.firstCheck)}">${esc(s.long_window.slice(6))}</time>` : esc(s.long_window)}</th></tr></thead>
    <tbody>
${rows}
    </tbody>
  </table>
  <h2>outages</h2>
  ${outages}
  <footer>
    <p>checked every 5 minutes from github’s servers, outside pushto, so this page stays up when pushto doesn’t. a service counts as down after two missed checks in a row.</p>
    <p>the same numbers for scripts and agents: <a href="/status.json">status.json</a>. back to <a href="https://pushto.host">pushto.host</a>.</p>
  </footer>
</main>
<script>
(() => {
  const fmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
  for (const t of document.querySelectorAll('time[datetime]')) {
    t.textContent = (t.classList.contains('day') ? day : fmt).format(new Date(t.dateTime)).toLowerCase();
  }
  // A page that stopped updating must not keep saying "everything is up".
  const v = document.querySelector('.verdict');
  const at = Date.parse(v.dataset.checked);
  const lateMin = Math.round((Date.now() - at) / 60000);
  if (at && lateMin > 20) {
    const p = document.createElement('p');
    p.className = 'late';
    p.textContent = 'this page has not been updated for ' + (lateMin < 120 ? lateMin + ' minutes' : Math.round(lateMin / 60) + ' hours') + ", so it can’t say how pushto is doing right now. everything below is from the last check.";
    v.replaceWith(p);
  }
})();
</script>
</body>
</html>
`;
};
