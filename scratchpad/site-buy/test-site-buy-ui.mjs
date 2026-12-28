// Buy now (2026-12-28) in a real browser: the public page's Buy now posts to /api/site-buy, and the
// editor prompts her plainly to connect Square, then offers Buy now / shipping / fee. SC_ENGINE=webkit, SC_W.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs';
const ROOT = new URL('../../slickchart-vercel/', import.meta.url).pathname;
const eng = process.env.SC_ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const W = parseInt(process.env.SC_W || '390', 10);
const { renderSite } = await import('../../slickchart-vercel/lib/site-page.js');
const { defaultConfig } = await import('../../slickchart-vercel/lib/site.js');
const b = await eng.launch(); const res = [];
// ── public page ──
{
  const cfg = Object.assign(defaultConfig(), { on: true }); cfg.sections.forEach(s => { s.on = true; });
  const html = renderSite({ slug: 'glow', origin: 'https://slickchart.app', brand: { name: 'Glow' }, biz: { name: 'Glow' }, cfg, photos: [], menu: [], hours: null, tz: '', profs: [],
    bookHref: '/book/glow?book=1', bookExt: 0, bookHow: 'form', ig: null, gr: null, preview: false, amzStore: '', svcItem: null, svcKey: '',
    shop: [{ name: 'Glow Serum', price: '48', inOffice: true }, { name: 'Ask Me', price: '', inOffice: true }], pay: { slug: 'glow', ship: false } });
  const p = await (await b.newContext({ viewport: { width: W, height: 860 } })).newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  let posted = null;
  await p.route('**/*', r => { const q = r.request(); if (q.url().endsWith('/api/site-buy')) { posted = q.postData(); return r.fulfill({ body: '<p>square</p>', contentType: 'text/html' }); }
    if (q.url().endsWith('/square-checkout')) return r.fulfill({ body: '<p>square</p>', contentType: 'text/html' });
    return q.url().startsWith('http://site.test/') ? r.fulfill({ body: html, contentType: 'text/html' }) : r.fulfill({ status: 404, body: '' }); });
  await p.goto('http://site.test/'); await p.waitForTimeout(300);
  res.push(['page: priced product card says Buy now', /Buy now/.test(await p.textContent('.prod[data-card="0"] .pact'))]);
  res.push(['page: unpriced product has no Buy now', !/Buy now/.test(await p.textContent('.prod[data-card="1"] .pact'))]);
  await p.click('.prod[data-card="0"] [data-buy]'); await p.waitForTimeout(200);
  res.push(['page: sheet shows Buy now first', /Buy now · \$48/.test(await p.textContent('#buy .way'))]);
  await p.click('#buy button.buynow'); await p.waitForTimeout(800);
  res.push(['page: Buy now posts slug + product only', posted && /s=glow/.test(posted) && /p=Glow\+Serum|p=Glow%20Serum/.test(posted) && !/price/.test(posted)]);
  res.push(['page: goes on to the checkout', /square-checkout/.test(p.url()) || /square/.test(await p.textContent('body').catch(()=>'')), p.url()]);
  res.push(['page: no errors', !errs.length, errs.join('|')]);
}
// ── editor ──
const ctx = await b.newContext({ viewport: { width: W, height: 860 }, serviceWorkers: 'block' });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.addInitScript(() => { localStorage.setItem('sc_token', 'T'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_hide_sample', '1'); });
const S = { book: { how: 'form', bookingOn: true }, pay: { square: false, products: 2, priced: 1, unpriced: 1, unpricedNames: ['Ask Me'] }, puts: [] };
await p.route('http://sc.test/**', async r => {
  const req = r.request(); const u = new URL(req.url());
  if (u.pathname === '/api/site' && req.method() === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, pay: S.pay, cfg: defaultConfig(), photos: [], slug: 'glow', previewKey: '1.a', instagram: { connected: false, available: false }, google: { connected: false, available: false }, templates: [], sectionLabels: {}, menu: null, book: S.book }) });
  if (u.pathname === '/api/site' && req.method() === 'PUT') { S.puts.push(JSON.parse(req.postData() || '{}')); return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, cfg: (S.puts.at(-1) || {}).cfg }) }); }
  if (u.pathname.startsWith('/api/')) return r.fulfill({ status: 200, contentType: 'application/json', body: u.pathname.includes('cloud-status') ? '{"enabled":true}' : '{}' });
  const f = ROOT + u.pathname.slice(1);
  if (fs.existsSync(f) && fs.statSync(f).isFile()) return r.fulfill({ status: 200, body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : undefined });
  return r.fulfill({ status: 404, body: '' });
});
await p.goto('http://sc.test/slickchart.html'); await p.waitForTimeout(7000);
await p.evaluate(() => { Cloud.token = Cloud.token || 'T'; affiliateLinks.length = 0; affiliateLinks.push({ id: 'a1', name: 'Glow Serum', price: '48', inOffice: true, active: true }, { id: 'a2', name: 'Ask Me', inOffice: true, active: true }); nav('site-page'); });
await p.waitForTimeout(1800);
const txt = () => p.evaluate(() => S.innerText);
let t = await txt();
res.push(['editor, no Square: alert at the top says clients cannot pay yet', /Your website can't take payments yet/.test(t) && /deposits when clients book, and payment for your products/.test(t)]);
res.push(['editor, no Square: Connect my Square + New to Square buttons', (t.match(/Connect my Square/g) || []).length >= 1 && /New to Square\? Set it up/.test(t)]);
res.push(['editor, no Square: shop card explains fee honestly', /SlickChart adds no fee/.test(t)]);
const sqFn = await p.evaluate(() => { let called = 0; const o = window._sqConnect; window._sqConnect = () => { called++; }; document.querySelector('[role=alert] .btnp').click(); window._sqConnect = o; return called; });
res.push(['Connect my Square starts her own Square connect', sqFn === 1]);
S.pay = { square: true, products: 2, priced: 1, unpriced: 1, unpricedNames: ['Ask Me'] };
await p.evaluate(() => _siteLoad(true)); await p.waitForTimeout(1500); t = await txt();
res.push(['editor, Square: alert gone', !/Your website can't take payments yet/.test(t)]);
res.push(['editor, Square, deposit off: offers deposits', /Take a deposit when clients book\?/.test(t) && /Set up deposits/.test(t)]);
res.push(['editor, Square: Buy now on with count', /Buy now \(pay online\)/.test(t) && /1 product can be bought online/.test(t)]);
res.push(['editor, Square: names the product with no price', /no price, so it can't be bought online yet: Ask Me/.test(t)]);
await p.evaluate(() => _sitePayShip()); await p.waitForTimeout(800); t = await txt();
res.push(['shipping on: saved, fee box shows', S.puts.length && S.puts.at(-1).cfg.pay.ship === true && /Shipping charge/.test(t)]);
await p.fill('#site-pay-fee', '6.50'); await p.dispatchEvent('#site-pay-fee', 'change'); await p.waitForTimeout(800);
res.push(['shipping fee saved', S.puts.at(-1).cfg.pay.fee === '6.5']);
await p.evaluate(() => _sitePaySet('on')); await p.waitForTimeout(800); t = await txt();
res.push(['Buy now off: saved, says off', S.puts.at(-1).cfg.pay.on === false && /Off\. Clients use your store links/.test(t)]);
S.book = { how: 'form', bookingOn: true, deposit: { on: true, amount: 40 } }; await p.evaluate(() => _siteLoad(true)); await p.waitForTimeout(1500); t = await txt();
res.push(['deposit on: says the amount', /Deposits are on/.test(t) && /\$40 deposit when they book/.test(t)]);
await p.evaluate(() => { document.querySelectorAll('button').forEach(x => { if (x.textContent.trim() === 'Change' && /nav\('booking-link'\)/.test(x.getAttribute('onclick') || '')) x.setAttribute('data-dep', '1'); }); });
res.push(['deposit Change opens Booking link settings', await p.evaluate(() => !!document.querySelector('[data-dep]'))]);
S.book = { how: 'square', bookingOn: false }; S.pay = { square: false, products: 0, priced: 0, unpriced: 0 }; await p.evaluate(() => _siteLoad(true)); await p.waitForTimeout(1500); t = await txt();
res.push(['books on her Square page, no products: no payment alert (Square takes its own deposit)', !/Your website can't take payments yet/.test(t) && !/Take a deposit/.test(t)]);
S.book = { how: 'form', bookingOn: true }; await p.evaluate(() => _siteLoad(true)); await p.waitForTimeout(1500); t = await txt();
res.push(['form booking, no Square, no products: alert is about deposits only', /Your website can't take payments yet/.test(t) && /take deposits when clients book\./.test(t)]);
res.push(['editor: no sideways scroll at ' + W, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)]);
res.push(['editor: no page errors', errs.length === 0, errs.join(' | ')]);
let f = 0; for (const [n, ok, x] of res) { if (!ok) f++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok || !x ? '' : ' :: ' + x)); }
console.log(f ? f + ' FAIL' : 'all ' + res.length + ' pass'); await b.close(); process.exit(f ? 1 : 0);
