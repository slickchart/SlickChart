// Recommended treatments (2026-12-27, Jaimie): a provider recommends treatment / package options to
// one client, the client sees them in their Shop next to their products and taps the one they want,
// which reaches the provider as an ordinary message. Covers create (from a package and typed), empty
// name, edit (same id), remove + Undo, drag order, what the client page is sent, the sync upload,
// escaping, phone and computer width, and the client side (home teaser, shop, pick, reload, none).
//   node scratchpad/test-treatment-recs.mjs
//   bash scratchpad/run-in-safari.sh scratchpad/test-treatment-recs.mjs
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import http from 'http'; import fs from 'fs'; import path from 'path';
let ROOT = new URL('../slickchart-vercel/', import.meta.url).pathname;
if (!fs.existsSync(ROOT)) ROOT = new URL('../../slickchart-vercel/', import.meta.url).pathname;
const PORT = 8000 + Math.floor(Math.random() * 900);
const srv = http.createServer((q, s) => { const p = decodeURIComponent(q.url.split('?')[0]); const f = path.join(ROOT, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.statusCode = 404; return s.end(); }
  s.setHeader('content-type', /\.html$/.test(f) ? 'text/html' : /\.js$/.test(f) ? 'text/javascript' : /\.woff2$/.test(f) ? 'font/woff2' : 'application/octet-stream'); s.end(fs.readFileSync(f)); }).listen(PORT);
const engine = process.env.SC_ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const browser = await engine.launch(process.env.SC_ENGINE === 'webkit' ? {} : { executablePath: '/opt/pw-browsers/chromium' });
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const XSS = '<img src=x onerror="window.__x=1">Peel';

async function provider(vp) {
  const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e).slice(0, 300)));
  page.on('dialog', d => d.dismiss().catch(() => {}));
  const now = Date.now();
  const clients = { c1: { id: 'c1', name: 'Krys Test', email: 'k@ex.com', created: now, _ts: now, notes: [] }, c2: { id: 'c2', name: 'Bea Moss', created: now, _ts: now, notes: [] } };
  const plans = [{ id: 'pk1', kind: 'package', name: 'Clear skin series', sessions: 6, price: 540, service: 'facial', expiresDays: 365, desc: 'Six facials to clear congestion.', active: true }];
  const bookPage = { on: true, mode: 'request', services: [{ name: 'Signature Facial', adds: [{ name: 'LED', price: 25, mins: 10 }, { name: 'Lip mask', mins: 0 }] }, { name: 'Chemical Peel' }] };
  const seed = { sc_clients: JSON.stringify(clients), sc_onboarded: '1', sc_professions: JSON.stringify(['esthetician']), sc_hide_sample: '1', sc_perk_plans: JSON.stringify(plans), sc_booking_page: JSON.stringify(bookPage) };
  await page.addInitScript(s => { try { localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_token', 'TESTTOKEN'); localStorage.setItem('sc_login_email', 'p@ex.com'); localStorage.setItem('sc_hide_sample', '1');
    Object.keys(s).forEach(k => localStorage.setItem(k, s[k])); } catch (e) {} }, seed);
  const posts = [];
  await page.route('**/api/**', r => { const u = r.request().url(); const m = r.request().method();
    if (u.includes('cloud-status')) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"enabled":true}' });
    if (u.includes('/api/store') && m === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: seed }) });
    if (u.includes('/api/clients') && m === 'POST') { try { posts.push(JSON.parse(r.request().postData() || '{}')); } catch (e) {} return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"clients":[]}' }); }
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"data":{},"clients":[],"events":[],"appointments":[],"items":[]}' }); });
  await page.route(/^(?!http:\/\/localhost:\d+).*/, r => r.abort());
  await page.goto('http://localhost:' + PORT + '/slickchart.html', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof Cloud !== 'undefined' && !Cloud._booting && Cloud._pulledOnce, null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  return { ctx, page, errs, posts };
}

