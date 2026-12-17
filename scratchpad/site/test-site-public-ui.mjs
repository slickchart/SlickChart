// The public page in a real browser (board review 2026-12-17): Book bar appears once the hero's
// buttons scroll away, one Book button on a phone's first screen, the lightbox offers "Book <service>"
// for a tagged photo, closes with Escape and gives focus back, and nothing scrolls sideways.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs'; import path from 'path';
const dir = path.dirname(new URL(import.meta.url).pathname);
const eng = process.env.SC_ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const b = await eng.launch(); let fails = 0;
const ok = (m, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c ? '' : ' :: ' + (x || ''))); if (!c) fails++; };
for (const W of [390, 1280]) {
  const p = await b.newPage({ viewport: { width: W, height: 844 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/api/site-photo**', r => r.fulfill({ body: fs.readFileSync(path.join(dir, 'ph1.jpg')), contentType: 'image/jpeg' }));
  await p.route('**/assets/fonts/**', r => r.fulfill({ body: fs.readFileSync(path.join(dir, '../../slickchart-vercel', new URL(r.request().url()).pathname)), contentType: 'font/woff2' }));
  const html = fs.readFileSync(path.join(dir, 'out', 'mint.html'), 'utf8');
  await p.route('https://slickchart.app/book/x', r => r.fulfill({ body: html, contentType: 'text/html' }));
  await p.goto('https://slickchart.app/book/x'); await p.waitForTimeout(500);
  const visBook = await p.$$eval('a.btn', a => a.filter(x => /^Book/.test(x.textContent) && x.getBoundingClientRect().top < innerHeight && x.getBoundingClientRect().bottom > 0 && getComputedStyle(x).display !== 'none' && !x.closest('.bar.off') && x.offsetParent !== null).length);
  ok(W + (W < 820 ? ': one Book button on the first screen' : ': hero Book plus the sticky top-bar Book'), visBook === (W < 820 ? 1 : 2), visBook);
  if (W === 390) {
    await p.evaluate(() => scrollTo(0, 1600)); await p.waitForTimeout(500);
    ok(W + ': Book bar shows after scrolling past the hero', await p.$eval('#bar', e => !e.classList.contains('off') && e.getBoundingClientRect().top < innerHeight));
    ok(W + ': Call button in the bar', await p.$eval('#bar', e => /Call/.test(e.textContent)));
  }
  const ph = await p.$('.ph[data-book]'); await ph.scrollIntoViewIfNeeded(); await ph.click(); await p.waitForTimeout(300);
  ok(W + ': photo opens with "Book Signature Facial"', await p.$eval('#lb .lbk', e => e.style.display !== 'none' && e.textContent === 'Book Signature Facial' && /svc=Signature%20Facial/.test(e.getAttribute('href'))));
  ok(W + ': focus moves into the photo viewer', await p.evaluate(() => document.activeElement && document.activeElement.classList.contains('x')));
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  ok(W + ': Escape closes it and focus returns to the photo', await p.evaluate(() => document.getElementById('lb').hidden && document.activeElement && document.activeElement.classList.contains('ph')));
  ok(W + ': no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  ok(W + ': no page errors', !errs.length, errs.join('|'));
  await p.close();
}
await b.close(); process.exit(fails ? 1 : 0);
