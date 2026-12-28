// Buy now on provider websites (2026-12-28). Rendering + api/site-buy.js against a fake DB and fake Square.
import { register } from 'node:module';
const V = new URL('../../slickchart-vercel/', import.meta.url);
register('./hooks.mjs', import.meta.url); process.env.DATABASE_URL = 'postgres://fake'; process.env.SESSION_SECRET = 'test-secret-0123456789';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'k'.repeat(64);
let fails = 0; const ok = (n, c) => { if (!c) { fails++; console.log('FAIL', n); } else console.log('ok  ', n); };

const { renderSite, priceCents, buyWays } = await import(new URL('lib/site-page.js', V).href);
const { defaultConfig, cleanConfig, previewKey } = await import(new URL('lib/site.js', V).href);
const { encrypt } = await import(new URL('lib/crypto.js', V).href);

ok('price $48', priceCents('$48') === 4800); ok('price 48.50', priceCents('48.50') === 4850); ok('price 1,250', priceCents('$1,250') === 125000);
ok('no price for "from $40"', !priceCents('from $40')); ok('no price for empty', !priceCents('')); ok('no price for 0', !priceCents('0'));
ok('pay defaults: on, no shipping', JSON.stringify(cleanConfig({}).pay) === JSON.stringify({ on: true, ship: false, fee: '' }));
ok('fee cleaned', cleanConfig({ pay: { ship: true, fee: '$7.5x' } }).pay.fee === '7.5');
ok('fee too big dropped', cleanConfig({ pay: { fee: '9999' } }).pay.fee === '');

