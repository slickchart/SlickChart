// 2026-12-17: Your page as a step in Get Set Up (Ashley: "add making the website/your page into the setup flow").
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
  nav('data-setup'); });
await p.waitForTimeout(1200);

const txt = () => p.evaluate(() => S.innerText);
await p.waitForTimeout(800);
res.push(['setup lists the website page step', /Make your website page/.test(await txt())]);
res.push(['not done while the page is off', await p.evaluate(() => { const s = _setupSteps().find(x => x.id === 'site'); return s && !s.done; })]);
await p.evaluate(() => { const s = _setupSteps().find(x => x.id === 'site'); eval(s.act); }); await p.waitForTimeout(1200);
res.push(['tapping it opens Your page with Set it up for me already open', await p.evaluate(() => _navCur.screen === 'site-page' && !!document.getElementById('site-qs-ov'))]);
await p.click('#site-qs-ov [data-x]'); await p.waitForTimeout(200);
await p.evaluate(() => nav('site-page')); await p.waitForTimeout(500);
res.push(['opening Your page normally does not pop it up', await p.evaluate(() => !document.getElementById('site-qs-ov'))]);
await p.evaluate(() => { server_on = true; }).catch(() => {});
await p.evaluate(() => { _site.cfg.on = true; nav('data-setup'); }); await p.waitForTimeout(500);
res.push(['done once the page is on', await p.evaluate(() => _setupSteps().find(x => x.id === 'site').done === true)]);
await p.evaluate(() => { _setupSkip('site'); }); await p.waitForTimeout(300);
res.push(['skip still works on it', await p.evaluate(() => _setupSkipped().includes('site'))]);
res.push(['no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)]);
res.push(['no page errors', !errs.length, errs.join('|')]);
await b.close();
let bad = 0; for (const [nm, v, d] of res) { console.log((v ? 'PASS ' : 'FAIL ') + nm + (v ? '' : ' :: ' + (d || ''))); if (!v) bad++; }
process.exit(bad ? 1 : 0);
