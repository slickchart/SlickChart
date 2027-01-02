// POST /api/login  { email, password, totpCode? }  (email omitted => legacy APP_PASSWORD owner)
// Verifies against a provider account, rate-limited (per-email AND per-IP) to stop brute-forcing,
// enforces TOTP 2FA when the account has it enabled, and (when REQUIRE_PAYMENT is on) re-checks the
// subscription at login — not just at signup.
import { signToken, verifyPassword, tooManyAttempts, tooManyAttemptsByIp, recordAttempt, clearAttempts, createSession } from '../lib/auth.js';
import { sql, ensureProvidersTable, dbEnabled, hasActiveSubscription, getSubscription } from '../lib/db.js';
import { verifyToken as verifyTotp } from '../lib/totp.js';
import { liveSubForEmail, repairSubscriptionRow, pastDueForEmail } from '../lib/stripe-subs.js';
import { renewPricing, signupPricing } from '../lib/pricing.js';
import { resendSetupEmail } from '../lib/setup-email.js';
import { recordSignupProblem } from '../lib/signup-rescue.js';

// A valid-format (salt:hash) decoy so an UNKNOWN email still runs the same slow scrypt a known one does.
// Without it, the intentionally-generic "Email or password is incorrect" reply leaked which emails are
// registered via a timing side channel (scrypt runs only when the row exists).
const DECOY_PASS_HASH = 'a'.repeat(32) + ':' + 'b'.repeat(128);

