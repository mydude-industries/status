# status.pushto.host

Is pushto.host up right now? This repo answers that every 5 minutes, from
GitHub's machines, so the answer still arrives when pushto's own server can't
send it.

## what it checks

| on the page | asks | up when |
|---|---|---|
| pushto.host | `https://pushto.host/` and `/api/health` | the home page loads and the app says ok |
| scheduled jobs | `/api/health/tick` | the every-minute job timer ran in the last 3 minutes (read from the database) |
| your sites | a few of our own hosted sites, kept in the `SITE_URLS` secret | at least one of them answers |

A service counts as down after two missed checks in a row; one miss shows as
"missed a check". A check that fails is tried once more 10 seconds later
before it counts.

## posting a note

Put plain text in `notice.txt` on main and push. It shows at the top of the
page, dated by its commit, until you empty or delete the file. Blank lines
split paragraphs.

## where things live

- `run.mjs`: one round (check, keep, draw). `lib/`: the logic, `test/`: its tests (`node --test test/*.test.mjs`).
- the `data` branch: `state.json`, one commit that every run amends.
- `uptime.json` on main: share of checks answered, per service, per finished utc day.
- `status.json` on the site: the page's numbers for scripts and agents.

Fonts are Jersey 25 and Inconsolata, both under the SIL Open Font License.
