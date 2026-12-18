// Card on file + deposit paid BEFORE booking, on her public booking link (2026-12-16).
//   node scratchpad/test-booking-card-on-file.mjs          (Chromium)
//   SC_WEBKIT=/tmp/pw-webkit bash scratchpad/run-in-safari.sh scratchpad/test-booking-card-on-file.mjs
// Ashley: "we should make it so that they cannot book until the deposit is paid, not after".
// Christa: "have them put their card in when they book, just to have it on file".
// Part 1 runs the REAL api/book-request.js, lib/booking.js, lib/booking-pay.js, lib/square.js against a
// fake Square (fetch). Part 2 renders the REAL api/book-page.js and drives it in a browser with a fake
// Square Web Payments SDK. CONTROL=1 makes book-request skip the payment step: part 1 must then FAIL.
import fs from 'fs'; import os from 'os'; import path from 'path';
const V = new URL('../slickchart-vercel', import.meta.url).pathname;
const R = []; const check = (n, pass, d) => R.push({ n, pass: !!pass, d: d || '' });

// ── Part 1: the server ─────────────────────────────────────────────────────────────────────────────
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bkcard-'));
for (const d of ['lib', 'api']) fs.mkdirSync(path.join(root, d), { recursive: true });
fs.writeFileSync(path.join(root, 'package.json'), '{"type":"module"}');
for (const f of ['square.js', 'google-cal.js', 'booking.js', 'booking-pay.js', 'biz-info.js']) fs.copyFileSync(path.join(V, 'lib', f), path.join(root, 'lib', f));
let brSrc = fs.readFileSync(path.join(V, 'api', 'book-request.js'), 'utf8');
if (process.env.CONTROL) brSrc = brSrc.replace('if (depositAmount > 0 || cfg.cardOnFile) {', 'if (false) {');
fs.writeFileSync(path.join(root, 'api', 'book-request.js'), brSrc);
let csSrc = fs.readFileSync(path.join(V, 'api', 'client-submit.js'), 'utf8');
if (process.env.CONTROL) csSrc = csSrc.replace('if ((dep && dep.amount > 0) || cardOnFile) {', 'if (false) {');
fs.writeFileSync(path.join(root, 'api', 'client-submit.js'), csSrc);
fs.writeFileSync(path.join(root, 'lib', 'db.js'), `
export const KV = {}; export const EV = globalThis.__EV = [];
export function dbEnabled(){ return true; }
export async function getKVValue(o,k){ return KV[o+'|'+k] ?? null; }
export async function ensureProvidersTable(){} export async function ensureSquareCreateLog(){} export async function logSquareCreate(){}
export function sql(){ return (s, ...v) => { const q = s.join('?');
  if (q.includes('square_connections') && q.includes('SELECT')) return Promise.resolve(v.includes('p1') ? [{provider_id:'p1',access_token:'TOK1',location_id:'L1',merchant_id:'M1',expires_at:null}] : []);
  if (q.includes('client_events')) { const e = EV.find(x => String(v[0]).endsWith('_' + x.key) && x.p === v[1]); return Promise.resolve(e ? [{ payload: e.pl }] : []); }
  return Promise.resolve([]); }; }
`);
fs.writeFileSync(path.join(root, 'lib', 'crypto.js'), 'export const encrypt=x=>x; export const decrypt=x=>x;\n');
fs.writeFileSync(path.join(root, 'lib', 'auth.js'), 'export function verifyToken(){return null;} export async function sessionFromReq(){return null;} export async function isSessionValid(){return false;}\n');
fs.writeFileSync(path.join(root, 'lib', 'consult.js'), "export async function getProviderBySlug(s){ return s==='ash'?{id:'p1',email:'a@x.com',name:'A'}:(s==='bea'?{id:'p2',email:'b@x.com',name:'B'}:null); }\n");
fs.writeFileSync(path.join(root, 'lib', 'booking-alerts.js'), 'export async function alertProvider(){}\n');
fs.writeFileSync(path.join(root, 'lib', 'clients.js'), `const EV = globalThis.__EV;
export async function ensureClientTables(){} export async function upsertClient(){ return {}; }
export async function logEvent(p,c,k,pl,key){ if(key&&EV.some(e=>e.key===key&&e.p===p)) return 'ev_dup'; EV.push({p,c,k,pl,key,via:'app'}); return 'ev'+EV.length; }
export async function getClientByToken(t){ return t==='TOKA'?{id:'c1',provider_id:'p1',name:'Cam Client',email:'cam@x.com',phone:'5555550199'}:(t==='TOKB'?{id:'c9',provider_id:'p2',name:'Bea',email:'bea@x.com'}:null); }
export async function logEventOnce(p,c,k,pl,key){ if(EV.some(e=>e.key===key&&e.p===p)) return {id:key,inserted:false}; EV.push({p,c,k,pl,key}); return {id:key,inserted:true}; }
export function genToken(){ return Math.random().toString(36).slice(2); }
`);
fs.writeFileSync(path.join(root, 'lib', 'email.js'), "export const SENT=globalThis.__SENT=[]; export async function sendEmail(m){SENT.push(m);} export const trustedOrigin=()=>'https://x'; export const bookingGuestEmailHtml=o=>JSON.stringify(o); export const bookingGuestEmailText=o=>String(o.paidLine||''); export const bookingProviderEmailHtml=()=>''; export const bookingProviderEmailText=()=>'';\n");

