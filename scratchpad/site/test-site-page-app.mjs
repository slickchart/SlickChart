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
res.push(['the screen loads with its title', await p.evaluate(() => document.getElementById('tt').textContent) === 'Your website']);
res.push(['all 15 looks are offered', (await p.$$('button[aria-label$=" design"]')).length === 15]);
res.push(['the link is shown', /\/book\/glow-studio/.test(await txt())]);
res.push(['readiness score and next best step show', /Your website is \d+% ready/.test(await txt()) && /Next best step/i.test(await txt())]);
// 2026-12-18: no way to book is said at the top, is the next best step, and goes away once booking is on.
res.push(['no-booking warning at the top', /Online booking/.test(await txt()) && /has no Book button/.test(await txt())]);
res.push(['next best step is turning booking on', await p.evaluate(() => _siteSteps().filter(x => !x.ok).sort((a, b) => b.w - a.w)[0].t === 'Let clients book from your website')]);
res.push(['booking switch right on the card', !!(await p.$('[role=alert] button[aria-label="Online booking"], [role=alert] [onclick="_siteBookOn()"]'))]);
server.book = { how: 'square', bookingOn: true, squareUrl: true };
await p.click('[role=alert] [onclick="_siteBookOn()"]'); await p.waitForTimeout(2500);
res.push(['one tap: asks Square for her booking site and saves booking on with it', server.sqAsked === 1 && await p.evaluate(() => bookCfg.on === true && /^https:\/\/book\.squareup\.com\//.test(bookCfg.squareUrl) && JSON.parse(localStorage.getItem('sc_booking_page')).on === true)]);
res.push(['warning goes once booking is on', !/Online booking/.test(await p.evaluate(() => (document.querySelector('[role=alert]') || {}).textContent || ''))]);
// Booking on but no times (no hours, no Square page): the card says so with the two ways to fix it.
server.book = { how: 'none', bookingOn: true, squareUrl: false };
await p.evaluate(() => { _site.book = { how: 'none', bookingOn: true, squareUrl: false }; renderSitePage(); });
res.push(['booking on but no times: Set my hours / Use my Square page', /can.t pick a time yet/.test(await txt()) && /Set my hours/.test(await txt()) && /Use my Square page/.test(await txt())]);
server.book = { how: 'form', bookingOn: true, squareUrl: false };
await p.evaluate(() => { _site.book = { how: 'form', bookingOn: true, squareUrl: false }; renderSitePage(); });
// "Set it up for me": one screen of taps fills the page in
res.push(['a new page offers "Set it up for me"', /Set it up for me/.test(await txt())]);
await p.click('text=Set it up for me'); await p.waitForTimeout(300);
await p.fill('#site-q-yrs', '6');
await p.click('#site-qs [data-sp="0"]'); await p.click('#site-qs [data-sp="2"]');
await p.click('#site-qs [data-lic="1"]'); await p.fill('#site-q-love', 'how calm every visit is');
await p.click('#site-qs [data-st="0"]'); await p.click('#site-qs [data-ph="1"]');
await p.click('#site-qs-ov [data-ok]'); await p.waitForTimeout(1800);
res.push(['set-up writes a true About from her answers', /Hi, I’m Ashley, the owner of Glow Studio\. I’m a licensed esthetician in Austin with 6 years of experience\./.test(server.cfg.about) && /I specialize in signature facial and chemical peel\./.test(server.cfg.about) && /Clients tell me they love how calm every visit is\./.test(server.cfg.about) && !/\[/.test(server.cfg.about), server.cfg.about]);
res.push(['set-up stars her picks as popular', server.cfg.popular.join() === 'Signature Facial,Chemical Peel', server.cfg.popular.join()]);
res.push(['set-up picks a headline from her services and town', server.cfg.headline === 'Signature Facial & Chemical Peel in Austin', server.cfg.headline]);
res.push(['home-based: address off; phone on as she chose', server.cfg.showAddress === false && server.cfg.showPhone === true]);
res.push(['set-up adds only questions her data answers', server.cfg.faq.some(f => f.q === 'How long does each service take?' && /Signature Facial: about 1 hour/.test(f.a)) && server.cfg.faq.some(f => f.q === 'How do I book?') && !server.cfg.faq.some(f => /located/.test(f.q)), JSON.stringify(server.cfg.faq)]);
// headline ideas
await p.click('button[onclick="_siteEditHeadline()"]'); await p.waitForTimeout(300);
const ideas = await p.$$eval('#site-hl [data-i]', b => b.map(x => x.textContent));
res.push(['headline ideas come from her services and town', ideas.length >= 2 && ideas.every(x => /Signature Facial|Chemical Peel|Brow Wax|Austin/.test(x)), ideas.join('|')]);
await p.click('#site-hl [data-i="1"]'); await p.waitForTimeout(1000);
res.push(['tapping an idea saves it', server.cfg.headline === ideas[1]]);
// offer
await p.click('text=Add an offer'); await p.fill('#_is-input', '$10 off your first facial'); await p.click('#_is-ok'); await p.waitForTimeout(1000);
res.push(['the new client offer saves', server.cfg.offer === '$10 off your first facial']);
// popular chips
await p.click('button:has-text("Brow Wax")'); await p.waitForTimeout(1000);
res.push(['a third popular pick saves', server.cfg.popular.length === 3]);
// policies builder
await p.click('text=Choose my policies'); await p.waitForTimeout(300);
await p.fill('#pp-notice', '48'); await p.fill('#pp-fee', '$25');
await p.click('#site-pol [data-ok]'); await p.waitForTimeout(1000);
res.push(['policies are written from her choices', /at least 48 hours notice/.test(server.cfg.policies) && /charged \$25/.test(server.cfg.policies) && /more than 15 minutes late/.test(server.cfg.policies) && server.cfg.pol.notice === 48, server.cfg.policies]);
// FAQ: add the cancellation answer from her policies, and a typed one
await p.click('text=Edit questions'); await p.waitForTimeout(300);
await p.click('#site-faq [data-auto]'); await p.waitForTimeout(100);
await p.click('#site-faq [data-idea="Is there parking?"]'); await p.waitForTimeout(100);
const fa = await p.$$('#site-faq .fa'); await fa[fa.length - 1].fill('Free street parking out front.');
await p.click('#site-faq [data-ok]'); await p.waitForTimeout(1000);
res.push(['FAQ saves her answers incl. one from her policies', server.cfg.faq.some(f => /48 hours/.test(f.a)) && server.cfg.faq.some(f => f.q === 'Is there parking?' && /street parking/.test(f.a)), JSON.stringify(server.cfg.faq.map(f => f.q))]);
await p.click('button[aria-label="Noir design"]'); await p.waitForTimeout(1200);
res.push(['picking a look saves it', server.cfg.template === 'noir', server.cfg.template]);
res.push(['the picked look is marked', await p.getAttribute('button[aria-label="Noir design"]', 'aria-pressed') === 'true']);
await p.click('button[aria-label="Show my website"]'); await p.waitForTimeout(500);
res.push(['going live with no photos lists what would help first', await p.$('#site-golive') !== null && /photos of your work/.test(await p.textContent('#site-golive'))]);
await p.click('#site-golive [data-any]'); await p.waitForTimeout(800);
res.push(['turning the page on saves on:true', server.cfg.on === true]);
res.push(['it says it is live', /Live at your link/.test(await txt())]);
// phone photos
const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=From my phone')]);
await fc.setFiles([PH, PH]); await p.waitForTimeout(400);
await p.click('#site-svcq [data-i="0"]'); await p.waitForTimeout(2500);
res.push(['the service she picked is the photos caption', server.photos.length === 2 && server.photos.every(x => x.caption === 'Signature Facial'), JSON.stringify(server.photos)]);
res.push(['two phone photos upload as JPEGs', server.posts === 2 && /^data:image\/jpeg/.test(server.lastPhoto || ''), server.posts]);
res.push(['both are on the portfolio', server.cfg.portfolio.length === 2, JSON.stringify(server.cfg.portfolio)]);
res.push(['thumbnails show', (await p.$$('button[aria-label^="Remove photo"]')).length === 2]);
// about: rewrite with nothing answered never claims "licensed" or a number of years
await p.click('text=Rewrite it for me'); await p.waitForTimeout(300);
await p.click('#site-qs-ov [data-ok]'); await p.waitForTimeout(1200);
res.push(['skipped answers are left out, never guessed', /I’m an esthetician in Austin\./.test(server.cfg.about) && !/licensed|years/.test(server.cfg.about), server.cfg.about]);
await p.click('button:text-is("Edit")'); await p.waitForTimeout(200);
await p.fill('#_is-input', 'Hi, I am Ashley. I love skin.'); await p.click('#_is-ok'); await p.waitForTimeout(1200);
res.push(['the about text saves', server.cfg.about === 'Hi, I am Ashley. I love skin.']);
// review
await p.click('text=Add a review'); await p.waitForTimeout(200);
await p.fill('#_is-input', 'Best facial ever!'); await p.click('#_is-ok'); await p.waitForTimeout(200);
await p.fill('#_is-input', 'Jenna M.'); await p.click('#_is-ok'); await p.waitForTimeout(200);
await p.click('#site-stars [data-n="5"]'); await p.waitForTimeout(300);
await p.click('#site-rsvc [data-i="1"]'); await p.waitForTimeout(800);
res.push(['a review saves with name, stars and service', server.cfg.reviews.length === 1 && server.cfg.reviews[0].name === 'Jenna M.' && server.cfg.reviews[0].stars === 5 && server.cfg.reviews[0].svc === 'Brow Wax', JSON.stringify(server.cfg.reviews)]);
await p.click('button[aria-label="Remove review"]'); await p.waitForTimeout(1200);
res.push(['removing a review saves', server.cfg.reviews.length === 0]);
// sections
const first = server.cfg.sections[0].id;
res.push(['new pages start with services', first === 'menu']);
// 2026-12-18: the up/down buttons became a drag grip that also moves with the arrow keys.
await p.focus('[data-sort="sitesec"] [data-sort-item]:first-child [data-sort-grip]'); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(1500);
res.push(['moving a section down saves the order', server.cfg.sections[1].id === first && server.cfg.sections[0].id === 'portfolio', server.cfg.sections.map(s => s.id).join(',')]);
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
await p.click('#site-cp [data-i]'); await p.click('#site-cp-ok'); await p.waitForTimeout(300);
await p.click('#site-svcq [data-skip]'); await p.waitForTimeout(2000);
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
