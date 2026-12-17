// 2026-12-17: the public service page and the Shop section in a real browser (Chromium or WebKit via
// SC_ENGINE=webkit), phone and computer width. Run test-site-svc-shop.mjs first (it writes out/*.html).
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs';
const OUT = new URL('./out/', import.meta.url).pathname, PH = new URL('./ph0.jpg', import.meta.url).pathname;
const eng = process.env.SC_ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const b = await eng.launch(); const res = [];
for (const W of [390, 1280]) {
  const ctx = await b.newContext({ viewport: { width: W, height: 860 } });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/*', r => { const u = new URL(r.request().url());
    if (u.pathname.startsWith('/api/site-photo') || /amazonaws|example/.test(u.host)) return r.fulfill({ body: fs.readFileSync(PH), contentType: 'image/jpeg' });
    if (u.pathname.startsWith('/assets/fonts/')) { const f = new URL('../../slickchart-vercel' + u.pathname, import.meta.url).pathname; return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f) }) : r.fulfill({ status: 404 }); }
    const f = OUT + u.pathname.slice(1); if (fs.existsSync(f)) return r.fulfill({ body: fs.readFileSync(f), contentType: 'text/html' });
    return r.fulfill({ status: 404, body: '' }); });
  await p.goto('http://site.test/svc-page.html'); await p.waitForTimeout(600);
  res.push([W + ' service page: h1 and Book this service', (await p.textContent('h1')).startsWith('Brow Lamination') && (await p.$$eval('a.btn', a => a.some(x => /svc=Brow%20Lamination/.test(x.href)))) ]);
  res.push([W + ' service page: no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)]);
  res.push([W + ' service page: breadcrumb back to her page', await p.$eval('.crumb a', a => a.getAttribute('href')) === '/book/jo-brows']);
  if (W === 390) { await p.evaluate(() => scrollTo(0, 2000)); await p.waitForTimeout(400);
    res.push(['390 service page: sticky Book shows after scrolling and books this service', await p.evaluate(() => { const b = document.getElementById('bar'); return !!b && !b.classList.contains('off') && /svc=Brow%20Lamination/.test(b.querySelector('a').href); })]); }
  await p.screenshot({ path: `/tmp/svc-page-${W}.png`, fullPage: true });
  await p.goto('http://site.test/shop-page.html'); await p.waitForTimeout(600);
  await p.evaluate(() => document.getElementById('shop').scrollIntoView()); await p.waitForTimeout(500);
  const cards = await p.$$eval('#shop .prod', c => c.map(x => x.getBoundingClientRect().width));
  res.push([W + ' shop: 5 product cards, ' + (W < 760 ? 2 : 4) + ' across', cards.length === 5 && cards.every(w => Math.abs(w - cards[0]) < 2) && (W < 760 ? cards[0] > 150 && cards[0] < 190 : cards[0] < 280), JSON.stringify(cards)]);
  res.push([W + ' shop: buy buttons are 44px tall', (await p.$$eval('#shop a.mini', a => a.map(x => x.getBoundingClientRect().height))).every(h => h >= 44)]);
  res.push([W + ' shop: no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)]);
  await p.screenshot({ path: `/tmp/shop-${W}.png` });
  res.push([W + ' no page errors', !errs.length, errs.join('|')]);
  await ctx.close();
}
await b.close();
let bad = 0; for (const [nm, v, d] of res) { console.log((v ? 'PASS ' : 'FAIL ') + nm + (v ? '' : ' :: ' + (d || ''))); if (!v) bad++; }
process.exit(bad ? 1 : 0);
