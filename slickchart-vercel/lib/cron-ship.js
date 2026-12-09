// The logic of api/cron-ship.js, kept free of the database so it can be tested on its own.
// See that file for why it exists and what GitHub's docs require.

const REPO = 'slickchart/slickchart';
const WORKFLOW = 'deploy-at-2am.yml';

// Hour of the day in Pacific time (handles daylight saving).
export function pacificHour(now) {
  const h = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' }).format(new Date(now));
  return Number(h) % 24;
}

export async function runShip({ now = Date.now(), token = '', fetchImpl = fetch } = {}) {
  const hour = pacificHour(now);
  if (hour < 0 || hour > 5) return { ok: true, started: false, reason: 'outside the midnight-6am Pacific window', hour };
  if (!token) return { ok: false, started: false, noToken: true, reason: 'no GITHUB_DEPLOY_TOKEN set' };
  const headers = {
    'Authorization': 'Bearer ' + token,
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'slickchart-cron-ship',
  };
  const cr = await fetchImpl('https://api.github.com/repos/' + REPO + '/compare/main...release', { headers });
  if (!cr.ok) return { ok: false, started: false, reason: 'GitHub compare answered ' + cr.status };
  const cmp = await cr.json();
  const ahead = Number(cmp && cmp.ahead_by) || 0;
  if (!ahead) return { ok: true, started: false, reason: 'nothing waiting (release ' + (cmp && cmp.status) + ' to main)', waiting: 0 };
  const dr = await fetchImpl('https://api.github.com/repos/' + REPO + '/actions/workflows/' + WORKFLOW + '/dispatches', {
    method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers), body: JSON.stringify({ ref: 'main' }),
  });
  if (dr.status !== 204 && dr.status !== 200) return { ok: false, started: false, reason: 'GitHub dispatch answered ' + dr.status, waiting: ahead };
  return { ok: true, started: true, waiting: ahead };
}