let clientOut = null;
for (const vp of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
  const W = vp.width + 'px: ';
  const { ctx, page, errs, posts } = await provider(vp);
  const E = (f, a) => page.evaluate(f, a); const wait = ms => page.waitForTimeout(ms);
  await E(() => { _clientTab = 'homecare'; _clientTabFor = 'c1'; nav('client', 'c1'); }); await wait(300);
  const vis = await E(() => { const el = document.getElementById('tp-sec'); return el ? { t: el.textContent.includes('Recommended treatments'), shown: !!el.offsetParent, tab: _clientTab, n: document.querySelectorAll('#tp-sec').length } : null; });
  ok(vis && vis.t && vis.shown && vis.n === 1, W + 'Homecare tab shows Recommended treatments ' + JSON.stringify(vis));
  ok(await E(() => !!Array.from(document.querySelectorAll('#tp-sec button')).find(b => /Recommend a treatment/.test(b.innerText))), W + 'Recommend a treatment button is there');
  // 1. from one of her packages
  await page.locator('#tp-sec button', { hasText: 'Recommend a treatment' }).click(); await wait(150);
  ok(await page.locator('#tp-edit [data-tp-pk]').count() === 1, W + 'her package is offered as a starting point');
  await page.locator('#tp-edit [data-tp-pk]').first().click();
  ok(await E(() => document.getElementById('tp-name').value === 'Clear skin series' && document.getElementById('tp-sessions').value === '6' && /540/.test(document.getElementById('tp-price').value)), W + 'tapping the package fills name, price and treatments');
  await page.fill('#tp-every', 'Every 4 weeks'); await page.fill('#tp-price', '499');
  await page.locator('#tp-edit [data-ok]').click(); await wait(200);
  ok(await E(() => !document.getElementById('tp-edit') && CL.c1.pkgRecs.length === 1 && CL.c1.pkgRecs[0].price === '499' && CL.c1.pkgRecs[0].planId === 'pk1'), W + 'saved one recommendation with her edits');
  ok(await E(() => document.getElementById('tp-sec').innerText.includes('$499 · 6 treatments · Every 4 weeks')), W + 'card shows price, treatments and how often');
  // 1b. services to book: two services and an add-on
  await page.locator('#tp-sec button', { hasText: 'Edit' }).first().click(); await wait(150);
  ok(await page.locator('#tp-edit [data-tp-svc]').count() >= 2, W + 'her services are offered to book');
  await page.locator('#tp-edit [data-tp-svc]', { hasText: 'Signature Facial' }).click(); await wait(80);
  ok(await page.locator('#tp-edit [data-tp-add]').count() === 2, W + 'picking a service shows its add-ons');
  await page.locator('#tp-edit [data-tp-add]', { hasText: 'LED' }).click(); await wait(80);
  await page.locator('#tp-edit [data-tp-svc]', { hasText: 'Chemical Peel' }).click(); await wait(80);
  ok(await E(() => /in one visit/.test(document.getElementById('tp-book').innerText)), W + 'two services say they are booked together');
  await page.locator('#tp-edit [data-ok]').click(); await wait(200);
  ok(await E(() => JSON.stringify(CL.c1.pkgRecs[0].book) === JSON.stringify([{ svc: 'Signature Facial', adds: ['LED'] }, { svc: 'Chemical Peel', adds: [] }])), W + 'saved the services and the add-on');
  ok(await E(() => /Bookable: Signature Facial \+ LED and Chemical Peel/.test(document.getElementById('tp-sec').innerText)), W + 'card says what is bookable');
  ok(await E(() => { const b = _tpClientOut('c1')[0].book; return b && b[0].adds[0].price === 25 && b[1].svc === 'Chemical Peel'; }), W + 'client gets the services with the add-on price');
  // 2. empty name is refused, then a typed one with a hostile name
  await page.locator('#tp-sec button', { hasText: 'Recommend a treatment' }).click(); await wait(150);
  await page.locator('#tp-edit [data-ok]').click(); await wait(150);
  ok(await E(() => !!document.getElementById('tp-edit') && CL.c1.pkgRecs.length === 1), W + 'a recommendation with no name is not saved');
  await page.fill('#tp-name', XSS); await page.fill('#tp-benefits', 'Brightens.\nTwo visits.');
  await page.locator('#tp-edit [data-ok]').click(); await wait(200);
  ok(await E(() => CL.c1.pkgRecs.length === 2 && window.__x !== 1 && document.querySelectorAll('#tp-sec img').length === 0), W + 'second one saved, its name shown as text (no injection)');
  // 3. edit keeps the id
  const id0 = await E(() => CL.c1.pkgRecs[0].id);
  await page.locator('#tp-sec button', { hasText: 'Edit' }).first().click(); await wait(150);
  ok(await page.locator('#tp-edit [data-tp-pk]').count() === 0, W + 'editing does not offer the package picker again');
  await page.fill('#tp-name', 'Clear skin series (6)'); await page.locator('#tp-edit [data-ok]').click(); await wait(200);
  ok(await E(i => CL.c1.pkgRecs.length === 2 && CL.c1.pkgRecs[0].id === i && CL.c1.pkgRecs[0].name === 'Clear skin series (6)', id0), W + 'edit changes it in place, no second copy');
  // 4. drag order (two rows -> grips shown)
  ok(await E(() => document.querySelectorAll('#tp-sec [data-sort-item] .sort-grip, #tp-sec [data-sort-item] [data-sort-grip]').length === 2 || document.querySelectorAll('#tp-sec [data-sort-item]').length === 2), W + 'two rows, each draggable');
  await E(() => _SORT.tprecs(1, 0, { sortA: 'c1' })); await wait(100);
  ok(await E(i => CL.c1.pkgRecs[1].id === i, id0), W + 'drag moves the order');
  // 5. remove + undo
  await page.locator('#tp-sec button[aria-label^="Remove"]').first().click(); await wait(150);
  ok(await E(() => CL.c1.pkgRecs.length === 1 && !!document.getElementById('undo-bar')), W + 'remove is at once, with an Undo bar');
  await page.locator('#undo-bar [data-undo]').click(); await wait(150);
  ok(await E(() => CL.c1.pkgRecs.length === 2), W + 'Undo puts it back');
  // 6. what the client page is sent + the upload
  clientOut = await E(() => _assembleClientData('c1').pkgRecs);
  ok(Array.isArray(clientOut) && clientOut.length === 2 && clientOut.every(r => r.id && r.name && 'benefits' in r) && !clientOut.some(r => 'planId' in r || 'ts' in r), W + 'client data carries only the wording (no internal fields)');
  ok(await E(() => _assembleClientData('c2').pkgRecs === undefined), W + 'a client with none gets nothing');
  await E(() => _syncSpecificClientsToServer(['c1'])); await wait(300);
  ok(posts.some(p => (p.clients || []).some(c => c.id === 'c1' && c.data && Array.isArray(c.data.pkgRecs) && c.data.pkgRecs.length === 2)), W + 'the sync upload carries the recommendations');
  ok(await E(() => { const s = JSON.parse(localStorage.getItem('sc_clients') || '{}'); return s.c1 && s.c1.pkgRecs && s.c1.pkgRecs.length === 2; }), W + 'saved on the device');
  ok(await E(() => { const x = JSON.stringify(CL); const r = _mergeClients(x, x); return r && r.changed === false; }), W + 'merge(X,X) settles with no change');
  // other client unaffected; their tab has just the button
  await E(() => { _clientTab = 'homecare'; _clientTabFor = 'c2'; nav('client', 'c2'); }); await wait(250);
  ok(await E(() => document.getElementById('tp-sec').querySelectorAll('[data-sort-item]').length === 0), W + 'another client shows none');
  ok(await E(() => document.documentElement.scrollWidth <= window.innerWidth + 1), W + 'no sideways scroll');
  // instant or approve, for bookings from the client's app
  await E(() => nav('booking-link')); await wait(300);
  ok(await E(() => !!document.getElementById('book-appmode') && /When a client books in their app/.test(document.getElementById('book-appmode').textContent)), W + 'booking screen has the client-app booking setting');
  ok(await E(() => (bookCfg.appMode || 'request') === 'request' && document.querySelector('#book-appmode [aria-pressed="true"]').innerText.includes('Ask me first')), W + 'it starts on Ask me first');
  await page.locator('#book-appmode button', { hasText: 'Book it instantly' }).click(); await wait(200);
  ok(await E(() => bookCfg.appMode === 'instant' && JSON.parse(localStorage.getItem('sc_booking_page')).appMode === 'instant' && document.querySelector('#book-appmode [aria-pressed="true"]').innerText.includes('Book it instantly')), W + 'picking Book it instantly saves it');
  await page.locator('#book-appmode button', { hasText: 'Ask me first' }).click(); await wait(200);
  ok(await E(() => bookCfg.appMode === 'request'), W + 'and back to Ask me first');
  if (process.env.SHOT) { await E(() => { _clientTab = 'homecare'; _clientTabFor = 'c1'; nav('client', 'c1'); setTimeout(() => document.getElementById('tp-sec').scrollIntoView(), 50); }); await wait(400); await page.screenshot({ path: process.env.SHOT + '/prov-' + vp.width + '.png' }); }
  ok(errs.length === 0, W + 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close();
}

// ── the client app ──
async function clientPage(data) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const cp = await ctx.newPage(); const cerrs = []; cp.on('pageerror', e => cerrs.push(String(e.message).slice(0, 200)));
  const subs = [];
  await cp.route('**/api/**', r => { const u = r.request().url();
    if (u.includes('/api/client-data')) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, client: { id: 'c1', name: 'Krys Test', email: 'k@ex.com', data: Object.assign({ providerName: 'Glow Studio', providerFirst: 'Ashley' }, data) } }) });
    if (u.includes('/api/client-submit')) { try { subs.push(JSON.parse(r.request().postData() || '{}')); } catch (e) {} return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); }
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"messages":[]}' }); });
  await cp.route(/^(?!http:\/\/localhost:\d+).*/, r => r.abort());
  await cp.goto('http://localhost:' + PORT + '/slickchart-client.html?c=TESTTOKEN', { waitUntil: 'load' }); await cp.waitForTimeout(2500);
  return { ctx, cp, cerrs, subs };
}
{
  const { ctx, cp, cerrs, subs } = await clientPage({ pkgRecs: clientOut });
  const home = await cp.evaluate(() => document.body.innerText);
  ok(/Glow recommended 2 treatment options/.test(home), 'client Home shows a link to the 2 options');
  await cp.evaluate(() => { shopView = 'recommended'; nav('shop'); }); await cp.waitForTimeout(300);
  const shop = await cp.evaluate(() => document.body.innerText);
  ok(/Recommended treatments/.test(shop) && /Clear skin series \(6\)/.test(shop) && /\$499 · 6 treatments · Every 4 weeks/.test(shop), 'client Shop shows the options with price, treatments, how often');
  ok(shop.includes(XSS) && await cp.evaluate(() => window.__x !== 1), 'client page shows the hostile name as text');
  if (process.env.SHOT) await cp.screenshot({ path: process.env.SHOT + '/client-shop.png', fullPage: false });
  await cp.locator('button', { hasText: 'I’d like this one' }).first().click(); await cp.waitForTimeout(1200);
  const m = subs.find(s => s.kind === 'message');
  ok(!!m && /go ahead with this treatment option: /.test(m.payload.text), 'tapping sends the provider a message' + (m ? ' ("' + m.payload.text + '")' : ''));
  ok(await cp.evaluate(() => /Sent to Glow/.test(document.body.innerText)), 'the card now says it was sent');
  ok(await cp.evaluate(() => messages.some(x => /treatment option/.test(x.text))), 'the message shows in their Messages too');
  await cp.reload({ waitUntil: 'load' }); await cp.waitForTimeout(2500);
  await cp.evaluate(() => { shopView = 'recommended'; nav('shop'); }); await cp.waitForTimeout(300);
  ok(await cp.evaluate(() => /Sent to Glow/.test(document.body.innerText)), 'still shows sent after reopening');
  ok(cerrs.length === 0, 'client app: no page errors' + (cerrs.length ? ': ' + cerrs.join(' | ') : ''));
  await ctx.close();
}
{
  const { ctx, cp, cerrs, subs } = await clientPage({ pkgRecs: clientOut, services: ['Signature Facial', 'Chemical Peel', 'Brow tint'], serviceDeposits: { 'Signature Facial': 50, 'Chemical Peel': 25 } });
  await cp.evaluate(() => { shopView = 'recommended'; nav('shop'); }); await cp.waitForTimeout(300);
  ok(await cp.locator('button', { hasText: 'Book this' }).count() === 1, 'client: the bookable option has Book this');
  ok(await cp.evaluate(() => /Signature Facial \+ LED \$25 and Chemical Peel/.test(document.body.innerText)), 'client: card lists the services and add-on');
  await cp.locator('button', { hasText: 'Book this' }).click(); await cp.waitForTimeout(300);
  const st = await cp.evaluate(() => ({ t: rebookState.treatment, also: rebookState.also, note: rebookState.note, banner: !!document.getElementById('tp-rebook'), sel: (document.getElementById('rebook-svc') || {}).value, dep: _rbDepAll(rebookState.treatment) }));
  ok(st.banner && st.t === 'Signature Facial' && st.sel === 'Signature Facial' && JSON.stringify(st.also) === '["Chemical Peel"]', 'client: booking opens with the recommendation in it ' + JSON.stringify({ t: st.t, also: st.also }));
  ok(/Add-ons: LED \$25 \(with Signature Facial\)/.test(st.note) && /Plan: 6 treatments, Every 4 weeks/.test(st.note), 'client: the note carries the add-on and the plan');
  ok(st.dep === 75, 'client: deposit adds up both services (' + st.dep + ')');
  if (process.env.SHOT) await cp.screenshot({ path: process.env.SHOT + '/client-book.png' });
  await cp.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 10); rebookState.date = d.toISOString().slice(0, 10); rebookState.time = '10:00 AM'; submitRebook(); }); await cp.waitForTimeout(1500);
  const b = subs.find(x => x.kind === 'booking');
  ok(!!b && b.payload.treatment === 'Signature Facial' && JSON.stringify(b.payload.also) === '["Chemical Peel"]' && b.payload.addOns && b.payload.addOns[0].name === 'LED' && b.payload.rec && /Clear skin series/.test(b.payload.rec.name), 'client: the request carries both services, the add-on and the recommendation');
  await cp.evaluate(() => nav('home')); await cp.waitForTimeout(200);
  ok(await cp.evaluate(() => !rebookState._tp && rebookState.note === ''), 'client: leaving clears it, so a normal booking starts clean');
  await cp.evaluate(() => nav('rebook')); await cp.waitForTimeout(200);
  ok(await cp.evaluate(() => !document.getElementById('tp-rebook') && _rbDepAll('Signature Facial') === 50), 'client: a normal booking has no banner and its own deposit');
  ok(cerrs.length === 0, 'client app (book): no page errors' + (cerrs.length ? ': ' + cerrs.join(' | ') : ''));
  await ctx.close();
}
for (const outcome of ['booked', 'taken']) {
  const { ctx, cp, cerrs, subs } = await clientPage({ pkgRecs: clientOut, services: ['Signature Facial', 'Chemical Peel'], bookInstant: true });
  const avail = [];
  await cp.route('**/api/client-availability*', r => { avail.push(r.request().url()); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, slots: ['10:00 AM', '11:00 AM'], openDays: ['mon','tue','wed','thu','fri','sat','sun'] }) }); });
  await cp.route('**/api/client-submit', r => { const b = JSON.parse(r.request().postData() || '{}'); subs.push(b);
    if (b.kind === 'booking' && outcome === 'taken') return r.fulfill({ status: 409, contentType: 'application/json', body: '{"error":"Sorry, that time was just taken. Please pick another.","code":"taken"}' });
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b.kind === 'booking' ? { ok: true, id: 'e1', confirmed: true } : { ok: true }) }); });
  await cp.evaluate(() => { shopView = 'recommended'; nav('shop'); }); await cp.waitForTimeout(300);
  await cp.locator('button', { hasText: 'Book this' }).click(); await cp.waitForTimeout(300);
  if (outcome === 'booked') ok(await cp.evaluate(() => /Book an appointment/.test(document.body.innerText) && /Book it/.test(document.getElementById('rebook-go').innerText)), 'client (instant): screen says Book, not request');
  await cp.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 10); rebookState.date = d.toISOString().slice(0, 10); _rbLoadTimes && _rbLoadTimes(); }).catch(() => {});
  await cp.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 10); selectRebookDate ? selectRebookDate(d.toISOString().slice(0, 10)) : 0; }).catch(() => {});
  await cp.waitForTimeout(400);
  if (outcome === 'booked') ok(avail.some(u => /also=Chemical%20Peel/.test(u) && /adds=Signature%20Facial%3A%3ALED/.test(u)), 'client (instant): asks for times the whole visit fits ' + (avail[0] || 'none').replace(/t=[^&]*/, 't=…').slice(-120));
  await cp.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 10); rebookState.date = d.toISOString().slice(0, 10); rebookState.time = '10:00 AM'; submitRebook(); }); await cp.waitForTimeout(1500);
  const txt = await cp.evaluate(() => document.body.innerText);
  if (outcome === 'booked') ok(/You’re booked!/.test(txt) && /on Glow’s calendar/.test(txt), 'client (instant): says You’re booked');
  else ok(!/booked!|Request sent/.test(txt) && await cp.evaluate(() => rebookState.time === null && !!document.getElementById('rebook-go')), 'client (instant): a just-taken time goes back to the times, nothing sent');
  ok(cerrs.length === 0, 'client app (instant ' + outcome + '): no page errors' + (cerrs.length ? ': ' + cerrs.join(' | ') : ''));
  await ctx.close();
}
{
  const { ctx, cp, cerrs } = await clientPage({ pkgRecs: clientOut, services: ['Signature Facial', 'Chemical Peel'], squareBookingUrl: 'https://book.squareup.com/appointments/abc' });
  await cp.evaluate(() => { shopView = 'recommended'; nav('shop'); }); await cp.waitForTimeout(300);
  await cp.locator('button', { hasText: 'Book this' }).click(); await cp.waitForTimeout(300);
  ok(await cp.evaluate(() => !!document.getElementById('rb-square') && /Choose these on the next page/.test(document.body.innerText) && /Signature Facial/.test(document.body.innerText)), 'client (Square booking page): shows what to choose, then opens her Square page');
  ok(cerrs.length === 0, 'client app (Square): no page errors' + (cerrs.length ? ': ' + cerrs.join(' | ') : ''));
  await ctx.close();
}
{
  const { ctx, cp, cerrs } = await clientPage({});
  const home = await cp.evaluate(() => document.body.innerText);
  await cp.evaluate(() => { shopView = 'recommended'; nav('shop'); }); await cp.waitForTimeout(300);
  const shop = await cp.evaluate(() => document.body.innerText);
  ok(!/recommended .*treatment/i.test(home) && !/Recommended treatments/.test(shop), 'with none (or an older provider build), nothing new shows');
  ok(cerrs.length === 0, 'client app (none): no page errors' + (cerrs.length ? ': ' + cerrs.join(' | ') : ''));
  await ctx.close();
}
await browser.close(); srv.close();
console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
