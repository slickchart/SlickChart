// One phone alert to a provider when her SlickChart payment fails (Ashley chose it 2026-12-24:
// "Yes, one alert per failed payment"; board B2: five card-failure cancels since 11-25, and the
// in-app banner only reaches a provider who happens to open the app during Stripe's retries).
//
// Who: the provider account(s) whose email is the one on the Stripe subscription. That email comes
// from our own subscriptions row / Stripe's customer, reached through a signature-verified webhook,
// never from a request field. Only that provider's own devices are read (owner_id = her id), so
// nothing reaches another account. Clients are never included.
//
// When: the moment Stripe moves the subscription to past_due (customer.subscription.updated with
// previous status not past_due). Once per subscription per billing period, recorded in
// billing_alerts, so Stripe's retries and repeated webhook deliveries never send a second one.
//
// What: plain words, nothing about amounts. It opens Subscription & billing (an existing allow-listed
// deep link, so builds already on phones route it). Every send goes through the guarded senders.
// Best-effort and never throws: Stripe must always get its 200.
import { pushReport } from './fcm.js';
import { pushConfigured, sendPushToAll } from './push.js';
import { listProviderPushSubs, deleteProviderPushSubById } from './provider-push.js';
import { subPeriodEnd } from './stripe-period.js';

export const BILLING_ALERT_PAYLOAD = {
  title: 'Your SlickChart payment didn\u2019t go through',
  body: 'Tap to update your card so nothing changes with your account.',
  url: '/slickchart?n=go&i=subscription-billing', kind: 'go', tag: 'sc-billing-failed'
};

// True when this event is the one that moved her into past_due.
export function becamePastDue(event) {
  try {
    if (!event || event.type !== 'customer.subscription.updated') return false;
    const sub = event.data && event.data.object;
    const prev = event.data && event.data.previous_attributes;
    if (!sub || sub.status !== 'past_due') return false;
    if (!prev || !Object.prototype.hasOwnProperty.call(prev, 'status')) return false;   // status did not change in this event
    return prev.status !== 'past_due';
  } catch (e) { return false; }
}

export async function sendBillingFailedAlert(q, event, email, deps) {
  const d = deps || {};
  try {
    if (!becamePastDue(event)) return 'not-new';
    const sub = event.data.object;
    const em = String(email || '').trim().toLowerCase();
    if (!em) return 'no-email';
    // Per billing period (Ashley: "one alert per failed payment"). Until 2026-12-31 this read
    // sub.current_period_end, which Stripe no longer sends, so every period was '' and a second
    // failure months later would have been treated as already sent.
    const period = String(subPeriodEnd(sub) || '');
    await q`CREATE TABLE IF NOT EXISTS billing_alerts (sub_id text NOT NULL, period text NOT NULL, email text, sent_at timestamptz NOT NULL DEFAULT now(), devices int, PRIMARY KEY (sub_id, period))`;
    const claim = await q`INSERT INTO billing_alerts (sub_id, period, email) VALUES (${String(sub.id)}, ${period}, ${em}) ON CONFLICT DO NOTHING RETURNING sub_id`;
    if (!claim || !claim.length) return 'already-sent';
    const provs = await q`SELECT id FROM providers WHERE lower(email) = ${em}`;
    let sent = 0;
    for (const p of (provs || [])) {
      try { const r = await (d.pushReport || pushReport)('provider', p.id, BILLING_ALERT_PAYLOAD); sent += (r && r.sent) || 0; } catch (e) {}
      try {
        if ((d.pushConfigured || pushConfigured)()) {
          const subs = await (d.listProviderPushSubs || listProviderPushSubs)(p.id);
          sent += await (d.sendPushToAll || sendPushToAll)(subs, BILLING_ALERT_PAYLOAD, deleteProviderPushSubById);
        }
      } catch (e) {}
    }
    try { await q`UPDATE billing_alerts SET devices=${sent} WHERE sub_id=${String(sub.id)} AND period=${period}`; } catch (e) {}
    return 'sent:' + sent;
  } catch (e) { return 'error'; }
}
