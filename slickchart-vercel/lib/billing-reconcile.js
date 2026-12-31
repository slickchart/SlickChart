// Do our membership records match Stripe? (2026-12-29, Ashley: "can you look into why the numbers dont
// match please", after her sign-up push said 64 while Stripe held 67 live memberships.)
//
// Our `subscriptions` table keeps ONE row per email; Stripe keeps one row per membership. Reading the two
// side by side turned up three providers each paying for two live memberships, and two emails our records
// call active that Stripe cannot match. Nothing compared them before, so this check does, every day:
//   - live in Stripe but not active here  -> a paying provider could be shut out of the app
//   - active here but nothing live in Stripe -> free access, or a stale row inflating the count
//   - two or more live memberships on one email with at least one being charged -> paying twice
//   - the same person or business on live memberships under DIFFERENT emails, two or more of them being
//     charged -> probably paying twice (2026-12-30: Ashley Goree signed up twice under two spellings of one
//     email, and the email-only test could never see that). Matched by customer name, business name, the
//     email with Gmail's dots and +tags removed, or the same card. For review only; nothing is cancelled.
// Read-only. Masked emails only. Founder-only (health-sweep).
import { stripeApi } from './referral.js';

const LIVE = new Set(['active', 'trialing']);

// A membership costs her nothing when a discount covers the whole price (the Founding Beta code).
// Stripe's list gives discount ids, not amounts, so a sub with any discount is treated as free here;
// a partial-discount sub is still "charged" for the paying-twice test only if it has no discount, which
// can under-report but never invents a double charge.
function charged(sub) { return !(Array.isArray(sub.discounts) && sub.discounts.length) && !sub.discount; }

// Stripe keeps billing an active membership until it ends; a trial set to end before it bills never charges.
function willBill(sub) { return charged(sub) && (sub.status === 'active' || !(sub.cancel_at || sub.cancel_at_period_end)); }

function normName(x) {
  const raw = String(x || '').trim().toLowerCase();
  const n = raw.replace(/[^a-z0-9]/g, '');
  return n.length >= 6 && /\s/.test(raw) ? n : '';
}
function normEmail(e) {
  let [u, d] = String(e || '').toLowerCase().split('@');
  if (!d) return '';
  u = u.split('+')[0];
  if (d === 'gmail.com' || d === 'googlemail.com') { u = u.replace(/\./g, ''); d = 'gmail.com'; }
  return u + '@' + d;
}
function personKeys(sub) {
  const c = (sub.customer && typeof sub.customer === 'object') ? sub.customer : {};
  const pm = (sub.default_payment_method && typeof sub.default_payment_method === 'object') ? sub.default_payment_method : {};
  const keys = [];
  for (const [kind, v] of [['name', c.name], ['name', c.individual_name], ['business', c.business_name]]) { const n = normName(v); if (n) keys.push(kind + ':' + n); }
  const ne = normEmail(c.email); if (ne) keys.push('email:' + ne);
  const fp = pm.card && pm.card.fingerprint; if (fp) keys.push('card:' + fp);
  return keys;
}
// Pairs Ashley has looked at and chose to leave as they are (2026-12-30, "leave those alone"). Keyed by
// Stripe subscription id, never an email; a group is raised again as soon as a membership NOT listed here
// joins it.
const REVIEWED_SAME_PERSON = new Set([
  'sub_1UE9b5CHH3zgAIZeqJZQYxs3', 'sub_1UE9TXCHH3zgAIZeSapGCv5l',
  'sub_1UkCxjCHH3zgAIZeDWrx6KyL', 'sub_1UYAwiCHH3zgAIZeacF6dLSa',
]);

function day(t) { return t ? new Date(t * 1000).toISOString().slice(0, 10) : ''; }

function subEmail(sub) { return String((sub.customer && sub.customer.email) || '').trim().toLowerCase(); }
function subCustomer(sub) { return typeof sub.customer === 'string' ? sub.customer : (sub.customer && sub.customer.id) || ''; }

