// 2026-12-15 (Ashley: "with the new home page we lost the nudges for sending first visit packages, previsit
// check ins, forms. I want that back into that area. also the forms check mark doesnt seem to actually mean
// anything"). On Home's day list: every upcoming row carries its tappable nudges (Send package / check-in /
// Send form), tomorrow's visits that still need something show while today has visits left, and when today is
// done the next day shows with its nudges. Forms: "Forms done" only when the forms linked to THIS service are
// filled; an old intake alone says "Intake on file"; a peel booked without the peel consent says so and sends it.
//   [PW_ENGINE=chromium] node scratchpad/test-home-nudges.mjs   (phone + computer)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import http from 'http'; import fs from 'fs'; import path from 'path';
const ROOT = new URL('../slickchart-vercel/', import.meta.url).pathname;
const PORT = 8000 + Math.floor(Math.random() * 900);
const srv = http.createServer((q, s) => { const p = decodeURIComponent(q.url.split('?')[0]); const f = path.join(ROOT, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.statusCode = 404; return s.end(); }
  s.setHeader('content-type', /\.html$/.test(f) ? 'text/html' : /\.js$/.test(f) ? 'text/javascript' : /\.css$/.test(f) ? 'text/css' : /\.woff2$/.test(f) ? 'font/woff2' : 'application/octet-stream'); s.end(fs.readFileSync(f)); }).listen(PORT);
