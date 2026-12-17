// Google review requests after a visit (2026-12-17) — invoked by Vercel Cron every 15 minutes
// (vercel.json). The rules (who is asked, when, how, and what Google allows) are in
// lib/review-requests.js.
//
// ISOLATION (CLAUDE.md §0): the list below is provider ids only (provider_sites.rr_on, a column that
// exists so this never reads anyone's settings in bulk); each provider is then read on her own.
import { dbEnabled, sql } from '../lib/db.js';
import { ensureClientTables } from '../lib/clients.js';
import { ensureSiteSchema } from '../lib/site.js';
import { runProvider } from '../lib/review-requests.js';
import { withCronRun } from '../lib/cron-runs.js';

const CONCURRENCY = 6;

function authorized(req) {
  const secret = process.env.CRON_SECRET || '';
  if (!secret) return false;                                   // fail closed
  const h = req.headers['authorization'] || '';
  if (h === 'Bearer ' + secret) return true;                   // Vercel Cron
  if ((req.query && req.query.key) === secret) return true;    // manual test trigger
  return false;
}

async function handler(req, res) {
  if (!authorized(req)) { res.status(401).json({ error: 'Unauthorized' }); return; }
  if (!dbEnabled()) { res.status(200).json({ ok: false, reason: 'db disabled' }); return; }
  const now = Date.now();
  const summary = { providers: 0, asked: 0, emails: 0, messages: 0, devices: 0, skipped: 0, failedProviders: 0 };
  try {
    await ensureClientTables();
    await ensureSiteSchema();
    const q = sql();
    const rows = await q`SELECT provider_id AS p FROM provider_sites WHERE rr_on = true`;
    const list = (rows || []).map(r => r.p).filter(Boolean);
    let next = 0;
    const worker = async () => {
      while (next < list.length) {
        const p = list[next++];
        try {
          const o = await runProvider(p, now);
          if (o.asked || o.skipped) summary.providers++;
          summary.asked += o.asked; summary.emails += o.emails; summary.messages += o.messages; summary.devices += o.devices; summary.skipped += o.skipped;
        } catch (e) { summary.failedProviders++; console.error('[cron-review-requests] provider failed:', p, e && e.message); }
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, list.length) }, worker));
    res.status(200).json({ ok: true, ...summary });
  } catch (e) {
    console.error('[cron-review-requests] failed:', e && e.stack || e);
    res.status(500).json({ error: 'cron failed' });
  }
}

export default withCronRun('cron-review-requests', handler);
