// POST /api/trial-checkout  { email?, plan?: 'm'|'y', where?, ref? }  -> { url } | { fallback: true }
//
// Starts the 14-day free trial as a Stripe Checkout Session with the typed email filled in, the lead
// kept (trial_leads) and Stripe's recovery link on. lib/trial-checkout.js says why.
//
// Public and unauthenticated, like the Payment Links it stands in for. It reads and writes no
// provider's data, and its answer is the same whatever the email (it never says whether an account
// exists, CLAUDE.md §0.4). Rate limited per email AND per IP so it cannot be used to fill Stripe with
// sessions. On any problem it answers { fallback: true } and the app opens the Payment Link instead.
import { sql, dbEnabled } from '../lib/db.js';
import { tooManyAttempts, tooManyAttemptsByIp, recordAttempt } from '../lib/auth.js';
import { trustedOrigin } from '../lib/email.js';
import { startTrialCheckout, ensureTrialLeads, cleanEmail, TRIAL_WHERE } from '../lib/trial-checkout.js';

function clientIp(req) {
  return String(req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || '').trim();
}

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (_) { b = {}; } }
  b = (b && typeof b === 'object') ? b : {};
  const email = cleanEmail(b.email);
  const plan = b.plan === 'y' ? 'y' : 'm';
  const where = TRIAL_WHERE.includes(b.where) ? b.where : 'signin';
  const ip = clientIp(req);
  if (!process.env.STRIPE_SECRET_KEY) { res.status(200).json({ fallback: true }); return; }
  let q = null;
  try {
    if (dbEnabled()) {
      q = sql();
      // 'trial:' keys share login_attempts without ever counting toward a sign-in lockout.
      const key = 'trial:' + (email || ('ip:' + ip));
      if ((await tooManyAttempts(q, key, 6, 60)) || (await tooManyAttemptsByIp(q, ip, 40, 60))) { res.status(200).json({ fallback: true }); return; }
      await recordAttempt(q, key, ip);
    }
  } catch (e) { /* the limit is a guard, not a gate: carry on */ }
  const r = await startTrialCheckout({ email, plan, where, remembered: b.ref, origin: trustedOrigin() });
  if (!r.url) { console.error('[trial-checkout] fell back to the payment link:', r.error); res.status(200).json({ fallback: true }); return; }
  if (q && email) {
    try {
      await ensureTrialLeads(q);
      await q`INSERT INTO trial_leads (email, lead_from, plan, session_id) VALUES (${email}, ${where}, ${plan}, ${r.id || null})`;
    } catch (e) { console.error('[trial-checkout] lead not saved:', (e && e.message) || e); }
  }
  res.status(200).json({ url: r.url });
}
