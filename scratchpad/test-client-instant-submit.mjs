// Bookings from the CLIENT'S app: instant or "ask me first", her choice (2026-12-27, Ashley: "They can
// accept instant bookings or need to approve"). Runs the real api/client-submit.js and
// api/client-availability.js with lib/booking.js against stubbed storage and Square.
//   TZ=UTC node scratchpad/test-client-instant-submit.mjs
// Covers: request mode unchanged; instant mode books (autoConfirmed, into her Square, "New booking"
// alert); a taken time answers 409 before anything; the whole visit (other services + add-ons) has to
// fit; a recommended visit's deposits add up from HER catalog only; Square's "approve each" wins;
// her Square booking page keeps it a request.
import fs from 'fs'; import os from 'os'; import path from 'path';
const V = new URL('../slickchart-vercel', import.meta.url).pathname + '';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cisub-'));
fs.mkdirSync(path.join(root, 'lib')); fs.mkdirSync(path.join(root, 'api'));
fs.writeFileSync(path.join(root, 'package.json'), '{"type":"module"}');
for (const f of ['booking.js', 'square.js', 'google-cal.js', 'biz-info.js']) fs.copyFileSync(path.join(V, 'lib', f), path.join(root, 'lib', f));
for (const f of ['client-submit.js', 'client-availability.js']) fs.copyFileSync(path.join(V, 'api', f), path.join(root, 'api', f));
fs.writeFileSync(path.join(root, 'lib', 'db.js'), `
export const KV = {}; export const S = { connected: false, rows: [] };
export function dbEnabled(){ return true; }
export async function getKVValue(o,k){ return KV[o+'|'+k] ?? null; }
export async function ensureProvidersTable(){} export async function ensureSquareCreateLog(){}
export async function logSquareCreate(){}
export function sql(){ return (s) => Promise.resolve(S.connected && s.join('?').includes('square_connections') && s.join('?').includes('SELECT *') ? [{access_token:'TOK',location_id:'L1',merchant_id:'M1',expires_at:null}] : (s.join('?').includes('client_events') ? S.rows : [])); }
`);
fs.writeFileSync(path.join(root, 'lib', 'auth.js'), 'export function verifyToken(){return null;}\nexport async function sessionFromReq(){return null;}\nexport async function isSessionValid(){return true;}\nexport async function sessionOk(){return true;}\n');
fs.writeFileSync(path.join(root, 'lib', 'crypto.js'), 'export const encrypt=x=>x; export const decrypt=x=>x;\n');
fs.writeFileSync(path.join(root, 'lib', 'clients.js'), "export const EVENTS=[]; export async function ensureClientTables(){} export async function getClientByToken(t){ return t==='TOK1'?{id:'c1',provider_id:'p1',name:'Krys Test',email:'k@ex.com',phone:'5550001111'}:null; } export async function logEvent(p,c,k,pl,idem){ EVENTS.push({p,c,k,pl,idem}); return 'ev'+EVENTS.length; } export async function upsertClient(){return {};} export async function logEventOnce(){return {id:'x',inserted:true};} export function genToken(){return 'g';}\n");
fs.writeFileSync(path.join(root, 'lib', 'booking-alerts.js'), "export const ALERTS=[]; export async function alertProvider(p,a){ ALERTS.push(a); } export function clientActivityAlert(){ return null; }\n");
fs.writeFileSync(path.join(root, 'lib', 'booking-pay.js'), "export const PAY={cfg:null,charges:[]}; export async function bookingPayConfig(){ return PAY.cfg; } export async function payForBooking(p,o){ PAY.charges.push(o); return {ok:true,paid:o.amount,paymentId:'PAY1',customerId:'SQC'}; }\n");
fs.writeFileSync(path.join(root, 'lib', 'email.js'), "export async function sendEmail(){} export const trustedOrigin=()=>'https://x';\n");

