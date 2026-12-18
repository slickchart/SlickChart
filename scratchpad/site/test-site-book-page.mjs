// 2026-12-15: /book/<slug> with her full page. Runs the REAL api/book-page.js, lib/site-render.js,
// lib/site.js, lib/site-page.js, lib/site-templates.js and lib/public-brand.js; db, consult, booking,
// instagram and email are stubbed. Then draws the pages in a real browser (Chromium, or WebKit with
// SC_ENGINE=webkit).
import fs from 'fs'; import os from 'os'; import path from 'path';
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
process.env.SESSION_SECRET = 'test-secret-123';
const src = path.resolve('slickchart-vercel');
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sitepg-')); fs.mkdirSync(d + '/api'); fs.mkdirSync(d + '/lib');
for (const f of ['api/book-page.js', 'lib/site-render.js', 'lib/site.js', 'lib/site-page.js', 'lib/site-svc.js', 'lib/site-templates.js', 'lib/public-brand.js', 'lib/outbound-guard.js', 'lib/biz-info.js']) fs.copyFileSync(src + '/' + f, d + '/' + f);
fs.writeFileSync(d + '/package.json', '{"type":"module"}');
const XSS = '</script><img src=x onerror="window.__x=1">';
const state = {
  site: null, photos: [{ id: 'aaaaaa111111', w: 1200, h: 1500, caption: '' }, { id: 'bbbbbb222222', w: 1200, h: 1500, caption: 'Glass skin facial' }],
  kv: { sc_bizinfo: JSON.stringify({ name: 'Rose "Glow" Skin', ownerName: 'Rosa Diaz', city: 'Austin', state: 'TX', zip: '78701', address: '12 Elm St', phone: '555-111-2222', email: 'rosa@ex.com', instagram: '@roseglow' }),
        sc_professions: JSON.stringify(['esty', 'lash']), sc_service_menu: JSON.stringify([{ name: 'Glow Facial', price: 95, desc: 'Deep cleanse' }, { name: 'Lash Lift', price: '75' }, { name: XSS, price: 10 }]) },
  bookOn: true
};
fs.writeFileSync(d + '/state.mjs', 'export const S = globalThis.__S;');
globalThis.__S = state;
fs.writeFileSync(d + '/lib/db.js', `import { S } from '../state.mjs';
export const dbEnabled=()=>true; export async function getKVValue(p,k){ if(p!=='p1') throw new Error('wrong provider '+p); return S.kv[k]||null; }
export function sql(){ return async (strs, ...vals) => { const q = strs.join('?');
  if (vals.some(v => v === 'p2')) throw new Error('read another provider');
  if (/FROM provider_sites WHERE provider_id/.test(q)) return S.site ? [{ config: JSON.stringify(S.site) }] : [];
  if (/FROM site_photos WHERE provider_id/.test(q)) return S.photos;
  return []; }; }`);
fs.writeFileSync(d + '/lib/consult.js', 'export async function getProviderBySlug(s){return s==="rose-glow"?{id:"p1",name:"Rose Glow Skin"}:null;}');
fs.writeFileSync(d + '/lib/instagram.js', `import { S } from '../state.mjs'; export async function recentPosts(){ return S.ig || null; }`);
fs.writeFileSync(d + '/lib/email.js', 'export function appOrigin(){return "https://preview.test";}');
fs.writeFileSync(d + '/lib/booking.js', `import { S } from '../state.mjs';
export const followUpsFor=()=>null; export const followUpOnly=()=>false; export const addOnsFor=()=>[]; export const DAY_KEYS=['sun','mon','tue','wed','thu','fri','sat'];
export async function providerTz(){return 'America/Chicago';}
export const toMins=s=>{const [h,m]=String(s).split(':').map(Number);return h*60+(m||0);};
export const openDayKeys=h=>DAY_KEYS.filter(k=>h[k]&&h[k].open);
export const serviceMins=(s,c)=>s.mins||60; export const serviceDeposit=()=>0;
export async function squareServices(){return null;}
export async function getBookingConfig(){return {on:S.bookOn,mode:'request',horizonDays:30,requirePhone:true,note:''};}
export async function getHours(){return {mon:{open:true,start:'09:00',end:'17:00'},sat:{open:true,start:'10:00',end:'14:00'}};}
export async function getServices(){return [{name:'Glow Facial',mins:60},{name:'Lash Lift',mins:45}];}
`);
const mod = await import(d + '/api/book-page.js');
const site = await import(d + '/lib/site.js');
async function get(query) { let out = '', code = 0; const hd = {}; const res = { setHeader(k, v) { hd[k] = v; }, status(c) { code = c; return res; }, send(b) { out = b; } }; await mod.default({ query, headers: {} }, res); return { out, code, hd }; }
const res = []; const ok = (n, v, dd) => res.push([n, !!v, dd]);

