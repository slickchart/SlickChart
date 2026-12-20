// Live Google reviews (2026-12-19): page rendering + lib/gbp.js against a mocked Google and DB.
import { register } from 'node:module';
const V = new URL('../../slickchart-vercel/', import.meta.url);
register('./hooks.mjs', import.meta.url); process.env.DATABASE_URL = 'postgres://fake'; process.env.SESSION_SECRET = 'test-secret-0123456789';
let fails = 0; const ok = (n, c) => { if (!c) { fails++; console.log('FAIL', n); } else console.log('ok  ', n); };

const { renderSite } = await import(new URL('lib/site-page.js', V).href);
const { defaultConfig } = await import(new URL('lib/site.js', V).href);
const biz = { name: 'Test Studio', city: 'Austin', state: 'TX' };
function page(gr, extra) {
  const cfg = Object.assign(defaultConfig(), { on: true }, extra || {}); cfg.sections.forEach(s => { s.on = true; });
  return renderSite({ slug: 't', origin: 'https://slickchart.app', brand: { name: 'Test Studio' }, biz, cfg, photos: [], menu: [{ name: 'Facial', price: 90, mins: 60 }],
    hours: null, tz: 'America/Chicago', profs: ['esty'], bookHref: '/book/t?book=1', bookExt: 0, bookHow: 'form', ig: null, gr, preview: false, shop: [], amzStore: '', svcItem: null, svcKey: '' });
}
const gr = { title: 'Test Studio', maps: 'https://maps.google.com/?cid=123', rating: 4.8, count: 37,
  reviews: [{ stars: 5, text: 'Loved it <script>alert(1)</script>', name: 'Jo R', photo: 'https://lh3.googleusercontent.com/a/x', when: '2026-12-01' },
            { stars: 2, text: 'Ran late', name: 'Sam', photo: '', when: '2026-11-20' }] };
let h = page(gr);
ok('Google rating chip in hero', /★ 4\.8 · 37 Google reviews/.test(h));
ok('Google summary line', /<b>4\.8<\/b> out of 5 from 37 Google reviews/.test(h));
ok('both reviews, the 2-star one too', /Loved it/.test(h) && /Ran late/.test(h));
ok('review text escaped', !/<script>alert/.test(h));
ok('attribution: reviewer + Google review label', /Jo R<small> · Google review/.test(h));
ok('link to all reviews on Google', /href="https:\/\/maps\.google\.com\/\?cid=123"[^>]*>See all 37 reviews on Google/.test(h));
ok('no AggregateRating schema (self-serving)', !/AggregateRating/.test(h));
h = page(null, { reviews: [{ text: 'Nice', stars: 5, name: 'A' }] });
ok('no Google: her own reviews still show as before', /Client reviews/.test(h) && /Nice/.test(h) && !/Google review<\/small>/.test(h));
h = page(gr, { reviews: [{ text: 'Her own one', stars: 5, name: 'B' }] });
ok('Google + her own together', /Her own one/.test(h) && /Loved it/.test(h));
const cfgOff = Object.assign(defaultConfig(), { on: true }); cfgOff.sections.forEach(s => { s.on = s.id !== 'reviews'; });
h = renderSite({ slug: 't', origin: 'https://slickchart.app', brand: { name: 'T' }, biz, cfg: cfgOff, photos: [], menu: [], hours: null, tz: '', profs: [], bookHref: '', bookExt: 0, bookHow: 'none', ig: null, gr, preview: false, shop: [], amzStore: '', svcItem: null, svcKey: '' });
ok('reviews section off: no Google rating anywhere', !/Google review/.test(h));