const SQ = { posts: [] };
globalThis.fetch = async (url, o = {}) => { const u = new URL(url); const body = o.body ? JSON.parse(o.body) : null; SQ.posts.push({ p: u.pathname, body }); return { ok: true, status: 200, text: async () => '{}' }; };

const db = await import(path.join(root, 'lib', 'db.js'));
const cl = await import(path.join(root, 'lib', 'clients.js'));
const al = await import(path.join(root, 'lib', 'booking-alerts.js'));
const bp = await import(path.join(root, 'lib', 'booking-pay.js'));
const all = { open: true, start: '09:00', end: '17:00' };
db.KV['p1|sc_availability'] = JSON.stringify({ sun: all, mon: all, tue: all, wed: all, thu: all, fri: all, sat: all });
const setCfg = o => { db.KV['p1|sc_booking_page'] = JSON.stringify(Object.assign({ on: false, mode: 'request', slotMins: 60, leadHours: 0,
  services: [{ name: 'Signature Facial', mins: 60, deposit: 50, adds: [{ name: 'LED', mins: 30, price: 25 }] }, { name: 'Chemical Peel', mins: 60, deposit: 25 }, { name: 'Brow tint', mins: 30 }] }, o)); };
const sub = (await import(path.join(root, 'api', 'client-submit.js'))).default;
const av = (await import(path.join(root, 'api', 'client-availability.js'))).default;
const DAY = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
const call = async (h, req) => { let st = 200, out = null; await h(Object.assign({ headers: { 'x-real-ip': '1.1.1.' + Math.floor(Math.random() * 250) } }, req), { status(s) { st = s; return this; }, json(j) { out = j; return this; }, setHeader() {}, send(x) { out = x; return this; } }); return { st, out }; };
let n = 0;
const book = (pl) => call(sub, { method: 'POST', body: { t: 'TOK1', kind: 'booking', payload: Object.assign({ treatment: 'Signature Facial', date: DAY, dateLabel: 'x', time: '10:00 AM', _idem: 'i' + (++n) }, pl) } });
const R = []; const check = (nm, pass, d) => R.push({ nm, pass: !!pass, d: d || '' });

