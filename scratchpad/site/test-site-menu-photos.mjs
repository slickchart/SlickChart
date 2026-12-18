// 2026-12-18 (Ashley): Your page lists only the services her page really shows (Square's bookable ones),
// "Add a service" goes on the one menu, and Add photos never drops photos. Routed, no local server. SC_ENGINE=webkit for Safari, SC_W for width.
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
const server = { cfg: cfg0, photos: [], puts: 0, tests: 0, menu: { from: 'square', items: [{ name: 'Signature Hydrating Facial', mins: 60 }, { name: 'Qi Beauty Treatment', mins: 90 }] } };
let n = 0;
await p.route('http://sc.test/**', async r => {
  const req = r.request(); const u = new URL(req.url());
  if (u.pathname === '/api/site') {
    if (req.method() === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, cfg: server.cfg, photos: server.photos, slug: 'glow-studio', previewKey: '123.abc', menu: server.menu, instagram: { connected: false, available: true }, templates: TPL, sectionLabels: SECTION_LABELS }) });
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

// 1. only the services her page shows, never the app's starter menu
let t = await txt();
res.push(['lists her Square services', /Signature Hydrating Facial/.test(t) && /Qi Beauty Treatment/.test(t)]);
res.push(['never the starter menu in the app', !/Brow Lamination|Lash Lift/.test(t.split('A page for each service')[1] || t)]);
res.push(['says the count and where it comes from', /2 services on your website/.test(t) && /from Square/.test(t)]);
// 2. Add a service with Square: points her at Square, adds nothing locally
await p.click('button:has-text("Missing one? Add a service")'); await p.waitForTimeout(300);
res.push(['with Square, Add a service explains it goes in Square', /comes? from Square/.test(await p.innerText('#site-addsvc'))]);
await p.click('#site-addsvc [data-x]'); await p.waitForTimeout(200);
res.push(['with Square, nothing is added to the app menu', await p.evaluate(() => _svcMenu.length === 2)]);
// 3. Without Square: it goes on her app menu (the one Settings > Services edits) and shows here
server.menu = { from: 'app', items: [{ name: 'Brow Lamination & Tint', mins: 45 }, { name: 'Lash Lift', mins: 50 }] };
await p.evaluate(() => _siteLoad(true)); await p.waitForTimeout(800);
await p.click('button:has-text("Missing one? Add a service")'); await p.waitForTimeout(300);
await p.fill('#input-sheet input', 'Brow Henna'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
await p.fill('#input-sheet input', '$65'); await p.keyboard.press('Enter'); await p.waitForTimeout(600);
const added = await p.evaluate(() => _svcMenu.find(s => s.name === 'Brow Henna'));
res.push(['the new service is on her service menu with its price and an id', !!added && added.price === 65 && /^svc_/.test(added.id || ''), JSON.stringify(added)]);
res.push(['it was saved and queued to sync', await p.evaluate(() => /Brow Henna/.test(localStorage.getItem('sc_service_menu') || ''))]);
res.push(['it shows in the service page list at once', /Brow Henna/.test((await txt()).split('A page for each service')[1] || '')]);
// a name already on the menu is not added twice
await p.click('button:has-text("Missing one? Add a service")'); await p.waitForTimeout(300);
await p.fill('#input-sheet input', 'lash lift'); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
res.push(['the same name is not added twice', await p.evaluate(() => _svcMenu.filter(s => /lash lift/i.test(s.name)).length === 1)]);
await p.evaluate(() => { const o = document.getElementById('site-svc'); if (o) o.remove(); });
// 4. Add photos: closing "Which service?" still adds them
const before = server.photos.length;
const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.evaluate(() => _sitePickPhotos())]);
res.push(['the file picker is in the page while open (Safari)', await p.evaluate(() => [...document.querySelectorAll('input[type=file]')].some(i => i.isConnected))]);
await fc.setFiles(PH); await p.waitForTimeout(700);
await p.click('#site-svcq [data-x]'); await p.waitForTimeout(2500);
res.push(['closing the service question still adds the photo', server.photos.length === before + 1 && server.cfg.portfolio.includes(server.photos[server.photos.length - 1].id), JSON.stringify(server.photos)]);
res.push(['the picker is removed afterwards', await p.evaluate(() => ![...document.querySelectorAll('input[type=file]')].some(i => i.isConnected))]);
// picking a service still tags it
const [fc2] = await Promise.all([p.waitForEvent('filechooser'), p.evaluate(() => _sitePickPhotos())]);
await fc2.setFiles(PH); await p.waitForTimeout(700);
await p.click('#site-svcq [data-i="1"]'); await p.waitForTimeout(2500);
res.push(['picking a service tags the photo', server.photos.length === before + 2 && server.photos[server.photos.length - 1].caption === 'Lash Lift', JSON.stringify(server.photos.slice(-1))]);
res.push(['no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)]);
res.push(['no page errors', !errs.length, errs.join(' | ')]);
for (const [n2, ok, info] of res) console.log((ok ? 'PASS ' : 'FAIL ') + n2 + (ok || !info ? '' : ' :: ' + info));
console.log(res.filter(r => r[1]).length + ' pass, ' + res.filter(r => !r[1]).length + ' fail');
await b.close();