const biz = { name: 'Test Studio', phone: '(555) 201-3344' };
function page(pay, shop, note) {
  const cfg = Object.assign(defaultConfig(), { on: true, showPhone: true }); cfg.sections.forEach(s => { s.on = true; });
  return renderSite({ slug: 'studio-a', origin: 'https://slickchart.app', brand: { name: 'Test Studio' }, biz, cfg, photos: [], menu: [{ name: 'Facial', price: 90, mins: 60 }],
    hours: null, tz: '', profs: ['esty'], bookHref: '/book/studio-a?book=1', bookExt: 0, bookHow: 'form', ig: null, gr: null, preview: false,
    shop, amzStore: '', svcItem: null, svcKey: '', pay, buyNote: note || '' });
}
const shop = [{ name: 'Glow Serum', price: '48', inOffice: true }, { name: 'Ask Me Mask', price: 'ask', inOffice: true }, { name: 'Brand Cream', price: '60', url: 'https://brand.example.org/c' }];
let h = page(null, shop);
ok('no Square: no Buy now form at all', !/api\/site-buy/.test(h) && !/Buy now/.test(h));
ok('no Square: pickup still offered', /Pick it up at your visit/.test(h));
h = page({ slug: 'studio-a', pv: '', ship: false }, shop);
ok('Square: Buy now form posts to /api/site-buy', (h.match(/action="\/api\/site-buy"/g) || []).length === 2);
ok('Buy now only for priced products', !/name="p" value="Ask Me Mask"/.test(h) && /name="p" value="Glow Serum"/.test(h));
ok('form carries no price', !/name="price"|name="amount"/.test(h));
ok('Buy now shows price', /Buy now · \$48/.test(h));
ok('pickup wording', /pick it up at your visit/.test(h));
ok('the card button says Buy now', /class="mini bn"[^>]*>Buy now/.test(h));
ok('other ways still there (brand link, pickup)', /brand\.example\.org/.test(h) && /Pick it up at your visit/.test(h));
h = page({ slug: 'studio-a', pv: '', ship: true }, shop);
ok('shipping wording', /Have it shipped or pick it up/.test(h));
h = page({ slug: 'studio-a', pv: '123456789.' + 'a'.repeat(32), ship: false }, shop);
ok('preview key carried in form', /name="pv" value="123456789\.a{32}"/.test(h));
ok('thank-you note', /Your order went through/.test(page({ slug: 'studio-a' }, shop, 'bought')));
ok('error note', /not available for that one/.test(page({ slug: 'studio-a' }, shop, 'square')));
ok('product name escaped in form', !/X"><script>/.test(page({ slug: 'studio-a' }, [{ name: 'X"><script>', price: '5', inOffice: true }])));

// ── api/site-buy.js ──
const catA = JSON.stringify([{ name: 'Glow Serum', price: '48', inOffice: true }, { name: 'Ask Me Mask', price: 'ask', inOffice: true }]);
const catB = JSON.stringify([{ name: 'Glow Serum', price: '999', inOffice: true }]);
const db = {
  providers: { 'studio-a': { id: 'pA', name: 'A' }, 'studio-b': { id: 'pB', name: 'B' }, 'studio-c': { id: 'pC', name: 'C' } },
  sites: { pA: JSON.stringify(Object.assign(defaultConfig(), { on: true })), pB: JSON.stringify(Object.assign(defaultConfig(), { on: true, pay: { on: true, ship: true, fee: '7' } })),
           pC: JSON.stringify(Object.assign(defaultConfig(), { on: false })) },
  kv: { pA: { sc_shop_catalog: catA }, pB: { sc_shop_catalog: catB }, pC: { sc_shop_catalog: catA } },
  sq: { pA: { provider_id: 'pA', access_token: encrypt('TOKEN-A'), refresh_token: encrypt('R'), location_id: 'LA' }, pB: { provider_id: 'pB', access_token: encrypt('TOKEN-B'), refresh_token: encrypt('R'), location_id: 'LB' } }
};
globalThis.__SC_FAKE_SQL = (strings, ...vals) => {
  const q = strings.join('?').replace(/\s+/g, ' ');
  if (/FROM providers WHERE consult_slug/.test(q)) { const p = db.providers[vals[0]]; return p ? [p] : []; }
  if (/SELECT config FROM provider_sites WHERE provider_id/.test(q)) { const c = db.sites[vals[0]]; return c ? [{ config: c }] : []; }
  if (/SELECT v FROM kv WHERE owner/.test(q)) { const v = (db.kv[vals[0]] || {})[vals[1]]; return v ? [{ v }] : []; }
  if (/FROM square_connections WHERE provider_id/.test(q)) { const r = db.sq[vals[0]]; return r ? [Object.assign({}, r)] : []; }
  return [];
};
let sqCalls = [];
globalThis.fetch = async (url, opts) => {
  url = String(url);
  if (/online-checkout\/payment-links/.test(url)) { sqCalls.push({ url, auth: opts.headers.Authorization, body: JSON.parse(opts.body) });
    return new Response(JSON.stringify({ payment_link: { url: 'https://square.link/u/abc' + sqCalls.length } }), { status: 200 }); }
  if (/\/v2\/locations/.test(url)) return new Response(JSON.stringify({ location: { id: 'LA', currency: 'USD' }, locations: [{ id: 'LA', currency: 'USD', status: 'ACTIVE' }] }), { status: 200 });
  return new Response('{}', { status: 200 });
};
const handler = (await import(new URL('api/site-buy.js', V).href)).default;
let ipN = 0;
async function call(method, body, ip) {
  const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; return this; }, send(o) { this.body = o; return this; }, end() { return this; } };
  await handler({ method, body, headers: { 'x-real-ip': ip || ('1.2.3.' + (++ipN)) }, query: {} }, res);
  return res;
}
let r = await call('GET', {});
ok('GET refused (crawlers never make checkouts)', r.statusCode === 405 && !sqCalls.length);
r = await call('POST', { s: 'studio-a', p: 'Glow Serum', price: '1', amount: 1 });
ok('A: 303 to Square checkout', r.statusCode === 303 && /^https:\/\/square\.link\//.test(r.headers.location));
ok('A: her own token', sqCalls[0] && sqCalls[0].auth === 'Bearer TOKEN-A');
ok('A: price from HER catalog, not the request', sqCalls[0] && sqCalls[0].body.quick_pay.price_money.amount === 4800);
ok('A: her location', sqCalls[0].body.quick_pay.location_id === 'LA');
ok('A: no shipping by default', !(sqCalls[0].body.checkout_options || {}).ask_for_shipping_address);
ok('A: comes back to her website', /^https:\/\/slickchart\.app\/book\/studio-a\?bought=1/.test((sqCalls[0].body.checkout_options || {}).redirect_url || ''));
r = await call('POST', { s: 'studio-b', p: 'Glow Serum' });
ok('B: its own token and price (no crossover)', sqCalls[1].auth === 'Bearer TOKEN-B' && sqCalls[1].body.quick_pay.price_money.amount === 99900);
ok('B: shipping asked, with her fee', sqCalls[1].body.checkout_options.ask_for_shipping_address === true && sqCalls[1].body.checkout_options.shipping_fee.charge.amount === 700);
const n0 = sqCalls.length;
r = await call('POST', { s: 'studio-a', p: 'Ask Me Mask' });
ok('unpriced: back to her page, no checkout', r.statusCode === 303 && /buy=noprice/.test(r.headers.location) && sqCalls.length === n0);
r = await call('POST', { s: 'studio-a', p: 'Not Hers' });
ok('unknown product: back, no checkout', /buy=gone/.test(r.headers.location) && sqCalls.length === n0);
r = await call('POST', { s: 'studio-c', p: 'Glow Serum' });
ok('website off: no checkout', /buy=off/.test(r.headers.location) && sqCalls.length === n0);
r = await call('POST', { s: 'studio-c', p: 'Glow Serum', pv: previewKey('pA', 600) });
ok('another provider\'s preview key does not open C', /buy=off/.test(r.headers.location) && sqCalls.length === n0);
r = await call('POST', { s: 'studio-c', p: 'Glow Serum', pv: previewKey('pC', 600) });
ok('C (no Square) with her own preview: told no Square, never a shared token', /buy=nosquare/.test(r.headers.location) && sqCalls.length === n0);
db.sites.pA = JSON.stringify(Object.assign(defaultConfig(), { on: true, pay: { on: false } }));
r = await call('POST', { s: 'studio-a', p: 'Glow Serum' });
ok('Buy now switched off: no checkout', /buy=off/.test(r.headers.location) && sqCalls.length === n0);
db.sites.pA = JSON.stringify(Object.assign(defaultConfig(), { on: true }));
r = await call('POST', { s: 'nobody', p: 'Glow Serum' });
ok('unknown slug: 404', r.statusCode === 404);
r = await call('POST', { s: '../x', p: 'Glow Serum' });
ok('bad slug: 400', r.statusCode === 400);
let busy = false; for (let i = 0; i < 25; i++) { r = await call('POST', { s: 'studio-a', p: 'Glow Serum' }, '9.9.9.9'); if (/buy=busy/.test(r.headers.location || '')) busy = true; }
ok('one visitor is rate limited', busy);
const a1 = sqCalls[sqCalls.length - 1].body.idempotency_key, a2 = sqCalls[sqCalls.length - 2].body.idempotency_key;
ok('same visitor, same product, same minutes: same idempotency key', a1 === a2);

const { payStatus } = await import(new URL('lib/site-buy.js', V).href);
const ps = await payStatus('pA');
ok('payStatus A: Square, 1 priced, 1 unpriced', ps.square && ps.priced === 1 && ps.unpriced === 1 && ps.unpricedNames[0] === 'Ask Me Mask');
const pc = await payStatus('pC');
ok('payStatus C: no Square', !pc.square && pc.products === 2);
console.log(fails ? fails + ' FAILED' : 'all pass'); process.exit(fails ? 1 : 0);
