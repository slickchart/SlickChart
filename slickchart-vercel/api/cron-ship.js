// Nightly "start the overnight update" — invoked by Vercel Cron (see vercel.json).
//
// Ashley (2026-12-09): "push it live. why do these keep not going out at midnihgt" -> "yes do that".
// The overnight promotion (.github/workflows/deploy-at-2am.yml) was meant to start from GitHub's own
// schedule, but GitHub fired it only once a day, between about 8am and noon Pacific (14 straight
// days, 2026-11-27..12-08), which is after its midnight-6am window, so nothing she approved shipped.
// The 12:15am Claude task that was the backup was refused by its own permissions two nights running.
// Vercel Cron runs on time, so this job starts the workflow instead.
//
// It never ships anything by itself. It only presses the workflow's "Run workflow" button, and only:
//   - between 12:00am and 5:59am Pacific (the hour she chose, CLAUDE.md §1a), and
//   - when `release` has commits `main` does not (her approvals waiting).
// The workflow still does the real gating: fast-forward only, and it refuses a commit whose checks
// are not green.
//
// GitHub's docs (REST "Create a workflow dispatch event"): POST
// /repos/{owner}/{repo}/actions/workflows/{workflow_id}/dispatches with body {"ref": ...}, answers
// 204, and a fine-grained token needs '"Actions" repository permissions (write)'. The compare call
// (GET /repos/{owner}/{repo}/compare/main...release, fields status/ahead_by) needs Contents (read).
//
// The key lives ONLY in the GITHUB_DEPLOY_TOKEN env var. It is never logged or returned.
import { withCronRun } from '../lib/cron-runs.js';
import { runShip } from '../lib/cron-ship.js';

function authorized(req) {
  const secret = process.env.CRON_SECRET || '';
  if (!secret) return false;                                  // fail closed
  const h = req.headers['authorization'] || '';
  if (h === 'Bearer ' + secret) return true;                  // Vercel Cron sends this
  if ((req.query && req.query.key) === secret) return true;   // manual test trigger
  return false;
}

async function handler(req, res) {
  if (!authorized(req)) { res.status(401).json({ error: 'Unauthorized' }); return; }
  try {
    const r = await runShip({ token: process.env.GITHUB_DEPLOY_TOKEN || '' });
    res.status(200).json(r);
  } catch (e) {
    console.error('[cron-ship]', e && e.message);
    res.status(500).json({ ok: false, error: String((e && e.message) || e).slice(0, 200) });
  }
}
export default withCronRun('cron-ship', handler);
