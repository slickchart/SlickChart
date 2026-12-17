// The client app's own booking screen pays the deposit / saves the card FIRST (2026-12-16).
//   node scratchpad/test-client-app-card.mjs        (serves the repo files through page.route, no server)
//   SC_WEBKIT=/tmp/pw-webkit bash scratchpad/run-in-safari.sh scratchpad/test-client-app-card.mjs
// Ashley: "we should make it so that they cannot book until the deposit is paid, not after".
// A fake Square Web Payments SDK stands in for Square's script.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs'; import path from 'path';
const V = new URL('../slickchart-vercel', import.meta.url).pathname;
const b = await pw.chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
const ENG = b.browserType().name();
const R = []; const check = (n, pass, d) => R.push({ n, pass: !!pass, d: d || '' });
const TYPES = { html: 'text/html', js: 'application/javascript', css: 'text/css', woff2: 'font/woff2', png: 'image/png', json: 'application/json', webmanifest: 'application/manifest+json', svg: 'image/svg+xml' };
const FAKE_SDK = `window.__n=0;window.Square={payments:function(a,l){window.__sq={a:a,l:l};return {card:function(){return Promise.resolve({
  attach:function(el){(typeof el==='string'?document.querySelector(el):el).innerHTML='<div id="fakecard">card box</div>';return Promise.resolve();},
  tokenize:function(vd){window.__vd=vd;if(window.__bad)return Promise.resolve({status:'Invalid',errors:[{message:'Card number is not valid.'}]});
    window.__n++;return Promise.resolve({status:'OK',token:'cnon:t'+window.__n,details:{card:{last4:'1111',expMonth:12,expYear:2030,brand:'VISA'}}});}});}};}};`;
const DAYS = {}; ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].forEach(d => DAYS[d] = { open: true, start: '09:00', end: '17:00' });
async function open(pay, reply, vp) {
  const p = await b.newPage({ viewport: vp || { width: 390, height: 844 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route(/^http:\/\/localhost:8899\/(?!api\/).*/, async r => {
    const u = new URL(r.request().url()); const f = path.join(V, decodeURIComponent(u.pathname));
    if (!f.startsWith(V) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: '' });
    await r.fulfill({ status: 200, contentType: TYPES[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  let sdk = 0;
  await p.route('https://sandbox.web.squarecdn.com/**', r => { sdk++; return r.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE_SDK }); });
  const posts = [];
  await p.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await p.route('**/api/client-data*', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, client: { id: 'c1', name: 'Cam Client', email: 'c@x.com', data: Object.assign({
    providerName: 'Glow & Co', providerFirst: 'Ashley', studio: 'Glow & Co', services: ['Facial', 'Brow tidy'], serviceDeposits: { Facial: 25 }, availability: DAYS }, pay ? { bookingPay: pay } : {}) } }) }));
  await p.route('**/api/client-availability*', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, slots: ['10:00 AM', '11:00 AM'], openDays: Object.keys(DAYS) }) }));
  await p.route('**/api/client-submit', async r => { const j = JSON.parse(r.request().postData() || '{}'); if (j.kind !== 'booking') return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    posts.push(j.payload); const o = reply(j.payload, posts.length); await r.fulfill({ status: o.st || 200, contentType: 'application/json', body: JSON.stringify(o.body) }); });
  await p.goto('http://localhost:8899/slickchart-client.html?c=TOK', { waitUntil: 'load' });
  await p.waitForTimeout(2500);
  return { p, errs, posts, sdk: () => sdk };
}
const pick = async (p, svc) => {
  await p.evaluate((svc) => { rebookState.treatment = svc; rebookState.date = null; rebookState.time = null; nav('rebook'); }, svc); await p.waitForTimeout(600);
  await p.evaluate(() => { const d = [...document.querySelectorAll('#rebook-cal .cal-day')].find(x => !x.disabled); d.click(); }); await p.waitForTimeout(600);
  await p.evaluate(() => { document.querySelector('#rebook-times .time-btn').click(); }); await p.waitForTimeout(200);
};
const PAY = { appId: 'sandbox-sq0idb-TEST', locationId: 'L1', env: 'sandbox', currency: 'USD', card: false, policy: '' };
const paidReply = (pl) => ({ body: { ok: true, id: 'e1', depositAmount: 25, depositPaid: 25, depositLabel: 'Your $25 deposit is paid.', depositUrl: '' } });

