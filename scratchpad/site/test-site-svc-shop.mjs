// 2026-12-17: per-service pages, the Shop section and the Google review button on a provider's page.
// Pure render checks (no database) + the sitemap/robots rule + cleanConfig of the new fields.
// Run: node scratchpad/site/test-site-svc-shop.mjs   (writes out/svc-*.html, out/shop-*.html for the UI test)
import fs from 'fs';
import path from 'path';
import { renderSite } from '../../slickchart-vercel/lib/site-page.js';
import { shopItems } from '../../slickchart-vercel/lib/site-render.js';
import { defaultConfig, cleanConfig, svcSlug, svcIndexable, isGoogleReviewLink, cleanRR, RR_BANNED } from '../../slickchart-vercel/lib/site.js';
const out = path.join(path.dirname(new URL(import.meta.url).pathname), 'out'); fs.mkdirSync(out, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; } else { fail++; console.log('FAIL', m); } };

const LONG = 'Brow lamination sets your brows in a brushed-up, fuller shape that lasts about six weeks. It suits anyone with unruly or sparse brows who wants a polished look without daily gel. Your visit takes about 45 minutes, and afterwards you keep them dry for 24 hours.';
const base = () => Object.assign(defaultConfig(), { on: true, template: 'linen', about: 'Hi, I am Jo. I have been a licensed brow artist for six years and love helping clients feel polished. My studio is calm and quiet.', portfolio: ['aaaaaa111111', 'bbbbbb222222', 'cccccc333333'], showPhone: true,
  reviews: [{ id: 'r1aa', name: 'Jenna M.', svc: 'Brow Lamination', text: 'Obsessed with my brows!', stars: 5 }, { id: 'r2aa', name: 'Kim', svc: 'Lash Lift', text: 'Great lift.', stars: 5 }],
  svc: { 'brow-lamination': LONG }, rr: { on: true, link: 'https://g.page/r/CabcDEF/review' } });
const photos = [{ id: 'aaaaaa111111', w: 1000, h: 1000, caption: 'Brow Lamination' }, { id: 'bbbbbb222222', w: 1000, h: 1000, caption: 'Lash Lift' }, { id: 'cccccc333333', w: 1000, h: 1000, caption: '' }];
const menu = [{ name: 'Brow Lamination', price: 85, mins: 45, desc: 'Fuller, brushed-up brows.' }, { name: 'Lash Lift', price: '75', mins: 50 }, { name: 'Brow Wax & Tint', price: 40, mins: 20 }];
const common = cfg => ({ slug: 'jo-brows', origin: 'https://slickchart.app', brand: { name: 'Jo Brows', accent: '#a75e6b' }, biz: { name: 'Jo Brows', phone: '(555) 222-3333', city: 'Austin', state: 'TX' }, cfg, photos, menu,
  hours: { mon: { open: true, start: '09:00', end: '17:00' } }, tz: 'America/Chicago', profs: ['brow'], bookHref: '/book/jo-brows?book=1', ig: null, preview: false });

// ── helpers ──
ok(svcSlug('Brow Wax & Tint') === 'brow-wax-and-tint', 'slug &');
ok(svcSlug('  Café  Facial+ ') === 'cafe-facial-plus', 'slug accents/plus');
ok(svcSlug('x'.repeat(80)).length <= 60, 'slug max 60');
ok(isGoogleReviewLink('https://g.page/r/abc/review') && isGoogleReviewLink('https://search.google.com/local/writereview?placeid=1') && isGoogleReviewLink('https://www.google.com/maps/place/x'), 'google links ok');
ok(!isGoogleReviewLink('http://g.page/r/x') && !isGoogleReviewLink('https://yelp.com/x') && !isGoogleReviewLink('https://google.com.evil.io/x') && !isGoogleReviewLink('javascript:alert(1)'), 'non-google refused');
ok(cleanRR({ on: true, link: 'https://yelp.com/x' }).on === false, 'rr off without a google link');
ok(cleanRR({ on: true, link: 'https://g.page/r/x', msg: 'Leave 5 stars for 10% off!' }).msg === '', 'incentive msg dropped');
ok(cleanRR({ on: true, link: 'https://g.page/r/x', msg: 'Thank you for coming in!' }).msg === 'Thank you for coming in!', 'normal msg kept');
ok(!RR_BANNED.test('Feel free to reply with any questions'), 'feel free allowed');
ok(cleanRR({ delayH: 9999 }).delayH === 168 && cleanRR({ delayH: 0 }).delayH === 3 && cleanRR({ repeatDays: -4 }).repeatDays === 0, 'rr clamps');
const cc = cleanConfig({ svc: { 'ok-key': 'words', 'BAD KEY': 'x', '../x': 'y', empty: '' }, sections: [{ id: 'menu', on: true }] });
ok(cc.svc['ok-key'] === 'words' && !cc.svc['BAD KEY'] && !cc.svc['../x'] && !('empty' in cc.svc), 'svc keys cleaned');
ok(cc.sections.find(s => s.id === 'shop') && cc.sections.find(s => s.id === 'shop').on === false, 'shop added OFF for an existing page');
ok(defaultConfig().sections.find(s => s.id === 'shop').on === true, 'shop on for a new page');
ok(svcIndexable(base(), 'brow-lamination', photos) === true, 'indexable: words + tagged photo');
ok(svcIndexable(base(), 'lash-lift', photos) === false, 'not indexable without words');
ok(svcIndexable(base(), 'brow-lamination', photos.filter(p => p.caption !== 'Brow Lamination')) === false, 'not indexable without a photo');