const SQ = { payments: [], cards: [], links: [], customers: [], tokensUsed: new Set(), decline: false, onFile: [], cardFail: false };
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(url); const p = u.pathname; const body = o.body ? JSON.parse(o.body) : null;
  const ok = (j, st = 200) => ({ ok: st < 300, status: st, text: async () => JSON.stringify(j), json: async () => j });
  if (o.headers && o.headers.Authorization !== 'Bearer TOK1') return ok({ errors: [{ code: 'UNAUTHORIZED' }] }, 401);
  if (p === '/v2/bookings/business-booking-profile') return ok({ errors: [{ code: 'FORBIDDEN' }] }, 403);
  if (p === '/v2/catalog/list') return ok({ objects: [] });
  if (p === '/v2/locations' || p === '/v2/locations/L1') return ok({ locations: [{ id: 'L1', status: 'ACTIVE', currency: 'USD' }], location: { id: 'L1', currency: 'USD' } });
  if (p === '/v2/customers/search') return ok({ customers: [] });
  if (p === '/v2/customers') { SQ.customers.push(body); return ok({ customer: { id: 'CUST1' } }); }
  if (p === '/v2/payments') {
    if (SQ.tokensUsed.has(body.source_id) && !SQ.payments.some(x => x.idempotency_key === body.idempotency_key)) return ok({ errors: [{ code: 'CARD_TOKEN_USED' }] }, 400);
    if (SQ.decline) return ok({ errors: [{ category: 'PAYMENT_METHOD_ERROR', code: 'GENERIC_DECLINE' }], payment: { id: 'PX', status: 'FAILED' } }, 402);
    const prev = SQ.payments.find(x => x.idempotency_key === body.idempotency_key);
    if (!prev) { SQ.payments.push(body); SQ.tokensUsed.add(body.source_id); }
    const i = SQ.payments.indexOf(prev || body);
    return ok({ payment: { id: 'PAY' + (i + 1), status: 'COMPLETED', card_details: { card: { card_brand: 'VISA', last_4: '1111' } } } });
  }
  if (p === '/v2/cards' && (o.method || 'GET') === 'GET') return ok({ cards: SQ.onFile });
  if (p === '/v2/cards') { if (SQ.cardFail) return ok({ errors: [{ code: 'CARD_DECLINED' }] }, 402); SQ.cards.push(body); return ok({ card: { id: 'CARD' + SQ.cards.length, card_brand: 'VISA', last_4: '1111', exp_month: 12, exp_year: 2030 } }); }
  if (p === '/v2/online-checkout/payment-links') { SQ.links.push(body); return ok({ payment_link: { url: 'https://square.link/u/x' } }); }
  if (p === '/v2/bookings/availability/search') return ok({ availabilities: [] });
  return ok({});
};
process.env.SQUARE_APP_ID = 'sandbox-sq0idb-TEST';
const db = await import(path.join(root, 'lib', 'db.js'));
const all = { open: true, start: '09:00', end: '17:00' };
for (const pid of ['p1', 'p2']) db.KV[pid + '|sc_availability'] = JSON.stringify({ sun: all, mon: all, tue: all, wed: all, thu: all, fri: all, sat: all });
const setCfg = (pid, o) => { db.KV[pid + '|sc_booking_page'] = JSON.stringify(Object.assign({ on: true, mode: 'request', leadHours: 0, horizonDays: 60, emailGuest: true, emailMe: false,
  services: [{ name: 'Facial', mins: 60, deposit: 25 }, { name: 'Brow tidy', mins: 30, deposit: 0 }] }, o)); };
