// Home has ONE day view (Ashley 2026-12-13: "if today's appointments and up next are redundant should we rethink
// the design to make it more simple?"). Next client big with Start session; later visits as short rows; visits
// already over folded into one "Earlier today" row with notes status; the Today's appts tile jumps to it.
// Visits booked in the app (not Square) show too. Runs at a fixed 1:30 PM Pacific clock.
//   [PW_ENGINE=chromium] node scratchpad/test-home-today-list.mjs   (phone + computer; WebKit via run-in-safari.sh)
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
const CLOCK = new Date('2026-12-14T13:30:00-08:00');
async function run(size) {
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
    const intake = [{ formId: 'intake', title: 'Client Intake Form' }];
    const mk = (id, name) => { CL[id] = { id, name, initials: name.slice(0, 2), email: id + '@x.com', submittedForms: intake, appInvited: true }; };
    ['e1', 'e2', 'n1', 'l1', 'l2'].forEach((id, i) => mk(id, ['Erin Early', 'Ella Earlier', 'Nina Next', 'Lou Later', 'Liv Last'][i]));
    const add = (id, cid, name, time, date) => manualAppts.unshift({ id, clientId: cid, client: name, tx: 'Facial', dur: 60, date: date || '2026-12-14', time });
    add('a1', 'e1', 'Erin Early', '9:00 AM'); add('a2', 'e2', 'Ella Earlier', '11:00 AM');
    add('a3', 'n1', 'Nina Next', '2:00 PM'); add('a4', 'l1', 'Lou Later', '3:30 PM'); add('a5', 'l2', 'Liv Last', '5:00 PM');
    // Erin's notes are written; Ella's are not.
    sessionSummaries.e1 = [{ ts: Date.now() - 3 * 3600e3, note: 'Did a facial.' }];
    nav('home');
    const box = document.getElementById('home-today'); const big = box.querySelector('[data-home-next]');
    const stats = [...document.querySelectorAll('#S button')].find(b => /Today's appts/.test(b.getAttribute('aria-label') || ''));
    const out = { head: box.querySelector('.sh').innerText, big: big && big.innerText, later: [...box.querySelectorAll('[data-home-row="later"]')].map(x => x.innerText),
      earlierBtn: (box.querySelector('[data-home-earlier]') || {}).innerText, earlierRows: box.querySelectorAll('[data-home-row="earlier"]').length,
      aboveStats: !!(stats && big && (big.compareDocumentPosition(stats) & Node.DOCUMENT_POSITION_FOLLOWING)), upNextDup: /Up next/.test(document.getElementById('S').innerText),
      fits: document.getElementById('S').scrollWidth <= document.getElementById('S').clientWidth + 1 };
    box.querySelector('[data-home-earlier]').click();
    const box2 = document.getElementById('home-today');
    out.open = [...box2.querySelectorAll('[data-home-row="earlier"]')].map(x => x.innerText);
    box2.querySelector('[data-home-row="earlier"]:not([onclick*="notes"])') ; // Erin -> file
    const ella = [...box2.querySelectorAll('[data-home-row="earlier"]')].find(x => /Ella/.test(x.textContent)); ella.click();
    out.ellaGoes = _navCur.screen + '|' + _navCur.data;
    nav('home'); window.__scrolled = 0; const el = document.getElementById('home-today'); el.scrollIntoView = () => { window.__scrolled++; };
    const st2 = [...document.querySelectorAll('#S button')].find(b => /Today's appts/.test(b.getAttribute('aria-label') || '')); st2.click();
    out.tile = _navCur.screen + '|' + window.__scrolled;
    out.flash = el.classList.contains('home-today-flash'); out.flashAnim = getComputedStyle(el).animationName;
    st2.click(); out.flashAgain = el.classList.contains('home-today-flash') && window.__scrolled === 2;
    nav('home'); document.querySelector('[data-home-next-start]').click(); out.start = _navCur.screen + '|' + _navCur.data;
    // A day with nothing left: everyone today is over -> "That's everyone", tomorrow named.
    manualAppts.splice(0, manualAppts.length); add('b1', 'e1', 'Erin Early', '9:00 AM'); add('b2', 'n1', 'Nina Next', '10:00 AM', '2026-12-15');
    _homeEarlierOpen = false; nav('home'); out.allDone = document.getElementById('home-today').innerText;
    // Nothing today at all -> Up next shows tomorrow, Their file (no Start session).
    manualAppts.splice(manualAppts.findIndex(a => a.id === 'b1'), 1); nav('home'); const b3 = document.getElementById('home-today');
    out.tomorrow = b3.innerText; out.tomorrowStart = !!b3.querySelector('[data-home-next-start]');
    return out;
  });
  ok(/Today/.test(r.head) && /5 appointments · 3 left/.test(r.head), T + ' heading: Today, 5 appointments, 3 left (' + r.head.replace(/\n/g, ' ') + ')');
  ok(/Nina Next/.test(r.big) && /in 30 min/i.test(r.big) && /2:00 PM · Facial · 60 min/.test(r.big) && /Intake on file|Forms done/.test(r.big), T + ' next client big with time and status');
  ok(r.aboveStats, T + ' the day sits above the numbers');
  ok(r.later.length === 2 && /Lou Later/.test(r.later[0]) && /check-in not done/i.test(r.later[0]) && /Intake on file|Forms/.test(r.later[0]), T + ' later visits are short rows with status');
  ok(/Earlier today · 2 visits/.test(r.earlierBtn) && /1 needs notes/.test(r.earlierBtn) && r.earlierRows === 0, T + ' finished visits folded: ' + (r.earlierBtn || '').replace(/\n/g, ' '));
  ok(r.open.length === 2 && r.open.some(x => /Erin/.test(x) && /Notes done/.test(x)) && r.open.some(x => /Ella/.test(x) && /Notes not done/.test(x)), T + ' unfolded rows show notes done / not done');
  ok(r.ellaGoes === 'notes|e2', T + ' tapping a visit without notes opens its notes (' + r.ellaGoes + ')');
  ok(r.tile === 'home|1', T + ' Today\'s appts tile jumps to the list instead of a second screen (' + r.tile + ')');
  ok(r.flash && /htflash|none/.test(r.flashAnim), T + ' the tap rings the list so it visibly lands even when it is already on screen (' + r.flashAnim + ')');
  ok(r.flashAgain, T + ' a second tap rings it again');
  ok(r.start === 'room|n1', T + ' Start session opens the session room');
  ok(!r.upNextDup, T + ' no separate Up next section when today has visits');
  ok(/That’s everyone for today/.test(r.allDone) && /(Tomorrow|Next: )[\s\S]*Nina Next/i.test(r.allDone) && /Earlier today · 1 visit/.test(r.allDone), T + ' all done today: says so, lists the next day’s visits, keeps the earlier fold');
  ok(/Up next/i.test(r.tomorrow) && /Nothing on the books today/.test(r.tomorrow) && /Nina Next/.test(r.tomorrow) && !r.tomorrowStart, T + ' nothing today: tomorrow shown, no Start session');
  ok(r.fits, T + ' Home fits the width');
  if (size === 'phone') { await page.evaluate(() => { manualAppts.splice(0, manualAppts.length); const add = (id, cid, name, time) => manualAppts.unshift({ id, clientId: cid, client: name, tx: 'Facial', dur: 60, date: '2026-12-14', time }); add('a1', 'e1', 'Erin Early', '9:00 AM'); add('a2', 'e2', 'Ella Earlier', '11:00 AM'); add('a3', 'n1', 'Nina Next', '2:00 PM'); add('a4', 'l1', 'Lou Later', '3:30 PM'); add('a5', 'l2', 'Liv Last', '5:00 PM'); _homeEarlierOpen = false; nav('home'); document.querySelectorAll('#pro-toast,.pro-toast,#getapp-banner').forEach(x => x.remove()); document.getElementById('home-today').scrollIntoView(); });
    await page.screenshot({ path: '/tmp/home-today-' + (WK ? 'wk' : 'cr') + '.png' }); }
  ok(!errs.length, T + ' no page errors ' + JSON.stringify(errs.slice(0, 2)));
  await ctx.close();
}
for (const size of ['phone', 'mac']) await run(size);
await browser.close(); srv.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
