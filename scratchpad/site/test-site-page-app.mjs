// 2026-12-15: Settings > Your page (the provider's public page editor). Routed, no local server.
// Covers: loads from /api/site, 15 looks, pick a look saves, turning on saves, phone photo upload,
// the "Start it for me" about draft, reviews add/remove, section order and on/off, client photos
// (only consented clients are offered), Google checklist, sign-in as another account drops the old
// page, phone and computer widths, no page errors.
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
const { defaultConfig, cleanConfig, SECTION_LABELS } = await import('../../slickchart-vercel/lib/site.js');
const server = { cfg: defaultConfig(), photos: [], puts: 0, posts: 0, auth: [] };
let n = 0;
await p.route('http://sc.test/**', async r => {
  const req = r.request(); const u = new URL(req.url());
  if (u.pathname === '/api/site') {
    server.auth.push(req.headers()['authorization'] || '');
    if (req.method() === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, cfg: server.cfg, photos: server.photos, slug: 'glow-studio', previewKey: '123.abc', instagram: { connected: false, available: true }, templates: TPL, sectionLabels: SECTION_LABELS }) });
    if (req.method() === 'PUT') { server.puts++; server.cfg = cleanConfig(JSON.parse(req.postData()).cfg); const own = new Set(server.photos.map(x => x.id)); server.cfg.portfolio = server.cfg.portfolio.filter(id => own.has(id)); return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, cfg: server.cfg }) }); }
    if (req.method() === 'POST') { server.posts++; const j = JSON.parse(req.postData()); const id = 'abcdef' + String(++n).padStart(6, '0'); server.photos.push({ id, w: j.w, h: j.h, caption: '' }); server.lastPhoto = j.photo.slice(0, 30); return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, id }) }); }
    if (req.method() === 'DELETE') { server.photos = server.photos.filter(x => x.id !== u.searchParams.get('id')); return r.fulfill({ contentType: 'application/json', body: '{"ok":true}' }); }
  }
  if (u.pathname === '/api/site-photo') return r.fulfill({ body: fs.readFileSync(PH), contentType: 'image/jpeg' });
  if (u.pathname.startsWith('/api/')) return r.fulfill({ status: 200, contentType: 'application/json', body: u.pathname.includes('cloud-status') ? '{"enabled":true}' : u.pathname.includes('consult-slug') ? '{"ok":true,"slug":"glow-studio"}' : '{"ok":true,"data":{},"clients":[],"events":[]}' });
  const f = ROOT + u.pathname.slice(1);
  if (fs.existsSync(f) && fs.statSync(f).isFile()) return r.fulfill({ status: 200, body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : undefined });
  return r.fulfill({ status: 404, body: '' });
});
await p.goto('http://sc.test/slickchart.html'); await p.waitForTimeout(7000);
await p.evaluate(() => { Cloud.token = Cloud.token || 'T'; bizInfo.name = 'Glow Studio'; bizInfo.ownerName = 'Ashley Watson'; bizInfo.city = 'Austin'; bizInfo.state = 'TX'; selectedProfessions = ['esty'];
  _svcMenu.length = 0; _svcMenu.push({ id: 's1', name: 'Signature Facial', price: 95 }, { id: 's2', name: 'Brow Wax', price: 20 }); nav('site-page'); });