// A. Deposit, pay first.
let s = await open(PAY, paidReply);
await pick(s.p, 'Facial');
let t = await s.p.evaluate(() => ({ dep: document.getElementById('rebook-dep').innerText, btn: document.getElementById('rebook-go').innerText, card: !!document.getElementById('fakecard'), consent: !!document.getElementById('rb-consent') }));
check('client: deposit is paid with the card when they send, refunded if she cannot fit them', /paid with your card when you send this/.test(t.dep) && /refunded/.test(t.dep), t.dep);
check('client: the button says it pays first', /Pay \$25 deposit and send request/.test(t.btn), t.btn);
check('client: Square card box shows, no save-card box', t.card && !t.consent, JSON.stringify(t));
await s.p.click('#rebook-go'); await s.p.waitForTimeout(1200);
let vd = await s.p.evaluate(() => window.__vd);
check('client: tokenized CHARGE $25.00 with their name, customer-initiated', vd && vd.intent === 'CHARGE' && vd.amount === '25.00' && vd.billingContact.givenName === 'Cam' && vd.customerInitiated === true, JSON.stringify(vd));
check('client: the token goes with the request', s.posts.length === 1 && s.posts[0].cardToken === 'cnon:t1' && s.posts[0].treatment === 'Facial', JSON.stringify(s.posts[0]));
t = await s.p.evaluate(() => ({ paid: (document.getElementById('rebook-paid') || {}).innerText || '', pay: !!document.querySelector('#rebook-deposit a'), sent: document.body.innerText.includes('Request sent') }));
check('client: sent screen says the deposit is paid, no Pay button', t.sent && /\$25 deposit is paid/.test(t.paid) && !t.pay, JSON.stringify(t));
{ const sq = await s.p.evaluate(() => window.__sq); check('client: own Square app id and location', sq && sq.l === 'L1', JSON.stringify(sq)); }
// No deposit on this one, no card on file: sends with no card at all.
await pick(s.p, 'Brow tidy');
t = await s.p.evaluate(() => ({ box: !!document.getElementById('rb-card-box'), btn: document.getElementById('rebook-go').innerText }));
check('client: a service with no deposit shows no card box', !t.box && /Send request to /.test(t.btn), JSON.stringify(t));
await s.p.click('#rebook-go'); await s.p.waitForTimeout(1000);
check('client: ...and sends without a card', s.posts.length === 2 && !s.posts[1].cardToken, JSON.stringify(s.posts[1]));
check('client A: no errors', !s.errs.length, s.errs.join(' | ')); await s.p.close();

// B. Declined by Square: back on the form with the reason, nothing marked sent.
s = await open(PAY, () => ({ st: 402, body: { error: 'Your card was declined. Please try another card.', code: 'GENERIC_DECLINE' } }));
await pick(s.p, 'Facial'); await s.p.click('#rebook-go'); await s.p.waitForTimeout(1500);
t = await s.p.evaluate(() => ({ msg: (document.getElementById('rb-card-msg') || {}).innerText || '', sent: document.body.innerText.includes('Request sent'), form: !!document.getElementById('rebook-go') }));
check('client: a declined card returns to the form with the reason, not "sent"', /declined/.test(t.msg) && !t.sent && t.form && s.posts.length === 1, JSON.stringify(t) + ' posts=' + s.posts.length);
// A bad card in the box: nothing is sent.
await s.p.evaluate(() => { window.__bad = true; });
await s.p.evaluate(() => { const d = [...document.querySelectorAll('#rebook-cal .cal-day')].find(x => !x.disabled); d.click(); }); await s.p.waitForTimeout(500);
await s.p.evaluate(() => { document.querySelector('#rebook-times .time-btn').click(); });
await s.p.click('#rebook-go'); await s.p.waitForTimeout(600);
t = await s.p.evaluate(() => ({ msg: (document.getElementById('rb-card-msg') || {}).innerText || '', dis: document.getElementById('rebook-go').disabled }));
check('client: a bad card shows Square\'s reason and sends nothing', /not valid/.test(t.msg) && s.posts.length === 1 && !t.dis, JSON.stringify(t));
await s.p.close();