let r = await get({ slug: 'rose-glow' });
ok('page off: the booking form as before', /Book with Rose/.test(r.out) && !/application\/ld\+json/.test(r.out));
state.site = Object.assign(site.defaultConfig(), { on: false, template: 'botanical', about: 'Hi! ' + XSS + '\n\nWelcome. I have been doing facials for nine years and I love helping every client get calm, clear, healthy skin that lasts.', coverId: 'aaaaaa111111', portfolio: ['aaaaaa111111', 'bbbbbb222222', 'zzzzzz999999'], reviews: [{ id: 'r1xx', name: 'Jen', text: 'Lovely ' + XSS, stars: 5 }], showPhone: true });
state.site.sections.forEach(s => s.on = true);
r = await get({ slug: 'rose-glow', preview: '9999999999.' + 'A'.repeat(32) });
ok('page off + a made-up preview key: booking form', /Book with Rose/.test(r.out));
const key = site.previewKey('p1', 600);
ok('a preview key for another provider does not open this one', !site.previewOk('p2', key));
r = await get({ slug: 'rose-glow', preview: key });
ok('page off + her preview key: her page, marked preview, noindex', /Preview: only you/.test(r.out) && /noindex/.test(r.out) && r.hd['X-Robots-Tag'] === 'noindex');
state.site.on = true;
r = await get({ slug: 'rose-glow' });
const html = r.out;
fs.writeFileSync('/tmp/claude-0/site-live.html', html);
// 2026-12-17: one service's own page, /book/<slug>/<service>
let r2 = await get({ slug: 'rose-glow', sp: 'glow-facial' });
ok('service page: 200 with the service as the heading', r2.code === 200 && /<h1>Glow Facial<span class="h1s">/.test(r2.out) && /book\/rose-glow\/glow-facial"/.test(r2.out), r2.code);
ok('service page: thin (no words of hers) says noindex', /content="noindex"/.test(r2.out));
r2 = await get({ slug: 'rose-glow', sp: 'not-a-service' });
ok('unknown service: back to her page (301)', r2.code === 301 && r2.hd.Location === '/book/rose-glow', r2.code + ' ' + r2.hd.Location);
r2 = await get({ slug: 'rose-glow', sp: '../../etc' });
ok('a bad address part is not looked up', r2.code === 200 && !/<h1>\.\./.test(r2.out));
r2 = await get({ slug: 'rose-glow', sp: 'glow-facial', book: '1' });
ok('?book=1 on a service address opens the booking form', /Book with Rose/.test(r2.out));
state.site.on = false;
r2 = await get({ slug: 'rose-glow', sp: 'glow-facial' });
ok('page off: a service address goes to the booking link (302)', r2.code === 302 && r2.hd.Location === '/book/rose-glow', r2.code);
state.site.on = true;
ok('page on: her page, indexable', /index, follow/.test(html) && !/noindex/.test(html) && r.code === 200);
ok('title names her business, trade and city', /<title>Rose &quot;Glow&quot; Skin \| Esthetician in Austin, TX<\/title>/.test(html), (html.match(/<title>[^<]*/) || [])[0]);
ok('meta description present', /<meta name="description" content="Hi! /.test(html));
ok('canonical points at her link', /<link rel="canonical" href="https:\/\/preview\.test\/book\/rose-glow">/.test(html));
const ldm = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
let ld = null; try { ld = JSON.parse(ldm[1]); } catch (e) {}
ok('structured data parses as a BeautySalon with address, hours, services', ld && ld['@type'] === 'BeautySalon' && ld.address.addressLocality === 'Austin' && ld.openingHoursSpecification.length === 2 && ld.hasOfferCatalog.itemListElement.length === 3);
ok('no review stars marked up (self-serving reviews)', ld && !ld.aggregateRating && !ld.review);
ok('a typed </script> cannot break out anywhere', (html.match(/<\/script>/g) || []).length === 2 && !/<img src=x/.test(html));
ok('book buttons go to the booking form', /href="\/book\/rose-glow\?book=1"/.test(html) && /href="\/book\/rose-glow\?book=1&amp;svc=Glow%20Facial"/.test(html));
ok('a photo she does not have is not drawn', !/zzzzzz999999/.test(html));
ok('photo alt text: town once, then the work, or her caption', (html.match(/alt="[^"]*in Austin, TX"/g) || []).length === 1 && /alt="Esthetician work by Rose &quot;Glow&quot; Skin, photo 1"/.test(html) && /alt="Glass skin facial by Rose &quot;Glow&quot; Skin"/.test(html));
ok('phone shown because she chose to, email not', /tel:5551112222/.test(html) && !/rosa@ex\.com/.test(html));
ok('instagram button from her business info', /instagram\.com\/roseglow\//.test(html));
r = await get({ slug: 'rose-glow', book: '1' });
ok('?book=1 still opens the booking form', /Book with Rose/.test(r.out));
const bookHtml = r.out;
state.bookOn = false;
r = await get({ slug: 'rose-glow' });
ok('booking off: page still shows, with no Book buttons', /Rose &quot;Glow&quot; Skin/.test(r.out) && !/\?book=1/.test(r.out));
state.bookOn = true;
state.ig = { username: 'roseglow', posts: [{ img: 'https://cdn.test/1.jpg', link: 'https://www.instagram.com/p/1/', video: false, alt: 'post' }] };
r = await get({ slug: 'rose-glow' });
ok('instagram posts show when connected', /cdn\.test\/1\.jpg/.test(r.out) && /Follow @roseglow/.test(r.out));
state.ig = null;
r = await get({ slug: 'nobody' });
ok('unknown link: not active', r.code === 404);

// Browser
const eng = process.env.SC_ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const b = await eng.launch();
for (const W of [390, 1280]) {
  const p = await b.newPage({ viewport: { width: W, height: 900 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('https://preview.test/**', rr => { const u = new URL(rr.request().url());
    if (u.pathname === '/book/rose-glow') return rr.fulfill({ body: u.searchParams.get('book') ? bookHtml : html, contentType: 'text/html' });
    if (u.pathname === '/api/site-photo') return rr.fulfill({ body: fs.readFileSync('scratchpad/site/ph1.jpg'), contentType: 'image/jpeg' });
    if (u.pathname.startsWith('/assets/fonts/')) return rr.fulfill({ body: fs.readFileSync(src + u.pathname), contentType: 'font/woff2' });
    return rr.fulfill({ status: 404, body: '' }); });
  await p.goto('https://preview.test/book/rose-glow'); await p.waitForTimeout(500);
  ok(W + 'px: no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  ok(W + 'px: injected script never ran', await p.evaluate(() => !window.__x));
  ok(W + 'px: Book button visible without scrolling', await p.evaluate(() => [...document.querySelectorAll('a.btn')].some(a => /Book/.test(a.textContent) && a.getBoundingClientRect().top < innerHeight && a.getBoundingClientRect().bottom > 0 && getComputedStyle(a).display !== 'none' && a.offsetParent !== null)));
  await p.click('.ph[data-full] >> nth=0'); await p.waitForTimeout(200);
  ok(W + 'px: tapping a photo opens it large', await p.evaluate(() => getComputedStyle(document.getElementById('lb')).display === 'flex'));
  await p.click('#lb'); 
  await p.screenshot({ path: '/tmp/claude-0/site-live-' + W + '.png' });
  await p.goto('https://preview.test/book/rose-glow?book=1&svc=Lash%20Lift'); await p.waitForTimeout(400);
  ok(W + 'px: Book on a service opens the form on that service', await p.evaluate(() => document.getElementById('f-svc').value) === 'Lash Lift');
  ok(W + 'px: no page errors', !errs.length, errs.join('|'));
  await p.close();
}
await b.close();
let bad = 0; for (const [n, v, dd] of res) { console.log((v ? 'PASS ' : 'FAIL ') + n + (v ? '' : ' :: ' + (dd || ''))); if (!v) bad++; }
process.exit(bad ? 1 : 0);