const WK = process.env.PW_ENGINE !== 'chromium';
const browser = await (WK ? pw.webkit : pw.chromium).launch();
let fails = 0; const ok = (c, m, d) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c || !d ? '' : '  :: ' + String(d).slice(0, 500))); if (!c) fails++; };
const CLOCK = new Date('2026-12-14T13:30:00-08:00');
for (const size of ['phone', 'mac']) {
  const VP = { phone: { width: 390, height: 844 }, mac: { width: 1440, height: 900 } }[size];
  const ctx = await browser.newContext({ viewport: VP, hasTouch: size !== 'mac', serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  const page = await ctx.newPage(); const errs = [];
  await page.clock.install({ time: CLOCK });
  page.on('pageerror', e => errs.push(String(e.message || e).slice(0, 160)));
  await page.addInitScript(() => { localStorage.setItem('sc_token', 'T'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_gs_dismissed', '1'); localStorage.setItem('sc_hide_sample', '1'); });
  await page.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"data":{},"clients":[],"events":[]}' }));
  await page.route(/^(?!http:\/\/localhost:\d+).*/, r => r.abort());
  await page.goto('http://localhost:' + PORT + '/slickchart.html', { waitUntil: 'load' });
  await page.clock.runFor(4000);
  const T = `${WK ? 'webkit' : 'chromium'} ${size}:`;
  const r = await page.evaluate(() => {
    const ls = document.getElementById('login-screen'); if (ls) ls.remove(); Cloud._pulledOnce = true;
    const now = Date.now(), old = now - 400 * 86400e3;
    // Her peel consent goes with Chemical peel bookings (form editor "Goes with these services").
    formTmpls['peel-x'] = { name: 'Peel consent', qs: [{ id: 'q1', label: 'OK?', type: 'Yes / No' }], services: ['Chemical peel'] };
    const intake = [{ formId: 'intake', title: 'Client Intake Form', at: old }];
    const mk = (id, name, extra) => { CL[id] = Object.assign({ id, name, initials: name.slice(0, 2), email: id + '@x.com', submittedForms: intake, appInvited: true, appJoined: true }, extra || {}); };
    mk('n1', 'Nina Next');
    mk('p1', 'Pia Peel');                                                    // peel today, no peel consent yet
    mk('p2', 'Pam Peeled', { submittedForms: intake.concat([{ formId: 'peel-x', title: 'Peel consent', at: now - 2 * 86400e3 }]) });
    mk('w1', 'Wren New', { submittedForms: [], appInvited: false, appJoined: false });   // new client, no intake
    mk('t1', 'Tess Tomorrow', { submittedForms: [], appInvited: false, appJoined: false });
    mk('t2', 'Tom Fine');                                                    // tomorrow, nothing needed
    const add = (id, cid, name, time, tx, date) => manualAppts.unshift({ id, clientId: cid, client: name, tx, dur: 60, date: date || '2026-12-14', time });
    add('a1', 'n1', 'Nina Next', '2:00 PM', 'Facial');
    add('a2', 'p1', 'Pia Peel', '3:00 PM', 'Chemical peel');
    add('a3', 'p2', 'Pam Peeled', '4:00 PM', 'Chemical peel - 45 min');
    add('a4', 'w1', 'Wren New', '5:00 PM', 'Facial');
    add('a5', 't1', 'Tess Tomorrow', '10:00 AM', 'Facial', '2026-12-15');
    add('a6', 't2', 'Tom Fine', '3:30 PM', 'Facial', '2026-12-15');   // more than 24h out: no check-in due yet
    nav('home');
    const box = document.getElementById('home-today');
    const row = n => { const x = [...box.querySelectorAll('[data-home-row]')].find(e => e.textContent.indexOf(n) >= 0); return x ? x.innerText.replace(/\s+/g, ' ') : ''; };
    const out = { big: (box.querySelector('[data-home-next]') || {}).innerText, pia: row('Pia Peel'), pam: row('Pam Peeled'), wren: row('Wren New'), tess: row('Tess Tomorrow'), tom: row('Tom Fine'),
      tmrHead: !!box.querySelector('[data-home-tomorrow]'), fits: document.getElementById('S').scrollWidth <= document.getElementById('S').clientWidth + 1 };
    // Tapping the forms nudge sends the peel consent (assigns it and opens the send sheet), not the client file.
    let sent = null; const _orig = window.shareFormLink; window.shareFormLink = (fid, cid) => { sent = fid + '|' + cid; };
    const fn = [...box.querySelectorAll('[data-home-nudge="forms"]')].find(e => e.closest('[data-home-row]').textContent.indexOf('Pia') >= 0);
    const scr = _navCur.screen; if (fn) fn.click(); out.sent = sent; out.stayed = _navCur.screen === scr; window.shareFormLink = _orig;
    // The package nudge on Wren's row sends the first-visit package.
    let pk = null; const _op = window.sendFirstVisitPackage; window.sendFirstVisitPackage = id => { pk = id; };
    const wr = [...box.querySelectorAll('[data-home-row]')].find(e => e.textContent.indexOf('Wren') >= 0);
    const pkBtn = wr && [...wr.querySelectorAll('div[onclick]')].find(e => /sendFirstVisitPackage/.test(e.getAttribute('onclick')));
    if (pkBtn) pkBtn.click(); out.pkg = pk; window.sendFirstVisitPackage = _op;
    // Today's appointments screen tells the same truth about forms.
    nav('today-appts'); out.todayScr = document.getElementById('S').innerText.replace(/\s+/g, ' ');
    // Everyone today done: tomorrow listed, with Tess's nudge.
    manualAppts.splice(0, manualAppts.length);
    add('b1', 'n1', 'Nina Next', '9:00 AM', 'Facial'); add('b2', 't1', 'Tess Tomorrow', '10:00 AM', 'Facial', '2026-12-15');
    nav('home'); const b2 = document.getElementById('home-today');
    out.done = b2.innerText.replace(/\s+/g, ' '); out.doneNext = !!b2.querySelector('[data-home-nextday]');
    return out;
  });
  ok(/Intake on file/.test(r.big) && !/Forms done/.test(r.big), T + ' an old intake alone reads "Intake on file", not "Forms done"', r.big);
  ok(/Peel consent not done yet/.test(r.pia) && /Send form/.test(r.pia) && !/Forms done/.test(r.pia), T + ' a peel booked without the peel consent says which form and offers Send form', r.pia);
  ok(/Forms done/.test(r.pam) && !/consent not done|form not done|Send form/.test(r.pam), T + ' a peel with the consent filled says Forms done', r.pam);
  ok(/send their first-visit package/i.test(r.wren) && /Send package/.test(r.wren), T + ' a later-today new client has the Send package nudge', r.wren);
  ok(r.sent === 'peel-x|p1' && r.stayed, T + ' tapping Send form sends the peel consent to Pia (and does not open her file)', r.sent);
  ok(r.pkg === 'w1', T + ' tapping Send package sends Wren her first-visit package', r.pkg);
  ok(r.tmrHead && /first-visit package/i.test(r.tess) && r.tom === '', T + ' tomorrow: only visits that need something show while today has visits left', JSON.stringify([r.tess, r.tom]));
  ok(/Peel consent not done yet/.test(r.todayScr) && /Forms done/.test(r.todayScr) && /Intake on file/.test(r.todayScr), T + ' Today’s appointments says the same', r.todayScr.slice(0, 600));
  ok(/That’s everyone for today/.test(r.done) && r.doneNext && /Tomorrow/i.test(r.done) && /Tess Tomorrow/.test(r.done) && /first-visit package/i.test(r.done), T + ' today done: tomorrow listed with its nudges', r.done);
  ok(r.fits, T + ' Home fits the width');
  ok(!errs.length, T + ' no page errors', errs.join('|'));
  await ctx.close();
}
await browser.close(); srv.close();
if (fails) { console.log(fails + ' FAILED'); process.exit(1); } else console.log('all passed');
