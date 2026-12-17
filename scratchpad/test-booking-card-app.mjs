// Her app's side of card on file + deposits paid on her booking page (2026-12-16).
//   (cd slickchart-vercel && python3 -m http.server 8899) & node scratchpad/test-booking-card-app.mjs
//   SC_WEBKIT=/tmp/pw-webkit bash scratchpad/run-in-safari.sh scratchpad/test-booking-card-app.mjs
// A request paid on the page shows "deposit paid" and the saved card, links their Square customer to the
// client file (so Checkout can charge the saved card), and declining it refunds the deposit, once.
// Booking link settings: the Card on file switch, needing Square, and her own no-show words.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const PORT = process.env.PORT || 8899;
const br = await pw.chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
const ENG = br.browserType().name();
const R = []; const check = (n, p, d) => R.push({ n, pass: !!p, d: d || '' });
const DAY = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
const ev = (id, cid, extra) => ({ id, client_id: cid, kind: 'booking', seen: false, created_at: Date.now(), payload: Object.assign({ treatment: 'Facial', date: DAY, dateLabel: 'x', time: '10:00 AM', via: 'booking-link', autoConfirmed: false }, extra) });
const EVENTS = [
  ev('evP', 'c1', { depositAmount: 25, depositPaid: 25, depositPaymentId: 'PAY1', squareCustomerId: 'CUST1', card: { brand: 'VISA', last4: '1111', saved: true } }),
  ev('evQ', 'c2', { time: '1:00 PM', depositAmount: 25, depositUrl: 'https://square.link/u/abc' }),
  ev('evS', 'c3', { time: '3:00 PM', squareCustomerId: 'CUST_NEW', card: { brand: 'VISA', last4: '2222', saved: true } }),
];
const kv = { sc_hide_sample: '1', sc_onboarded: '1', sc_clients: JSON.stringify({ c1: { id: 'c1', name: 'Ann One', email: 'ann@x.com' }, c2: { id: 'c2', name: 'Bo Two', email: 'bo@x.com' }, c3: { id: 'c3', name: 'Cy Three', email: 'cy@x.com', squareId: 'CUST_OLD' } }) };
let ready = false;
const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.addInitScript(() => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); localStorage.setItem('sc_token', 'TESTTOKEN'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_hide_sample', '1'); });
await p.route('**/api/**', async r => { const u = r.request().url(); const m = r.request().method();
  if (u.includes('cloud-status')) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"enabled":true}' });
  if (u.includes('/api/store') && m === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { ...kv } }) });
  if (u.includes('/api/store')) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  if (/\/api\/clients(\?|$)/.test(u) && m === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, clients: [], events: ready ? EVENTS : [] }) });
  return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"data":{},"clients":[],"events":[]}' }); });
