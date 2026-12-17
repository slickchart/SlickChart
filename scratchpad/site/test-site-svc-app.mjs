// 2026-12-17: the editor parts for service pages, Google review requests and the Shop
// (Settings > Your page). Routed, no local server. SC_ENGINE=webkit for Safari, SC_W for width.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs';
const ROOT = new URL('../../slickchart-vercel/', import.meta.url).pathname;
const PH = new URL('./ph0.jpg', import.meta.url).pathname;
const eng = process.env.SC_ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const W = parseInt(process.env.SC_W || '390', 10);
const b = await eng.launch(); const res = [];
const ctx = await b.newContext({ viewport: { width: W, height: 860 }, serviceWorkers: 'block' });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.addInitScript(() => { localStorage.setItem('sc_token', 'T'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_hide_sample', '1'); });
const TPL = (await import('../../slickchart-vercel/lib/site-templates.js')).TEMPLATES;
const { defaultConfig, cleanConfig, SECTION_LABELS, svcSlug } = await import('../../slickchart-vercel/lib/site.js');
const cfg0 = cleanConfig(Object.assign(defaultConfig(), { sections: defaultConfig().sections.filter(s => s.id !== 'shop') }));   // an existing page: shop added OFF
const server = { cfg: cfg0, photos: [], puts: 0, tests: 0 };
let n = 0;
await p.route('http://sc.test/**', async r => {
  const req = r.request(); const u = new URL(req.url());
  if (u.pathname === '/api/site') {
    if (req.method() === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, cfg: server.cfg, photos: server.photos, slug: 'glow-studio', previewKey: '123.abc', instagram: { connected: false, available: true }, templates: TPL, sectionLabels: SECTION_LABELS }) });
    if (req.method() === 'PUT') { server.puts++; server.cfg = cleanConfig(JSON.parse(req.postData()).cfg); return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, cfg: server.cfg }) }); }
    if (req.method() === 'POST') { const j = JSON.parse(req.postData()); if (j.rrTest) { server.tests++; return r.fulfill({ contentType: 'application/json', body: '{"ok":true}' }); }
      const id = 'abcdef' + String(++n).padStart(6, '0'); server.photos.push({ id, w: j.w, h: j.h, caption: j.caption || '' }); return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, id }) }); }
  }
  if (u.pathname === '/api/site-photo') return r.fulfill({ body: fs.readFileSync(PH), contentType: 'image/jpeg' });
  if (u.pathname.startsWith('/api/')) return r.fulfill({ status: 200, contentType: 'application/json', body: u.pathname.includes('cloud-status') ? '{"enabled":true}' : u.pathname.includes('consult-slug') ? '{"ok":true,"slug":"glow-studio"}' : '{"ok":true,"data":{},"clients":[],"events":[]}' });
  const f = ROOT + u.pathname.slice(1);
  if (fs.existsSync(f) && fs.statSync(f).isFile()) return r.fulfill({ status: 200, body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : undefined });
  return r.fulfill({ status: 404, body: '' });
});
await p.goto('http://sc.test/slickchart.html'); await p.waitForTimeout(7000);
await p.evaluate(() => { Cloud.token = Cloud.token || 'T'; bizInfo.name = 'Glow Studio'; bizInfo.ownerName = 'Ashley Watson'; bizInfo.city = 'Austin'; bizInfo.state = 'TX'; selectedProfessions = ['brow'];
  _svcMenu.length = 0; _svcMenu.push({ id: 's1', name: 'Brow Lamination & Tint', price: 95 }, { id: 's2', name: 'Lash Lift', price: 70 });
  bookCfg.on = true; bookCfg.services = [{ name: 'Brow Lamination & Tint', mins: 45 }, { name: 'Lash Lift', mins: 50 }];
  affiliateLinks.length = 0; affiliateLinks.push({ id: 'p1', name: 'Brow Serum', brand: 'GlowCo', site: 'https://shop.example.com/serum', price: '32', active: true }, { id: 'p2', name: 'Lash Balm', inOffice: true, active: true }, { id: 'p3', name: 'Hidden', site: 'https://x.example', active: false });
  nav('site-page'); });
await p.waitForTimeout(1200);
const txt = () => p.evaluate(() => S.innerText);

