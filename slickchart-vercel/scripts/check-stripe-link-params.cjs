#!/usr/bin/env node
// Every value the homepage adds to a Stripe payment link must be one Stripe KEEPS.
//
// Ashley, 2026-12-05: "you should have caught that before. what is the point of building something
// broken. dont do that again". Stripe silently drops a client_reference_id holding anything but
// a-z A-Z 0-9 - _ (docs.stripe.com/payment-links/url-parameters: "Invalid values are silently
// dropped, but your payment page continues to work as expected"). From 2026-11-20 the homepage put a
// "/" in it, checkout kept working, and no sign-up source was saved for two weeks. Nothing failed,
// so nothing noticed. This check runs the homepage's REAL button script (no browser) for every way a
// visitor arrives and fails if any link it builds carries a value Stripe would drop, if any untagged
// visit leaves without a source, or if the server parser (lib/referral.js) cannot read it back.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
// try.html is the trial route every other page links to (blog, switch, forms, pricing,
// esthetician-app, 2026-12-17). It carries a copy of the homepage's button script, so it is run
// through every case too and must build EXACTLY the homepage's links.
function buttonScript(file) {
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const at = html.indexOf('var STRIPE_LINK = ');
  if (at < 0) { console.error('stripe-link-params: STRIPE_LINK not found in ' + file); process.exit(1); }
  const s0 = html.lastIndexOf('<script>', at) + '<script>'.length, s1 = html.indexOf('</script>', at);
  return html.slice(s0, s1);
}
const SCRIPT = buttonScript('index.html');
const TRY_SCRIPT = buttonScript('try.html');

const ref = fs.readFileSync(path.join(ROOT, 'lib/referral.js'), 'utf8');
const p0 = ref.indexOf('function _landingOf'), p1 = ref.indexOf('export async function recordSignupSource');
if (p0 < 0 || p1 < 0) { console.error('stripe-link-params: parseClientRef not found in lib/referral.js'); process.exit(1); }
const parseClientRef = new Function(ref.slice(p0, p1).replace(/export function/g, 'function') + '\nreturn parseClientRef;')();

const STRIPE_OK = /^[A-Za-z0-9_-]{1,200}$/;
function run(c, script) {
  const store = Object.assign({}, c.storage || {});
  const links = [{ attr: 'data-cta', href: '' }, { attr: 'data-cta-year', href: '' }];
  const el = () => ({ style: {}, setAttribute() {}, querySelector: () => ({}), set innerHTML(v) {} });
  const u = new URL(c.url);
  const ctx = {
    URL, URLSearchParams, JSON, Date, String, Object, decodeURIComponent, encodeURIComponent,
    location: { href: u.href, pathname: u.pathname, search: u.search, hash: u.hash, hostname: u.hostname },
    history: { replaceState() {} },
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    document: {
      referrer: c.referrer || '',
      querySelectorAll: sel => ({ forEach: fn => links.filter(l => sel.includes(l.attr + ']')).forEach(l => fn({ setAttribute: (_, v) => { l.href = v; } })) }),
      createElement: el, getElementById: () => null, querySelector: () => null, body: { insertBefore() {}, firstChild: null, appendChild() {} }
    }
  };
  vm.runInNewContext(script || SCRIPT, ctx, { timeout: 2000 });
  return links.map(l => l.href);
}

const first = (r, p) => JSON.stringify({ r, p, t: Date.now() });
const CASES = [
  { name: 'ad link on the homepage', url: 'https://slickchart.app/?utm_source=chatgpt.com&utm_campaign=blog', want: { source: 'chatgptcom' } },
  { name: 'ad link saved from a deep blog page', url: 'https://slickchart.app/', storage: { slicksrc: JSON.stringify({ s: 'utm__pinterest__app__pin7', p: '/blog/how-to-chart-a-chemical-peel-for-sensitive-skin', t: Date.now() }) }, want: { source: 'pinterest', landing: '/blog/how-to-chart-a-chemical-peel-for-sensitive-skin' } },
  { name: 'Google search, no tag', url: 'https://slickchart.app/', storage: { slickfirst: first('google.com', '/') }, want: { referrer: 'google.com' } },
  { name: 'Instagram bio link to a forms page', url: 'https://slickchart.app/', storage: { slickfirst: first('l.instagram.com', '/esthetician-forms') }, want: { referrer: 'l.instagram.com', landing: '/esthetician-forms' } },
  { name: 'came straight in', url: 'https://slickchart.app/', want: { direct: true } },
  { name: 'referral code and an ad', url: 'https://slickchart.app/r/JENNIE17?utm_source=facebook&utm_content=reel-3', want: { source: 'facebook' }, code: 'JENNIE17' }
];
let bad = 0;
for (const c of CASES) {
  const hrefs = run(c);
  const tryHrefs = run(c, TRY_SCRIPT);
  if (JSON.stringify(tryHrefs) !== JSON.stringify(hrefs)) { bad++; console.error(`stripe-link-params: FAIL ${c.name}: /try builds ${tryHrefs.join(' , ')} but the homepage builds ${hrefs.join(' , ')}`); }
  for (const h of hrefs) {
    let id = null, promo = null, fail = '';
    try { const q = new URL(h).searchParams; id = q.get('client_reference_id'); promo = q.get('prefilled_promo_code'); } catch (e) { fail = 'not a URL: ' + h; }
    if (!fail && !id) fail = 'no client_reference_id (this sign-up would have no source)';
    else if (!fail && !STRIPE_OK.test(id)) fail = 'client_reference_id Stripe would DROP: ' + id;
    else if (!fail && c.code && promo !== c.code) fail = 'referral code not carried: ' + promo;
    else if (!fail && promo != null && !/^[A-Za-z0-9]{1,30}$/.test(promo)) fail = 'promo code Stripe would drop: ' + promo;
    else if (!fail) {
      const got = parseClientRef(id);
      if (!got) fail = 'server cannot read it back: ' + id;
      else for (const [k, v] of Object.entries(c.want)) if (got[k] !== v) fail = `server read ${k}=${JSON.stringify(got[k])}, want ${JSON.stringify(v)} from ${id}`;
    }
    if (fail) { bad++; console.error(`stripe-link-params: FAIL ${c.name}: ${fail}`); }
  }
}
if (bad) process.exit(1);
console.log(`stripe-link-params: clean (${CASES.length} ways in, every Stripe link value is one Stripe keeps and the server reads back; /try builds the same links as the homepage)`);
