// POST /api/stripe-webhook — Stripe calls this directly whenever a checkout
// completes or a subscription changes. This is the ONLY place that ever marks
// an email as "paid" — the app itself never decides that on its own.
//
// Setup required in Stripe's dashboard (Developers → Webhooks → Add endpoint):
//   URL:    https://slickchart.app/api/stripe-webhook
//   Events: checkout.session.completed, customer.subscription.updated,
//           customer.subscription.deleted, invoice.paid (referral credits; Admin tools, Referrals,
//           "Set up in Stripe" adds it for her)
// Renewals arrive as customer.subscription.updated too, so they keep the subscription row fresh but
// are deliberately SILENT — the founder is pinged once per provider, on their first payment only.
// Copy the "Signing secret" it gives you into Vercel as STRIPE_WEBHOOK_SECRET.
//
// Vercel-specific: signature verification needs the exact raw request bytes,
// so automatic body parsing is turned off below and the body is read by hand.
import { sendBillingFailedAlert } from '../lib/billing-alert.js';
import crypto from 'crypto';
import { sql, ensureProvidersTable } from '../lib/db.js';
import { sendEmail } from '../lib/email.js';
import { pushFoundersReport, founderPushConfigured } from '../lib/fcm.js';
import { recordNotify } from '../lib/notify-log.js';
import { ensureClientTables, claimReminder } from '../lib/clients.js';
import { recordBuildSale } from '../lib/build-sales.js';
import { liveSubForEmail } from '../lib/stripe-subs.js';
import { recordReferralFromCheckout, markReferralCanceled, rewardOnInvoice, getReferralSettings, recordSignupSource, sourceLine } from '../lib/referral.js';
import { notifySharer } from '../lib/referral-notify.js';
import { sendSetupEmailNow } from '../lib/setup-email.js';
import { ensurePaidAccount } from '../lib/account-setup.js';
import { emailTypoSuggestion, recordSignupProblem } from '../lib/signup-rescue.js';
import { recordTrialFromSubscription, recordTrialPayment, claimTrialConversion } from '../lib/trial-outcomes.js';
import { subPeriodEnd } from '../lib/stripe-period.js';
import { sendCancelConfirmation, cancelState } from '../lib/cancellations.js';

// The owner's inbox for real-time milestone pings. Defaults to the built-in owner so a PAID signup is
// never missed even before any env is configured; FOUNDER_NOTIFY_EMAIL / FOUNDER_EMAILS override it.
function founderNotifyEmail() {
  return String(process.env.FOUNDER_NOTIFY_EMAIL || process.env.FOUNDER_EMAILS || 'botanicalaestheticsbyashley@gmail.com').split(',')[0].trim();
}
function escHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

export const config = { api: { bodyParser: false } };

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

// Reject a signature whose timestamp is older than this (seconds). Matches Stripe's own
// default tolerance and blocks replay of a captured-but-stale signed payload.
const SIG_TOLERANCE_SEC = 300;
function verifyStripeSignature(rawBody, sigHeader, secret) {
  if (!sigHeader || !secret) return false;
  const parts = {};
  sigHeader.split(',').forEach((p) => { const [k, v] = p.split('='); parts[k] = v; });
  if (!parts.t || !parts.v1) return false;
  // Replay guard: the timestamp must be recent (and a valid number).
  const ts = parseInt(parts.t, 10);
  if (!Number.isFinite(ts) || Math.abs(Math.floor(Date.now() / 1000) - ts) > SIG_TOLERANCE_SEC) return false;
  const signedPayload = parts.t + '.' + rawBody;
  const computed = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(parts.v1));
  } catch (e) { return false; }
}

// Stripe subscription events reference the customer by ID, not email — this
// looks the email up via Stripe's own API when we don't already have it stored.
async function lookupCustomerEmail(customerId) {
  const key = process.env.STRIPE_SECRET_KEY || '';
  if (!key || !customerId) return '';
  try {
    const r = await fetch('https://api.stripe.com/v1/customers/' + customerId, {
      headers: { Authorization: 'Bearer ' + key }
    });
    if (!r.ok) return '';
    const j = await r.json();
    return (j && j.email || '').toLowerCase();
  } catch (e) { return ''; }
}