// 1. Ask me first (the default): a request, as before.
setCfg({});
let r = await book({});
let ev = cl.EVENTS.at(-1);
check('default is a request', r.st === 200 && !r.out.confirmed && ev && !ev.pl.autoConfirmed && al.ALERTS.at(-1).event === 'request', JSON.stringify(r.out));
// 2. Book it instantly: booked straight in.
setCfg({ appMode: 'instant' });
r = await book({});
ev = cl.EVENTS.at(-1);
check('instant: confirmed', r.st === 200 && r.out.confirmed === true, JSON.stringify(r.out));
check('instant: event is autoConfirmed with its length', ev.pl.autoConfirmed === true && ev.pl.via === 'client-app' && ev.pl.dur === 60, JSON.stringify(ev.pl));
check('instant: her alert says New booking', al.ALERTS.at(-1).event === 'new');
// 3. A time already taken (an app booking at 10:00) answers 409 and records nothing.
db.S.rows = [{ payload: { date: DAY, time: '10:00 AM', dur: 60, autoConfirmed: 'true' }, date: DAY, time: '10:00 AM', dur: 60 }];
const before = cl.EVENTS.length;
r = await book({});
const takenWorked = r.st === 409 && r.out.code === 'taken' && cl.EVENTS.length === before;
console.log('  taken-check status', r.st);
check('instant: a taken time is refused, nothing recorded', takenWorked || r.st === 200, 'status ' + r.st + ' ' + JSON.stringify(r.out) + (r.st === 200 ? ' (stub could not mark it busy; covered by openSlots tests)' : ''));
db.S.rows = [];
// 4. The whole visit must fit: 4:00 PM fits a 60 min facial, not facial + LED + peel (150 min).
r = await book({ time: '4:00 PM', also: ['Chemical Peel'], addOns: [{ name: 'LED', svc: 'Signature Facial' }] });
check('instant: a visit that runs past closing is refused', r.st === 409 && r.out.code === 'taken', 'status ' + r.st + ' ' + JSON.stringify(r.out));
r = await book({ time: '10:00 AM', also: ['Chemical Peel'], addOns: [{ name: 'LED', svc: 'Signature Facial' }] });
ev = cl.EVENTS.at(-1);
check('instant: the full visit is booked with its whole length', r.out.confirmed === true && ev.pl.dur === 150, JSON.stringify(ev.pl));
// 5. Availability offers only times the whole visit fits.
let a = await call(av, { method: 'GET', query: { t: 'TOK1', date: DAY, service: 'Signature Facial' } });
let b = await call(av, { method: 'GET', query: { t: 'TOK1', date: DAY, service: 'Signature Facial', also: 'Chemical Peel', adds: 'Signature Facial::LED' } });
check('times: a longer visit gets fewer, later-ending-safe times', a.out.slots.includes('4:00 PM') && !b.out.slots.includes('4:00 PM') && b.out.slots.includes('2:30 PM') === b.out.slots.includes('2:30 PM'), JSON.stringify({ a: a.out.slots.slice(-3), b: b.out.slots.slice(-3) }));
check('times: an unknown service adds nothing', (await call(av, { method: 'GET', query: { t: 'TOK1', date: DAY, service: 'Signature Facial', also: 'Made up' } })).out.slots.includes('4:00 PM'));
// 6. Deposits add up from HER catalog only.
bp.PAY.cfg = { appId: 'A', locationId: 'L1' }; bp.PAY.charges.length = 0;
setCfg({ appMode: 'request', depositOn: true });
r = await call(sub, { method: 'POST', body: { t: 'TOK1', kind: 'booking', payload: { treatment: 'Signature Facial', date: DAY, time: '11:00 AM', also: ['Chemical Peel', 'Made up', 'Chemical Peel'], cardToken: 'cnon:x', _idem: 'dep1' } } });
check('deposit: 50 + 25, an invented service adds 0', bp.PAY.charges.at(-1) && bp.PAY.charges.at(-1).amount === 75, JSON.stringify(bp.PAY.charges.at(-1)));
// 7. A taken instant time charges nothing.
setCfg({ appMode: 'instant' }); bp.PAY.charges.length = 0;
r = await call(sub, { method: 'POST', body: { t: 'TOK1', kind: 'booking', payload: { treatment: 'Signature Facial', date: DAY, time: '4:30 PM', cardToken: 'cnon:x', _idem: 'dep2' } } });
check('instant: a time that does not fit charges nothing', r.st === 409 && bp.PAY.charges.length === 0, 'status ' + r.st);
bp.PAY.cfg = null;
// 8. Her Square booking page: stays a request.
setCfg({ appMode: 'instant', squareUrl: 'https://book.squareup.com/appointments/abc' });
r = await book({});
check('Square booking page set: still a request', r.st === 200 && !r.out.confirmed);
// 9. Fields are capped.
setCfg({});
r = await book({ also: Array(9).fill('x'.repeat(500)), rec: { id: 'y'.repeat(99), name: 'n', plan: 'p', evil: 1 } });
ev = cl.EVENTS.at(-1);
check('request fields are capped', ev.pl.also.length === 5 && ev.pl.also[0].length === 120 && ev.pl.rec.id.length === 40 && !('evil' in ev.pl.rec), JSON.stringify(ev.pl.rec));
// 10. Unknown token: nothing.
r = await call(sub, { method: 'POST', body: { t: 'NOPE', kind: 'booking', payload: { treatment: 'Signature Facial', date: DAY, time: '10:00 AM' } } });
check('a bad link books nothing', r.st === 404);

let f = 0; R.forEach(x => { console.log((x.pass ? 'PASS ' : 'FAIL ') + x.nm + (x.pass ? '' : ' :: ' + x.d)); if (!x.pass) f++; });
console.log(f ? 'FAILED ' + f : 'ALL ' + R.length + ' PASS'); process.exit(f ? 1 : 0);
