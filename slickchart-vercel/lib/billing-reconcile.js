// Do our membership records match Stripe? (2026-12-29, Ashley: "can you look into why the numbers dont
// match please", after her sign-up push said 64 while Stripe held 67 live memberships.)
//
// Our `subscriptions` table keeps ONE row per email; Stripe keeps one row per membership. Reading the two
// side by side turned up three providers each paying for two live memberships, and two emails our records
// call active that Stripe cannot match. Nothing compared them before, so this check does, every day:
//   - live in Stripe but not active here  -> a paying provider could be shut out of the app
//   - active here but nothing live in Stripe -> free access, or a stale row inflating the count
//   - two or more live memberships on one email with at least one being charged -> paying twice
// Read-only. Masked emails only. Founder-only (health-sweep).
import { stripeApi } from './referral.js';

const LIVE = new Set(['active', 'trialing']);

// A membership costs her nothing when a discount covers the whole price (the Founding Beta code).
// Stripe's list gives discount ids, not amounts, so a sub with any discount is treated as free here;
// a partial-discount sub is still "charged" for the paying-twice test only if it has no discount, which
// can under-report but never invents a double charge.
function charged(sub) { return !(Array.isArray(sub.discounts) && sub.discounts.length) && !sub.discount; }

function subEmail(sub) { return String((sub.customer && sub.customer.email) || '').trim().toLowerCase(); }
function subCustomer(sub) { return typeof sub.customer === 'string' ? sub.customer : (sub.customer && sub.customer.id) || ''; }

/** Pure: compare Stripe subscriptions with our rows. rows = [{email, status, stripe_customer_id, stripe_subscription_id}]. */
export function reconcileBilling(subs, rows, mask = (e) => e) {
  const live = (subs || []).filter(s => LIVE.has(s.status));
  const byEmail = new Map();
  const liveCustomers = new Set();
  const liveSubIds = new Set();
  for (const s of live) {
    const e = subEmail(s);
    liveCustomers.add(subCustomer(s)); liveSubIds.add(s.id);
    if (!byEmail.has(e)) byEmail.set(e, []);
    byEmail.get(e).push(s);
  }
  const ours = new Map();
  const oursByCustomer = new Map();
  for (const r of rows || []) {
    const e = String(r.email || '').trim().toLowerCase();
    ours.set(e, r);
    if (r.stripe_customer_id) oursByCustomer.set(r.stripe_customer_id, r);
  }
  const shutOut = [], noStripe = [], twice = [];
  for (const [e, list] of byEmail) {
    // Our row for this person: by email, else by any of her Stripe customer ids (her Stripe email may differ).
    let row = ours.get(e);
    if (!row) for (const s of list) { row = oursByCustomer.get(subCustomer(s)); if (row) break; }
    if (!row || !LIVE.has(String(row.status || ''))) {
      shutOut.push(mask(e) + ': live in Stripe (' + list.map(s => s.status).join(', ') + ') but our records say ' + (row ? String(row.status || 'nothing') : 'no row'));
    }
    const paid = list.filter(charged);
    if (list.length > 1 && paid.length >= 1) {
      twice.push(mask(e) + ': ' + list.length + ' live memberships, ' + paid.length + ' of them charged'
        + (list.length > paid.length ? ' and ' + (list.length - paid.length) + ' free' : '')
        + ' (' + new Set(list.map(subCustomer)).size + ' Stripe customer record' + (new Set(list.map(subCustomer)).size > 1 ? 's' : '') + ')');
    }
  }
  for (const [e, r] of ours) {
    if (!LIVE.has(String(r.status || ''))) continue;
    if (byEmail.has(e)) continue;
    if (r.stripe_customer_id && liveCustomers.has(r.stripe_customer_id)) continue;
    if (r.stripe_subscription_id && liveSubIds.has(r.stripe_subscription_id)) continue;
    noStripe.push(mask(e) + ': active in our records, no live Stripe membership' + (r.stripe_subscription_id ? '' : ' (row has no Stripe subscription id)'));
  }
  return {
    stripeLive: live.length, stripeEmails: byEmail.size,
    oursActive: [...ours.values()].filter(r => LIVE.has(String(r.status || ''))).length,
    shutOut, noStripe, twice,
  };
}

/** Read every subscription from Stripe (paged), then reconcile. Never throws. */
export async function billingReconcileReport(q, mask) {
  const subs = []; let error = '';
  try {
    let after = null;
    for (let page = 0; page < 20; page++) {
      const params = { status: 'all', limit: 100, 'expand[]': 'data.customer' };
      if (after) params.starting_after = after;
      const r = await stripeApi('GET', '/subscriptions', params);
      if (!r.ok) { error = r.error || 'Stripe refused'; break; }
      const list = (r.data && r.data.data) || [];
      subs.push(...list);
      if (!(r.data && r.data.has_more) || !list.length) break;
      after = list[list.length - 1].id;
    }
  } catch (e) { error = (e && e.message) || 'Stripe read failed'; }
  if (error) return { error, read: subs.length };
  const rows = await q`SELECT email, status, stripe_customer_id, stripe_subscription_id FROM subscriptions`;
  return { read: subs.length, ...reconcileBilling(subs, rows, mask) };
}