const br = (await import(path.join(root, 'api', 'book-request.js'))).default;
const call = async (body) => { let st = 0, out = null; await br({ method: 'POST', headers: { 'x-real-ip': '9.9.9.' + Math.floor(Math.random() * 250) }, body },
  { status(s) { st = s; return this; }, json(x) { out = x; return this; }, setHeader() {} }); return { st, out }; };
const DAY = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
const base = (o) => Object.assign({ slug: 'ash', name: 'Ann One', email: 'ann@x.com', phone: '5555550100', service: 'Facial', date: DAY, time: '10:00 AM' }, o);
const EV = db.EV;

setCfg('p1', { depositOn: true, depositAmount: 25 });
let r = await call(base({}));
check('deposit: no card -> refused, nothing booked', r.st === 402 && r.out.code === 'needcard' && EV.length === 0 && SQ.payments.length === 0, JSON.stringify(r));
SQ.decline = true;
r = await call(base({ cardToken: 'cnon:A' }));
check('deposit: declined card -> refused with a plain reason, nothing booked', r.st === 402 && /declined/i.test(r.out.error) && EV.length === 0, JSON.stringify(r));
SQ.decline = false;
r = await call(base({ cardToken: 'cnon:B' }));
const pay1 = SQ.payments[0] || {};
check('deposit: paid first, then booked', r.st === 200 && r.out.ok && EV.length === 1 && SQ.payments.length === 1, JSON.stringify(r));
check('deposit: $25 charged in cents, her location, the one-time token, with a customer', pay1.amount_money && pay1.amount_money.amount === 2500 && pay1.amount_money.currency === 'USD' && pay1.location_id === 'L1' && pay1.source_id === 'cnon:B' && pay1.customer_id === 'CUST1' && pay1.autocomplete === true, JSON.stringify(pay1));
check('deposit: Square limits kept (idempotency <= 45, note <= 500, reference <= 40)', pay1.idempotency_key && pay1.idempotency_key.length <= 45 && pay1.note.length <= 500 && pay1.reference_id.length <= 40, JSON.stringify(pay1));
check('deposit: no pay-later link made', SQ.links.length === 0 && !r.out.depositUrl);
check('deposit: page and email say it is paid', r.out.depositPaid === 25 && /deposit is paid/.test(r.out.depositLabel) && /deposit is paid/.test(globalThis.__SENT.map(m => m.text).join(' ')), JSON.stringify(r.out));
const ev1 = EV[0] && EV[0].pl;
check('deposit: her request records what was paid, the payment and their Square customer', ev1 && ev1.depositPaid === 25 && ev1.depositPaymentId === 'PAY1' && ev1.squareCustomerId === 'CUST1' && ev1.depositAmount === 25, JSON.stringify(ev1));
r = await call(base({ cardToken: 'cnon:C' }));
check('deposit: a retry of the same booking never charges twice', r.st === 200 && SQ.payments.length === 1 && EV.length === 1 && r.out.depositPaid === 25, JSON.stringify(r) + ' payments=' + SQ.payments.length);
r = await call(base({ service: 'Brow tidy', time: '11:00 AM' }));
check('no deposit, no card on file: books with no card at all', r.st === 200 && r.out.ok && SQ.payments.length === 1, JSON.stringify(r));