// ── main page ──
const main = renderSite(common(base()));
ok(main.includes('href="/book/jo-brows/brow-lamination"'), 'menu links Brow Lamination page');
ok(main.includes('href="/book/jo-brows/lash-lift"'), 'menu links Lash Lift (tagged photo)');
ok(!main.includes('href="/book/jo-brows/brow-wax-and-tint"'), 'no link for a service with nothing more');
ok(main.includes('Leave a review on Google') && main.includes('https://g.page/r/CabcDEF/review'), 'google review button');
fs.writeFileSync(path.join(out, 'svc-main.html'), main);

// ── service page ──
const svcCfg = base();
const sp = renderSite(Object.assign(common(svcCfg), { svcItem: menu[0], svcKey: 'brow-lamination' }));
ok(/<h1>Brow Lamination<span class="h1s">/.test(sp), 'h1 is the service');
ok(sp.includes('<title>Brow Lamination in Austin, TX | Jo Brows</title>'), 'title service in city | name');
ok(sp.includes('<link rel="canonical" href="https://slickchart.app/book/jo-brows/brow-lamination">'), 'canonical');
ok(sp.includes('index, follow'), 'indexable service page says index');
ok(sp.includes('"@type":"Service"') && sp.includes('"BreadcrumbList"') && sp.includes('"price":"85"'), 'service + breadcrumb json-ld with price');
ok(sp.includes('?book=1&amp;svc=Brow%20Lamination'), 'book button preselects the service');
ok(sp.includes('Obsessed with my brows') && !sp.includes('Great lift.'), 'only this service\'s reviews');
ok(sp.includes('More services') && sp.includes('href="/book/jo-brows/lash-lift"') && sp.includes('href="/book/jo-brows#menu"'), 'other services linked');
ok(sp.includes('aria-label="Breadcrumb"') && sp.includes('six weeks'), 'breadcrumb + her words');
ok(!sp.includes('id="shop"'), 'no shop on a service page');
ok(!/"aggregateRating"|"review"\s*:/.test(sp), 'no review markup');
fs.writeFileSync(path.join(out, 'svc-page.html'), sp);
const thinSp = renderSite(Object.assign(common(base()), { svcItem: menu[1], svcKey: 'lash-lift' }));
ok(thinSp.includes('<meta name="robots" content="noindex">'), 'service page without her words is noindex');
const prev = renderSite(Object.assign(common(base()), { svcItem: menu[0], svcKey: 'brow-lamination', preview: true }));
ok(prev.includes('content="noindex"'), 'preview noindex');

// ── shop ──
const raw = JSON.stringify([
  { name: 'Hydrating Serum', brand: 'GlowCo', price: '$42', image: 'https://items-images-production.s3.amazonaws.com/x.jpg', site: 'https://shop.example.com/serum', siteCode: 'JO10' },
  { name: 'SPF 50', brand: 'SunBrand', price: 28, url: 'https://sunbrand.example/spf', urlCode: 'SECRET' },
  { name: 'Brow Gel', amazon: 'https://www.amazon.com/dp/B00?tag=jo-20' },
  { name: 'Studio Balm', inOffice: true, icon: '🧴' },
  { name: 'Nothing to buy' },
  { name: 'Bad link', site: 'javascript:alert(1)' },
  { name: 'Data pic', image: 'data:image/png;base64,AAAA', inOffice: true },
  { name: 'Hydrating Serum', site: 'https://dup.example' }
]);
const items = shopItems(raw);
ok(items.length === 5, 'shop keeps 5 buyable, drops no-way/bad/dup (' + items.length + ')');
ok(!JSON.stringify(items).includes('JO10') && !JSON.stringify(items).includes('SECRET'), 'client codes never on the public page');
ok(items.find(i => i.name === 'Data pic').image === '', 'data: images dropped');
const sc = base(); sc.sections.forEach(s => s.on = true);
const sh = renderSite(Object.assign(common(sc), { shop: items }));
ok(sh.includes('id="shop"') && sh.includes('>Shop</h2>'), 'shop section');
ok(sh.includes('As an Amazon Associate I earn from qualifying purchases.'), 'amazon disclosure');
ok(sh.includes('rel="sponsored noopener"'), 'affiliate links rel sponsored');
ok(sh.includes('Buy on Amazon') && !sh.includes('Available at your visit') && (sh.match(/class="mini" data-buy="/g) || []).length === 5 && sh.includes('$42') && sh.includes('$28'), 'buttons + prices');
ok(sh.includes('<a href="#shop">Shop</a>'), 'nav has Shop');
ok(!sh.includes('javascript:'), 'no javascript links');
fs.writeFileSync(path.join(out, 'shop-page.html'), sh);
const sh2 = renderSite(Object.assign(common(sc), { shop: shopItems([{ name: 'Balm', inOffice: true }]) }));
ok(!sh2.includes('Amazon Associate') && !sh2.includes('commission'), 'no affiliate disclosure when nothing links out');
const noRv = base(); noRv.reviews = [];
ok(renderSite(common(noRv)).includes('Been in to see me?'), 'review ask with no reviews yet');
const noLink = base(); noLink.rr = { on: false, link: 'https://yelp.com/biz/x' };
ok(!renderSite(common(noLink)).includes('yelp.com'), 'non-google link never shown');

console.log(`${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
