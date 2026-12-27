#!/usr/bin/env node
// PRICE FOR LIFE. index.html and pricing.html promise: "Join now and keep $X/month for life". The
// promise is kept by two things, and this check guards both (2026-12-27):
//
// 1. Each member's Stripe subscription holds the price they joined at. Stripe never moves an
//    existing subscription to a new price on its own (docs.stripe.com/billing/subscriptions/change-price:
//    a price change happens only when a subscription is updated with a new price). So no code here
//    may update a live subscription's price. The one exception is "Switch to yearly"
//    (api/create-portal-session.js), which moves a member to ten times THEIR OWN monthly price and
//    which they confirm themselves on Stripe's screen.
// 2. lib/pricing.js PRICE_ERAS: what a member who cancels and comes back is charged. An era may only
//    be APPENDED. Editing or removing one would quote a returning member someone else's price.
//
// Raising the price for new people is allowed and easy: append an era. This check fails only if an
// existing member could end up paying more.
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const fail = [];

// --- 1. no code changes a live subscription's price ---------------------------------------------
const ALLOW = new Set(['api/create-portal-session.js']);
const PRICE_WRITES = [
  /subscription_items/,                                   // the item endpoint changes a price directly
  /subscription_schedules/,                               // schedules change a price at a later date
  /['"`]items\[\d*\]\[price\]/,                           // form-encoded items[0][price] on a subscription
  /\[subscription_update_confirm\]\[items\]/,             // portal flow that confirms a new price
];
function walk(dir, out) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) { if (f.name !== 'node_modules') walk(p, out); }
    else if (/\.(c|m)?js$/.test(f.name)) out.push(p);
  }
  return out;
}
for (const file of [...walk(path.join(ROOT, 'api'), []), ...walk(path.join(ROOT, 'lib'), [])]) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  if (ALLOW.has(rel)) continue;
  const src = fs.readFileSync(file, 'utf8');
  for (const re of PRICE_WRITES) {
    if (re.test(src)) fail.push(rel + ' looks like it changes a subscription\'s price (' + re + '). '
      + 'Existing members keep their price for life: change it only for new sign-ups, by appending an era in lib/pricing.js.');
  }
  // an object-form update of a subscription: POST to /subscriptions with an items list
  // an object-form update: a POST to /subscriptions whose arguments carry items or a price
  const postRe = /stripeApi\(\s*['"]POST['"]\s*,\s*['"`]\/subscriptions[^]{0,400}/g;
  for (const m of src.matchAll(postRe)) {
    const args = m[0].split(/\)\s*;/)[0];
    if (/\bitems\b|\bprice\b/.test(args)) fail.push(rel + ' POSTs to /subscriptions with items or a price: that changes a member\'s price.');
  }
}
// The yearly switch must stay pinned to ten times the member's own monthly price.
const portal = fs.readFileSync(path.join(ROOT, 'api/create-portal-session.js'), 'utf8');
if (!/yearlyCentsFor\(pr\.unit_amount\)/.test(portal) || !/x\.unit_amount === want/.test(portal))
  fail.push('api/create-portal-session.js: "Switch to yearly" no longer picks ten times the member\'s OWN monthly price.');

// --- 2. eras are append-only, and the tests pass ------------------------------------------------
(async () => {
  const P = await import(path.join(ROOT, 'lib/pricing.js'));
  // Every era that has ever been sold. Append to this list in the SAME change that appends an era.
  const FROZEN = [
    { from: -Infinity, month: 10, year: 100 },
    { from: Date.parse('2026-11-07T00:00:00-08:00'), month: 17, year: 170 },
  ];
  const E = P.PRICE_ERAS || [];
  FROZEN.forEach((f, i) => {
    const e = E[i];
    if (!e || e.from !== f.from || e.month !== f.month || e.year !== f.year)
      fail.push('lib/pricing.js PRICE_ERAS[' + i + '] changed. Was $' + f.month + '/$' + f.year
        + '. Members who joined then keep that price for life: append a new era instead.');
  });
  for (let i = 1; i < E.length; i++) if (!(E[i].from > E[i - 1].from)) fail.push('lib/pricing.js PRICE_ERAS must be in date order.');
  if (E.length > FROZEN.length) fail.push('lib/pricing.js has a new era: add it to FROZEN in scripts/check-price-for-life.cjs too.');
  try { execFileSync(process.execPath, [path.join(ROOT, 'scripts/test-pricing.mjs')], { stdio: 'pipe' }); }
  catch (e) { fail.push('scripts/test-pricing.mjs failed:\n' + String(e.stderr || e.stdout || e.message)); }

  if (fail.length) { console.error('PRICE FOR LIFE check failed:\n- ' + fail.join('\n- ')); process.exit(1); }
  console.log('price for life: ' + E.length + ' eras intact, no code changes a member\'s price, pricing tests pass');
})();