setCfg('p1', { cardOnFile: true, depositOn: true, cardPolicy: '50% of the service is charged for a no-show.' });
r = await call(base({ email: 'bo@x.com', service: 'Brow tidy', time: '1:00 PM' }));
check('card on file: no card -> refused', r.st === 402 && r.out.code === 'needcard', JSON.stringify(r));
r = await call(base({ email: 'bo@x.com', service: 'Brow tidy', time: '1:00 PM', cardToken: 'cnon:D' }));
check('card on file: not saved without their yes', r.st === 400 && r.out.code === 'consent' && SQ.cards.length === 0, JSON.stringify(r));
const nEv = EV.length;
r = await call(base({ email: 'bo@x.com', service: 'Brow tidy', time: '1:00 PM', cardToken: 'cnon:D', cardConsent: true, cardInfo: { last4: '1111', expMonth: 12, expYear: 2030 } }));
const c1 = SQ.cards[0] || {};
check('card on file: saved from the token to their customer, nothing charged', r.st === 200 && SQ.cards.length === 1 && c1.source_id === 'cnon:D' && c1.card.customer_id === 'CUST1' && SQ.payments.length === 1, JSON.stringify(r) + JSON.stringify(c1));
check('card on file: her request shows the card, and they are told with her policy', EV.length === nEv + 1 && EV[EV.length - 1].pl.card && EV[EV.length - 1].pl.card.last4 === '1111' && EV[EV.length - 1].pl.card.saved === true && /ending 1111 is saved on file\. 50% of the service/.test(r.out.cardLine), JSON.stringify(r.out));
r = await call(base({ email: 'cy@x.com', time: '2:00 PM', cardToken: 'cnon:E', cardConsent: true }));
const pay2 = SQ.payments[1] || {}, c2 = SQ.cards[1] || {};
check('deposit + card on file: charged once, card saved FROM the payment (token is single-use)', r.st === 200 && SQ.payments.length === 2 && pay2.source_id === 'cnon:E' && SQ.cards.length === 2 && c2.source_id === 'PAY2', JSON.stringify(c2));
SQ.onFile = [{ id: 'CARDOLD', enabled: true, last_4: '4242', exp_month: 1, exp_year: 2031, card_brand: 'VISA' }];
r = await call(base({ email: 'bo@x.com', service: 'Brow tidy', time: '3:00 PM', cardToken: 'cnon:F', cardConsent: true, cardInfo: { last4: '4242', expMonth: 1, expYear: 2031 } }));
check('a card they already have on file is not saved twice', r.st === 200 && SQ.cards.length === 2 && EV[EV.length - 1].pl.card.last4 === '4242', JSON.stringify(r.out));
SQ.onFile = []; SQ.cardFail = true;
r = await call(base({ email: 'dee@x.com', service: 'Brow tidy', time: '4:00 PM', cardToken: 'cnon:G', cardConsent: true }));
check('card on file: a card Square refuses books nothing', r.st === 402 && !EV.some(e => e.pl && e.pl.time === '4:00 PM'), JSON.stringify(r));
r = await call(base({ email: 'eve@x.com', time: '4:00 PM', cardToken: 'cnon:H', cardConsent: true }));
check('deposit paid but the card would not save: the paid booking still stands', r.st === 200 && EV.some(e => e.pl && e.pl.time === '4:00 PM' && e.pl.depositPaid === 25), JSON.stringify(r));
SQ.cardFail = false;

// Another provider with no Square: her link is untouched (no card asked, never p1's Square).
setCfg('p2', { cardOnFile: true, depositOn: true, depositAmount: 25 });
const before = SQ.payments.length;
r = await call(base({ slug: 'bea', email: 'zed@x.com' }));
check('no Square: card on file and deposits do not block her bookings, and nothing reaches another Square', r.st === 200 && r.out.ok && SQ.payments.length === before, JSON.stringify(r));

// Card testers: one person gets a few tries, then a wait.
{ const codes = [];
  for (let i = 0; i < 6; i++) { let st = 0, out = null; SQ.decline = true;
    await br({ method: 'POST', headers: { 'x-real-ip': '7.7.7.7' }, body: base({ email: 'ct' + i + '@x.com', cardToken: 'cnon:ct' + i, cardConsent: true }) }, { status(x) { st = x; return this; }, json(x) { out = x; return this; }, setHeader() {} });
    codes.push(st); await new Promise(r => setTimeout(r, 10)); }
  SQ.decline = false;
  check('card tries are limited per person (5, then a wait)', codes.slice(0, 5).every(c => c === 402) && codes[5] === 429, JSON.stringify(codes)); }