// Claim the right to announce this provider, exactly once, ever. A monthly renewal arrives as the very
// same `customer.subscription.updated` with status=active as the first payment, so the claim — not the
// event — is what makes the ping mean "new". Stamping subscriptions.paid_notified_at in a single
// conditional UPDATE is atomic, permanent, and lives on the row it describes, so concurrent webhook
// deliveries and twelve months of renewals all collapse to one announcement.
// Returns true only for the caller that actually won the claim.
async function claimPaidNotify(q, em) {
  const rows = await q`UPDATE subscriptions SET paid_notified_at = now()
    WHERE lower(email) = ${em} AND paid_notified_at IS NULL RETURNING email`;
  return rows.length > 0;
}

// Ping the founder that a NEW provider is paying — email + native push to their phone — exactly ONCE
// per provider, no matter WHICH Stripe event first marks them active (checkout.session.completed OR a
// customer.subscription.updated that flips to 'active'). The old code fired this only inside the
// checkout branch, gated on a read-then-write `wasNew` flag; when Stripe delivered the subscription
// event first / out of order, the in-app toast still popped (the app's poller keys off
// subscriptions.status='active') but the email + push were silently skipped.
// Best-effort throughout: Stripe still needs its 200, so nothing here may throw.
async function notifyFounderPaid(q, email) {
  const em = String(email || '').trim().toLowerCase();
  if (!em) return;
  // Once-only claim. This used to run against reminder_log and, when the claim itself errored, notify
  // anyway on the theory that a duplicate beat a missed ping — but with renewals flowing through the
  // same branch, "notify anyway" meant every provider re-announced every month, forever. So the claim
  // is now the subscription row itself, and a failure here stays SILENT (fall back to the old
  // reminder_log claim first, and only give up if that's broken too). A rare missed ping is recoverable;
  // a monthly false alarm per provider is not.
  let claimed = false;
  try {
    claimed = await claimPaidNotify(q, em);
  } catch (e) {
    console.error('[stripe-webhook] paid-notify claim failed, trying reminder_log:', e && e.message || e);
    try {
      await ensureClientTables();
      claimed = await claimReminder('founder', 'paidnotify:' + em);
    } catch (e2) {
      console.error('[stripe-webhook] paid-notify fallback claim failed, staying silent:', e2 && e2.message || e2);
      return;
    }
  }
  if (!claimed) return;   // already announced — a renewal, a retry, or a duplicate delivery

  let name = '';
  try { const p = await q`SELECT name FROM providers WHERE lower(email) = ${em}`; name = (p[0] && p[0].name) || ''; } catch (e) {}
  // Referred by another provider's code? One line in her email (lib/referral.js). The table may not
  // exist yet, which simply means no.
  let refLine = '';
  try {
    const r = await q`SELECT r.code, p.name FROM referrals r LEFT JOIN providers p ON lower(p.email) = r.referrer_email
      WHERE r.friend_email = ${em} AND r.status <> 'blocked' LIMIT 1`;
    if (r[0]) refLine = 'Referred by ' + (r[0].name || 'a provider') + ' (code ' + r[0].code + ')';
  } catch (e) {}
  // Where she came from, carried through checkout (signup_sources): an ad link, the outside site
  // that sent her, or "came straight to the site". Shown only when there is one.
  try {
    const sr = await q`SELECT * FROM signup_sources WHERE email = ${em} LIMIT 1`;
    const line = sourceLine(sr[0] && (sr[0].source || sr[0].referrer || sr[0].direct) ? Object.assign({}, sr[0], { ref_code: null }) : null);
    if (line) refLine = refLine ? refLine + '\n' + line : line;
  } catch (e) {}

  // ── Founder email ──────────────────────────────────────────────────────────
  try {
    const to = founderNotifyEmail();
    if (to) await sendEmail({
      to,
      subject: `🎉 New SlickChart provider sign-up: ${name || em}`,
      text: `A new provider just signed up (this can be the start of a free trial; you get a separate "Trial converted to paid" alert when their first payment goes through).\n\nName: ${name || '(not given)'}\nEmail: ${em}${refLine ? '\n' + refLine : ''}`,
      html: `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:440px;margin:0 auto;padding:8px;"><div style="font-size:22px;margin-bottom:6px;">🎉 New provider sign-up</div><div style="font-size:14px;color:#333;line-height:1.9;"><b>Name:</b> ${escHtml(name || '(not given)')}<br><b>Email:</b> ${escHtml(em)}${refLine ? '<br>' + escHtml(refLine).replace(/\n/g, '<br>') : ''}</div><div style="font-size:13px;color:#666;margin-top:10px;">This can be the start of a free trial. You get a separate "Trial converted to paid" alert when their first payment goes through.</div></div>`
    });
  } catch (e) { console.error('[stripe-webhook] founder paid-notify email failed:', e && e.message || e); }

  // ── Push to the founder's phone(s) ───────────────────────────────────────────
  // The shared founder fan-out (lib/fcm.js): her iPhone/Android app AND any browser or home-screen app
  // where she turned notifications on. This used to be its own copy of the lookup, native-only and
  // with no record, so when a paid signup on 2026-10-20 emailed but never buzzed her phone there was
  // nothing to say why. Now it writes the same notify_log row a free signup and a sale do, and the
  // founder test push reads it back.
  let skipped = '', devices = 0, sentCount = 0, detail = '';
  try {
    if (!founderPushConfigured()) {
      skipped = 'no push transport configured (FIREBASE_SERVICE_ACCOUNT, APNS_KEY_P8 or VAPID keys)';
    } else {
      let paidTotal = 0;
      try { const c = await q`SELECT count(*)::int AS n FROM subscriptions WHERE status = 'active'`; paidTotal = (c[0] && c[0].n) || 0; } catch (e) {}
      // Not "paid": with the free trial most sign-ups are not paying yet (Ashley, 2026-11-16). The count
      // is every active subscription, trials included, so it is worded as sign-ups too. A trial that
      // turns into money gets its own "Trial converted to paid" alert (notifyFounderTrialConverted).
      const pushBody = (name || em) + ' just signed up' + (paidTotal ? ` — that's ${paidTotal} providers signed up now 🎉` : ' 🎉');
      const r = await pushFoundersReport({ title: '🎉 New provider sign-up!', body: pushBody, url: '/slickchart', tag: 'paid-signup:' + em, renotify: true });
      devices = r.devices || 0; sentCount = r.sent || 0;
      if (!r.providerIds || !r.providerIds.length) detail = 'no provider row matches FOUNDER_EMAILS (' + (r.emails || []).join('|') + ')';
      else if (!devices) detail = 'founder provider row found, but no phone or browser registered under it';
      else if (!sentCount) detail = ((r.results || []).find(x => x.error) || {}).error || 'device found but the send failed';
      if (r.failedLine) detail = (detail ? detail + ' | ' : '') + 'not delivered: ' + r.failedLine;
      console.log('[stripe-webhook] paid-signup push: devices=' + devices + ' sent=' + sentCount + ' for=' + em + (detail ? ' — ' + detail : ''));
    }
  } catch (e) {
    skipped = 'threw: ' + ((e && e.message) || 'unknown');
    console.error('[stripe-webhook] founder paid-push failed:', e && e.message || e);
  }
  await recordNotify({ kind: 'paid-signup', subject: em, skipped, devices, sent: sentCount, detail });
}

