// Your website > Reviews: the Google reviews card (2026-12-19). Routed, no local server.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs';
const ROOT = new URL('../../slickchart-vercel/', import.meta.url).pathname;
const eng = process.env.SC_ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const W = parseInt(process.env.SC_W || '390', 10);
const b = await eng.launch(); const res = [];
const ctx = await b.newContext({ viewport: { width: W, height: 860 }, serviceWorkers: 'block' });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.addInitScript(() => { localStorage.setItem('sc_token', 'T'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_hide_sample', '1'); });
const { defaultConfig } = await import('../../slickchart-vercel/lib/site.js');
const S = { google: { connected: false, available: true }, posts: [], dels: 0 };
await p.route('http://sc.test/**', async r => {
  const req = r.request(); const u = new URL(req.url());
  if (u.pathname === '/api/site' && req.method() === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, cfg: defaultConfig(), photos: [], slug: 'glow', previewKey: '1.a', instagram: { connected: false, available: false }, google: S.google, templates: [], sectionLabels: {}, menu: null, book: { how: 'form', bookingOn: true } }) });
  if (u.pathname === '/api/gbp') {
    if (req.method() === 'POST') { const j = JSON.parse(req.postData() || '{}'); S.posts.push(j); if (j.location) return r.fulfill({ contentType: 'application/json', body: '{"ok":true}' }); return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ url: 'http://sc.test/google-signin' }) }); }
    if (req.method() === 'DELETE') { S.dels++; return r.fulfill({ contentType: 'application/json', body: '{"ok":true}' }); }
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify(Object.assign({}, S.google, { location: 'accounts/1/locations/2', title: 'Studio B', rating: 4.9, count: 12 })) });
  }
  if (u.pathname === '/google-signin') return r.fulfill({ contentType: 'text/html', body: '<p>google</p>' });
  if (u.pathname.startsWith('/api/')) return r.fulfill({ status: 200, contentType: 'application/json', body: u.pathname.includes('cloud-status') ? '{"enabled":true}' : '{}' });
  const f = ROOT + u.pathname.slice(1);
  if (fs.existsSync(f) && fs.statSync(f).isFile()) return r.fulfill({ status: 200, body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : undefined });
  return r.fulfill({ status: 404, body: '' });
});
await p.goto('http://sc.test/slickchart.html'); await p.waitForTimeout(7000);
await p.evaluate(() => { Cloud.token = Cloud.token || 'T'; nav('site-page'); }); await p.waitForTimeout(1500);
const txt = () => p.evaluate(() => S.innerText);
res.push(['Reviews has a Connect Google reviews button', /Connect Google reviews/.test(await txt())]);
await p.click('text=Connect Google reviews'); await p.waitForTimeout(1500);
res.push(['tap goes to the Google sign-in the server made', /google-signin/.test(p.url()) && S.posts.length === 1 && !S.posts[0].location]);
// Back, connected, with two businesses: she picks one.
S.google = { connected: true, available: true, location: '', title: '', locations: [{ name: 'accounts/1/locations/1', title: 'Studio A', addr: '1 Main, Austin' }, { name: 'accounts/1/locations/2', title: 'Studio B', addr: '' }] };
await p.goto('http://sc.test/slickchart.html?gbp=connected'); await p.waitForTimeout(8000);
res.push(['two businesses, neither named like hers: the screen goes to the question', await p.evaluate(() => { const el = document.getElementById('site-gbp-pick'); return !!el && el.getBoundingClientRect().top < innerHeight; })]);
res.push(['back from Google: lands on Your website and asks which business', /Which one is this website for/.test(await txt()) && /Studio A/.test(await txt())]);
await p.click('[data-gbp-loc="accounts/1/locations/2"]'); await p.waitForTimeout(1500);
res.push(['picking one saves HER choice', S.posts.some(x => x.location === 'accounts/1/locations/2')]);
res.push(['then shows connected with Google rating', /Connected to Studio B/.test(await txt()) && /★ 4\.9 from 12 Google reviews/.test(await txt())]);
res.push(['Change business is offered when she has more than one', /Change business/.test(await txt())]);
await p.click('text=Disconnect'); await p.waitForTimeout(1000);
res.push(['disconnect', S.dels === 1 && /Connect Google reviews/.test(await txt())]);
await p.evaluate(() => { _site.google = { connected: false, expired: true, available: true }; renderSitePage(); });
res.push(['expired: asks to connect again', /Connect Google again/.test(await txt())]);
await p.evaluate(() => { _site.google = { connected: false, available: false }; renderSitePage(); });
res.push(['not switched on yet: says coming soon, no button', /coming soon/.test(await txt()) && !/Connect Google reviews/.test(await txt())]);
// Auto-pick: one of her businesses is named like her Business info name.
S.posts.length = 0;
S.google = { connected: true, available: true, location: '', title: '', locations: [{ name: 'accounts/1/locations/1', title: 'Glow Studio', addr: '' }, { name: 'accounts/1/locations/2', title: 'SlickChart', addr: '' }] };
await p.evaluate(() => { bizInfo.name = 'Glow  studio'; _siteLoad(true); }); await p.waitForTimeout(1500);
res.push(['named like her business: picked for her', S.posts.some(x => x.location === 'accounts/1/locations/1')]);
const over = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
res.push(['no sideways scroll at ' + W, !over]);
res.push(['no page errors', errs.length === 0, errs.join(' | ')]);
let f = 0; for (const [n, ok, x] of res) { if (!ok) f++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok || !x ? '' : ' :: ' + x)); }
console.log(f ? f + ' FAIL' : 'all ' + res.length + ' pass'); await b.close(); process.exit(f ? 1 : 0);