// The client's OWN app (api/client-submit): the same rule, by their link token.
{ const cs = (await import(path.join(root, 'api', 'client-submit.js'))).default;
  const csCall = async (t, payload) => { let st = 0, out = null; await cs({ method: 'POST', body: { t, kind: 'booking', payload } }, { status(x) { st = x; return this; }, json(x) { out = x; return this; }, setHeader() {} }); return { st, out }; };
  setCfg('p1', { depositOn: true, depositAmount: 25 });
  const nP = SQ.payments.length, nE = EV.length;
  let q = await csCall('TOKA', { treatment: 'Facial', date: DAY, time: '10:00 AM', _idem: 'k1' });
  check('client app: deposit due, no card -> refused, nothing sent to her', q.st === 402 && q.out.code === 'needcard' && EV.length === nE, JSON.stringify(q));
  SQ.decline = true;
  q = await csCall('TOKA', { treatment: 'Facial', date: DAY, time: '10:00 AM', _idem: 'k2', cardToken: 'cnon:CA' });
  SQ.decline = false;
  check('client app: declined -> refused with the reason, nothing sent', q.st === 402 && /declined/i.test(q.out.error) && EV.length === nE, JSON.stringify(q));
  q = await csCall('TOKA', { treatment: 'Facial', date: DAY, time: '10:00 AM', _idem: 'k3', cardToken: 'cnon:CB', cardInfo: { last4: '1111' } });
  const evA = EV[EV.length - 1];
  check('client app: paid, then her request lands', q.st === 200 && q.out.depositPaid === 25 && !q.out.depositUrl && SQ.payments.length === nP + 1 && SQ.payments[nP].amount_money.amount === 2500, JSON.stringify(q.out));
  check('client app: the card token is never stored with the request', evA && !('cardToken' in evA.pl) && !('cardInfo' in evA.pl) && !JSON.stringify(evA.pl).includes('cnon:'), JSON.stringify(evA && evA.pl));
  check('client app: her request carries the paid deposit and their Square customer', evA.pl.depositPaid === 25 && evA.pl.depositPaymentId && evA.pl.squareCustomerId === 'CUST1', JSON.stringify(evA.pl));
  q = await csCall('TOKA', { treatment: 'Facial', date: DAY, time: '10:00 AM', _idem: 'k3', cardToken: 'cnon:CC' });
  check('client app: a retry of the same request never charges twice', q.st === 200 && SQ.payments.length === nP + 1, JSON.stringify(q.out));
  setCfg('p1', { cardOnFile: true, depositOn: true, cardPolicy: 'No-shows pay 50%.' });
  q = await csCall('TOKA', { treatment: 'Brow tidy', date: DAY, time: '2:00 PM', _idem: 'k4', cardToken: 'cnon:CD' });
  check('client app: card on file needs their yes', q.st === 402 && q.out.code === 'consent', JSON.stringify(q));
  const nC = SQ.cards.length;
  q = await csCall('TOKA', { treatment: 'Brow tidy', date: DAY, time: '2:00 PM', _idem: 'k5', cardToken: 'cnon:CE', cardConsent: true });
  check('client app: card saved, her policy told', q.st === 200 && SQ.cards.length === nC + 1 && /ending 1111 is saved on file\. No-shows pay 50%/.test(q.out.cardLine || ''), JSON.stringify(q.out));
  setCfg('p2', { cardOnFile: true, depositOn: true, depositAmount: 25 });
  q = await csCall('TOKB', { treatment: 'Facial', date: DAY, time: '10:00 AM', _idem: 'k6' });
  check('client app: a provider with no Square is never blocked', q.st === 200 && q.out.ok, JSON.stringify(q));
  setCfg('p1', {});
  q = await csCall('TOKA', { kind: 'x', treatment: 'Brow tidy', date: DAY, time: '3:00 PM', _idem: 'k7' });
  check('client app: no deposit, no card on file -> sends as before', q.st === 200 && q.out.ok, JSON.stringify(q)); }

// Card entry not configured on this deployment: the old pay-after link, as before.
delete process.env.SQUARE_APP_ID;
setCfg('p1', { depositOn: true, depositAmount: 25 });
r = await call(base({ email: 'fay@x.com', time: '9:00 AM' }));
check('no card entry available: falls back to the deposit link after booking', r.st === 200 && /^https:\/\/square\.link/.test(r.out.depositUrl), JSON.stringify(r.out));
process.env.SQUARE_APP_ID = 'sandbox-sq0idb-TEST';