// "Tell me when free trials become paid" (Ashley, 2026-11-16). Email + push to every founder device,
// exactly once per subscription: claimTrialConversion stamps trial_outcomes.converted_notified_at in one
// conditional UPDATE, and only for a first payment in the last 3 days, so a renewal of a provider who
// converted long ago (or a retried webhook) stays silent. Never throws.
async function notifyFounderTrialConverted(q, subId) {
  if (!subId) return;
  let row = null;
  try { row = await claimTrialConversion(q, subId); } catch (e) { console.error('[stripe-webhook] trial-convert claim failed:', e && e.message || e); return; }
  if (!row) return;
  const em = String(row.email || '').trim().toLowerCase();
  let name = '';
  try { if (em) { const p = await q`SELECT name FROM providers WHERE lower(email) = ${em}`; name = (p[0] && p[0].name) || ''; } } catch (e) {}
  const who = name || em || 'A provider';
  const plan = row.plan_amount ? '$' + (row.plan_amount / 100) + '/' + (row.plan_interval || 'month') : '';
  try {
    const to = founderNotifyEmail();
    if (to) await sendEmail({
      to,
      subject: `💰 Trial converted to paid: ${who}`,
      text: `A free trial just turned into a paying subscription.\n\nName: ${name || '(not given)'}\nEmail: ${em || '(unknown)'}${plan ? '\nPlan: ' + plan : ''}\n\nThat's real revenue, congratulations! 🎉`,
      html: `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:440px;margin:0 auto;padding:8px;"><div style="font-size:22px;margin-bottom:6px;">💰 Trial converted to paid</div><div style="font-size:14px;color:#333;line-height:1.9;"><b>Name:</b> ${escHtml(name || '(not given)')}<br><b>Email:</b> ${escHtml(em || '(unknown)')}${plan ? '<br><b>Plan:</b> ' + escHtml(plan) : ''}</div><div style="font-size:13px;color:#2a7;margin-top:10px;">That's real revenue, congratulations! 🎉</div></div>`
    });
  } catch (e) { console.error('[stripe-webhook] trial-convert email failed:', e && e.message || e); }
  let skipped = '', devices = 0, sentCount = 0, detail = '';
  try {
    if (!founderPushConfigured()) {
      skipped = 'no push transport configured (FIREBASE_SERVICE_ACCOUNT, APNS_KEY_P8 or VAPID keys)';
    } else {
      let paying = 0;
      try { const c = await q`SELECT count(*)::int AS n FROM trial_outcomes WHERE outcome = 'converted'`; paying = (c[0] && c[0].n) || 0; } catch (e) {}
      const body = who + ' is now paying' + (plan ? ' (' + plan + ')' : '') + (paying > 1 ? ` — ${paying} trials have converted so far 🎉` : ' 🎉');
      const r = await pushFoundersReport({ title: '💰 Trial converted to paid!', body, url: '/slickchart', tag: 'trial-converted:' + subId, renotify: true });
      devices = r.devices || 0; sentCount = r.sent || 0;
      if (!r.providerIds || !r.providerIds.length) detail = 'no provider row matches FOUNDER_EMAILS (' + (r.emails || []).join('|') + ')';
      else if (!devices) detail = 'founder provider row found, but no phone or browser registered under it';
      else if (!sentCount) detail = ((r.results || []).find(x => x.error) || {}).error || 'device found but the send failed';
      if (r.failedLine) detail = (detail ? detail + ' | ' : '') + 'not delivered: ' + r.failedLine;
      console.log('[stripe-webhook] trial-converted push: devices=' + devices + ' sent=' + sentCount + (detail ? ' — ' + detail : ''));
    }
  } catch (e) {
    skipped = 'threw: ' + ((e && e.message) || 'unknown');
    console.error('[stripe-webhook] trial-convert push failed:', e && e.message || e);
  }
  await recordNotify({ kind: 'trial-converted', subject: em || subId, skipped, devices, sent: sentCount, detail });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }
  const secret = process.env.STRIPE_WEBHOOK_SECRET || '';
  if (!secret) { res.status(500).json({ error: 'STRIPE_WEBHOOK_SECRET is not configured.' }); return; }

  const rawBody = await readRawBody(req);
  const sig = req.headers['stripe-signature'];
  if (!verifyStripeSignature(rawBody, sig, secret)) {
    res.status(400).json({ error: 'Invalid signature' });
    return;
  }

  let event;
  try { event = JSON.parse(rawBody); } catch (e) { res.status(400).json({ error: 'Bad payload' }); return; }

  try {
    await ensureProvidersTable();
    const q = sql();

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object;
      const email = ((session.customer_details && session.customer_details.email) || session.customer_email || '').trim().toLowerCase();
      const customerId = session.customer || null;
      const subscriptionId = session.subscription || null;

      // Not every completed checkout on this Stripe account is a SlickChart subscription. The $97
      // Build Your Own App roadmap is a one-off `mode: 'payment'` sale, and it arrives here as the
      // very same checkout.session.completed event. Writing it into `subscriptions` would mark the
      // buyer status='active' — which is exactly what login.js gates a paid SlickChart account on —
      // so buying the roadmap would have silently handed someone a free subscription, pinged Ashley
      // with "New PAID provider", and inflated the paying-provider count.
      //
      // Both signals are checked: the metadata build-checkout.js sets, and the mode. A subscription
      // checkout is always mode='subscription', so anything in payment mode is by definition not one
      // and must never reach the subscriptions table, tagged or not.
      const mode = String(session.mode || '');
      const isBuildSale = String((session.metadata && session.metadata.product) || '') === 'build' || mode === 'payment';
      if (isBuildSale) {
        const promo = session.consent && session.consent.promotions;
      // Stripe reports the checkout tickbox as consent.promotions: 'opt_in' | 'opt_out' (absent if
      // the buyer was never shown it, which stays null rather than becoming a no).
        await recordBuildSale({
          sessionId: String(session.id || ''),
          email,
          amountCents: Number.isFinite(session.amount_total) ? session.amount_total : null,
          currency: session.currency || null,
          roadmap: String((session.metadata && session.metadata.roadmap) || ''),
          metadata: session.metadata || null,
          marketingOptIn: promo === 'opt_in' ? true : (promo === 'opt_out' ? false : undefined)
        });
      } else if (email) {
        // A referral code used at checkout (lib/referral.js). Recorded BEFORE the upsert below, so a
        // returning customer can still be told apart from a new one. Never throws.
        const ref = await recordReferralFromCheckout(q, session);
        await recordSignupSource(q, session, ref);
        await q`INSERT INTO subscriptions (email, stripe_customer_id, stripe_subscription_id, status, updated_at)
          VALUES (${email}, ${customerId}, ${subscriptionId}, 'active', now())
          ON CONFLICT (email) DO UPDATE SET
            stripe_customer_id=EXCLUDED.stripe_customer_id,
            stripe_subscription_id=EXCLUDED.stripe_subscription_id,
            status='active', updated_at=now()`;
        // Paying MAKES the account (lib/account-setup.js, 2026-11-23): a provider row waiting for her to
        // pick a password, so the "Get set up" email below can sign her straight in. Never throws.
        const payerName = String((session.customer_details && (session.customer_details.individual_name || session.customer_details.name)) || '').trim();
        const acct = await ensurePaidAccount(q, email, payerName);
        console.log('[stripe-webhook] account for new checkout: ' + (acct ? (acct.created ? 'made, waiting for a password' : (acct.needsSetup ? 'already waiting' : 'already has one')) : 'not made'));
        // Founder ping (email + native push), deduped once-per-provider. Fires here AND from the
        // subscription-activated branch below, so whichever event Stripe delivers first wins and the
        // push can't be lost to event ordering. Never blocks the webhook's 200.
        await notifyFounderPaid(q, email);
        // The new provider's own "create your account" email, right away (lib/setup-email.js). Only
        // when she has no account yet, once ever. Never throws, so Stripe still gets its 200.
        const setup = await sendSetupEmailNow(q, email, payerName);
        console.log('[stripe-webhook] setup email for new checkout: ' + setup);
        // A mistyped email at checkout ("tahoo.com", 2026-11-18) means that setup email can never
        // arrive and the address she owns has no payment under it. Tell Ashley now, with the address
        // she most likely meant, instead of when the provider writes in (lib/signup-rescue.js).
        try {
          const meant = emailTypoSuggestion(email);
          if (meant && setup !== 'has-account' && setup !== 'founder') {
            await recordSignupProblem(q, { email, kind: 'checkout-typo', match: meant,
              extra: 'Stripe has her as ' + email + '. Nothing reaches that address, so she has no way to make her account until the payment is moved.' });
          }
        } catch (e) { /* never block the webhook */ }
        if (ref && ref.status === 'trial') {
          let rs = null; try { rs = await getReferralSettings(q); } catch (e) {}
          await notifySharer(ref.referrer_email, 'joined', { friend: ref.friend_first_name, rewardOnPayment: !rs || !!rs.ref_reward_on_payment });
        }
      }
    } else if (event.type === 'invoice.paid') {
      // A referred friend's first payment credits the provider who shared the code, exactly once.
      // A trial that turned into real money (lib/trial-outcomes.js, the daily brief reads it).
      await recordTrialPayment(q, event.data.object);
      { const inv = event.data.object || {}; await notifyFounderTrialConverted(q, typeof inv.subscription === 'string' ? inv.subscription : (inv.subscription && inv.subscription.id)); }
      const r = await rewardOnInvoice(q, event.data.object);
      if (r && r.rewarded) await notifySharer(r.row.referrer_email, 'rewarded', { friend: r.row.friend_first_name, cents: r.cents });
    } else if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
      const sub = event.data.object;
      const customerId = sub.customer;
      const rawStatus = sub.status || 'canceled';
      const status = (rawStatus === 'active' || rawStatus === 'trialing') ? 'active'
        : (rawStatus === 'past_due' || rawStatus === 'unpaid') ? 'past_due' : 'canceled';
      const periodEnd = subPeriodEnd(sub) ? new Date(subPeriodEnd(sub) * 1000).toISOString() : null;
      const planAmount = sub.items && sub.items.data && sub.items.data[0] && sub.items.data[0].price
        ? sub.items.data[0].price.unit_amount : null;
      const existing = await q`SELECT email FROM subscriptions WHERE stripe_customer_id=${customerId}`;
      let subEmail = (existing[0] && existing[0].email) || '';

      // Before recording a cancellation, make sure this email has nothing else live. A duplicate
      // signup means two Stripe customers share one address and therefore one row here; without this
      // check, cancelling the accidental second subscription marks the whole email inactive and the
      // provider is locked out of the plan they are still paying for.
      let effStatus = status, effSub = sub, effCustomer = customerId;
      if (status !== 'active') {
        const lookupEmail = subEmail || await lookupCustomerEmail(customerId);
        if (lookupEmail) {
          const alive = await liveSubForEmail(lookupEmail, sub.id);
          if (alive) {
            console.log('[stripe-webhook] ' + lookupEmail + ' still has live subscription ' + alive.id
              + ' — not marking inactive on ' + sub.id);
            effStatus = 'active';
            effSub = alive;
            effCustomer = alive.customer || customerId;
            subEmail = lookupEmail;
          }
        }
      }
      const effPeriodEnd = subPeriodEnd(effSub) ? new Date(subPeriodEnd(effSub) * 1000).toISOString() : null;
      const effPlanAmount = effSub.items && effSub.items.data && effSub.items.data[0] && effSub.items.data[0].price
        ? effSub.items.data[0].price.unit_amount : null;
      const effPlanInterval = effSub.items && effSub.items.data && effSub.items.data[0] && effSub.items.data[0].price
        && effSub.items.data[0].price.recurring ? effSub.items.data[0].price.recurring.interval || null : null;

      // A paused plan (pause_collection, offered when she taps Cancel) stays 'active' in Stripe. Keep
      // when it starts billing again, so the billing screen can say "Paused until ..." (NULL = not paused).
      const pc = effSub && effSub.pause_collection;
      const effPausedUntil = pc && pc.resumes_at ? new Date(pc.resumes_at * 1000).toISOString() : null;
      // The pause begins at the end of the time already paid for, and SlickChart is locked from then until
      // it resumes (lib/growth.js). Keep the first start we saw: Stripe moves current_period_end on every
      // voided month, so a later event would otherwise push the lock date forward. Not paused = clear both.
      const setPause = (qq, until, periodEnd, by, key) => until
        ? (by === 'email'
          ? qq`UPDATE subscriptions SET paused_until=${until}, pause_starts_at=COALESCE(pause_starts_at, ${periodEnd}::timestamptz) WHERE email=${key}`
          : qq`UPDATE subscriptions SET paused_until=${until}, pause_starts_at=COALESCE(pause_starts_at, ${periodEnd}::timestamptz) WHERE stripe_customer_id=${key}`)
        : (by === 'email'
          ? qq`UPDATE subscriptions SET paused_until=NULL, pause_starts_at=NULL WHERE email=${key}`
          : qq`UPDATE subscriptions SET paused_until=NULL, pause_starts_at=NULL WHERE stripe_customer_id=${key}`);

      if (existing[0]) {
        // Point the row at whichever subscription is actually live, so a later event for the
        // cancelled one can be recognised as being about a different subscription.
        await q`UPDATE subscriptions SET status=${effStatus}, stripe_subscription_id=${effSub.id},
          stripe_customer_id=${effCustomer}, current_period_end=${effPeriodEnd}, plan_amount=${effPlanAmount},
          plan_interval=${effPlanInterval}, cancel_at_period_end=${!!effSub.cancel_at_period_end}, updated_at=now()
          WHERE stripe_customer_id=${customerId}`;
        try { await setPause(q, effPausedUntil, effPeriodEnd, 'customer', customerId); } catch (e) {}
      } else {
        subEmail = await lookupCustomerEmail(customerId);
        if (subEmail) {
          // A cancellation that takes effect at the end of the period arrives as an ordinary
          // subscription.updated with status still 'active'. Record the flag or the app cannot tell
          // a live plan from one that is already on its way out.
          const cancelAtEnd = !!(effSub && effSub.cancel_at_period_end);
          await q`INSERT INTO subscriptions (email, stripe_customer_id, stripe_subscription_id, status, current_period_end, plan_amount, plan_interval, cancel_at_period_end, updated_at)
            VALUES (${subEmail}, ${effCustomer}, ${effSub.id}, ${effStatus}, ${effPeriodEnd}, ${effPlanAmount}, ${effPlanInterval}, ${cancelAtEnd}, now())
            ON CONFLICT (email) DO UPDATE SET status=EXCLUDED.status, stripe_subscription_id=EXCLUDED.stripe_subscription_id,
              current_period_end=EXCLUDED.current_period_end, plan_amount=EXCLUDED.plan_amount, plan_interval=EXCLUDED.plan_interval,
              cancel_at_period_end=EXCLUDED.cancel_at_period_end, updated_at=now()`;
          try { await setPause(q, effPausedUntil, effPeriodEnd, 'email', subEmail); } catch (e) {}
        }
      }
      // If THIS event is the one that made the provider active, ping the founder — deduped once-per-
      // provider, so it fires exactly once whether the checkout event or this one lands first.
      if (effStatus === 'active' && subEmail) await notifyFounderPaid(q, subEmail);
      // A referred friend who cancels before ever paying: nobody waits on her credit.
      if (effStatus === 'canceled') await markReferralCanceled(q, customerId);
      // Her card just failed: one phone alert to her own devices (lib/billing-alert.js, Ashley 2026-12-24).
      // Not when another live subscription on her email was swapped in (she is still paying).
      if (effStatus === 'past_due') { try { const r = await sendBillingFailedAlert(q, event, subEmail || await lookupCustomerEmail(customerId)); console.log('[stripe-webhook] billing alert: ' + r); } catch (e) {} }
      // What happened to her free trial: canceled in it, first bill failed, paying, or left after paying.
      // THIS subscription's own fields, not the live one swapped in above. Never throws.
      if (sub && sub.trial_end) {
        await recordTrialFromSubscription(q, sub, subEmail || '');
        // The bill can land before this event fills in her row; whichever comes second announces it.
        await notifyFounderTrialConverted(q, sub.id);
      }
      // "Make sure we make a cancellation confirmation for people" (Ashley, 2026-11-19): one email per
      // cancellation she chose, to the address on her subscription. Not when another live subscription on
      // the same email was swapped in above (a duplicate being tidied up), and not for a failed card.
      await sendCancelConfirmation(q, sub, subEmail || (cancelState(sub) ? await lookupCustomerEmail(customerId) : ''), { stillLive: effSub && effSub.id !== sub.id });
    }
    res.status(200).json({ received: true });
  } catch (e) {
    console.error('[stripe-webhook]', e && e.message || e);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
}
