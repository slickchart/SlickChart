// GET /api/admin/trial-followup   founder session, or Authorization: Monitor <key> (read-only)
//
// The dry run for the two "finish starting your free trial" emails (lib/trial-followup.js): the exact
// subject and text of each, whether each is on, and who the reminder WOULD go to right now (masked),
// with why the rest would be skipped. Sends nothing, writes nothing. Safety Board rule: a new message
// to people is read in full before it is switched on.
//
// Owner-only, resolved from the VERIFIED token's email (§0.5) or the Monitor key, never a request field.
import { dbEnabled, sql, ensureProvidersTable } from '../../lib/db.js';
import { verifyToken, isSessionValid } from '../../lib/auth.js';
import { monitorKeyOk } from '../feedback.js';
import { maskEmail } from '../../lib/app-launch-log.js';
import { getFounderSettings } from '../../lib/founder-settings.js';
import { resetNoAccountEmail, trialReminderEmail, runTrialReminders } from '../../lib/trial-followup.js';

async function founderSession(req, q) {
  const secret = process.env.SESSION_SECRET || '';
  const h = req.headers['authorization'] || '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : '';
  const p = secret && tok ? verifyToken(tok, secret) : null;
  if (!p) return false;
  try { if (p.sid && !(await isSessionValid(q, p.sid))) return false; } catch (e) {}
  const founders = String(process.env.FOUNDER_EMAILS || process.env.OWNER_EMAIL || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean);
  return founders.includes(String(p.e || '').toLowerCase());
}

export default async function handler(req, res) {
  if (req.method !== 'GET') { res.status(405).json({ error: 'Method not allowed' }); return; }
  if (!dbEnabled()) { res.status(500).json({ error: 'No database configured.' }); return; }
  const q = sql();
  let ok = await founderSession(req, q);
  if (!ok) { try { ok = await monitorKeyOk(req, q, (process.env.OWNER_EMAIL || '').trim().toLowerCase()); } catch (e) { ok = false; } }
  if (!ok) { res.status(403).json({ error: 'Owner-only.', code: 'notowner' }); return; }
  try {
    await ensureProvidersTable();
    const set = await getFounderSettings(q);
    const sample = 'new.person@example.com';
    const reset = resetNoAccountEmail(sample);
    const rem = trialReminderEmail(sample, 'https://checkout.stripe.com/c/pay/EXAMPLE');
    const dry = await runTrialReminders(q, { dry: true });
    let leads = null;
    try { const r = await q`SELECT count(*)::int AS n, count(DISTINCT email)::int AS people FROM trial_leads WHERE at > now() - interval '30 days'`; leads = r[0]; } catch (e) { leads = { n: 0, people: 0 }; }
    res.status(200).json({
      settings: { reset_trial_email_on: set.reset_trial_email_on, trial_reminder_on: set.trial_reminder_on, trial_reminder_hours: set.trial_reminder_hours },
      resetEmail: { subject: reset.subject, text: reset.text },
      reminderEmail: { subject: rem.subject, text: rem.text, note: 'The button goes to Stripe\u2019s own "finish where you left off" page when Stripe has one, otherwise the trial with her email filled in. The footer carries the unsubscribe link.' },
      leadsLast30Days: leads,
      reminderWouldGoTo: dry.people.map(p => ({ email: maskEmail(p.email), from: p.from, startedAt: p.startedAt, stripeRecoveryLink: p.recoveryLink })),
      reminderWouldSkip: dry.skipped,
    });
  } catch (e) { console.error('[admin/trial-followup]', (e && e.message) || e); res.status(500).json({ error: 'Something went wrong.' }); }
}