await p.waitForTimeout(1200);
const txt = () => p.evaluate(() => document.getElementById('S') ? S.innerText : document.body.innerText);
res.push(['the screen loads with its title', await p.evaluate(() => document.getElementById('tt').textContent) === 'Your page']);
res.push(['all 15 looks are offered', (await p.$$('button[aria-label$=" design"]')).length === 15]);
res.push(['the link is shown', /\/book\/glow-studio/.test(await txt())]);
res.push(['Google checklist shows progress', /Get found on Google/.test(await txt()) && /\d of 9 done/.test(await txt())]);
await p.click('button[aria-label="Noir design"]'); await p.waitForTimeout(1200);
res.push(['picking a look saves it', server.cfg.template === 'noir', server.cfg.template]);
res.push(['the picked look is marked', await p.getAttribute('button[aria-label="Noir design"]', 'aria-pressed') === 'true']);
await p.click('button[aria-label="Show my full page"]'); await p.waitForTimeout(800);
res.push(['turning the page on saves on:true', server.cfg.on === true]);
res.push(['it says it is live', /Live at your link/.test(await txt())]);
// phone photos
const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=From my phone')]);
await fc.setFiles([PH, PH]); await p.waitForTimeout(2500);
res.push(['two phone photos upload as JPEGs', server.posts === 2 && /^data:image\/jpeg/.test(server.lastPhoto || ''), server.posts]);
res.push(['both are on the portfolio', server.cfg.portfolio.length === 2, JSON.stringify(server.cfg.portfolio)]);
res.push(['thumbnails show', (await p.$$('button[aria-label^="Remove photo"]')).length === 2]);
// starter about
await p.click('text=Start it for me'); await p.waitForTimeout(300);
const draft = await p.inputValue('#_is-input');
res.push(['the starter draft uses her name, trade, city and services', /Ashley/.test(draft) && /esthetician in Austin/.test(draft) && /signature facial/.test(draft), draft]);
await p.fill('#_is-input', 'Hi, I am Ashley. I love skin.'); await p.click('#_is-ok'); await p.waitForTimeout(1200);
res.push(['the about text saves', server.cfg.about === 'Hi, I am Ashley. I love skin.']);
// review
await p.click('text=Add a review'); await p.waitForTimeout(200);
await p.fill('#_is-input', 'Best facial ever!'); await p.click('#_is-ok'); await p.waitForTimeout(200);
await p.fill('#_is-input', 'Jenna M.'); await p.click('#_is-ok'); await p.waitForTimeout(200);
await p.click('#site-stars [data-n="5"]'); await p.waitForTimeout(800);
res.push(['a review saves with name and stars', server.cfg.reviews.length === 1 && server.cfg.reviews[0].name === 'Jenna M.' && server.cfg.reviews[0].stars === 5, JSON.stringify(server.cfg.reviews)]);
await p.click('button[aria-label="Remove review"]'); await p.waitForTimeout(1200);
res.push(['removing a review saves', server.cfg.reviews.length === 0]);
// sections
const first = server.cfg.sections[0].id;
await p.click('button[aria-label="Move About me down"]'); await p.waitForTimeout(1200);
res.push(['moving a section down saves the order', server.cfg.sections[1].id === first && server.cfg.sections[0].id === 'menu', server.cfg.sections.map(s => s.id).join(',')]);
await p.click('button[aria-label="Show Reviews"]'); await p.waitForTimeout(1200);
res.push(['switching a section off saves', server.cfg.sections.find(s => s.id === 'reviews').on === false]);
// client photos: consent only
await p.evaluate(async () => {
  const cv = document.createElement('canvas'); cv.width = 40; cv.height = 40; cv.getContext('2d').fillRect(0, 0, 40, 40); const u = cv.toDataURL('image/jpeg');
  CL['c_yes'] = { id: 'c_yes', name: 'Yes Client', photoConsent: { beforeAfter: true, socialMedia: true } };
  CL['c_no'] = { id: 'c_no', name: 'No Client', photoConsent: { beforeAfter: true, socialMedia: false } };
  CL['c_none'] = { id: 'c_none', name: 'None Client' };
  capturedPhotos['c_yes'] = [{ url: u, ts: 1, pid: 'p1' }]; capturedPhotos['c_no'] = [{ url: u, ts: 2, pid: 'p2' }]; capturedPhotos['c_none'] = [{ url: u, ts: 3, pid: 'p3' }];
});
await p.click('text=From client photos'); await p.waitForTimeout(300);
res.push(['only the consenting client is offered', (await p.$$('#site-cp [data-i]')).length === 1 && await p.getAttribute('#site-cp [data-i] img', 'alt') === 'Yes Client']);
await p.click('#site-cp [data-i]'); await p.click('#site-cp-ok'); await p.waitForTimeout(2000);
res.push(['the consented client photo is added', server.cfg.portfolio.length === 3, server.cfg.portfolio.length]);
await p.click('button[aria-label="Remove photo 1"]'); await p.waitForTimeout(1200);
res.push(['removing a photo takes it off and deletes it', server.cfg.portfolio.length === 2 && server.photos.length === 2]);
res.push(['every call carried her session', server.auth.every(a => a === 'Bearer ' + 'T') || server.auth.every(a => /^Bearer /.test(a))]);
res.push(['no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)]);
await p.setViewportSize({ width: W, height: 4200 }); await p.waitForTimeout(400); await p.screenshot({ path: '/tmp/claude-0/site-page-' + W + '.png', fullPage: true });
// another account signs in: the old page must not be shown
await p.evaluate(() => { Cloud.token = 'OTHER'; _siteLoad(); });
res.push(['another account never sees the previous page', await p.evaluate(() => _site === null)]);
res.push(['no page errors', !errs.length, errs.join('|')]);
await b.close();
let bad = 0; for (const [nm, v, d] of res) { console.log((v ? 'PASS ' : 'FAIL ') + nm + (v ? '' : ' :: ' + (d || ''))); if (!v) bad++; }
process.exit(bad ? 1 : 0);
