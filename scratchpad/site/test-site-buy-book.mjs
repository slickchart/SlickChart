// 2026-12-18 (Ashley: "the products are not actually shoppable ... no options to book appointments").
// Her real shape: booking through her Square page, in-office products with no links. In a real browser
// (SC_ENGINE=webkit for Safari) at phone and computer width: Book buttons go to her Square page, every
// product opens its ways to buy, the sheet closes, nothing scrolls sideways.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import { renderSite } from '../../slickchart-vercel/lib/site-page.js';
import { bookPath } from '../../slickchart-vercel/lib/site-render.js';
import { defaultConfig } from '../../slickchart-vercel/lib/site.js';
const cfg = Object.assign(defaultConfig(), { on: true, showPhone: true }); cfg.sections.forEach(s => { s.on = true; });
const biz = { name: 'Test Studio', phone: '(555) 201-3344', city: 'Austin', state: 'TX' };
const sq = 'https://book.squareup.com/appointments/abc/location/XYZ/services';
const bp = bookPath('test-studio', { on: false, squareUrl: sq }, null, cfg, biz);
const shop = Array.from({ length: 8 }, (_, i) => ({ name: 'Product ' + (i + 1), brand: 'Retail · $' + (20 + i), price: String(20 + i), inOffice: true, icon: '🧴' }));
shop[0] = { name: 'Linked Cream', price: '135', url: 'https://brand.example.org/c', inOffice: true };
const html = renderSite({ slug: 'test-studio', origin: 'https://slickchart.app', brand: { name: 'Test Studio' }, biz, cfg, photos: [],
  menu: [{ name: 'Facial', price: 95, mins: 60 }, { name: 'Peel', price: 120, mins: 45 }], hours: null, tz: 'America/Chicago', profs: ['esty'],
  bookHref: bp.href, bookExt: bp.ext, bookHow: bp.how, ig: null, preview: false, shop, amzStore: '', svcItem: null, svcKey: '' });
const eng = process.env.SC_ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const b = await eng.launch(); const res = [];
for (const W of [390, 1280]) {
  const p = await (await b.newContext({ viewport: { width: W, height: 860 } })).newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/*', r => r.request().url().startsWith('http://site.test/') ? r.fulfill({ body: html, contentType: 'text/html' }) : r.fulfill({ status: 404, body: '' }));
  await p.goto('http://site.test/'); await p.waitForTimeout(400);
  const bk = await p.$$eval('a:not(.lbk)', a => a.filter(x => /^Book/.test(x.textContent.trim())).map(x => x.href));
  res.push([W + ' Book buttons go to her Square page', bk.length >= 3 && bk.every(h => h.startsWith('https://book.squareup.com/'))]);
  res.push([W + ' every product has a Buy button', (await p.$$('.prod [data-buy]')).length === 8]);
  res.push([W + ' prices show, no "Retail" label', (await p.textContent('#shop')).includes('$21.00') || (await p.textContent('#shop')).includes('$21')]);
  res.push([W + ' no "Retail · $" label', !(await p.textContent('#shop')).includes('Retail ·')]);
  await p.click('.prod[data-card="0"] .pimg');
  res.push([W + ' tapping a product opens its ways', await p.isVisible('#buy') && (await p.textContent('#buyt')) === 'Linked Cream']);
  const ways = await p.$$eval('#buy a.way', a => a.map(x => x.href));
  res.push([W + ' ways: brand site, pick up at visit (Square), text', ways.some(h => h.includes('brand.example.org')) && ways.some(h => h.startsWith(sq)) && ways.some(h => h.startsWith('sms:'))]);
  await p.keyboard.press('Escape');
  res.push([W + ' Escape closes it', !(await p.isVisible('#buy'))]);
  await p.click('.prod[data-card="3"] [data-buy]');
  res.push([W + ' the Buy button opens it too', (await p.textContent('#buyt')) === 'Product 4']);
  await p.mouse.click(5, 5);
  res.push([W + ' tapping outside closes it', !(await p.isVisible('#buy'))]);
  res.push([W + ' no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)]);
  res.push([W + ' no page errors', !errs.length]);
}
await b.close();
let f = 0; for (const [n, v] of res) { console.log(v ? 'PASS' : 'FAIL', n); if (!v) f++; }
console.log(f ? f + ' failed' : 'all ' + res.length + ' pass'); process.exit(f ? 1 : 0);