let ENG = 'server only';
if (!process.env.SERVER_ONLY) {
// ── Part 2: the page ───────────────────────────────────────────────────────────────────────────────
async function render(cfgExtra, withPay = true) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bkcardpg-')); fs.mkdirSync(d + '/api'); fs.mkdirSync(d + '/lib');
  for (const f of ['api/book-page.js', 'lib/public-brand.js', 'lib/booking.js', 'lib/booking-pay.js', 'lib/biz-info.js']) fs.copyFileSync(V + '/' + f, d + '/' + f);
  fs.writeFileSync(d + '/package.json', '{"type":"module"}');
  const day = { open: true, start: '09:00', end: '17:00' };
  const kv = { sc_availability: JSON.stringify({ sun: day, mon: day, tue: day, wed: day, thu: day, fri: day, sat: day }),
    sc_booking_page: JSON.stringify(Object.assign({ on: true, mode: 'request', leadHours: 0, horizonDays: 30, services: [
      { name: 'Facial', mins: 60, deposit: 25 }, { name: 'Brow tidy', mins: 30, deposit: 0, fu: { n: 1, svc: 'Brow tidy', minW: 4, maxW: 6 } }] }, cfgExtra)) };
  fs.writeFileSync(d + '/lib/db.js', `const KV=${JSON.stringify(kv)}; export const dbEnabled=()=>true; export async function getKVValue(p,k){return KV[k]||null;} export const sql=()=>async()=>[]; export async function logSquareCreate(){}`);
  fs.writeFileSync(d + '/lib/consult.js', 'export async function getProviderBySlug(s){return {id:"p1",name:"Glow & Co"};}');
  const nulls = ['listBookableServices', 'getSquareBookingProfile', 'parseDepositMention', 'matchSquareService', 'resolveLocationTz', 'zonedDayRange', 'zonedDateKey', 'zonedMinutes', 'zonedWallToUtc'];
  fs.writeFileSync(d + '/lib/square.js', nulls.map(n => `export async function ${n}(){return null;}`).join('\n') + `
export async function getConnection(){ return ${withPay ? "{token:'T',locationId:'L1'}" : 'null'}; }
export async function squareFetch(){ return {}; } export async function resolveLocationId(){ return 'L1'; } export async function resolveLocationCurrency(){ return 'USD'; }
export function squareConfig(){ return { env: 'sandbox' }; } export function squareIdemKey(k){ return String(k||'').slice(0,45); }`);
  fs.writeFileSync(d + '/lib/google-cal.js', 'export async function getGoogleConnection(){return null;} export async function googleBusyMinutes(){return null;}');
  const mod = await import(d + '/api/book-page.js');
  let html = ''; const res = { setHeader() {}, status() { return res; }, send(b) { html = b; }, end(b) { html = b || html; } };
  await mod.default({ query: { slug: 'glow', book: '1' }, headers: {} }, res);
  return html;
}
const FAKE_SDK = `window.__n=0;window.Square={payments:function(a,l){window.__sq={a:a,l:l};return {card:function(){return Promise.resolve({
  attach:function(sel){document.querySelector(sel).innerHTML='<div id="fakecard">card box</div>';return Promise.resolve();},
  tokenize:function(vd){window.__vd=vd;if(window.__bad)return Promise.resolve({status:'Invalid',errors:[{message:'Card number is not valid.'}]});
    window.__n++;return Promise.resolve({status:'OK',token:'cnon:t'+window.__n,details:{card:{last4:'1111',expMonth:12,expYear:2030,brand:'VISA'}}});}});}};}};`;
const pw = (await import('/opt/node22/lib/node_modules/playwright/index.js')).default;
const browser = await pw.chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
ENG = browser.browserType().name();
async function open(html, reply) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const posts = []; let sdkLoads = 0;
  await p.route('https://sandbox.web.squarecdn.com/**', r => { sdkLoads++; return r.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE_SDK }); });
  await p.route('https://web.squarecdn.com/**', r => r.fulfill({ status: 500, body: '' }));
  await p.route('**/api/book-request**', r => { const j = JSON.parse(r.request().postData()); posts.push(j); const out = reply(j, posts.length);
    return r.fulfill({ status: out.st || 200, contentType: 'application/json', body: JSON.stringify(out.body) }); });
  await p.route('**/api/book-slots**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"slots":["10:00 AM","11:00 AM"]}' }));
  await p.route('http://glow.test/**', r => r.request().url().includes('/api/') ? r.fallback() : r.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await p.goto('http://glow.test/book/glow?book=1'); await p.waitForTimeout(600);
  await p.fill('#f-name', 'Jo Test'); await p.fill('#f-email', 'jo@ex.com'); await p.fill('#f-phone', '5550001111');
  return { p, ctx, errs, posts, sdk: () => sdkLoads };
}
const okReply = (paid, card) => (j) => ({ body: { ok: true, confirmed: false, when: j.date + ' at ' + j.time, treatment: j.service, depositUrl: '', depositLabel: paid ? 'Your $25 deposit is paid.' : '', depositPaid: paid ? 25 : 0, cardLine: card ? 'Your card ending 1111 is saved on file. 50% of the service is charged for a no-show.' : '' } });