await p.goto('http://localhost:' + PORT + '/slickchart.html');
await p.waitForFunction(() => typeof Cloud !== 'undefined' && Cloud._pulledOnce && !Cloud._booting, null, { timeout: 30000 });
await p.evaluate(() => {
  window.__calls = []; window.__refundFail = false;
  window._sqFetch = async function (path, opts) { window.__calls.push({ path, body: (opts && opts.body) || null });
    if (path === '/api/square/refund') { if (window.__refundFail) throw new Error('nope'); return { ok: true, refund: { id: 'RF1', status: 'PENDING' } }; }
    return {}; };
  window.__toasts = []; const t0 = window.proToast; window.proToast = function (m) { window.__toasts.push(String(m)); };
});
ready = true;
let out = await p.evaluate(async () => {
  for (let i = 0; i < 2; i++) { try { syncClientEvents._last = null; } catch (e) {} await syncClientEvents(); await new Promise(r => setTimeout(r, 700)); }
  nav('requests'); await new Promise(r => setTimeout(r, 400));
  const b = SlickBridge.getBookings();
  return { b: b.map(x => ({ id: x.id, dp: x.depositPaid, pid: x.depositPaymentId, card: x.card })), sq: [CL.c1 && CL.c1.squareId, CL.c2 && CL.c2.squareId, CL.c3 && CL.c3.squareId], html: document.body.innerText };
});
const bP = out.b.find(x => x.id === 'evP') || {};
check('paid request keeps the amount, payment and card', bP.dp === 25 && bP.pid === 'PAY1' && bP.card && bP.card.last4 === '1111' && bP.card.saved, JSON.stringify(out.b));
check('their Square customer is linked to the client file (saved card shows, Checkout can charge it)', out.sq[0] === 'CUST1' && !out.sq[1], JSON.stringify(out.sq));
check('a client already linked to Square is never re-pointed', out.sq[2] === 'CUST_OLD', JSON.stringify(out.sq));
check('request card says "$25 deposit paid" and "Card on file ending 1111"', /\$25 deposit paid/.test(out.html) && /Card on file ending 1111/.test(out.html), out.html.slice(0, 800));
check('an unpaid link deposit still says "deposit link sent"', /\$25 deposit link sent/.test(out.html) && (out.html.match(/deposit link sent/g) || []).length === 1);
out = await p.evaluate(async () => {
  declineBooking('evQ'); await new Promise(r => setTimeout(r, 300));
  const noRefund = window.__calls.filter(c => c.path === '/api/square/refund').length;
  declineBooking('evP'); await new Promise(r => setTimeout(r, 500));
  await _refundBookingDeposit('evP'); await new Promise(r => setTimeout(r, 200));
  const b = SlickBridge.getBookings().find(x => x.id === 'evP');
  return { noRefund, refunds: window.__calls.filter(c => c.path === '/api/square/refund').map(c => c.body), refunded: !!b.depositRefunded, status: b.status, toasts: window.__toasts };
});
check('declining an unpaid request refunds nothing', out.noRefund === 0, JSON.stringify(out));
check('declining a paid request refunds that payment, once', out.refunds.length === 1 && out.refunds[0].paymentId === 'PAY1' && out.refunded && out.status === 'declined', JSON.stringify(out));
check('she is told it was refunded', out.toasts.some(t => /\$25 deposit was refunded/.test(t)), JSON.stringify(out.toasts));
out = await p.evaluate(async () => {
  window.__refundFail = true;
  const all = SlickBridge.getBookings(); const b = all.find(x => x.id === 'evS'); b.depositPaid = 40; b.depositPaymentId = 'PAY9'; SlickBridge.setBookings(all);
  declineBooking('evS'); await new Promise(r => setTimeout(r, 400));
  return { refunded: !!SlickBridge.getBookings().find(x => x.id === 'evS').depositRefunded, toasts: window.__toasts };
});
check('a refund Square refuses is said plainly, and not marked refunded', !out.refunded && out.toasts.some(t => /refund it in your Square/.test(t)), JSON.stringify(out));

// Settings.
out = await p.evaluate(async () => {
  const res = {};
  window.__modals = []; window.confirmModal = function (o) { window.__modals.push(o && o.title); };
  window.__sheets = []; window._inputSheet = function (o, cb) { window.__sheets.push(o.title); window.__sheetCb = cb; };
  bookCfg.cardOnFile = false; bookCfg.cardPolicy = ''; bookCfg.on = true; _consultSlug = 'glow';
  nav('booking-link'); await new Promise(r => setTimeout(r, 300));
  _bookSquare = false; renderBookingLink();
  res.noSqText = document.getElementById('bk-card') ? document.getElementById('bk-card').innerText : '';
  _bookCardToggle(); res.noSq = { on: bookCfg.cardOnFile, modals: window.__modals.slice() };
  _bookSquare = true; renderBookingLink();
  _bookCardToggle(); await new Promise(r => setTimeout(r, 400));
  res.on = bookCfg.cardOnFile; res.sheets = window.__sheets.slice();
  window.__sheetCb('  50% of the   service is charged for a no-show.  ');
  res.policy = bookCfg.cardPolicy; res.saved = JSON.parse(localStorage.getItem('sc_booking_page') || '{}');
  res.text = document.getElementById('bk-card') ? document.getElementById('bk-card').innerText : ('NOCARD ' + document.body.innerText.slice(0, 1500));
  res.dep = document.body.innerText;
  return res;
});
check('settings: needs Square, says so, stays off', /Needs your Square connected/.test(out.noSqText) && out.noSq.on === false && out.noSq.modals.includes('Card on file needs Square'), JSON.stringify(out.noSq));
check('settings: turns on and asks for her no-show words', out.on === true && out.sheets.includes('Your no-show policy'), JSON.stringify(out));
check('settings: her words saved tidy and synced with the booking settings', out.policy === '50% of the service is charged for a no-show.' && out.saved.cardOnFile === true && out.saved.cardPolicy === out.policy, JSON.stringify(out.saved));
check('settings: the switch and her policy show', /Save their card when they book/.test(out.text) && /50% of the service is charged/.test(out.text), out.text);
check('no page errors', !errs.length, errs.join(' | '));
await br.close();
let fail = 0; for (const x of R) { console.log((x.pass ? 'PASS ' : 'FAIL ') + x.n + (x.pass ? '' : '  ' + x.d)); if (!x.pass) fail++; }
console.log('[' + ENG + '] ' + (fail ? fail + ' FAILED' : 'ALL ' + R.length + ' PASS')); process.exit(fail ? 1 : 0);
