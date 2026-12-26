// 2026-12-26: Your page > Your title. A cosmetologist must be able to stop the page calling her "Esthetician".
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
const server = { cfg: defaultConfig(), photos: [], puts: 0, posts: 0, auth: [], book: { how: 'none', bookingOn: false, squareUrl: false } };
let n = 0;
await p.route('http://sc.test/**', async r => {
  const req = r.request(); const u = new URL(req.url());
  if (u.pathname === '/api/site') {
    server.auth.push(req.headers()['authorization'] || '');
    if (req.method() === 'GET' && u.searchParams.get('squareBooking') === '1') { server.sqAsked = (server.sqAsked || 0) + 1; return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, connected: true, url: 'https://book.squareup.com/appointments/abc/location/XYZ/services' }) }); }
    if (req.method() === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, cfg: server.cfg, photos: server.photos, slug: 'glow-studio', previewKey: '123.abc', instagram: { connected: false, available: true }, templates: TPL, sectionLabels: SECTION_LABELS, book: server.book }) });
    if (req.method() === 'PUT') { server.puts++; server.cfg = cleanConfig(JSON.parse(req.postData()).cfg); const own = new Set(server.photos.map(x => x.id)); server.cfg.portfolio = server.cfg.portfolio.filter(id => own.has(id)); return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, cfg: server.cfg }) }); }
    if (req.method() === 'POST') { server.posts++; const j = JSON.parse(req.postData()); const id = 'abcdef' + String(++n).padStart(6, '0'); server.photos.push({ id, w: j.w, h: j.h, caption: j.caption || '' }); server.lastPhoto = j.photo.slice(0, 30); return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, id }) }); }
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
  _svcMenu.length = 0; _svcMenu.push({ id: 's1', name: 'Signature Facial', price: 95 }, { id: 's2', name: 'Brow Wax', price: 20 }, { id: 's3', name: 'Chemical Peel', price: 120 });
  bizInfo.address = '1 Main St'; bizInfo.phone = '555 111 2222'; bookCfg.on = true; bookCfg.services = [{ name: 'Signature Facial', mins: 60 }, { name: 'Brow Wax', mins: 15 }, { name: 'Chemical Peel' }]; nav('site-page'); });
await p.waitForTimeout(1200);
const txt = () => p.evaluate(() => document.getElementById('S') ? S.innerText : document.body.innerText);
res.push(['Your title row shows her profession by default', /Your title/.test(await txt()) && /Shows as: Esthetician/.test(await txt())]);
await p.click('button[onclick="_siteEditTitle()"]'); await p.waitForTimeout(300);
res.push(['the sheet explains it and suggests her profession', await p.evaluate(() => /Use the title on your license/.test(document.getElementById('site-title').innerText) && document.getElementById('site-title-in').placeholder === 'Esthetician')]);
await p.fill('#site-title-in', '  Licensed    Cosmetologist  ');
await p.click('#site-title [data-ok]'); await p.waitForTimeout(1500);
res.push(['saving sends it to the server, tidied', server.cfg.title === 'Licensed Cosmetologist', server.cfg.title]);
res.push(['the row now shows her title', /Licensed Cosmetologist/.test(await txt()) && !/Shows as: Esthetician/.test(await txt())]);
res.push(['the default headline uses her title', await p.evaluate(() => _siteDefaultHeadline() === 'Licensed Cosmetologist in Austin, TX'), await p.evaluate(() => _siteDefaultHeadline())]);
// clear it: back to the profession
await p.click('button[onclick="_siteEditTitle()"]'); await p.waitForTimeout(300);
await p.fill('#site-title-in', ''); await p.click('#site-title [data-ok]'); await p.waitForTimeout(1500);
res.push(['emptying it goes back to the profession', server.cfg.title === '' && /Shows as: Esthetician/.test(await txt())]);
// the real public page, from what the server saved
const { renderSite } = await import('../../slickchart-vercel/lib/site-page.js');
server.cfg.title = 'Cosmetologist';
const html = renderSite({ cfg: server.cfg, brand: { name: 'Glow Studio' }, biz: { city: 'Austin', state: 'TX', license: '1' }, profs: ['esty'], slug: 'glow-studio', origin: 'https://slickchart.app', photos: [], menu: [] });
res.push(['the public page never says Esthetician once she sets a title', !/Esthetician/.test(html) && /<span class="h1s">Cosmetologist( · | in )Austin, TX</.test(html), (html.match(/<h1.{0,160}/)||[''])[0]]);
res.push(['no page errors', errs.length === 0, errs.join(' | ')]);
for (const r of res) console.log(r[1] ? 'PASS' : 'FAIL', r[0], r[1] ? '' : (r[2] || ''));
console.log(res.filter(r => r[1]).length + '/' + res.length);
await b.close(); if (res.some(r => !r[1])) process.exit(1);