// A. Deposit service, request mode.
let html = await render({ depositOn: true });
let s = await open(html, okReply(true, false));
let t = await s.p.evaluate(() => ({ dep: document.getElementById('depnote').innerText, btn: document.getElementById('go').innerText, box: document.getElementById('paybox').style.display, consent: !!document.getElementById('f-consent'), card: !!document.getElementById('fakecard') }));
check('page: deposit is paid with the card, and refunded if she cannot fit them in', /\$25 deposit, paid with your card/.test(t.dep) && /refunded/.test(t.dep), t.dep);
check('page: the button says it pays first', t.btn === 'Pay $25 deposit and request', t.btn);
check('page: Square card box shows; no save-card box when she has not asked for one', t.box === '' && t.card && !t.consent, JSON.stringify(t));
await s.p.fill('#f-time', '10:00'); await s.p.click('#go'); await s.p.waitForTimeout(500);
let vd = await s.p.evaluate(() => window.__vd);
check('page: tokenized to CHARGE $25.00 USD with their name and email, customer-initiated', vd && vd.intent === 'CHARGE' && vd.amount === '25.00' && vd.currencyCode === 'USD' && vd.billingContact.givenName === 'Jo' && vd.billingContact.email === 'jo@ex.com' && vd.customerInitiated === true && vd.sellerKeyedIn === false, JSON.stringify(vd));
check('page: the token (never a card number) goes with the booking', s.posts.length === 1 && s.posts[0].cardToken === 'cnon:t1' && !JSON.stringify(s.posts[0]).includes('4111'), JSON.stringify(s.posts[0]));
let done = await s.p.evaluate(() => document.body.innerText);
check('page: end screen says the deposit is paid', /Your \$25 deposit is paid/.test(done) && !/Pay the deposit/.test(done), done.slice(0, 300));
check('page: own Square app id and location used', (await s.p.evaluate(() => window.__sq)).a === 'sandbox-sq0idb-TEST' && (await s.p.evaluate(() => window.__sq)).l === 'L1');
check('page A: no errors', !s.errs.length, s.errs.join('; ')); await s.ctx.close();

// B. The card box says no: nothing is sent.
s = await open(html, okReply(true, false));
await s.p.evaluate(() => { window.__bad = true; }); await s.p.waitForTimeout(200);
await s.p.evaluate(() => { window.__bad = true; });
await s.p.fill('#f-time', '10:00'); await s.p.click('#go'); await s.p.waitForTimeout(400);
t = await s.p.evaluate(() => ({ err: document.getElementById('err').innerText, dis: document.getElementById('go').disabled }));
check('page: a bad card shows Square\'s reason and sends nothing', /not valid/.test(t.err) && s.posts.length === 0 && !t.dis, JSON.stringify(t));
await s.ctx.close();

// C. Square declines on the server: they stay on the form to try again.
s = await open(html, () => ({ st: 402, body: { error: 'Your card was declined. Please try another card.', code: 'GENERIC_DECLINE' } }));
await s.p.fill('#f-time', '10:00'); await s.p.click('#go'); await s.p.waitForTimeout(500);
t = await s.p.evaluate(() => ({ err: document.getElementById('err').innerText, btn: document.getElementById('go').innerText, form: !!document.getElementById('form') }));
check('page: a declined card keeps them on the form with the reason, button back', /declined/.test(t.err) && t.form && t.btn === 'Pay $25 deposit and request', JSON.stringify(t));
await s.ctx.close();

