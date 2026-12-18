// 2026-12-15 (Christa: add-on pop-ups for each treatment, "our sales went up drastically"; "is there an
// option of zero time? I have take home options"). Renders the REAL api/book-page.js and runs the REAL
// api/book-slots.js + api/book-request.js on the REAL lib/booking.js (db, Square, Google, email stubbed).
// Checks: config keeps add-ons (clamped, deduped), pickAddOns drops names she does not offer, openSlots
// fits the longer visit, the pop-up shows on service change and once before booking, picks go to slots
// and request, a request records dur/addOns/note and emails say them, follow-up steps carry none,
// names stay text, phone width, both modes, no errors.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs'; import os from 'os'; import path from 'path';
const src = path.resolve(new URL('../slickchart-vercel/', import.meta.url).pathname);
const eng = process.env.SC_ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const res = [];
const SVCS = [
  { name: 'Glow facial', mins: 60, adds: [{ name: 'Dermaplaning', price: 25, mins: 15 }, { name: 'Take-home serum', price: '40', mins: 0 }, { name: 'dermaplaning', price: 99, mins: 5 }, { name: 'LED', mins: 999, price: -5 }] },
  { name: 'Brow tidy', mins: 30 },
  { name: 'Bundle', mins: 60, adds: [{ name: 'Mask', price: 10, mins: 10 }], fu: { n: 1, svc: 'Brow tidy', minW: 2, maxW: 3 } },
];
let SENT = [];
async function load(mode, extra = {}, appts = []) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bkad-')); fs.mkdirSync(d + '/api'); fs.mkdirSync(d + '/lib');
  for (const f of ['api/book-page.js', 'api/book-slots.js', 'api/book-request.js', 'lib/public-brand.js', 'lib/booking.js', 'lib/biz-info.js']) fs.copyFileSync(src + '/' + f, d + '/' + f);
  fs.writeFileSync(d + '/package.json', '{"type":"module"}');
  const day = { open: true, start: '09:00', end: '17:00' };
  const kv = {
    sc_availability: JSON.stringify({ sun: day, mon: day, tue: day, wed: day, thu: day, fri: day, sat: day }),
    sc_bizinfo: JSON.stringify({ tz: 'America/Los_Angeles', name: 'Calisto Glow' }),
    sc_manual_appts: JSON.stringify(appts),
    sc_booking_page: JSON.stringify(Object.assign({ on: true, mode, slotMins: 60, leadHours: 0, horizonDays: 30, services: SVCS }, extra)),
  };
  fs.writeFileSync(d + '/lib/db.js', `const KV=${JSON.stringify(kv)}; export const dbEnabled=()=>true; export async function getKVValue(p,k){return KV[k]||null;} export const sql=()=>async()=>[]; export async function logSquareCreate(){}`);
  fs.writeFileSync(d + '/lib/consult.js', 'export async function getProviderBySlug(s){return {id:"p1",name:"Calisto Glow",email:"pro@ex.com"};}');
  const sqNames = ['getConnection', 'squareFetch', 'listBookableServices', 'getSquareBookingProfile', 'parseDepositMention', 'matchSquareService', 'resolveLocationId', 'resolveLocationTz', 'resolveLocationCurrency', 'zonedDayRange', 'zonedDateKey', 'zonedMinutes', 'zonedWallToUtc', 'squareIdemKey'];
  fs.writeFileSync(d + '/lib/square.js', sqNames.map(n => `export async function ${n}(){return null;}`).join('\n'));
  fs.writeFileSync(d + '/lib/google-cal.js', 'export async function getGoogleConnection(){return null;} export async function googleBusyMinutes(){return null;}');
  fs.writeFileSync(d + '/lib/clients.js', 'export const LOG=[]; export async function ensureClientTables(){} export async function upsertClient(){return {};} export async function logEvent(){} export async function logEventOnce(p,c,k,data,key){LOG.push(data);return {inserted:true,id:"e1"};} export function genToken(){return "tok1234567890";}');
  fs.writeFileSync(d + '/lib/email.js', 'export const MAIL=[]; export async function sendEmail(m){MAIL.push(m);} export function trustedOrigin(){return "https://x.test";} export function bookingGuestEmailHtml(o){return JSON.stringify(o);} export function bookingGuestEmailText(o){return JSON.stringify(o);} export function bookingProviderEmailHtml(o){return JSON.stringify(o);} export function bookingProviderEmailText(o){return JSON.stringify(o);}');
  fs.writeFileSync(d + '/lib/booking-alerts.js', 'export async function alertProvider(){}');
  fs.writeFileSync(d + '/lib/booking-manage.js', 'export function manageUrl(){return "";}');
  const lib = await import(d + '/lib/booking.js');
  const page = await import(d + '/api/book-page.js');
  const slots = await import(d + '/api/book-slots.js');
  const reqm = await import(d + '/api/book-request.js');
  const clients = await import(d + '/lib/clients.js'); const email = await import(d + '/lib/email.js');
  let html = ''; const r = { setHeader() {}, status() { return r; }, send(b) { html = b; }, end(b) { html = b || html; } };
  await page.default({ query: { slug: 'cg' }, headers: {} }, r);
  const call = async (mod, req) => { let st = 200, body = null; const rr = { setHeader() {}, status(s) { st = s; return rr; }, json(j) { body = j; }, send(j) { body = j; }, end() {} }; await mod.default(Object.assign({ headers: {} }, req), rr); return { st, body }; };
  return { html, lib, slots, reqm, call, clients, email };
}
const tomorrow = (() => { const x = new Date(Date.now() + 86400000 * 2); return x.toISOString().slice(0, 10); })();

