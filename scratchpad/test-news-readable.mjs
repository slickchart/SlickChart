// A What's new update is easy to read (Ashley, 2026-12-27: "messy and hard to read"). The bell shows
// only the opening line plus "Tap to read the update"; What's new draws headings and bulleted lists.
// Uses the exact text posted 2026-12-27, an old plain-paragraph update, and a **bold** heading.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import http from 'http'; import fs from 'fs'; import path from 'path';
const ROOT = [new URL('../slickchart-vercel/', import.meta.url).pathname, new URL('../../slickchart-vercel/', import.meta.url).pathname].find(d => fs.existsSync(d));
const PORT = 8000 + Math.floor(Math.random() * 900);
const srv = http.createServer((q, s) => { const p = q.url.split('?')[0]; const f = p === '/slickchart' ? path.join(ROOT, 'slickchart.html') : path.join(ROOT, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.statusCode = 404; return s.end(); } s.setHeader('content-type', /\.html$/.test(f) ? 'text/html' : 'application/octet-stream'); s.end(fs.readFileSync(f)); }).listen(PORT);
const b = await (process.env.SC_ENGINE === 'webkit' ? pw.webkit.launch() : pw.chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' }));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
let items = []; const kv = {};
const ctx = await b.newContext({ serviceWorkers: 'block' }); const p = await ctx.newPage();
await p.route('**/api/**', r => { const u = r.request().url(); const m = r.request().method();
  if (u.includes('/api/announcements')) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items, canPost: false }) });
  if (u.includes('cloud-status')) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"enabled":true}' });
  if (u.includes('/api/store') && m === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { sc_onboarded: '1', ...kv } }) });
  if (u.includes('/api/store') && m !== 'GET') { try { const j = r.request().postDataJSON(); if (j && j.key) kv[j.key] = j.value; if (j && j.data) Object.assign(kv, j.data); } catch (e) {} }
  return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
await p.addInitScript(() => {
  try { localStorage.setItem('sc_token', 'sess-main'); localStorage.setItem('sc_onboarded', '1'); } catch (e) {}
  const L = {}; window.__L = L;
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: {
    PushNotifications: { checkPermissions: async () => ({ receive: 'granted' }), requestPermissions: async () => ({ receive: 'granted' }),
      addListener: (k, f) => { L['pn:' + k] = f; }, unregister: async () => {}, register: async () => { setTimeout(() => L['pn:registration'] && L['pn:registration']({ value: 'tok-1' }), 20); } },
    App: { addListener: () => {}, getLaunchUrl: async () => ({}) }, StatusBar: {} } };
  window.__toasts = [];
  setInterval(() => { const t = document.getElementById('pro-toast'); if (t && !t.__seen) { t.__seen = 1; window.__toasts.push(t.textContent); } }, 30);
});
const LIVE = "Hi everyone! Most of this came from your ideas. Thank you!\n\nYour own website\n- Go to Settings, then Your website. Pick a look and tap \"Set it up for me.\"\n- It shows your services, prices, photos and hours. Each service has a Book button.\n- Your products show in a Shop.\n- New: type your own title, like Cosmetologist or Lash Artist.\n- Want more Google reviews? Turn on \"Ask clients for Google reviews.\" It is off until you turn it on.\n\nAppointment reminders\n- Clients get a reminder 3 days and 1 day before, by email and in the client app.\n- Change them in More, then Appointment reminders.\n\nYour booking link\n- Ask for a deposit. Clients pay it with their card when they book, through your Square.\n- Save their card when they book, so you can charge a no-show fee later.\n- Add-ons pop up when a client books.\n- Any service length, like 75 minutes.\n\nEasier to use\n- Drag to reorder any list.\n- Every setup step has \"Skip for now.\"\n- Find now understands questions, like \"how do I add a client.\"\n- The client file is simpler, with one button for each thing.\n\nFixes\n- Notes made on two devices stay safe.\n- iPhone photo picking works again.\n\nTo get everything, close SlickChart all the way and open it again.\n\nKeep the ideas coming! Tap Share Feedback in More.\n\nAshley";
const now = Date.now();
items = [
  { id: 12, title: 'New: your own website, reminders and deposits', body: LIVE, ts: now },
  { id: 3, title: 'Old style update', body: 'Google Calendar sync is here.\nOpen Settings to turn it on.', ts: now - 3 * 86400000 },
  { id: 2, title: 'Bold style <b>x</b>', body: 'Hi!\n\n**Your <i>site</i>**\n- One\n- Two', ts: now - 5 * 86400000 },
];
await p.setViewportSize({ width: 390, height: 844 });
await p.goto('http://localhost:' + PORT + '/slickchart'); await p.waitForTimeout(11000);
await p.evaluate(() => _checkNews()); await p.waitForTimeout(800);
await p.evaluate(() => nav('notifications-feed')); await p.waitForTimeout(600);
const bell = await p.evaluate(() => { const el = [...document.querySelectorAll('[onclick]')].find(x => /nav\('whats-new'\)/.test(x.getAttribute('onclick')) && /your own website, reminders/.test(x.textContent)); return el ? el.innerText : null; });
ok(!!bell, 'the update is in the bell');
ok(bell && /Most of this came from your ideas/.test(bell) && /Tap to read the update/.test(bell), 'bell shows the opening line and "Tap to read the update"');
ok(bell && !/Set it up for me|Change them in More|no-show fee/.test(bell), 'bell does not run the whole update together');
await p.screenshot({ path: process.env.SHOT_DIR + '/bell-' + (process.env.SC_ENGINE || 'chromium') + '.png' });
await p.evaluate(() => nav('whats-new')); await p.waitForTimeout(600);
const r = await p.evaluate(() => { const cards = [...document.querySelectorAll('.news-body')]; const c = cards[0];
  return { n: cards.length, heads: [...c.querySelectorAll('div')].filter(d => getComputedStyle(d).fontWeight >= 600).map(d => d.textContent),
    lis: c.querySelectorAll('li').length, uls: c.querySelectorAll('ul').length, ps: [...c.querySelectorAll('p')].map(x => x.textContent),
    old: cards[1].innerHTML, bold: cards[2].innerHTML, title: document.body.innerHTML.includes('Bold style &lt;b&gt;x&lt;/b&gt;') }; });
ok(r.n === 3, 'three updates on What’s new');
ok(JSON.stringify(r.heads) === JSON.stringify(['Your own website', 'Appointment reminders', 'Your booking link', 'Easier to use', 'Fixes']), 'five bold headings: ' + JSON.stringify(r.heads));
ok(r.uls === 5 && r.lis === 17, 'five bulleted lists, 17 items (' + r.uls + '/' + r.lis + ')');
ok(r.ps[0] === 'Hi everyone! Most of this came from your ideas. Thank you!' && r.ps.includes('Ashley'), 'intro and sign-off are their own paragraphs');
ok(!/<ul|<li|font-weight:700/.test(r.old) && /Google Calendar sync is here\./.test(r.old) && /Open Settings to turn it on\./.test(r.old), 'an old plain update still reads as plain lines');
ok(/font-weight:700[^>]*>Your &lt;i&gt;site&lt;\/i&gt;</.test(r.bold) && !/\*\*/.test(r.bold) && (r.bold.match(/<li/g) || []).length === 2, 'a **bold** heading works and text stays escaped');
ok(r.title, 'titles stay escaped');
await p.screenshot({ path: process.env.SHOT_DIR + '/whatsnew-' + (process.env.SC_ENGINE || 'chromium') + '.png', fullPage: true });
await b.close(); srv.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