/** Pure: compare Stripe subscriptions with our rows. rows = [{email, status, stripe_customer_id, stripe_subscription_id}]. */
export function reconcileBilling(subs, rows, mask = (e) => e, own = new Set(), reviewed = REVIEWED_SAME_PERSON) {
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
  // Same person, different emails: join live memberships that share a name, business, normalised email or card.
  const parent = new Map(); const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const firstByKey = new Map(), why = new Map();
  for (const s of live) { if (own.has(subEmail(s))) continue; parent.set(s.id, s.id); }
  for (const s of live) {
    if (!parent.has(s.id)) continue;
    for (const k of personKeys(s)) {
      const o = firstByKey.get(k);
      if (!o) { firstByKey.set(k, s.id); continue; }
      const a = find(o), b = find(s.id);
      if (a !== b) parent.set(b, a);
      const r = find(s.id); if (!why.has(r)) why.set(r, new Set()); why.get(r).add(k.split(':')[0]);
    }
  }
  const groups = new Map();
  for (const s of live) { if (!parent.has(s.id)) continue; const r = find(s.id); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(s); }
  const samePerson = [];
  for (const [r, list] of groups) {
    const emails = [...new Set(list.map(subEmail))];
    if (emails.length < 2) continue;
    const billing = list.filter(willBill);
    if (billing.length < 2) continue;
    if (billing.every(s => reviewed.has(s.id))) continue;
    const ending = list.filter(s => s.cancel_at || s.cancel_at_period_end);
    const basis = new Set(); for (const [k, v] of why) if (find(k) === r) for (const x of v) basis.add(x);
    samePerson.push(emails.map(mask).join(' + ') + ': same ' + ([...basis].join('/') || 'person') + ', ' + list.length + ' live memberships, '
      + billing.length + ' being charged' + (ending.length ? ', ' + ending.map(s => '1 set to end ' + day(s.cancel_at || (s.items && s.items.data && s.items.data[0] && s.items.data[0].current_period_end))).join(', ') : ''));
  }

  for (const [e, r] of ours) {
    if (!LIVE.has(String(r.status || ''))) continue;
    if (own.has(e)) continue;
    if (byEmail.has(e)) continue;
    if (r.stripe_customer_id && liveCustomers.has(r.stripe_customer_id)) continue;
    if (r.stripe_subscription_id && liveSubIds.has(r.stripe_subscription_id)) continue;
    noStripe.push(mask(e) + ': active in our records, no live Stripe membership' + (r.stripe_subscription_id ? '' : ' (row has no Stripe subscription id)'));
  }
  return {
    stripeLive: live.length, stripeEmails: byEmail.size,
    oursActive: [...ours.values()].filter(r => LIVE.has(String(r.status || ''))).length,
    shutOut, noStripe, twice, samePerson,
  };
}

/** Read every subscription from Stripe (paged), then reconcile. Never throws. */
export async function billingReconcileReport(q, mask) {
  const subs = []; let error = '';
  try {
    let after = null;
    for (let page = 0; page < 20; page++) {
      const params = { status: 'all', limit: 100, expand: ['data.customer', 'data.default_payment_method'] };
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
  // Ashley's own accounts (founder emails, and accounts a verified founder session was seen in) are hers to
  // give herself; they are not free access to flag (2026-12-30, she confirmed the one flagged was hers).
  const own = new Set();
  // Accounts Ashley confirmed are her own but that no founder session maps to (2026-12-30, "Yes it's mine").
  // Stored as SHA-256 of the lowercased email, so no address sits in the code.
  const OWN_HASHES = new Set(['559209f11639ed0dc0fc1552681e32b5ce0d0a5f8eefce39f41033d05c07e3fa']);
  try {
    const { createHash } = await import('node:crypto');
    for (const r of rows || []) { const e = String(r.email || '').trim().toLowerCase(); if (e && OWN_HASHES.has(createHash('sha256').update(e).digest('hex'))) own.add(e); }
  } catch (e) {}
  try {
    const { founderEmails, founderAccounts } = await import('./fcm.js');
    for (const e of founderEmails()) own.add(String(e).toLowerCase());
    const fa = await founderAccounts();
    const ids = [...(fa.byEmail || []), ...(fa.bySession || [])];
    if (ids.length) for (const p of await q`SELECT lower(email) AS email FROM providers WHERE id::text = ANY(${ids}::text[])`) if (p.email) own.add(p.email);
  } catch (e) {}
  return { read: subs.length, ...reconcileBilling(subs, rows, mask, own) };
}
