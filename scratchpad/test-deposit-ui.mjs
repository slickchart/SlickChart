// The deposit her Square takes, in the two apps (Ashley, 2026-12-07).
//   node scratchpad/test-deposit-ui.mjs           (serves the repo files through page.route, no server)
// Client app: the booking screen says "$50 deposit" before they send, only for services that take one,
// and the "Request sent" screen has the Pay button with the link the server returned. Provider app:
// her request card shows the deposit with "copy link", and her Booking link screen shows "Following
// your Square" with the per-service answer, and hides the controls Square now decides.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs'; import path from 'path';
const V = new URL('../slickchart-vercel', import.meta.url).pathname;
const exe = fs.existsSync('/opt/pw-browsers/chromium-1194/chrome-linux/chrome') ? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' : undefined;
const b = await pw.chromium.launch(exe ? { executablePath: exe } : {});
const R = []; const check = (n, pass, d) => R.push({ n, pass: !!pass, d: d || '' });
const TYPES = { html: 'text/html', js: 'application/javascript', css: 'text/css', woff2: 'font/woff2', png: 'image/png', json: 'application/json', webmanifest: 'application/manifest+json', svg: 'image/svg+xml' };
async function serve(p) {
  await p.route(/^http:\/\/localhost:8899\/(?!api\/).*/, async r => {
    const u = new URL(r.request().url()); let f = path.join(V, decodeURIComponent(u.pathname));
    if (!f.startsWith(V) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: '' });
    await r.fulfill({ status: 200, contentType: TYPES[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
}
const DAYS = { mon: { open: true, start: '09:00', end: '17:00' }, tue: { open: true, start: '09:00', end: '17:00' }, wed: { open: true, start: '09:00', end: '17:00' }, thu: { open: true, start: '09:00', end: '17:00' }, fri: { open: true, start: '09:00', end: '17:00' }, sat: { open: true, start: '09:00', end: '17:00' }, sun: { open: true, start: '09:00', end: '17:00' } };
for (const vp of [{ width: 390, height: 844, tag: 'phone' }, { width: 1280, height: 900, tag: 'computer' }]) {
  // ── client app ──
  const p = await b.newPage({ viewport: { width: vp.width, height: vp.height } });
  await serve(p);
  let submitted = null;
  await p.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));   // first: later routes win
  await p.route('**/api/client-data*', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, client: { id: 'c1', name: 'Cam Client', email: 'c@x.com', data: {
    providerName: 'Botanical Aesthetics', providerFirst: 'Ashley', services: ['Signature Hydrating Facial', 'Permanent Jewelry', 'LED Light Therapy Drop-In'],
    serviceDeposits: { 'Signature Hydrating Facial': 50, 'Bogus': 'x<script>' }, availability: DAYS } } }) }));
  await p.route('**/api/client-availability*', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, slots: ['10:00 AM', '11:00 AM'], openDays: Object.keys(DAYS) }) }));
  await p.route('**/api/client-submit', async r => { const j = JSON.parse(r.request().postData() || '{}'); if (j.kind === 'booking') submitted = j.payload;
    const dep = j.kind === 'booking' && j.payload.treatment === 'Signature Hydrating Facial';
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(dep ? { ok: true, id: 'e1', depositAmount: 50, depositUrl: 'https://square.link/u/abc123', depositLabel: 'A $50 deposit holds this appointment and goes toward your treatment.' } : { ok: true, id: 'e2' }) }); });
  await p.goto('http://localhost:8899/slickchart-client.html?c=TOK', { waitUntil: 'load' });
  await p.waitForTimeout(2500);
  await p.evaluate(() => { rebookState.treatment = 'Signature Hydrating Facial'; nav('rebook'); });
  await p.waitForTimeout(600);
  const line1 = await p.evaluate(() => (document.getElementById('rebook-dep') || {}).textContent || '');
  check(vp.tag + ' client: facial says $50 before sending', /\$50 deposit/.test(line1), line1);
  await p.selectOption('#rebook-svc', 'Permanent Jewelry'); await p.waitForTimeout(200);
  const line2 = await p.evaluate(() => (document.getElementById('rebook-dep') || {}).textContent || '');
  check(vp.tag + ' client: permanent jewelry says nothing about a deposit', line2.trim() === '', line2);
  await p.selectOption('#rebook-svc', 'Signature Hydrating Facial'); await p.waitForTimeout(200);
  // pick the first open day and a time, then send
  await p.evaluate(() => { const d = [...document.querySelectorAll('#rebook-cal .cal-day')].find(x => !x.disabled); d.click(); });
  await p.waitForTimeout(700);
  await p.evaluate(() => { const t = document.querySelector('#rebook-times .time-btn'); t.click(); });
  await p.evaluate(() => submitRebook());
  await p.waitForTimeout(1200);
  const sent = await p.evaluate(() => { const a = document.querySelector('#rebook-deposit a'); const box = document.getElementById('rebook-deposit');
    return { href: a ? a.getAttribute('href') : '', txt: a ? a.textContent.trim() : '', box: box ? box.textContent : '', w: box ? box.getBoundingClientRect().width : 0, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; });
  check(vp.tag + ' client: request sent with the facial', submitted && submitted.treatment === 'Signature Hydrating Facial', JSON.stringify(submitted));
  check(vp.tag + ' client: Pay the $50 deposit button with the link', sent.href === 'https://square.link/u/abc123' && /Pay the \$50 deposit/.test(sent.txt), JSON.stringify(sent));
  check(vp.tag + ' client: nothing runs off the side', sent.sw <= sent.cw + 1, JSON.stringify(sent));
  await p.screenshot({ path: '/tmp/dep-client-' + vp.tag + '.png' });
  // A service with no deposit: no box.
  await p.evaluate(() => { rebookState.treatment = 'Permanent Jewelry'; rebookState.date = null; rebookState.time = null; nav('rebook'); });
  await p.waitForTimeout(500);
  await p.evaluate(() => { const d = [...document.querySelectorAll('#rebook-cal .cal-day')].find(x => !x.disabled); d.click(); });
  await p.waitForTimeout(700);
  await p.evaluate(() => { document.querySelector('#rebook-times .time-btn').click(); submitRebook(); });
  await p.waitForTimeout(1200);
  const none = await p.evaluate(() => ({ box: !!document.getElementById('rebook-deposit'), sentTxt: document.body.textContent.includes('Request sent') }));
  check(vp.tag + ' client: no-deposit service shows no Pay box', none.sentTxt && !none.box, JSON.stringify(none));
  await p.close();

  // ── provider app ──
  const q = await b.newPage({ viewport: { width: vp.width, height: vp.height } });
  await serve(q);
  await q.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  const RULES = { depositMode: 'deposit', depositAmount: 50, depositPercent: 0, needsAmount: false, leadHours: 24, horizonDays: 365, requiresAcceptance: true, allowCancel: false, cancelHours: 48,
    services: [{ name: 'Signature Hydrating Facial', deposit: 50 }, { name: 'Permanent Jewelry', deposit: 0, variablePrice: true }, { name: 'LED Light Therapy Drop-In', deposit: 0 }] };
  await q.route('**/api/square/connection*', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ connected: true, oauth: true, rules: RULES }) }));
  await q.goto('http://localhost:8899/slickchart.html', { waitUntil: 'load' });
  await q.waitForTimeout(3000);
  const card = await q.evaluate(async () => {
    bookCfg.on = true; bookCfg.mode = 'instant'; _consultSlug = 'ashley';
    _bookSquare = null; await _bookCheckSquare(); nav('booking-link'); await new Promise(r => setTimeout(r, 500));
    const c = document.getElementById('bk-sq-rules');
    return { txt: c ? c.textContent.replace(/\s+/g, ' ') : '', instantShown: /Book it instantly/.test(c.parentElement.innerText), noticeSel: !![...document.querySelectorAll('select')].find(s => s.closest('div') && /Least notice/.test(s.closest('div').textContent)), depToggle: /Ask for a deposit/.test(c.parentElement.innerText), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
  });
  check(vp.tag + ' provider: "Following your Square" with $50', /Following your Square/.test(card.txt) && /\$50/.test(card.txt), card.txt);
  check(vp.tag + ' provider: names the services with no deposit', /No deposit on Permanent Jewelry, LED Light Therapy Drop-In/.test(card.txt), card.txt);
  check(vp.tag + ' provider: notice / ahead / approve / cancel shown', /1 day/.test(card.txt) && /1 year/.test(card.txt) && /You approve each one/.test(card.txt) && /Clients contact you/.test(card.txt) && /2 days before/.test(card.txt), card.txt);
  check(vp.tag + ' provider: Square-decided controls hidden', !card.instantShown && !card.noticeSel && !card.depToggle, JSON.stringify(card));
  check(vp.tag + ' provider: fits the screen', card.sw <= card.cw + 1, JSON.stringify(card));
  await q.evaluate(() => { [...document.querySelectorAll('div')].forEach(d => { const cs = getComputedStyle(d); if ((cs.position === 'fixed') && /signing in/.test(d.innerText || '')) d.style.display = 'none'; }); });
  try { await q.locator('#bk-sq-rules').screenshot({ path: '/tmp/dep-provider-' + vp.tag + '.png' }); } catch (e) {}
  // her request card
  const req = await q.evaluate(async () => {
    const all = SlickBridge.getBookings() || [];
    all.unshift({ id: 'evX', client: 'Cam Client', treatment: 'Signature Hydrating Facial', date: '2026-12-20', time: '10:00 AM', status: 'pending', created: Date.now(), depositAmount: 50, depositUrl: 'https://square.link/u/abc123' });
    SlickBridge.setBookings(all); nav('requests'); await new Promise(r => setTimeout(r, 400));
    return document.body.innerText.replace(/\s+/g, ' ');
  });
  check(vp.tag + ' provider: request card shows the deposit + copy link', /\$50 deposit link sent · copy link/.test(req), req.slice(0, 400));
  // Square with no deposit: the old deposit controls come back.
  const off = await q.evaluate(async () => { _bookSqRules = null; nav('booking-link'); await new Promise(r => setTimeout(r, 300)); return { dep: /Ask for a deposit/.test(document.body.innerText), card: !!document.getElementById('bk-sq-rules') }; });
  check(vp.tag + ' provider: without Square rules her own controls stay', off.dep && !off.card, JSON.stringify(off));
  await q.close();
}
// The live events path: a client's booking event becomes a request carrying the deposit.
{
  const q = await b.newPage(); await serve(q);
  await q.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await q.goto('http://localhost:8899/slickchart.html', { waitUntil: 'load' }); await q.waitForTimeout(2500);
  const src = await q.evaluate(() => { const s = String(window.syncClientEvents || ''); return /payload\.depositAmount/.test(document.documentElement.innerHTML) || /depositAmount/.test(s); });
  check('provider: event -> booking carries depositAmount/depositUrl (code path present)', src);
  await q.close();
}
await b.close();
let fail = 0; for (const x of R) { console.log((x.pass ? 'PASS ' : 'FAIL ') + x.n + (x.pass ? '' : '  ' + x.d)); if (!x.pass) fail++; }
console.log(fail ? fail + ' FAILED' : 'ALL ' + R.length + ' PASS'); process.exit(fail ? 1 : 0);