// C. Card on file with her policy: needs the tick, then STORE (or CHARGE_AND_STORE with a deposit).
s = await open(Object.assign({}, PAY, { card: true, policy: 'No-shows pay 50% of the service.' }), (pl) => ({ body: { ok: true, id: 'e2', cardLine: 'Your card ending 1111 is saved on file. No-shows pay 50% of the service.' } }));
await pick(s.p, 'Brow tidy');
t = await s.p.evaluate(() => ({ lbl: document.getElementById('rb-consent') ? document.getElementById('rb-consent').parentNode.innerText : '', btn: document.getElementById('rebook-go').innerText }));
check('client: card on file asks their yes with her studio and policy', /Save my card on file with Glow & Co through Square\. No-shows pay 50%/.test(t.lbl), t.lbl);
await s.p.click('#rebook-go'); await s.p.waitForTimeout(500);
check('client: without the tick nothing is tokenized or sent', !(await s.p.evaluate(() => window.__vd)) && s.posts.length === 0);
await s.p.check('#rb-consent'); await s.p.click('#rebook-go'); await s.p.waitForTimeout(1200);
vd = await s.p.evaluate(() => window.__vd);
check('client: STORE, with their yes and card details sent', vd && vd.intent === 'STORE' && !vd.amount && s.posts[0] && s.posts[0].cardConsent === true && s.posts[0].cardInfo.last4 === '1111', JSON.stringify([vd, s.posts[0]]));
check('client: sent screen says the card is saved', /ending 1111 is saved on file/.test(await s.p.evaluate(() => (document.getElementById('rebook-cardline') || {}).innerText || '')));
await pick(s.p, 'Facial'); await s.p.check('#rb-consent'); await s.p.click('#rebook-go'); await s.p.waitForTimeout(1200);
vd = await s.p.evaluate(() => window.__vd);
check('client: deposit + card on file -> CHARGE_AND_STORE $25.00', vd && vd.intent === 'CHARGE_AND_STORE' && vd.amount === '25.00', JSON.stringify(vd));
check('client C: no errors', !s.errs.length, s.errs.join(' | '));
// The "suggested time" banner path: no card box yet -> the form opens to finish, nothing sent.
const before = s.posts.length;
await s.p.evaluate(() => { nav('home'); }); await s.p.waitForTimeout(400);
await s.p.evaluate(() => { rebookState = { treatment: 'Facial', date: rebookState.date, time: '10:00 AM', note: '' }; submitRebook(); }); await s.p.waitForTimeout(800);
check('client: accepting a suggested time opens the card form instead of sending unpaid', s.posts.length === before && await s.p.evaluate(() => !!document.getElementById('rb-card-box')));
await s.p.close();

// D. Her Square cannot take a card here: exactly as before, Square's script never loads.
s = await open(null, () => ({ body: { ok: true, id: 'e3', depositAmount: 25, depositUrl: 'https://square.link/u/abc', depositLabel: 'A $25 deposit holds this appointment.' } }));
await pick(s.p, 'Facial');
t = await s.p.evaluate(() => ({ dep: document.getElementById('rebook-dep').innerText, box: !!document.getElementById('rb-card-box') }));
check('client: no card entry -> old wording, no card box', /pay it right after you send this/.test(t.dep) && !t.box, JSON.stringify(t));
await s.p.click('#rebook-go'); await s.p.waitForTimeout(1200);
check('client: no card entry -> sent, Pay link after, SDK never loaded', s.posts.length === 1 && !s.posts[0].cardToken && await s.p.evaluate(() => !!document.querySelector('#rebook-deposit a')) && s.sdk() === 0);
await s.p.close();

// E. Computer width: nothing runs off the side.
s = await open(Object.assign({}, PAY, { card: true, policy: 'x' }), paidReply, { width: 1280, height: 900 });
await pick(s.p, 'Facial');
t = await s.p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
check('client: computer width, nothing off the side', t.sw <= t.cw + 1, JSON.stringify(t));
await s.p.close();
await b.close();
let fail = 0; for (const x of R) { console.log((x.pass ? 'PASS ' : 'FAIL ') + x.n + (x.pass ? '' : '  ' + x.d)); if (!x.pass) fail++; }
console.log('[' + ENG + '] ' + (fail ? fail + ' FAILED' : 'ALL ' + R.length + ' PASS')); process.exit(fail ? 1 : 0);
