// Square connected but not answering (500 / offline), and no saved schedule on the device.
// Before 2026-11-30 Home said "Today's appts 0", "Connect Square, or add appointments yourself" and the
// Calendar showed an empty day with no word that Square was down: an outage read as a free day.
// Now: Home shows a dash and "Square didn't answer" with Try again, the Calendar and Today screens say
// Square bookings aren't showing, and the "saved schedule" wording only appears when one is drawn.
// usage: [PW_ENGINE=chromium] node scratchpad/test-square-down-home.mjs   (runs phone, iPad, computer)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import http from 'http'; import fs from 'fs'; import path from 'path';
const ROOT = new URL('../slickchart-vercel/', import.meta.url).pathname;
const PORT = 8000 + Math.floor(Math.random() * 900);
const srv = http.createServer((q, s) => { const p = decodeURIComponent(q.url.split('?')[0]); const f = p === '/slickchart' ? path.join(ROOT, 'slickchart.html') : path.join(ROOT, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.statusCode = 404; return s.end(); }
  s.setHeader('content-type', /\.html$/.test(f) ? 'text/html' : /\.js$/.test(f) ? 'text/javascript' : /\.css$/.test(f) ? 'text/css' : /\.woff2$/.test(f) ? 'font/woff2' : 'application/octet-stream'); s.end(fs.readFileSync(f)); }).listen(PORT);
const WK = process.env.PW_ENGINE !== 'chromium';
const browser = await (WK ? pw.webkit : pw.chromium).launch(WK ? {} : { executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const now = Date.now();
const clients = {}; for (let i = 0; i < 6; i++) { const id = 'sq_CUST' + i; clients[id] = { id, name: 'Ava Lane ' + i, email: 'c' + i + '@ex.com', sqId: 'CUST' + i, source: 'square', created: now - 86400000 * 9, _ts: now - 86400000 * 9, visits: [], notes: [] }; }
const seed = { sc_clients: JSON.stringify(clients), sc_onboarded: '1', sc_professions: JSON.stringify(['esthetician']), sc_wsname: JSON.stringify('Test Studio') };
const today = new Date(); today.setHours(23, 0, 0, 0);
async function run(size, mode) {
  const VP = { phone: { width: 390, height: 844 }, ipad: { width: 1032, height: 1376 }, mac: { width: 1440, height: 900 } }[size];
  const ctx = await browser.newContext({ viewport: VP, hasTouch: size !== 'mac', serviceWorkers: 'block' });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push(String(e.message || e).slice(0, 160)));
  await page.addInitScript(() => { try { localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_token', 'TESTTOKEN'); localStorage.setItem('sc_login_email', 'new@spa.com'); localStorage.setItem('sc_hide_sample', '1'); } catch (e) {} });
  await page.route('**/api/**', r => { const u = r.request().url(); const m = r.request().method();
    if (u.includes('cloud-status')) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"enabled":true}' });
    if (u.includes('/api/store') && m === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: seed }) });
    if (u.includes('/api/square/connection') || u.includes('/api/square/token-status')) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mode === 'nosquare' ? { oauth: false } : { oauth: true, connected: true }) });
    if (u.includes('/api/square/')) {
      if (mode === 'offline') return r.abort('internetdisconnected');
      if (mode === 'err500') return r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"Square is having trouble right now."}' });
      if (mode === 'nosquare') return r.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"Connect Square first.","code":"nosquare"}' });
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ appointments: [{ id: 'ap1', startAt: today.toISOString(), durationMinutes: 60, customerName: 'Ava Lane 1', customerId: 'CUST1', serviceName: 'Facial' }], clients: [], items: [] }) });
    }
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"data":{},"clients":[],"events":[],"appointments":[],"items":[]}' }); });
  await page.route(/^(?!http:\/\/localhost:\d+).*/, r => r.abort());
  await page.goto('http://localhost:' + PORT + '/slickchart.html', { waitUntil: 'load' }); await page.waitForTimeout(8000);
  const txt = async s => page.evaluate(s => { nav(s); return document.getElementById('S').innerText; }, s);
  const T = `${WK ? 'webkit' : 'chromium'} ${size} ${mode}:`;
  const home = await txt('home'); const cal = await txt('calendar'); const day = await txt('today-appts');
  const down = mode === 'err500' || mode === 'offline';
  if (down) {
    ok(!/Connect Square, or add appointments/.test(home), T + ' Home does not tell a connected provider to connect Square');
    ok(/Square didn.t answer just now, so your bookings aren.t showing yet/.test(home), T + ' Home Up Next says Square did not answer');
    ok(/Today's appts\s*\n?\s*—/.test(home) && !/Today's appts\s*\n?\s*0\b/.test(home), T + ' Home today tile is a dash, not 0');
    ok(/Square bookings aren.t showing/.test(cal), T + ' Calendar says Square bookings are not showing');
    ok(/Square bookings aren.t showing/.test(day) && !/last schedule saved/.test(day), T + ' Today screen does not claim a saved schedule');
    const tapped = await page.evaluate(async () => { nav('home'); const b = Array.from(document.querySelectorAll('#S button')).find(x => /Try again/.test(x.textContent)); if (!b) return 'no button'; window.__t = []; const o = proToast; window.proToast = function (m) { window.__t.push(String(m)); return o.apply(this, arguments); }; b.click(); await new Promise(r => setTimeout(r, 2500)); return window.__t.join(' | '); });
    ok(/Checking Square/.test(tapped) && /(didn.t answer|couldn.t reach)/i.test(tapped), T + ' Home Try again checks Square and says what happened (' + tapped.slice(0, 90) + ')');
    // With a saved schedule the old, accurate wording stays.
    const saved = await page.evaluate(() => { const own = (typeof _tokenOwner === 'function') ? _tokenOwner() : ''; if (!own) return 'no-owner';
      const t = new Date(); t.setHours(23, 30, 0, 0); _sqCacheSave([{ id: 'c1', startAt: t.toISOString(), durationMinutes: 60, customerName: 'Ava Lane 2' }]); _sqCacheMem = { tok: null, list: null };
      nav('calendar'); const c = document.getElementById('S').innerText; nav('home'); return c + '\n@@HOME@@\n' + document.getElementById('S').innerText; });
    if (saved !== 'no-owner') {
      ok(/Showing a saved schedule/.test(saved) && /last schedule saved on this device/.test(saved), T + ' with a saved copy the Calendar says it is showing the saved schedule');
      ok(!/Square didn.t answer just now, so your bookings/.test(saved.split('@@HOME@@')[1]), T + ' with a saved copy Home draws it instead of the outage card');
    } else console.log('note: token has no owner here, saved-copy case skipped');
  } else if (mode === 'nosquare') {
    ok(/Connect Square, or add appointments/.test(home), T + ' Home still invites connecting Square');
    ok(!/last schedule saved/.test(cal + day), T + ' no "saved schedule" claim when Square is disconnected');
  } else {
    ok(!/Square bookings aren.t showing|Showing a saved schedule/.test(cal + home), T + ' healthy Square: no warning anywhere');
    ok(/Today's appts\s*\n?\s*1\b/.test(home), T + ' healthy Square: today tile counts the booking');
  }
  ok(!errs.length, T + ' no page errors ' + JSON.stringify(errs.slice(0, 2)));
  await ctx.close();
}
for (const size of ['phone', 'ipad', 'mac']) for (const mode of ['err500', 'offline', 'nosquare', 'ok']) await run(size, mode);
await browser.close(); srv.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
