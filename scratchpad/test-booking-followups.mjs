// 2026-12-08 (Naiomy, virtual consultant): "I have a bundle of 3 consultating sessions, one consists of
// 1 initial 60 min session and the other 2 are follow up sessions that are 30 minute spread out within
// 4 to 6 weeks. How would I schedule that? How can I also include what the sessions consist of?"
// Renders the REAL api/book-page.js with the REAL lib/booking.js (db, Square and Google stubbed), routed
// (no local server), and books the bundle end to end in request and instant mode, plus the skip path.
// Also checks getBookingConfig keeps desc + fu, drops a bad fu, and horizonDaysFor.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs'; import os from 'os'; import path from 'path';
const src = path.resolve(new URL('../slickchart-vercel/', import.meta.url).pathname);
const res = [];
async function render(mode, extra = {}) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bkfu-')); fs.mkdirSync(d + '/api'); fs.mkdirSync(d + '/lib');
  fs.copyFileSync(src + '/api/book-page.js', d + '/api/book-page.js');
  fs.copyFileSync(src + '/lib/public-brand.js', d + '/lib/public-brand.js');
  fs.copyFileSync(src + '/lib/biz-info.js', d + '/lib/biz-info.js');
  fs.copyFileSync(src + '/lib/booking.js', d + '/lib/booking.js');
  fs.writeFileSync(d + '/package.json', '{"type":"module"}');
  const day = { open: true, start: '09:00', end: '17:00' };
  const kv = {
    sc_availability: JSON.stringify({ sun: day, mon: day, tue: day, wed: day, thu: day, fri: day, sat: day }),
    sc_bizinfo: JSON.stringify({ tz: 'America/Los_Angeles' }),
    sc_booking_page: JSON.stringify(Object.assign({ on: true, mode, slotMins: 60, leadHours: 0, horizonDays: 30, services: [
      { name: 'Consult bundle (3 visits)', mins: 60, desc: 'A 60 minute video call.\nThen two 30 minute check-ins.', fu: { n: 2, svc: 'Follow-up consult', minW: 4, maxW: 6 } },
      { name: 'Follow-up consult', mins: 30, deposit: 0 },
      { name: 'Single consult', mins: 60, fu: { n: 1, svc: 'Gone service', minW: 2, maxW: 3 } },
    ] }, extra)),
  };
  fs.writeFileSync(d + '/lib/db.js', `const KV=${JSON.stringify(kv)}; export const dbEnabled=()=>true; export async function getKVValue(p,k){return KV[k]||null;} export const sql=async()=>[]; export async function logSquareCreate(){}`);
  fs.writeFileSync(d + '/lib/consult.js', 'export async function getProviderBySlug(s){return {id:"p1",name:"Intentional Beauty"};}');
  const sqNames = ['getConnection', 'squareFetch', 'listBookableServices', 'getSquareBookingProfile', 'parseDepositMention', 'matchSquareService', 'resolveLocationId', 'resolveLocationTz', 'resolveLocationCurrency', 'zonedDayRange', 'zonedDateKey', 'zonedMinutes', 'zonedWallToUtc', 'squareIdemKey'];
  fs.writeFileSync(d + '/lib/square.js', sqNames.map(n => `export async function ${n}(){return null;}`).join('\n'));
  fs.writeFileSync(d + '/lib/google-cal.js', 'export async function getGoogleConnection(){return null;} export async function googleBusyMinutes(){return null;}');
  const lib = await import(d + '/lib/booking.js');
  const mod = await import(d + '/api/book-page.js');
  let html = ''; const r = { setHeader() {}, status() { return r; }, send(b) { html = b; }, end(b) { html = b || html; } };
  await mod.default({ query: { slug: 'ib' }, headers: {} }, r);
  return { html, lib };
}
const b = await pw.chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
const isoAdd = (v, n) => { const x = new Date(v + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
for (const mode of ['request', 'instant']) {
  const { html, lib } = await render(mode);
  if (mode === 'request') {
    const cfg = await lib.getBookingConfig('p1');
    const bundle = cfg.services.find(s => s.name === 'Consult bundle (3 visits)');
    res.push(['config keeps the description and the follow-ups', bundle && /two 30 minute/.test(bundle.desc) && bundle.fu && bundle.fu.n === 2 && bundle.fu.minW === 4 && bundle.fu.maxW === 6, JSON.stringify(bundle)]);
    res.push(['a follow-up naming a service she no longer offers is dropped', !cfg.services.find(s => s.name === 'Single consult').fu]);
    res.push(['follow-up service may be booked up to 2x6 weeks past her usual limit', lib.horizonDaysFor(cfg, 'Follow-up consult') === 30 + 84 && lib.horizonDaysFor(cfg, 'Consult bundle (3 visits)') === 30]);
  }
  for (const skip of [false, true]) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/Los_Angeles' }); const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    const posts = [];
    await p.route('**/api/book-slots**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"mode":"instant","slots":["9:00 AM","10:00 AM","2:30 PM"]}' }));
    await p.route('**/api/book-request**', r => { const j = JSON.parse(r.request().postData()); posts.push(j);
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, confirmed: mode === 'instant', when: j.date + ' at ' + j.time }) }); });
    await p.route('http://ib.test/**', r => r.request().url().includes('/api/') ? r.fallback() : r.fulfill({ status: 200, contentType: 'text/html', body: html }));
    await p.goto('http://ib.test/book/ib'); await p.waitForTimeout(800);
    const desc = await p.evaluate(() => { const e = document.getElementById('svcdesc'); return e.style.display === 'none' ? '' : e.innerText; });
    res.push([`${mode}: what the bundle includes shows under it, line breaks kept`, /60 minute video call\.\nThen two/.test(desc), JSON.stringify(desc)]);
    await p.fill('#f-name', 'Jo Test'); await p.fill('#f-email', 'jo@ex.com'); await p.fill('#f-phone', '5550001111');
    const first = await p.inputValue('#f-date');
    const pickTime = async () => { if (mode === 'instant') { await p.waitForSelector('.slot'); await p.click('.slot >> nth=1'); } else await p.fill('#f-time', '10:00'); };
    await pickTime(); await p.click('#go'); await p.waitForTimeout(500);
    if (process.env.DBG) console.log('DBG', errs, posts, await p.evaluate(() => document.body.innerText.slice(0, 400)));
    const h1 = await p.evaluate(() => document.querySelector('#form h1').innerText);
    const win = await p.evaluate(() => [document.getElementById('f-date').min, document.getElementById('f-date').max, document.getElementById('f-date').value, document.getElementById('f-svc').value, document.getElementById('who').style.display]);
    res.push([`${mode}: after the first visit it asks for follow-up 1 of 2`, /follow-up visit 1 of 2/.test(h1), h1]);
    res.push([`${mode}: follow-up 1 window is 4 to 6 weeks after the first visit, as the follow-up service, name fields hidden`, win[0] === isoAdd(first, 28) && win[1] === isoAdd(first, 42) && win[2] >= win[0] && win[2] <= win[1] && win[3] === 'Follow-up consult' && win[4] === 'none', JSON.stringify([first, win])]);
    if (skip) {
      await p.click('#fu-skip'); await p.waitForTimeout(300);
      const t = await p.evaluate(() => document.body.innerText);
      res.push([`${mode}: skipping ends with the first visit booked and says follow-ups can be booked later`, posts.length === 1 && /book your follow-up visits any time/.test(t), t.slice(0, 300)]);
    } else {
      // a day outside the window is refused on the page
      await p.fill('#f-date', isoAdd(first, 10)); await p.dispatchEvent('#f-date', 'change'); await p.waitForTimeout(200);
      res.push([`${mode}: a day outside the window is refused`, /Please pick a day between/.test(await p.evaluate(() => document.getElementById('slots').innerText))]);
      const d1 = isoAdd(first, 35); await p.fill('#f-date', d1); await p.dispatchEvent('#f-date', 'change'); await p.waitForTimeout(300);
      await pickTime(); await p.click('#go'); await p.waitForTimeout(500);
      const win2 = await p.evaluate(() => [document.getElementById('f-date').min, document.getElementById('f-date').max, document.querySelector('#form h1').innerText]);
      res.push([`${mode}: follow-up 2 window is 4 to 6 weeks after follow-up 1`, win2[0] === isoAdd(d1, 28) && win2[1] === isoAdd(d1, 42) && /2 of 2/.test(win2[2]), JSON.stringify(win2)]);
      await pickTime(); await p.click('#go'); await p.waitForTimeout(500);
      const t = await p.evaluate(() => document.body.innerText);
      res.push([`${mode}: three bookings sent: bundle, then two follow-ups with a note saying which`, posts.length === 3 && posts[0].service === 'Consult bundle (3 visits)' && posts[1].service === 'Follow-up consult' && posts[2].service === 'Follow-up consult'
        && /^Follow-up 1 of 2 after Consult bundle \(3 visits\) on /.test(posts[1].note) && /^Follow-up 2 of 2/.test(posts[2].note) && posts.every(x => x.name === 'Jo Test' && x.email === 'jo@ex.com'), JSON.stringify(posts.map(x => [x.service, x.date, x.note])) ]);
      res.push([`${mode}: the end screen lists all three visits`, (t.match(/ at (9:00 AM|10:00 AM)/g) || []).length === 3 && (mode === 'instant' ? /You’re booked/.test(t) : /Request sent/.test(t)), t.slice(0, 500)]);
      await p.screenshot({ path: `/tmp/claude-0/booking-fu-${mode}.png`, fullPage: true });
    }
    res.push([`${mode}${skip ? ' skip' : ''}: no page errors`, !errs.length, errs.join('|')]);
    await ctx.close();
  }
}
// A plain service with no follow-ups still books once and ends, as before.
{
  const { html } = await render('request');
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage(); const posts = [];
  await p.route('**/api/book-request**', r => { posts.push(1); r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"confirmed":false,"when":"Fri at 10:00 AM"}' }); });
  await p.route('http://ib.test/**', r => r.request().url().includes('/api/') ? r.fallback() : r.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await p.goto('http://ib.test/book/ib'); await p.waitForTimeout(600);
  await p.fill('#f-name', 'A'); await p.fill('#f-email', 'a@b.co'); await p.fill('#f-phone', '1'); await p.selectOption('#f-svc', 'Follow-up consult'); await p.fill('#f-time', '10:00');
  await p.click('#go'); await p.waitForTimeout(500);
  res.push(['a service with no follow-ups books once and shows the usual done screen', posts.length === 1 && /will confirm Fri at 10:00 AM/.test(await p.evaluate(() => document.body.innerText))]);
  await ctx.close();
}
// A follow-up offered ONLY as a follow-up (Naiomy: a $0 bundle follow-up) is not in the main list,
// but is booked for the follow-up step. With nothing using it as a follow-up, it shows normally.
for (const used of [true, false]) {
  const svcs = [{ name: 'Consult bundle', mins: 60, fu: used ? { n: 1, svc: 'Bundle follow-up', minW: 4, maxW: 6 } : undefined }, { name: 'Bundle follow-up', mins: 30, fuOnly: true }, { name: 'Follow-up consult', mins: 30 }];
  const { html, lib } = await render('request', { services: svcs });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage(); const posts = []; const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/api/book-request**', r => { posts.push(JSON.parse(r.request().postData())); r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"confirmed":false,"when":"Mon at 10:00 AM"}' }); });
  await p.route('http://ib.test/**', r => r.request().url().includes('/api/') ? r.fallback() : r.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await p.goto('http://ib.test/book/ib'); await p.waitForTimeout(600);
  const opts = await p.$$eval('#f-svc option', a => a.map(o => o.value));
  if (!used) { res.push(['follow-up-only with no bundle using it still shows', opts.includes('Bundle follow-up'), JSON.stringify(opts)]); await ctx.close(); continue; }
  const cfg = await lib.getBookingConfig('p1');
  res.push(['config keeps "only as a follow-up"', cfg.services.find(s => s.name === 'Bundle follow-up').fuOnly === true]);
  res.push(['the follow-up-only service is not in the main list', JSON.stringify(opts) === JSON.stringify(['Consult bundle', 'Follow-up consult']), JSON.stringify(opts)]);
  await p.fill('#f-name', 'A'); await p.fill('#f-email', 'a@b.co'); await p.fill('#f-phone', '1'); await p.fill('#f-time', '10:00'); await p.click('#go'); await p.waitForTimeout(400);
  res.push(['its follow-up step books it', await p.inputValue('#f-svc') === 'Bundle follow-up', await p.inputValue('#f-svc')]);
  await p.fill('#f-time', '10:00'); await p.click('#go'); await p.waitForTimeout(400);
  res.push(['the follow-up is sent as the follow-up-only service', posts.length === 2 && posts[1].service === 'Bundle follow-up' && !errs.length, JSON.stringify(posts.map(x => x.service)) + errs.join('|')]);
  await ctx.close();
}
// Names and descriptions are hers, but they land on a public page: they must stay text.
{
  const X = '<img src=x onerror="window.__x=1">';
  const { html } = await render('instant', { services: [{ name: 'Bundle ' + X, mins: 60, desc: 'Inc ' + X, fu: { n: 1, svc: 'Fu ' + X, minW: 1, maxW: 2 } }, { name: 'Fu ' + X, mins: 30 }] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
  await p.route('**/api/book-slots**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"slots":["10:00 AM"]}' }));
  await p.route('**/api/book-request**', r => { const j = JSON.parse(r.request().postData()); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, confirmed: true, when: 'Mon at 10:00 AM' }) }); });
  await p.route('http://ib.test/**', r => r.request().url().includes('/api/') ? r.fallback() : r.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await p.goto('http://ib.test/book/ib'); await p.waitForTimeout(600);
  await p.fill('#f-name', 'A'); await p.fill('#f-email', 'a@b.co'); await p.fill('#f-phone', '1');
  await p.waitForSelector('.slot'); await p.click('.slot'); await p.click('#go'); await p.waitForTimeout(400);
  await p.waitForSelector('.slot'); await p.click('.slot'); await p.click('#go'); await p.waitForTimeout(400);
  res.push(['service names and descriptions stay text on the public page, through the follow-up and end screens', !(await p.evaluate(() => window.__x)) && !(await p.$('img[src=x]')) && /Fu <img/.test(await p.evaluate(() => document.body.innerText))]);
  await ctx.close();
}
await b.close();
let all = true; for (const [n, v, d] of res) { console.log((v ? 'PASS ' : 'FAIL ') + n + (v ? '' : ' :: ' + (d || ''))); all = all && !!v; }
console.log(all ? 'ALL PASS' : 'FAILURES'); process.exit(all ? 0 : 1);
