// Home's Today list says when a client's pre-visit check-in and forms are done, the same way
// "Today's appointments" does (Ashley 2026-12-12: "you shouldnt have to click into todays appointments
// to see peoples check ins"). Both screens read _visitPrep, so they must agree line for line.
// usage: [PW_ENGINE=chromium] node scratchpad/test-upnext-checkin-status.mjs   (phone + computer)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import http from 'http'; import fs from 'fs'; import path from 'path';
const ROOT = new URL('../slickchart-vercel/', import.meta.url).pathname;
const PORT = 8000 + Math.floor(Math.random() * 900);
const srv = http.createServer((q, s) => { const p = decodeURIComponent(q.url.split('?')[0]); const f = path.join(ROOT, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.statusCode = 404; return s.end(); }
  s.setHeader('content-type', /\.html$/.test(f) ? 'text/html' : /\.js$/.test(f) ? 'text/javascript' : /\.css$/.test(f) ? 'text/css' : /\.woff2$/.test(f) ? 'font/woff2' : 'application/octet-stream'); s.end(fs.readFileSync(f)); }).listen(PORT);
const WK = process.env.PW_ENGINE !== 'chromium';
const browser = await (WK ? pw.webkit : pw.chromium).launch(WK ? {} : { executablePath: process.env.PW_CHROME || (fs.existsSync('/opt/pw-browsers/chromium-1194/chrome-linux/chrome') ? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' : undefined) });
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const now = Date.now();
const mk = (id, name, extra) => ({ id, name, email: id + '@ex.com', sqId: id.replace('sq_', ''), source: 'square', created: now - 864e5 * 90, _ts: now - 864e5 * 90, visits: [], notes: [], appInvited: true, appJoined: true, ...extra });
const intake = [{ formId: 'intake', title: 'Client Intake Form', at: now - 864e5 * 60 }];
const clients = {
  sq_A: mk('sq_A', 'Ava Ready', { submittedForms: intake }),
  sq_B: mk('sq_B', 'Bea Waiting', { submittedForms: intake, pendingForms: [{ formId: 'consent', assignedAt: now - 3600e3 }] }),
  sq_C: mk('sq_C', 'Cal Stale', { submittedForms: intake }),
};
const seed = { sc_clients: JSON.stringify(clients), sc_onboarded: '1', sc_professions: JSON.stringify(['esthetician']), sc_wsname: JSON.stringify('Test Studio') };
// Today, later: in Pacific time the test runs mid-day, so all three land on the same day.
const base = new Date(); base.setMinutes(0, 0, 0);
const at = h => new Date(base.getTime() + h * 3600e3).toISOString();
const appts = [['A', 'Ava Ready', 1], ['B', 'Bea Waiting', 2], ['C', 'Cal Stale', 3]].map(([k, n, h]) => ({ id: 'ap' + k, startAt: at(h), durationMinutes: 60, customerName: n, customerId: k, serviceName: 'Facial' }));
async function run(size) {
  const VP = { phone: { width: 390, height: 844 }, mac: { width: 1440, height: 900 } }[size];
  const ctx = await browser.newContext({ viewport: VP, hasTouch: size !== 'mac', serviceWorkers: 'block' });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push(String(e.message || e).slice(0, 160)));
  await page.addInitScript(() => { try { localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_token', 'TESTTOKEN'); localStorage.setItem('sc_login_email', 'new@spa.com'); localStorage.setItem('sc_hide_sample', '1'); } catch (e) {} });
  await page.route('**/api/**', r => { const u = r.request().url(); const m = r.request().method();
    if (u.includes('cloud-status')) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"enabled":true}' });
    if (u.includes('/api/store') && m === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: seed }) });
    if (u.includes('/api/square/connection') || u.includes('/api/square/token-status')) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ oauth: true, connected: true }) });
    if (u.includes('/api/square/')) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ appointments: appts, clients: [], items: [] }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"data":{},"clients":[],"events":[],"appointments":[],"items":[]}' }); });
  await page.route(/^(?!http:\/\/localhost:\d+).*/, r => r.abort());
  await page.goto('http://localhost:' + PORT + '/slickchart.html', { waitUntil: 'load' }); await page.waitForTimeout(8000);
  const T = `${WK ? 'webkit' : 'chromium'} ${size}:`;
  const st = await page.evaluate(({ now }) => {
    // Ava checked in an hour ago for today's visit (1 flagged, 2 photos); Cal's check-in is a month old.
    checkins.unshift({ id: 'ci_ava', clientId: 'sq_A', client: 'Ava Ready', at: now - 3600e3, flagged: ['Retinol'], photos: ['p1', 'p2'], read: false });
    checkins.push({ id: 'ci_cal', clientId: 'sq_C', client: 'Cal Stale', at: now - 30 * 864e5, flagged: [], photos: [], read: true });
    nav('home');
    const cards = Array.from(document.querySelectorAll('#home-today .card')).filter(c => /Ava Ready|Bea Waiting|Cal/.test(c.textContent)).map(c => c.innerText);
    nav('today-appts'); const today = document.getElementById('S').innerText;
    nav('home'); return { cards, today, bold: !!document.querySelector('#S .card b') };
  }, { now });
  const card = n => st.cards.find(c => c.includes(n)) || '';
  ok(st.cards.length >= 3, T + ' Up next shows all three of today’s clients (' + st.cards.length + ')');
  ok(/Pre-visit check-in ready · 1 flagged · 2 photos/.test(card('Ava Ready')), T + ' Ava: check-in ready with flags and photos on Up next');
  ok(/Intake on file/.test(card('Ava Ready')) && !/Forms done/.test(card('Ava Ready')) && !/not done/.test(card('Ava Ready')), T + ' Ava: intake on file (no service forms, so not "Forms done"), no "not done" line');
  ok(/not done yet[\s\S]*Send form|Send form/.test(card('Bea Waiting')) && /check-in not done/i.test(card('Bea Waiting')), T + ' Bea (later today, short row): the form out has a Send form nudge, check-in not done');
  ok(!/Check-in done|check-in ready/i.test(card('Cal')) && /check-in not done/i.test(card('Cal')) && /Intake on file/.test(card('Cal')), T + ' Cal: a month-old check-in does not read as done');
  ok(/Pre-visit check-in ready · 1 flagged · 2 photos/.test(st.today) && /not done yet/.test(st.today) && /Intake on file/.test(st.today), T + ' Today’s appointments says the same things');
  const opened = await page.evaluate(() => { const r = Array.from(document.querySelectorAll('#home-today div[onclick]')).find(d => /check-in ready/.test(d.textContent)); if (!r) return 'no row'; r.click(); return (_navCur && _navCur.screen) + '|' + (checkins.find(c => c.id === 'ci_ava') || {}).read; });
  ok(opened === 'checkin-detail|true', T + ' tapping the ready line opens the check-in and marks it read (' + opened + ')');
  if (size === 'phone') await page.evaluate(() => { nav('home'); const h = document.getElementById('home-today'); if (h) h.scrollIntoView(); }), await page.waitForTimeout(400), await page.screenshot({ path: '/tmp/upnext-' + (WK ? 'wk' : 'cr') + '.png', fullPage: false });
  ok(!errs.length, T + ' no page errors ' + JSON.stringify(errs.slice(0, 2)));
  await ctx.close();
}
for (const size of ['phone', 'mac']) await run(size);
await browser.close(); srv.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