// D. Card on file, no deposit, instant mode, follow-up visit.
html = await render({ cardOnFile: true, cardPolicy: '50% of the service is charged for a no-show.', mode: 'instant' });
s = await open(html, okReply(false, true));
await s.p.selectOption('#f-svc', 'Brow tidy'); await s.p.waitForTimeout(300);
t = await s.p.evaluate(() => ({ lbl: (document.getElementById('f-consent') || {}).parentNode ? document.getElementById('f-consent').parentNode.innerText : '', btn: document.getElementById('go').innerText, box: document.getElementById('paybox').style.display }));
check('page: card on file asks their yes, with her business and her policy', /Save my card on file with Glow &amp; Co|Save my card on file with Glow & Co/.test(t.lbl) && /50% of the service is charged for a no-show/.test(t.lbl) && t.box === '', JSON.stringify(t));
check('page: no deposit -> the button is the usual one', t.btn === 'Book this time', t.btn);
await s.p.waitForSelector('.slot'); await s.p.click('.slot >> nth=0'); await s.p.click('#go'); await s.p.waitForTimeout(400);
t = await s.p.evaluate(() => ({ err: document.getElementById('err').innerText, vd: window.__vd }));
check('page: without the tick nothing is tokenized or sent', /tick the box/.test(t.err) && !t.vd && s.posts.length === 0, JSON.stringify(t));
await s.p.check('#f-consent'); await s.p.click('#go'); await s.p.waitForTimeout(500);
vd = await s.p.evaluate(() => window.__vd);
check('page: card saved with intent STORE, no amount', vd && vd.intent === 'STORE' && !vd.amount, JSON.stringify(vd));
check('page: their yes and the card details go with it', s.posts[0] && s.posts[0].cardConsent === true && s.posts[0].cardInfo.last4 === '1111' && s.posts[0].cardToken === 'cnon:t1', JSON.stringify(s.posts[0]));
const h1 = await s.p.evaluate(() => document.querySelector('#form h1') && document.querySelector('#form h1').innerText);
check('page: follow-up step next, the card box still there', /follow-up/.test(h1 || '') && await s.p.evaluate(() => !!document.getElementById('fakecard') && document.getElementById('paybox').style.display === ''), h1);
await s.p.waitForSelector('.slot'); await s.p.click('.slot >> nth=0'); await s.p.click('#go'); await s.p.waitForTimeout(500);
check('page: the follow-up sends a NEW token (Square tokens are single-use)', s.posts.length === 2 && s.posts[1].cardToken === 'cnon:t2', JSON.stringify(s.posts.map(x => x.cardToken)));
done = await s.p.evaluate(() => document.body.innerText);
check('page: end screen says the card is saved, with her policy', /card ending 1111 is saved on file\. 50%/.test(done), done.slice(0, 400));
check('page D: no errors', !s.errs.length, s.errs.join('; ')); await s.ctx.close();

// E. Card on file AND a deposit.
html = await render({ cardOnFile: true, depositOn: true, cardPolicy: 'x', mode: 'instant' });
s = await open(html, okReply(true, true));
await s.p.waitForSelector('.slot'); await s.p.check('#f-consent'); await s.p.click('.slot >> nth=0');
t = await s.p.evaluate(() => document.getElementById('go').innerText);
await s.p.click('#go'); await s.p.waitForTimeout(500);
vd = await s.p.evaluate(() => window.__vd);
check('page: deposit + card -> CHARGE_AND_STORE $25.00, "Pay $25 deposit and book"', t === 'Pay $25 deposit and book' && vd && vd.intent === 'CHARGE_AND_STORE' && vd.amount === '25.00', t + ' ' + JSON.stringify(vd));
await s.ctx.close();

// F. Her Square cannot take a card here: the page is exactly as before, and Square's script never loads.
html = await render({ depositOn: true, cardOnFile: true }, false);
s = await open(html, () => ({ body: { ok: true, confirmed: false, when: 'x', depositUrl: 'https://square.link/u/abc', depositLabel: 'A $25 deposit holds this appointment.' } }));
t = await s.p.evaluate(() => ({ dep: document.getElementById('depnote').innerText, box: document.getElementById('paybox').style.display, btn: document.getElementById('go').innerText }));
check('page: no Square -> old wording, no card box, usual button', /link to pay it/.test(t.dep) && t.box === 'none' && t.btn === 'Request this time', JSON.stringify(t));
await s.p.fill('#f-time', '10:00'); await s.p.click('#go'); await s.p.waitForTimeout(500);
check('page: no Square -> booking sent without a card, pay link shown after', s.posts.length === 1 && !s.posts[0].cardToken && /Pay the deposit/.test(await s.p.evaluate(() => document.body.innerText)) && s.sdk() === 0);
await s.ctx.close();

// G. Their details can't inject markup through her policy text.
html = await render({ cardOnFile: true, cardPolicy: '<img src=x onerror="window.__x=1">No-shows pay 50%' });
s = await open(html, okReply(false, true));
await s.p.selectOption('#f-svc', 'Brow tidy'); await s.p.waitForTimeout(300);
check('page: her policy is shown as text', await s.p.evaluate(() => !window.__x && !document.querySelector('#paybox img') && /No-shows pay 50%/.test(document.getElementById('paybox').innerText)));
await s.ctx.close();
await browser.close();

}
const failed = R.filter(x => !x.pass);
for (const x of R) console.log((x.pass ? 'PASS ' : 'FAIL ') + x.n + (x.pass ? '' : '  -- ' + x.d));
console.log(failed.length ? (failed.length + ' FAILED of ' + R.length) : ('ALL ' + R.length + ' PASS') + ' (' + ENG + ')');
process.exit(failed.length ? 1 : 0);