// slug parity with the server
const names = ['Brow Lamination & Tint', '  Café  Facial+ ', 'HydraFacial™ (60 min)', 'x'.repeat(80), 'Lash Lift'];
const appSlugs = await p.evaluate(n => n.map(_siteSvcSlug), names);
res.push(['app and server make the same service address', JSON.stringify(appSlugs) === JSON.stringify(names.map(svcSlug)), JSON.stringify(appSlugs)]);
res.push(['each service is listed for its own page', /A page for each service/.test(await txt()) && /No page yet/.test(await txt())]);
// service page: help me write it
await p.click(`button[onclick="_siteEditSvc('Brow Lamination \\\\u0026 Tint')"], button[onclick*="_siteEditSvc('Brow Lamination"]`); await p.waitForTimeout(300);
res.push(['the service page editor opens with its address', /glow-studio\/brow-lamination-and-tint/.test(await p.innerText('#site-svc'))]);
await p.click('#site-svc [data-help]'); await p.waitForTimeout(200);
await p.fill('#sq-who', 'anyone with sparse or unruly brows'); await p.fill('#sq-dur', 'we pick your shape together, then I set and tint your brows so they stay brushed up'); await p.fill('#sq-last', 'about six weeks'); await p.fill('#sq-aft', 'keep them dry for 24 hours and skip brow products for a day');
await p.click('#site-svcqs [data-ok]'); await p.waitForTimeout(200);
const draft = await p.inputValue('#svc-t');
res.push(['her answers become the words', /Brow Lamination & Tint is great for anyone with sparse or unruly brows\. Your visit takes about 45 minutes\./.test(draft) && /Results last about six weeks\./.test(draft) && /Keep them dry for 24 hours/.test(draft), draft]);
res.push(['enough words shows green', /Enough words for Google/.test(await p.innerText('#svc-n'))]);
// a photo for this service, no question asked
const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#site-svc [data-ph]')]);
await fc.setFiles(PH); await p.waitForTimeout(2500);
res.push(['the photo is tagged with this service and goes in the portfolio', server.photos.length === 1 && server.photos[0].caption === 'Brow Lamination & Tint' && server.cfg.portfolio.includes(server.photos[0].id), JSON.stringify(server.photos)]);
res.push(['the editor shows the photo', (await p.$$('#site-svc img')).length === 1]);
await p.click('#site-svc [data-ok]'); await p.waitForTimeout(800);
res.push(['the words save under the service address', (server.cfg.svc['brow-lamination-and-tint'] || '').includes('six weeks')]);
res.push(['the list says it is on Google', /On Google/.test(await txt())]);

// Google review requests
res.push(['review requests start off', server.cfg.rr.on === false && /Ask clients for Google reviews/.test(await txt())]);
await p.click('button[onclick="_siteEditRR()"]'); await p.waitForTimeout(300);
await p.fill('#rr-link', 'https://www.yelp.com/biz/glow'); await p.click('#site-rr [data-ok]'); await p.waitForTimeout(300);
res.push(['a non-Google link is refused', server.cfg.rr.on === false && !!(await p.$('#site-rr'))]);
await p.fill('#rr-link', 'https://g.page/r/CglowXYZ/review');
await p.fill('#rr-msg', 'Leave 5 stars and get 20% off!'); await p.click('#site-rr [data-ok]'); await p.waitForTimeout(300);
res.push(['an incentive message is refused', server.cfg.rr.on === false && !!(await p.$('#site-rr'))]);
await p.fill('#rr-msg', 'So glad you came in today!');
await p.click('#site-rr [data-d="2"]'); await p.click('#site-rr [data-r="180"]'); await p.click('#site-rr [data-app]');
await p.click('#site-rr [data-test]'); await p.waitForTimeout(800);
res.push(['email me a test sends one test', server.tests === 1]);
await p.click('#site-rr [data-ok]'); await p.waitForTimeout(800);
const rr = server.cfg.rr;
res.push(['turning on saves every choice', rr.on === true && rr.link === 'https://g.page/r/CglowXYZ/review' && rr.delayH === 2 && rr.repeatDays === 180 && rr.email === true && rr.app === false && rr.msg === 'So glad you came in today!', JSON.stringify(rr)]);
res.push(['the card says when clients are asked', /Every client is asked 2 hours after the visit, every 6 months\./.test(await txt())]);
await p.click('button[aria-label="Ask clients for Google reviews"]'); await p.waitForTimeout(800);
res.push(['the switch turns it off', server.cfg.rr.on === false && server.cfg.rr.link === 'https://g.page/r/CglowXYZ/review']);

// Shop
const shopTxt = await txt();
res.push(['shop counts only products she switched on with a way to buy', /2 products with a way to buy\. Off right now\./.test(shopTxt), (shopTxt.match(/\d+ products?[^\n]*/) || [''])[0]]);
await p.click('button[aria-label="Show my shop"]'); await p.waitForTimeout(800);
res.push(['the shop switch saves the section on', server.cfg.sections.find(s => s.id === 'shop').on === true]);
res.push(['headings renumbered', /6\. Shop/.test(await txt()) && /10\. Contact & policies/.test(await txt())]);
// "Preview my page" stays on screen wherever she has scrolled, and opens her page with her preview key
await p.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
for (const y of [0, 1500, 99999]) {
  await p.evaluate(y => { window.scrollTo(0, y); const sc = document.scrollingElement; (document.getElementById('S').closest('[style*="overflow"]') || sc).scrollTop = y; }, y); await p.waitForTimeout(250);
  res.push(['preview button on screen at scroll ' + y, await p.evaluate(() => { const b = document.querySelector('#site-prevbar button'); if (!b) return false; const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && /Preview my page/.test(b.textContent); })]);
}
await p.click('#site-prevbar button'); await p.waitForTimeout(800);
res.push(['preview opens her page with her preview key', await p.evaluate(() => (window.__opened || []).some(u => /\/book\/glow-studio\?preview=123\.abc$/.test(u))), await p.evaluate(() => JSON.stringify(window.__opened))]);
await p.evaluate(() => window.scrollTo(0, 1500)); await p.waitForTimeout(200); await p.screenshot({ path: '/tmp/prevbar-' + W + '.png' });
res.push(['no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)]);
await p.setViewportSize({ width: W, height: 5200 }); await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/site-svc-app-' + W + '.png', fullPage: true });
res.push(['no page errors', !errs.length, errs.join('|')]);
await b.close();
let bad = 0; for (const [nm, v, d] of res) { console.log((v ? 'PASS ' : 'FAIL ') + nm + (v ? '' : ' :: ' + (d || ''))); if (!v) bad++; }
process.exit(bad ? 1 : 0);