// ── lib/gbp.js with a fake DB and fake Google ──
process.env.GBP_CLIENT_ID = 'cid.apps.googleusercontent.com'; process.env.GBP_CLIENT_SECRET = 'x'; process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'k'.repeat(64);
const rows = {};
globalThis.__SC_FAKE_SQL = (strings, ...vals) => {
  const q = strings.join('?').replace(/\s+/g, ' ');
  if (/^ ?CREATE/.test(q)) return [];
  if (/INSERT INTO gbp_connections/.test(q)) { const [pid, enc, locs, loc, title, maps] = vals; rows[pid] = { refresh_enc: enc, locations_json: locs, location: loc, title, maps_uri: maps, reviews_json: null, reviews_at: null, status: 'ok' }; return []; }
  if (/SELECT .* FROM gbp_connections WHERE provider_id/.test(q)) { const r = rows[vals[0]]; return r ? [Object.assign({}, r)] : []; }
  if (/UPDATE gbp_connections SET location/.test(q)) { const pid = vals[vals.length - 1]; Object.assign(rows[pid], { location: vals[0], title: vals[1], maps_uri: vals[2], reviews_json: null }); return []; }
  if (/UPDATE gbp_connections SET reviews_json = \?, reviews_at = now\(\), status = 'ok'/.test(q)) { rows[vals[1]].reviews_json = vals[0]; rows[vals[1]].reviews_at = new Date().toISOString(); return []; }
  if (/UPDATE gbp_connections SET status = 'expired'/.test(q)) { rows[vals[0]].status = 'expired'; rows[vals[0]].reviews_json = null; return []; }
  if (/DELETE FROM gbp_connections/.test(q)) { delete rows[vals[0]]; return []; }
  return [];
};
let calls = [], revoked = false, reviewStatus = 200;
globalThis.fetch = async (url, opts) => {
  url = String(url); calls.push(url);
  const J = (o, s) => ({ ok: (s || 200) < 400, status: s || 200, json: async () => o });
  if (url.startsWith('https://oauth2.googleapis.com/token')) {
    const b = String(opts.body);
    if (/grant_type=authorization_code/.test(b)) return J({ access_token: 'at', refresh_token: 'rt-secret', scope: 'https://www.googleapis.com/auth/business.manage' });
    return reviewStatus === 400 ? J({ error: 'invalid_grant' }, 400) : J({ access_token: 'at2' });
  }
  if (url.startsWith('https://oauth2.googleapis.com/revoke')) { revoked = true; return J({}); }
  if (url.startsWith('https://mybusinessaccountmanagement.googleapis.com/v1/accounts')) return J({ accounts: [{ name: 'accounts/11' }] });
  if (url.includes('/v1/accounts/11/locations')) return J({ locations: [{ name: 'locations/21', title: 'Studio A', metadata: { mapsUri: 'https://maps.google.com/?cid=1' } }, { name: 'locations/22', title: 'Studio B', storefrontAddress: { addressLines: ['1 Main'], locality: 'Austin' } }] });
  if (url.includes('mybusiness.googleapis.com/v4/accounts/11/locations/21/reviews')) return J({ averageRating: 4.86, totalReviewCount: 40, reviews: [
    { starRating: 'FIVE', comment: 'Great facial\n\n(Translated by Google)\nGran facial', reviewer: { displayName: 'Ana', profilePhotoUrl: 'https://lh3.googleusercontent.com/a/1' }, createTime: '2026-12-02T00:00:00Z' },
    { starRating: 'FOUR', comment: '', reviewer: { displayName: 'NoText' } },
    { starRating: 'ONE', comment: 'Bad', reviewer: { isAnonymous: true, profilePhotoUrl: 'https://evil.example/x.png' } }] });
  return J({ error: { message: 'unexpected ' + url } }, 500);
};
const G = await import(new URL('lib/gbp.js', V).href);
const u = G.authorizeUrl('STATE');
ok('sign-in asks only business.manage, offline', /scope=https%3A%2F%2Fwww\.googleapis\.com%2Fauth%2Fbusiness\.manage&/.test(u) && /access_type=offline/.test(u) && /redirect_uri=https%3A%2F%2Fslickchart\.app%2Fapi%2Fgbp-callback/.test(u));
const t = await G.exchangeCode('c');
ok('two listings found', t.locations.length === 2 && t.locations[0].name === 'accounts/11/locations/21');
await G.storeConnection('provA', t);
ok('refresh token stored encrypted', rows.provA.refresh_enc && !String(rows.provA.refresh_enc).includes('rt-secret'));
ok('two listings: none picked yet', rows.provA.location === null);
ok('no listing yet: no reviews', (await G.googleReviews('provA')) === null);
ok('cannot pick a listing not on HER account', (await G.chooseLocation('provA', 'accounts/99/locations/1')) === false);
ok('another provider cannot pick on hers', (await G.chooseLocation('provB', 'accounts/11/locations/21')) === false);
ok('picks her own listing', (await G.chooseLocation('provA', 'accounts/11/locations/21')) === true);
const st = await G.connectionStatus('provA');
ok('status never carries the token', !JSON.stringify(st).includes('rt') || !/rt-secret|refresh/.test(JSON.stringify(st)));
let r = await G.googleReviews('provA');
ok('Google rating as given (rounded to .1) and count', r.rating === 4.9 && r.count === 40);
ok('translation stripped, text-less dropped, 1-star kept', r.reviews.length === 2 && r.reviews[0].text === 'Great facial' && r.reviews[1].text === 'Bad');
ok('anonymous named, photo only from googleusercontent', r.reviews[1].name === 'A Google user' && r.reviews[1].photo === '');
ok('maps link carried', r.maps === 'https://maps.google.com/?cid=1');
calls = []; r = await G.googleReviews('provA');
ok('second read within 6h uses the copy (no Google call)', calls.length === 0 && r.count === 40);
rows.provA.reviews_at = new Date(Date.now() - 7 * 3600e3).toISOString(); reviewStatus = 400;
r = await G.googleReviews('provA');
ok('revoked permission: marked expired, nothing shown', r === null && rows.provA.status === 'expired');
ok('expired shows in status', (await G.connectionStatus('provA')).expired === true);
await G.disconnect('provA');
ok('disconnect revokes at Google and deletes', revoked && !rows.provA);
console.log(fails ? fails + ' FAILED' : 'all pass'); process.exit(fails ? 1 : 0);