// ── server side ──
{
  const { lib, slots, reqm, call, clients, email } = await load('instant', {}, [{ date: tomorrow, time: '11:00 AM', dur: 60 }]);
  const cfg = await lib.getBookingConfig('p1');
  const g = cfg.services.find(s => s.name === 'Glow facial');
  res.push(['config keeps add-ons, deduped by name, minutes and price clamped', JSON.stringify(g.adds) === JSON.stringify([{ name: 'Dermaplaning', mins: 15, price: 25 }, { name: 'Take-home serum', mins: 0, price: 40 }, { name: 'LED', mins: 240 }]), JSON.stringify(g.adds)]);
  res.push(['a service with no add-ons has none', !cfg.services.find(s => s.name === 'Brow tidy').adds && lib.addOnsFor(cfg, 'Brow tidy').length === 0]);
  const picked = lib.pickAddOns(cfg, 'Glow facial', ['dermaplaning', 'Made up $1000 thing', 'Mask']);
  res.push(['pickAddOns keeps only what she offers with THIS service', picked.length === 1 && picked[0].name === 'Dermaplaning', JSON.stringify(picked)]);
  res.push(['add-on text for her notes', lib.addOnsText(lib.pickAddOns(cfg, 'Glow facial', ['Dermaplaning', 'Take-home serum'])) === 'Add-ons: Dermaplaning ($25, +15 min), Take-home serum ($40)', lib.addOnsText(lib.pickAddOns(cfg, 'Glow facial', ['Dermaplaning', 'Take-home serum']))]);
  // existing appt 11:00-12:00. 60 min facial: 10:00 fits; with +15 it ends 11:15 and clashes.
  const base = await call(slots, { method: 'GET', query: { slug: 'cg', date: tomorrow, service: 'Glow facial' } });
  const longer = await call(slots, { method: 'GET', query: { slug: 'cg', date: tomorrow, service: 'Glow facial', adds: 'Dermaplaning' } });
  const zero = await call(slots, { method: 'GET', query: { slug: 'cg', date: tomorrow, service: 'Glow facial', adds: 'Take-home serum' } });
  const fake = await call(slots, { method: 'GET', query: { slug: 'cg', date: tomorrow, service: 'Brow tidy', adds: 'Dermaplaning' } });
  res.push(['slots: 10 AM open for the facial alone', base.body.slots.includes('10:00 AM'), JSON.stringify(base.body)]);
  res.push(['slots: with a 15 min add-on, 10 AM no longer fits before the 11 AM client, and 4 PM no longer fits before close', !longer.body.slots.includes('10:00 AM') && !longer.body.slots.includes('4:00 PM') && longer.body.slots.includes('9:00 AM'), JSON.stringify(longer.body.slots)]);
  res.push(['slots: a no-time add-on changes nothing', JSON.stringify(zero.body.slots) === JSON.stringify(base.body.slots)]);
  res.push(['slots: an add-on from another service adds no time', !fake.body.slots.includes('10:00 AM') === false]);
  // request: 10 AM with dermaplaning is refused as taken; 9 AM is booked with the add-on
  const bad = await call(reqm, { method: 'POST', body: { slug: 'cg', name: 'Jo', email: 'jo@ex.com', phone: '1', service: 'Glow facial', date: tomorrow, time: '10:00 AM', adds: ['Dermaplaning'] } });
  res.push(['request: a time that cannot fit the add-on is refused', bad.st === 409, JSON.stringify(bad)]);
  const ok = await call(reqm, { method: 'POST', body: { slug: 'cg', name: 'Jo', email: 'jo@ex.com', phone: '1', service: 'Glow facial', date: tomorrow, time: '9:00 AM', note: 'Hi', adds: ['Dermaplaning', 'Take-home serum', 'Free iPad'] } });
  const ev = clients.LOG[clients.LOG.length - 1];
  res.push(['request: booked, 75 minutes, add-ons recorded, a made-up one dropped', ok.st === 200 && ok.body.confirmed && ev.dur === 75 && ev.addOns.length === 2 && ev.treatment === 'Glow facial', JSON.stringify([ok, ev])]);
  res.push(['request: her note leads with the add-ons, then what they wrote', ev.note === 'Add-ons: Dermaplaning ($25, +15 min), Take-home serum ($40)\nHi', JSON.stringify(ev.note)]);
  const mails = email.MAIL.map(m => m.html);
  res.push(['emails name the add-ons', mails.length === 2 && mails.every(h => /Glow facial \+ Dermaplaning, Take-home serum/.test(h)) && /Add-ons: Dermaplaning/.test(mails[1]), JSON.stringify(mails)]);
  const plain = await call(reqm, { method: 'POST', body: { slug: 'cg', name: 'Al', email: 'al@ex.com', phone: '1', service: 'Brow tidy', date: tomorrow, time: '1:00 PM' } });
  const ev2 = clients.LOG[clients.LOG.length - 1];
  res.push(['a booking with no add-ons is as before', plain.st === 200 && ev2.dur === 30 && !ev2.addOns && (ev2.note || '') === '', JSON.stringify([plain, ev2])]);
}

