// CI: a provider's website must let people BOOK and BUY (Ashley, 2026-12-18: "this should be the main
// priority of these pages - generating bookings and revenue").
//
// Why this exists: every review and test of the website used a made-up provider whose booking link was
// ON and whose products all had store links. Ashley's real account books through Square with the
// booking link OFF and sells 48 products in her studio with no links, so her website had no Book button
// at all and every product said "Available at your visit" with nothing to tap. Nothing failed.
// This renders the page with the shapes real accounts have, and fails if a visitor is left without a way.
// CI installs no packages: stand-ins for the two npm packages lib/ imports (scripts/lib/stub-packages-hooks.mjs).
import { register } from 'node:module';
register('./lib/stub-packages-hooks.mjs', import.meta.url);
const { renderSite, buyWays } = await import('../lib/site-page.js');
const { bookPath, shopItems } = await import('../lib/site-render.js');
const { defaultConfig } = await import('../lib/site.js');

let fails = 0;
const ok = (name, cond) => { if (!cond) { fails++; console.log('FAIL', name); } else console.log('ok  ', name); };
const hours = { mon: { open: true, start: '09:00', end: '17:00' } };
const biz = { name: 'Test Studio', phone: '(555) 201-3344', email: 'studio@example.org', city: 'Austin', state: 'TX' };
const menu = [{ name: 'Facial', price: 95, mins: 60 }, { name: 'Peel', price: 120, mins: 45 }];
const inOffice = [{ name: 'Body Wash', brand: 'Retail · $52', price: '52', inOffice: true, image: '' }, { name: 'Serum', price: '50', inOffice: true }];
const linked = [{ name: 'Cream', price: '135', url: 'https://brand.example.org/cream' }];

function page(over) {
  const cfg = Object.assign(defaultConfig(), { on: true }, over.cfg || {});
  cfg.sections.forEach(s => { s.on = true; });
  const bp = bookPath('test-studio', over.bookCfg || { on: false }, over.hours === undefined ? hours : over.hours, cfg, biz);
  const html = renderSite({ slug: 'test-studio', origin: 'https://slickchart.app', brand: { name: 'Test Studio' }, biz, cfg, photos: [], menu,
    hours, tz: 'America/Chicago', profs: ['esty'], bookHref: bp.href, bookExt: bp.ext, bookHow: bp.how, ig: null, preview: false,
    shop: over.shop || inOffice, amzStore: over.amzStore || '', svcItem: null, svcKey: '' });
  return { html, bp };
}
const books = h => (h.match(/<a class="(btn|mini)[^"]*" href="(?!#)[^"]*"[^>]*>(Book|Call to book|Email to book)/g) || []).length;
const buyBtns = h => (h.match(/class="mini" data-buy="\d+"/g) || []).length;

// 1. Booking link ON: the booking form, a Book button on every service.
let r = page({ bookCfg: { on: true } });
ok('booking on: Book buttons on the page and on every service', r.bp.how === 'form' && books(r.html) >= menu.length + 1);
// 2. Booking link OFF but her Square booking page saved (how Square providers book): still bookable.
r = page({ bookCfg: { on: false, squareUrl: 'https://book.squareup.com/appointments/abc/location/XYZ/services' } });
ok('booking off + Square page: Book goes to her Square page', r.bp.how === 'square' && books(r.html) >= menu.length + 1 && r.html.includes('book.squareup.com'));
// 3. Booking OFF, no Square page, phone shown: Call to book.
r = page({ bookCfg: { on: false }, cfg: { showPhone: true } });
ok('booking off + phone shown: Call to book', r.bp.how === 'call' && /Call to book/.test(r.html));
// 4. Booking OFF and nothing shown: the page itself cannot help; bookPath says "none" so the editor warns.
r = page({ bookCfg: { on: false }, cfg: { showPhone: false, showEmail: false } });
ok('no way at all is reported as none (the editor warns at the top)', r.bp.how === 'none');
// 5. In-office products with booking on: every product opens ways to buy, prices show, no dead "visit" text.
r = page({ bookCfg: { on: true } });
ok('every in-office product has a Buy button', buyBtns(r.html) === inOffice.length);
ok('in-office products offer "Pick it up at your visit"', /Pick it up at your visit/.test(r.html));
ok('product prices show', r.html.includes('$52') && r.html.includes('$50'));
ok('no product is left with nothing to tap', !/Available at your visit/.test(r.html));
// 6. Linked products open their links; Amazon storefront fills in for products with no link.
r = page({ bookCfg: { on: true }, shop: linked.concat(inOffice), amzStore: 'https://www.amazon.com/shop/teststudio' });
ok('linked product offers the brand site', r.html.includes('brand.example.org/cream'));
ok('Amazon storefront offered with the Associates disclosure', r.html.includes('amazon.com/shop/teststudio') && /As an Amazon Associate/.test(r.html));
// 7. The shared rule: a product with no link and no booking still gets text/email when she shows them.
ok('text/email to set one aside when shown', buyWays(inOffice[0], { phone: biz.phone, email: biz.email }).length === 2);

// 8. Her real store link is saved without https:// ("www.her-site.com/s/shop"); it must still be a Buy link
//    (2026-12-18: all 48 of Ashley's products lost their store link on the website because of this).
const bare = shopItems([{ name: 'Body Wash', site: 'www.her-studio.example.com/s/shop', inOffice: true, price: 52 }]);
ok('a store link saved without https:// still becomes a Buy link', bare.length === 1 && bare[0].site === 'https://www.her-studio.example.com/s/shop' && buyWays(bare[0], {}).some(w => w.h === bare[0].site));
ok('a script link is never a Buy link', shopItems([{ name: 'X', site: 'javascript:alert(1)' }]).length === 0);

if (fails) { console.log(`\n${fails} failed: a visitor could not book or buy.`); process.exit(1); }
console.log('\nsite conversion: every shape has a way to book and to buy');
