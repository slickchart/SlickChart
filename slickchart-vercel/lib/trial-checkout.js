// The 14-day free trial, started by SlickChart itself instead of a bare Stripe Payment Link
// (2027-01-02, Ashley: "those are super important leads and we are not converting enough of them").
//
// Why: in the 26 days to 2027-01-02, 93 trial checkouts were opened from the Payment Links, 20
// finished and 72 expired, and Stripe kept an email for ONE of the 72. A Payment Link cannot carry
// Stripe's recovery link (after_expiration.recovery exists only on Checkout Sessions,
// docs.stripe.com/payments/checkout/abandoned-carts), and an expired session only returns the email
// when the person ticked the promotions box. Someone who tapped "Start your 14-day free trial" on the
// sign-in screen has already TYPED her email, so we create the session with it, keep the lead, and
// switch recovery on.
//
// The session mirrors the live Payment Link exactly: price, trial days, what happens at trial end and
// the after-payment address are all READ from that link in Stripe (the link in lib/pricing.js stays
// the one source of the price). If anything here fails, the app falls back to the Payment Link, so a
// Stripe hiccup can never leave the trial button dead.
import { stripeApi } from './referral.js';
import { signupPricing } from './pricing.js';

// Where the tap came from, as a short label. Anything else is ignored.
export const TRIAL_WHERE = ['signin', 'reset', 'welcome', 'login', 'signup'];

// Stripe keeps a client_reference_id only if it is 1-200 of a-z A-Z 0-9 - _ (anything else is
// "silently dropped", docs.stripe.com/payment-links/url-parameters). lib/referral.js parseClientRef
// reads utm__{source}__{campaign}__{content}[__{landing}] and ref__{host}__{landing}.
export const CLIENT_REF_OK = /^(utm|ref)__[A-Za-z0-9_-]{0,195}$/;
export function clientRefFor(where, remembered) {
  const r = String(remembered || '');
  if (CLIENT_REF_OK.test(r) && r.length <= 200) return r;   // the ad / site that first sent her wins
  const w = TRIAL_WHERE.includes(where) ? where : 'signin';
  return 'utm__slickchart-app__' + w;
}

const EMAIL_OK = /^[^@\s]{1,100}@[^@\s]{1,100}\.[^@\s]{2,30}$/;
export function cleanEmail(e) { const s = String(e || '').trim().toLowerCase(); return EMAIL_OK.test(s) && s.length <= 200 ? s : ''; }

// The link object + its one price, cached per warm instance (ten minutes) so a tap costs one Stripe call.
const _cache = new Map();
async function linkFor(url) {
  const hit = _cache.get(url);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.v;
  const list = await stripeApi('GET', '/payment_links', { limit: 100, active: true });
  if (!list.ok) return null;
  const pl = (list.data.data || []).find(x => x && x.url === url);
  if (!pl) return null;
  const li = await stripeApi('GET', '/payment_links/' + pl.id + '/line_items', { limit: 5 });
  const price = li.ok && li.data.data && li.data.data[0] && li.data.data[0].price && li.data.data[0].price.id;
  if (!price) return null;
  const v = { link: pl, price };
  _cache.set(url, { at: Date.now(), v });
  return v;
}

// The Checkout Session parameters. Pure, so the test can read exactly what would be sent.
export function sessionParams({ link, price, email, clientRef, where, origin, withPromotions }) {
  const sd = link.subscription_data || {};
  const redirect = link.after_completion && link.after_completion.type === 'redirect' && link.after_completion.redirect && link.after_completion.redirect.url;
  const p = {
    mode: 'subscription',
    line_items: [{ price, quantity: 1 }],
    payment_method_collection: 'always',
    success_url: redirect || (origin + '/slickchart?paid={CHECKOUT_SESSION_ID}'),
    cancel_url: origin + '/slickchart?login=1',
    allow_promotion_codes: link.allow_promotion_codes ? 'true' : undefined,
    client_reference_id: clientRef,
    metadata: { lead_from: where },
    subscription_data: {},
    after_expiration: { recovery: { enabled: 'true', allow_promotion_codes: link.allow_promotion_codes ? 'true' : 'false' } },
  };
  if (email) p.customer_email = email;
  if (sd.trial_period_days) p.subscription_data.trial_period_days = sd.trial_period_days;
  const eb = sd.trial_settings && sd.trial_settings.end_behavior && sd.trial_settings.end_behavior.missing_payment_method;
  if (eb) p.subscription_data.trial_settings = { end_behavior: { missing_payment_method: eb } };
  if (!Object.keys(p.subscription_data).length) delete p.subscription_data;
  if (withPromotions) p.consent_collection = { promotions: 'auto' };
  return p;
}

let _ready = false;
export async function ensureTrialLeads(q) {
  if (_ready) return;
  await q`CREATE TABLE IF NOT EXISTS trial_leads (
    id bigserial PRIMARY KEY,
    at timestamptz NOT NULL DEFAULT now(),
    email text NOT NULL,
    lead_from text,
    plan text,
    session_id text
  )`;
  await q`CREATE INDEX IF NOT EXISTS trial_leads_email_idx ON trial_leads (email, at)`;
  _ready = true;
}

// Create the session. Returns { url, id } or { error }. Never throws.
export async function startTrialCheckout({ email, plan, where, remembered, origin }) {
  try {
    const pr = signupPricing();
    const url = plan === 'y' ? pr.checkoutUrlYear : pr.checkoutUrl;
    const lk = await linkFor(url);
    if (!lk) return { error: 'link-not-found' };
    const base = { link: lk.link, price: lk.price, email: cleanEmail(email), clientRef: clientRefFor(where, remembered),
      where: TRIAL_WHERE.includes(where) ? where : 'signin', origin };
    let r = await stripeApi('POST', '/checkout/sessions', sessionParams(Object.assign({ withPromotions: true }, base)));
    // consent_collection.promotions needs an extra Terms of Service in the Stripe dashboard and is
    // US-only; Stripe refuses the WHOLE session without it (api/build-checkout.js). Drop just that.
    if (!r.ok && /consent_collection|promotions/i.test(r.error || '')) r = await stripeApi('POST', '/checkout/sessions', sessionParams(Object.assign({ withPromotions: false }, base)));
    // Recovery must never cost a sale either.
    if (!r.ok && /after_expiration|recovery/i.test(r.error || '')) {
      const p = sessionParams(Object.assign({ withPromotions: false }, base)); delete p.after_expiration;
      r = await stripeApi('POST', '/checkout/sessions', p);
    }
    if (!r.ok || !r.data || !r.data.url) return { error: 'stripe: ' + String(r.error || r.status).slice(0, 120) };
    return { url: r.data.url, id: r.data.id };
  } catch (e) { return { error: 'threw: ' + String((e && e.message) || e).slice(0, 120) }; }
}