// ── the page ──
const b = await eng.launch();
for (const mode of ['request', 'instant']) {
  const { html } = await load(mode);
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/Los_Angeles' }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const posts = [], slotQs = [];
  await p.route('**/api/book-slots**', r => { slotQs.push(new URL(r.request().url()).searchParams.get('adds') || ''); const long = /Dermaplaning/.test(r.request().url());
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, mode: 'instant', slots: long ? ['9:00 AM', '2:30 PM'] : ['9:00 AM', '10:00 AM', '2:30 PM'] }) }); });
  await p.route('**/api/book-request**', r => { const j = JSON.parse(r.request().postData()); posts.push(j);
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, confirmed: mode === 'instant', when: j.date + ' at ' + j.time }) }); });
  await p.route('http://cg.test/**', r => r.request().url().includes('/api/') ? r.fallback() : r.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await p.goto('http://cg.test/book/cg'); await p.waitForTimeout(700);
  const sheetOpen = () => p.evaluate(() => document.getElementById('addsheet').style.display === 'flex');
  res.push([`${mode}: no pop-up on page load`, !(await sheetOpen())]);
  res.push([`${mode}: a "See add-ons" line shows under a service that has them`, /See add-ons for this visit/.test(await p.innerText('#addline'))]);
  await p.selectOption('#f-svc', 'Brow tidy'); await p.waitForTimeout(200);
  res.push([`${mode}: no pop-up for a service without add-ons`, !(await sheetOpen()) && !(await p.isVisible('#addline'))]);
  await p.selectOption('#f-svc', 'Glow facial'); await p.waitForTimeout(200);
  const rows = await p.$$eval('#addsheet-list label', a => a.map(x => x.innerText.replace(/\s+/g, ' ').trim()));
  res.push([`${mode}: picking the facial opens "Add to your visit?" with price and time`, (await sheetOpen()) && rows.length === 3 && /Dermaplaning \+\$25 · \+15 min/.test(rows[0]) && /Take-home serum \+\$40 · no extra time/.test(rows[1]) && /LED/.test(rows[2]), JSON.stringify(rows)]);
  res.push([`${mode}: no sideways scroll with the pop-up open`, await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)]);
  await p.screenshot({ path: `/tmp/claude-0/booking-addons-${mode}.png` });
  await p.check('#addsheet-list input[data-i="0"]'); await p.check('#addsheet-list input[data-i="1"]'); await p.click('#addsheet-ok'); await p.waitForTimeout(400);
  res.push([`${mode}: the picks show under the service with a way to change them`, /Added: Dermaplaning, Take-home serum\. Change add-ons/.test(await p.innerText('#addline'))]);
  if (mode === 'instant') res.push([`${mode}: open times are asked for again with the add-ons`, slotQs[slotQs.length - 1] === 'Dermaplaning|Take-home serum', JSON.stringify(slotQs)]);
  await p.fill('#f-name', 'Jo'); await p.fill('#f-email', 'jo@ex.com'); await p.fill('#f-phone', '1');
  if (mode === 'instant') { await p.waitForSelector('.slot'); await p.click('.slot >> nth=1'); } else await p.fill('#f-time', '10:00');
  await p.click('#go'); await p.waitForTimeout(500);
  res.push([`${mode}: the booking carries the add-ons (no second pop-up)`, posts.length === 1 && JSON.stringify(posts[0].adds) === JSON.stringify(['Dermaplaning', 'Take-home serum']) && posts[0].service === 'Glow facial', JSON.stringify(posts)]);
  res.push([`${mode}: the done screen says it`, /(booked|confirm)/i.test(await p.evaluate(() => document.body.innerText))]);
  res.push([`${mode}: no page errors`, !errs.length, errs.join('|')]);
  await ctx.close();
}
// Default service (never changed): the pop-up shows once when they tap Book; "No thanks" books without.
// Instant: an add-on that makes the visit longer keeps the picked time when it still fits, and asks again when not.
for (const [mode, pick, slotIdx, expectSent] of [['request', 'none', 0, true], ['instant', 'derma', 0, true], ['instant', 'derma', 1, false]]) {
  const { html } = await load(mode);
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage(); const posts = []; const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/api/book-slots**', r => { const long = /Dermaplaning/.test(r.request().url()); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, slots: long ? ['9:00 AM', '2:30 PM'] : ['9:00 AM', '10:00 AM', '2:30 PM'] }) }); });
  await p.route('**/api/book-request**', r => { posts.push(JSON.parse(r.request().postData())); r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"confirmed":false,"when":"Mon at 10:00 AM"}' }); });
  await p.route('http://cg.test/**', r => r.request().url().includes('/api/') ? r.fallback() : r.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await p.goto('http://cg.test/book/cg'); await p.waitForTimeout(600);
  await p.fill('#f-name', 'A'); await p.fill('#f-email', 'a@b.co'); await p.fill('#f-phone', '1');
  if (mode === 'instant') { await p.waitForSelector('.slot'); await p.click(`.slot >> nth=${slotIdx}`); } else await p.fill('#f-time', '10:00');
  await p.click('#go'); await p.waitForTimeout(300);
  const opened = await p.evaluate(() => document.getElementById('addsheet').style.display === 'flex');
  const tag = `${mode} default service, ${pick === 'none' ? 'No thanks' : 'adds 15 min, ' + (expectSent ? 'time still fits' : 'time no longer fits')}`;
  res.push([`${tag}: the pop-up shows once before booking`, opened && posts.length === 0]);
  if (pick === 'none') await p.click('#addsheet-no'); else { await p.check('#addsheet-list input[data-i="0"]'); await p.click('#addsheet-ok'); }
  await p.waitForTimeout(700);
  if (expectSent) res.push([`${tag}: then books`, posts.length === 1 && JSON.stringify(posts[0].adds) === (pick === 'none' ? '[]' : '["Dermaplaning"]'), JSON.stringify(posts)]);
  else res.push([`${tag}: asks them to pick another time, sends nothing`, posts.length === 0 && /no longer fits/.test(await p.innerText('#err')), await p.innerText('#err')]);
  res.push([`${tag}: no page errors`, !errs.length, errs.join('|')]);
  await ctx.close();
}
// Follow-up steps carry no add-ons; names stay text.
{
  const X = '<img src=x onerror="window.__x=1">';
  const { html } = await load('request', { services: [{ name: 'Bundle', mins: 60, adds: [{ name: 'Mask ' + X, price: 10, mins: 0 }], fu: { n: 1, svc: 'Brow tidy', minW: 2, maxW: 3 } }, { name: 'Brow tidy', mins: 30, adds: [{ name: 'Tint', mins: 10 }] }] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage(); const posts = []; const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/api/book-request**', r => { posts.push(JSON.parse(r.request().postData())); r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"confirmed":false,"when":"Mon at 10:00 AM"}' }); });
  await p.route('http://cg.test/**', r => r.request().url().includes('/api/') ? r.fallback() : r.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await p.goto('http://cg.test/book/cg'); await p.waitForTimeout(600);
  await p.fill('#f-name', 'A'); await p.fill('#f-email', 'a@b.co'); await p.fill('#f-phone', '1'); await p.fill('#f-time', '10:00');
  await p.click('#go'); await p.waitForTimeout(300); await p.check('#addsheet-list input[data-i="0"]'); await p.click('#addsheet-ok'); await p.waitForTimeout(400);
  res.push(['add-on names stay text in the pop-up and the line', !(await p.evaluate(() => window.__x)) && !(await p.$('img[src=x]'))]);
  const fuOpen = await p.evaluate(() => document.getElementById('addsheet').style.display === 'flex');
  await p.fill('#f-time', '10:00'); await p.click('#go'); await p.waitForTimeout(400);
  res.push(['the follow-up step shows no pop-up and sends no add-ons', !fuOpen && posts.length === 2 && posts[0].adds.length === 1 && posts[1].adds.length === 0 && posts[1].service === 'Brow tidy', JSON.stringify(posts.map(x => [x.service, x.adds]))]);
  res.push(['end screen lists the add-on with the first visit', /Bundle \+ Mask/.test(await p.evaluate(() => document.body.innerText))]);
  res.push(['follow-ups: no page errors', !errs.length, errs.join('|')]);
  await ctx.close();
}
await b.close();
let bad = 0; for (const [n, v, d] of res) { console.log((v ? 'PASS ' : 'FAIL ') + n + (v ? '' : ' :: ' + String(d || '').slice(0, 600))); if (!v) bad++; }
process.exit(bad ? 1 : 0);