// Trust the platform-set client IP (x-real-ip on Vercel); the leftmost X-Forwarded-For entry is
// client-supplied and spoofable, so only fall back to it when x-real-ip is absent.
function clientIp(req) {
  return String(req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || '').trim();
}

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }
  const secret = process.env.SESSION_SECRET || '';
  if (!secret) { res.status(500).json({ error: 'Login is not configured. Set SESSION_SECRET in Vercel.' }); return; }

  const b = req.body || {};
  const email = String(b.email || '').trim().toLowerCase();
  const password = String(b.password || '');
  const totpCode = String(b.totpCode || '').trim();
  const ip = clientIp(req);

  if (email && dbEnabled()) {
    try {
      await ensureProvidersTable();
      const q = sql();
      if ((await tooManyAttempts(q, email)) || (await tooManyAttemptsByIp(q, ip))) {
        res.status(429).json({ error: 'Too many attempts. Please wait a few minutes and try again.' });
        return;
      }
      const rows = await q`SELECT id, name, email, pass_hash, verified, totp_enabled, totp_secret, coalesce(needs_setup, false) AS needs_setup FROM providers WHERE email = ${email}`;
      // Run scrypt in BOTH branches (real hash vs decoy) so response latency doesn't reveal whether the
      // email is registered — the decoy result is discarded.
      const passOk = rows.length ? verifyPassword(password, rows[0].pass_hash)
                                 : (verifyPassword(password, DECOY_PASS_HASH) && false);
      if (passOk) {
        // Second factor: if the account has TOTP enabled, a valid 6-digit code is required.
        if (rows[0].totp_enabled) {
          if (!totpCode) {
            // Password was correct — ask for the code (not a failed attempt).
            res.status(401).json({ requiresTotp: true, error: 'Enter the 6-digit code from your authenticator app.' });
            return;
          }
          if (!verifyTotp(rows[0].totp_secret, totpCode)) {
            await recordAttempt(q, email, ip);
            res.status(401).json({ requiresTotp: true, error: 'That code is incorrect or expired — try the newest one in your app.' });
            return;
          }
        }
        // Re-check the subscription at login when the paywall is enforced. Fail OPEN on a lookup
        // error so a transient billing-provider hiccup can't lock a paying customer out.
        if ((process.env.REQUIRE_PAYMENT || '').toLowerCase() === 'true') {
          // Founder / comped accounts skip the paywall. There's a built-in owner default so the
          // founder is never locked out even before FOUNDER_EMAILS is set; add more (comma-separated)
          // via the FOUNDER_EMAILS env var in Vercel.
          const founders = ['botanicalaestheticsbyashley@gmail.com']
            .concat(String(process.env.FOUNDER_EMAILS || '').toLowerCase().split(','))
            .map(s => s.trim()).filter(Boolean);
          const exempt = founders.includes(email);
          if (!exempt) {
            try {
              if (!(await hasActiveSubscription(email))) {
                // Our row says no. Before turning away someone who may well be paying, ask Stripe —
                // `subscriptions` is one row per email while Stripe allows several customers per
                // address, so an accidental double signup means cancelling the duplicate can stamp
                // 'canceled' over the subscription still being paid for. Stripe is the source of
                // truth; if it says they are live, let them in and repair the row on the way past.
                const live = await liveSubForEmail(email);
                if (live) {
                  console.log('[login] ' + email + ' looked inactive locally but Stripe has live subscription ' + live.id);
                  await repairSubscriptionRow(email, live);
                } else {
                  // A failed card is not a cancellation. Stripe keeps a PAST_DUE subscription and
                  // retries it for a couple of weeks; refusing the login on day one shut a paying
                  // provider out of her own business software over one bounced charge, with no way
                  // back in because billing lives behind the login she was being refused.
                  // She gets in, and the app shows her a banner (api/billing-status drives it).
                  // The grace ends on its own: once Stripe gives up it marks the subscription
                  // canceled, pastDueForEmail returns null, and we refuse as before.
                  let behind = null;
                  try { behind = await pastDueForEmail(email); } catch (e) { /* refuse below */ }
                  if (!behind) {
                    // An early provider renews at the price she signed up at, for life (lib/pricing.js).
                    let lastSub = null, created = null;
                    try { lastSub = await getSubscription(email); } catch (e) { /* unknown = early */ }
                    try { const pr = await q`SELECT created_at FROM providers WHERE email = ${email}`; created = pr[0] && pr[0].created_at; } catch (e) {}
                    const price = renewPricing({ createdAt: created, planAmount: lastSub && lastSub.plan_amount, planInterval: lastSub && lastSub.plan_interval });
                    res.status(402).json({
                      error: 'Your subscription isn’t active. Please renew to continue.',
                      checkoutUrl: price.checkoutUrl,
                      checkoutUrlYear: price.checkoutUrlYear,
                      priceMonth: price.month,
                      priceYear: price.year
                    });
                    return;
                  }
                  // Keep our row saying past_due so the banner shows on every launch, not just this
                  // one. Best-effort — she is already through, and a failed write must not undo that.
                  try {
                    await q`UPDATE subscriptions SET status='past_due', updated_at=now() WHERE email=${email} AND status<>'past_due'`;
                  } catch (e) { /* the banner falls back to asking Stripe */ }
                  console.log('[login] ' + email + ' is past_due — allowed in with a billing banner');
                }
              }
            } catch (e) { /* fail open — don't block on a billing lookup failure */ }
          }
        }
        await clearAttempts(q, email);
        const sid = await createSession(q, rows[0].id, req);
        const token = signToken({ u: rows[0].id, e: email, sid }, secret);
        res.status(200).json({ token, name: rows[0].name || '', email, verified: !!rows[0].verified, totpEnabled: !!rows[0].totp_enabled });
        return;
      }
      await recordAttempt(q, email, ip);
      // Paid, but no account yet: she thinks paying made one (2026-11-18: 3 of 5 people who paid and
      // never got in had tried Sign in, up to 6 times, and the phone apps showed them nothing else).
      // Email HER the create-your-account link again (only ever to the address typed, at most once an
      // hour, lib/setup-email.js) and tell Ashley. The answer to the caller does not change.
      // Since 2026-11-23 paying makes the account but she has not picked a password yet (needs_setup):
      // the same case, and the same help.
      if (!rows.length || rows[0].needs_setup) {
        try {
          if (await hasActiveSubscription(email)) {
            const r = await resendSetupEmail(q, email);
            await recordSignupProblem(q, { email, kind: 'signin-no-account',
              extra: r === 'sent' ? 'The create-your-account email was sent to her again automatically.' : 'Setup email: ' + r + '.' });
          }
        } catch (e) { /* never change the answer */ }
      }
      // Single generic message for both "no account" and "wrong password" so login can't be used to
      // enumerate which emails are registered.
      // newPlan (2027-01-02, Ashley: "so many of the providers trying to sign in who don't have an
      // account ... convert these people instantly"): today's sign-up links, so the web app can offer
      // "New to SlickChart? Start your free trial" right on the sign-in screen with her email filled in.
      // It is the SAME for every refused caller (known email or not), so it reveals nothing; the store
      // apps ignore it (payment-silent).
      let newPlan;
      try { const pr = signupPricing(); newPlan = { checkoutUrl: pr.checkoutUrl, checkoutUrlYear: pr.checkoutUrlYear, priceMonth: pr.month, priceYear: pr.year }; } catch (e) {}
      res.status(401).json({ error: 'Email or password is incorrect.', newPlan });
      return;
    } catch (e) { console.error('[login] failed:', e && e.stack || e); res.status(500).json({ error: 'Something went wrong. Please try again.' }); return; }
  }

  // Legacy single-password owner login
  const expected = process.env.APP_PASSWORD || '';
  if (expected && password === expected) {
    const token = signToken({ u: 'owner' }, secret);
    res.status(200).json({ token, name: '', email: '', verified: true });
    return;
  }
  res.status(401).json({ error: expected ? 'Incorrect password.' : 'Enter your email and password to log in.' });
}
