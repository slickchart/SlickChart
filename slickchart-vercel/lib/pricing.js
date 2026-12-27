// The SlickChart price, in ONE place. Ashley raised it for NEW sign-ups (2026-11-04): from 12:00am
// Pacific on Saturday 2026-11-07 a new provider pays $17/month or $170/year. Everyone who signed up
// before that keeps $10/month or $100/year for life.
//
// Nothing here touches an existing Stripe subscription. A subscription keeps the price it was
// created with; this file only decides which payment link and which numbers a NEW person is shown.
//
// Fail-safe: the new price only shows once BOTH new payment links exist (the constants below, or
// STRIPE_PAYMENT_LINK_17 / STRIPE_PAYMENT_LINK_YEARLY_170 in Vercel). Until then everything stays on
// $10/$100, so a missing link can never leave a sign-up page pointing nowhere or quoting a price its
// checkout does not charge.
//
// The landing page (index.html) carries the same date and links in its own script. Keep them equal.
// No imports on purpose: lib/email.js and lib/nurture.js read this, and must stay importable alone.
// Same address as lib/stripe-subs.js YEARLY_LINK.
const YEARLY_LINK = 'https://buy.stripe.com/4gM28q8r91Qd92c7WJ4wM01';

export const PRICE_CHANGE_AT = Date.parse('2026-11-07T00:00:00-08:00'); // 12:00am PST, Sat Nov 7
// The $10/month link the landing page has always used (index.html STRIPE_LINK).
export const OLD_MONTHLY_LINK = 'https://buy.stripe.com/14AeVc0YH1Qd2DO1yl4wM00';
export const NEW_MONTHLY_LINK = 'https://buy.stripe.com/4gM8wOfTB9iF1zK3Gt4wM05';
export const NEW_YEARLY_LINK = 'https://buy.stripe.com/8x2bJ05eXcuRbak2Cp4wM04';

// PRICE FOR LIFE (index.html and pricing.html: "Join now and keep $X/month for life"). Every price
// SlickChart has ever charged is an ERA below, oldest first. A member keeps the price of the era they
// joined in for as long as they are a member, and gets it again if they cancel and come back.
//
// TO RAISE THE PRICE FOR NEW PEOPLE: APPEND an era (date, month, year, its two NEW Stripe payment
// links). NEVER edit, reorder or remove an existing era, and never touch an existing Stripe
// subscription: each one already holds its member's price, and that price is the promise.
// scripts/check-price-for-life.cjs (CI) fails if an era changes or if any code changes a live
// subscription's price.
//
// The earlier code knew only two prices and sent anyone who had paid $17 to "today's sign-up price",
// which would have charged a returning $17 member the NEXT price after a raise.
export const PRICE_ERAS = [
  { from: -Infinity, month: 10, year: 100,
    link: () => process.env.STRIPE_PAYMENT_LINK || OLD_MONTHLY_LINK,
    linkYear: () => process.env.STRIPE_PAYMENT_LINK_YEARLY || YEARLY_LINK },
  { from: PRICE_CHANGE_AT, month: 17, year: 170,
    link: () => process.env.STRIPE_PAYMENT_LINK_17 || NEW_MONTHLY_LINK,
    linkYear: () => process.env.STRIPE_PAYMENT_LINK_YEARLY_170 || NEW_YEARLY_LINK },
];

function plan(e) {
  return { month: e.month, year: e.year, checkoutUrl: e.link(), checkoutUrlYear: e.linkYear(),
    monthLabel: '$' + e.month + '/month', yearLabel: '$' + e.year + '/year',
    // what 12 months would cost at the monthly price, for "instead of $X"
    yearFull: e.month * 12 };
}

// An era can be sold once its date has come AND both its links exist. Fail-safe: a missing link
// leaves the previous era on sale rather than a sign-up page pointing nowhere.
function sellable(e) { return !!(e.link() && e.linkYear()); }

// The era that was on sale at time t (the first era if t is unknown or before them all).
function eraAt(t, eras = PRICE_ERAS) {
  let pick = eras[0];
  for (const e of eras) if (Number.isFinite(t) ? t >= e.from : false) { if (sellable(e)) pick = e; }
  return pick;
}

// Is the $17 price live right now (date reached AND both links present)?
export function newPriceLive(now = Date.now()) { return eraAt(now) !== PRICE_ERAS[0]; }

// The price a NEW person signing up right now pays.
export function signupPricing(now = Date.now(), eras = PRICE_ERAS) { return plan(eraAt(now, eras)); }

// The price for an EXISTING account that has to renew (card gave up, or she cancelled and came
// back). Ashley's words: "Providers who signed up at $10/month keep that for life", and the same
// promise is on the page today for every later price. What she last paid decides it when we know
// it (someone can pay $10 on Friday and only make the account on Sunday): the newest era whose price
// is not above what she paid. Otherwise the era on sale when the account was made. Unknown is
// treated as the earliest era: charging a member too much is the worse mistake.
export function renewPricing({ createdAt, planAmount, planInterval } = {}, now = Date.now(), eras = PRICE_ERAS) {
  const amt = Number(planAmount);
  if (Number.isFinite(amt) && amt > 0) {
    let pick = eras[0];
    for (const e of eras) {
      const cents = (planInterval === 'year' ? e.year : e.month) * 100;
      if (cents <= amt && e.from <= now && sellable(e)) pick = e;
    }
    return plan(pick);
  }
  const t = createdAt ? Date.parse(createdAt instanceof Date ? createdAt.toISOString() : String(createdAt)) : NaN;
  return plan(eraAt(Math.min(t, now), eras));
}

// The yearly price an existing MONTHLY subscriber switches to: $10/month -> $100/year,
// $17/month -> $170/year. Ten months for twelve, in cents.
export function yearlyCentsFor(monthlyCents) {
  const m = Number(monthlyCents);
  return Number.isFinite(m) && m > 0 ? m * 10 : null;
}
