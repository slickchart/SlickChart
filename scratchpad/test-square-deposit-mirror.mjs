// SlickChart follows her linked Square's booking rules, deposits first (Ashley, 2026-12-07).
//   TZ=UTC node scratchpad/test-square-deposit-mirror.mjs        (CONTROL=1 removes the mirror: must FAIL)
// Her words: "make sure any appointment booked (besides permanent jewelry and LED drop in) is charging
// the $50 booking deposit ... SlickChart should mirror that setting", then "slickchart should just
// always mirror deposit rules + any other rules that someone has set up in their square".
// Runs the REAL lib/booking.js, lib/square.js, api/book-request.js, api/client-submit.js,
// api/client-data.js and api/square/connection.js with only db/auth/clients stubbed, against a Square
// that answers with HER real profile shape and catalog shape (read 2026-12-07 with her Square).
import fs from 'fs'; import os from 'os'; import path from 'path';
const V = new URL('../slickchart-vercel', import.meta.url).pathname + '';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sqdep-'));
for (const d of ['lib', 'api', 'api/square']) fs.mkdirSync(path.join(root, d), { recursive: true });
fs.writeFileSync(path.join(root, 'package.json'), '{"type":"module"}');
for (const f of ['square.js', 'google-cal.js', 'biz-info.js', 'outbound-guard.js']) fs.copyFileSync(path.join(V, 'lib', f), path.join(root, 'lib', f));
let bl = fs.readFileSync(path.join(V, 'lib', 'booking.js'), 'utf8');
if (process.env.CONTROL) bl = bl.replace('try { applySquareRules(cfg, await squareBookingRules(providerId)); } catch (e) {}', '');
fs.writeFileSync(path.join(root, 'lib', 'booking.js'), bl);
for (const f of ['book-request.js', 'client-submit.js', 'client-data.js']) fs.copyFileSync(path.join(V, 'api', f), path.join(root, 'api', f));
fs.copyFileSync(path.join(V, 'api', 'square', 'connection.js'), path.join(root, 'api', 'square', 'connection.js'));
// Only p1 (Ashley) has Square; p2 is another provider with none. The provider id is checked, so a
// lookup for the wrong account finds nothing.
fs.writeFileSync(path.join(root, 'lib', 'db.js'), `
export const KV = {};
export function dbEnabled(){ return true; }
export async function getKVValue(o,k){ return KV[o+'|'+k] ?? null; }
export async function ensureProvidersTable(){} export async function ensureSquareCreateLog(){}
export async function logSquareCreate(){}
export function sql(){ return (s, ...v) => { const q = s.join('?'); return Promise.resolve(q.includes('square_connections') && q.includes('SELECT') && v.includes('p1') ? [{provider_id:'p1',access_token:'TOK',location_id:'L1',merchant_id:'M1',expires_at:null}] : []); }; }
`);
fs.writeFileSync(path.join(root, 'lib', 'auth.js'), "export function verifyToken(t){ return t==='SESS1'?{pid:'p1',id:'p1'}:null; }\nexport async function sessionFromReq(req){ const h=(req.headers&&req.headers.authorization)||''; return h==='Bearer SESS1'?{u:'p1'}:null; }\nexport async function isSessionValid(){return true;}\nexport async function sessionOk(){return true;}\n");
fs.writeFileSync(path.join(root, 'lib', 'link-hits.js'), 'export async function logLinkHit(){}\n');   // the link-open record (2026-12-31): not what this test checks
fs.writeFileSync(path.join(root, 'lib', 'crypto.js'), 'export const encrypt=x=>x; export const decrypt=x=>x;\n');
fs.writeFileSync(path.join(root, 'lib', 'consult.js'), "export async function getProviderBySlug(s){ return s==='ashley'?{id:'p1',email:'a@x.com',name:'A'}:null; }\n");
fs.writeFileSync(path.join(root, 'lib', 'booking-alerts.js'), "export async function alertProvider(){} export function clientActivityAlert(){ return null; }\n");
fs.writeFileSync(path.join(root, 'lib', 'clients.js'), `export const EVENTS=[];
const CLIENTS={ TOKA:{id:'c1',provider_id:'p1',name:'Cam',email:'cam@x.com',data:{}}, TOKB:{id:'c9',provider_id:'p2',name:'Bea',email:'bea@x.com',data:{}} };
export async function ensureClientTables(){} export async function upsertClient(){ return {}; }
export async function getClientByToken(t){ return CLIENTS[t]||null; } export async function markOpened(){} export async function latestMyProducts(){ return null; }
export async function logEvent(p,c,k,pl,key){ EVENTS.push({p,c,k,pl,key}); return 'ev'+EVENTS.length; }
export async function logEventOnce(p,c,k,pl,key){ if(EVENTS.some(e=>e.key===key)) return {id:key,inserted:false}; EVENTS.push({p,c,k,pl,key}); return {id:key,inserted:true}; }
export function genToken(){ return Math.random().toString(36).slice(2); }
`);
fs.writeFileSync(path.join(root, 'lib', 'email.js'), "export async function sendEmail(){} export const trustedOrigin=()=>'https://x'; export const bookingGuestEmailHtml=()=>''; export const bookingGuestEmailText=()=>''; export const bookingProviderEmailHtml=()=>''; export const bookingProviderEmailText=()=>'';\n");

// Her real policy text and service shapes (trimmed), as Square answered on 2026-12-07.
const POLICY = '$50 booking deposit goes towards cost of service. Remaining $95 will be due at end of appointment.\n\nRescheduling or cancellations must be done in advance of 24 hours from service.';
const PROFILE = { business_booking_profile: { booking_enabled: true, booking_policy: 'REQUIRES_ACCEPTANCE', allow_user_cancel: false,
  business_appointment_settings: { min_booking_lead_time_seconds: 86400, max_booking_lead_time_seconds: 31536000, cancellation_window_seconds: 172800,
    cancellation_policy: 'CUSTOM_POLICY', cancellation_policy_text: POLICY, online_payment_mode: 'DEPOSIT', require_card_on_file: false } } };
const item = (id, name, vd, desc) => ({ type: 'ITEM', id, item_data: { name, product_type: 'APPOINTMENTS_SERVICE', description_plaintext: desc || '', variations: [{ id: 'V' + id, version: 1, item_variation_data: Object.assign({ name: 'Regular', service_duration: 3600000, team_member_ids: ['TM1'] }, vd) }] } });
const CATALOG = [
  item('1', 'Signature Hydrating Facial', { pricing_type: 'FIXED_PRICING', price_money: { amount: 17500, currency: 'USD' }, price_description: '$50 booking deposit goes toward cost of treatment', available_for_booking: true }, 'Pricing: $175. A $50 deposit holds your appointment. The remaining $125 is due at your appointment.'),
  item('2', 'Permanent Jewelry', { pricing_type: 'VARIABLE_PRICING', available_for_booking: true, service_duration: 1800000 }),
  item('3', 'LED Light Therapy Drop-In', { pricing_type: 'FIXED_PRICING', price_money: { amount: 2500, currency: 'USD' }, available_for_booking: false, service_duration: 1800000 }),
  item('4', 'Mini Brow Tidy', { pricing_type: 'FIXED_PRICING', price_money: { amount: 3000, currency: 'USD' }, available_for_booking: true, service_duration: 1800000 }),
];
const SQ = { profile: PROFILE, links: [], linkKeys: [] };
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(url); const p = u.pathname; const body = o.body ? JSON.parse(o.body) : null;
  const ok = (j, st = 200) => ({ ok: st < 300, status: st, text: async () => JSON.stringify(j), json: async () => j });
  if (p === '/v2/bookings/business-booking-profile') return SQ.profile ? ok(SQ.profile) : ok({ errors: [{ code: 'FORBIDDEN' }] }, 403);
  if (p === '/v2/catalog/list') return ok({ objects: CATALOG });
  if (p === '/v2/locations') return ok({ locations: [{ id: 'L1', status: 'ACTIVE', timezone: 'America/Los_Angeles', currency: 'USD' }] });
  if (p === '/v2/locations/L1') return ok({ location: { id: 'L1', status: 'ACTIVE', timezone: 'America/Los_Angeles', currency: 'USD' } });
  if (p === '/v2/online-checkout/payment-links') { SQ.links.push(body); SQ.linkKeys.push(body.idempotency_key); return ok({ payment_link: { url: 'https://square.link/u/' + body.idempotency_key.slice(-10) } }); }
  if (p === '/v2/bookings/availability/search') return ok({ availabilities: [] });
  if (p === '/v2/bookings') return ok({ bookings: [] });
  return ok({});
};
const db = await import(path.join(root, 'lib', 'db.js'));
const cl = await import(path.join(root, 'lib', 'clients.js'));
const bk = await import(path.join(root, 'lib', 'booking.js'));
const sqm = await import(path.join(root, 'lib', 'square.js'));
const all = { open: true, start: '09:00', end: '17:00' };
for (const pid of ['p1', 'p2']) db.KV[pid + '|sc_availability'] = JSON.stringify({ sun: all, mon: all, tue: all, wed: all, thu: all, fri: all, sat: all });
// Her SlickChart settings said: instant, 12 hours notice, deposits OFF, changes allowed, 24 h.
db.KV['p1|sc_booking_page'] = JSON.stringify({ on: true, mode: 'instant', leadHours: 12, horizonDays: 60, depositOn: false, clientChanges: true, changeHours: 24, emailGuest: false, emailMe: false });
db.KV['p2|sc_booking_page'] = JSON.stringify({ on: true, mode: 'request', depositOn: false });
const R = []; const check = (n, pass, d) => R.push({ n, pass: !!pass, d: d || '' });
const call = async (h, req) => { let st = 0, out = null; await h(req, { status(s) { st = s; return this; }, json(o) { out = o; return this; }, setHeader() {} }); return { st, out }; };

// 1. The parser reads only a number right before "deposit".
check('parse: $50 booking deposit', JSON.stringify(sqm.parseDepositMention([POLICY])) === '{"amount":50}', JSON.stringify(sqm.parseDepositMention([POLICY])));
check('parse: "$95 remaining" is not a deposit', sqm.parseDepositMention(['Remaining $95 will be due']) === null);
check('parse: 25% deposit', JSON.stringify(sqm.parseDepositMention(['A 25% non-refundable deposit is required'])) === '{"percent":25}');

// 2. Her config now carries Square's rules.
const cfg = await bk.getBookingConfig('p1');
check('deposit mode read from Square', cfg.square && cfg.square.depositMode === 'deposit' && cfg.square.depositAmount === 50, JSON.stringify(cfg.square));
check('notice follows Square (24 h, was 12)', cfg.leadHours === 24, cfg.leadHours);
check('how far ahead follows Square (365 days)', cfg.horizonDays === 365, cfg.horizonDays);
check('"I approve each booking" -> request, not instant', cfg.mode === 'request', cfg.mode);
check('Square lets no client cancel -> no change link', cfg.clientChanges === false);
check('cancel window follows Square (48 h)', cfg.changeHours === 48, cfg.changeHours);

// 3. Per service, exactly as Square: $50 on fixed-price online services, none on her two exceptions.
const svcs = await bk.listServices('p1', cfg);
const dep = n => bk.serviceDeposit(svcs.find(s => s.name === n), cfg);
check('facial: $50', dep('Signature Hydrating Facial') === 50, dep('Signature Hydrating Facial'));
check('permanent jewelry (variable price): none', dep('Permanent Jewelry') === 0);
check('LED drop-in (not booked online in Square): none', dep('LED Light Therapy Drop-In') === 0);
check('deposit never above the price ($30 service)', dep('Mini Brow Tidy') === 30, dep('Mini Brow Tidy'));

// 4. Her public booking link: a $50 link, and a request (not "Booked") because she approves each one.
const br = (await import(path.join(root, 'api', 'book-request.js'))).default;
const DAY = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
const r4 = await call(br, { method: 'POST', headers: { 'x-real-ip': '1.1.1.1' }, body: { slug: 'ashley', name: 'Ann One', email: 'ann@x.com', phone: '5555550100', service: 'Signature Hydrating Facial', date: DAY, time: '10:00 AM' } });
check('booking link: deposit link given', r4.st === 200 && /^https:\/\/square\.link\//.test(r4.out && r4.out.depositUrl || ''), JSON.stringify(r4.out));
check('booking link: $50 charged', SQ.links.length === 1 && SQ.links[0].quick_pay.price_money.amount === 5000, JSON.stringify(SQ.links[0] && SQ.links[0].quick_pay));
check('booking link: a request she confirms', r4.out && r4.out.confirmed === false);
const ev4 = cl.EVENTS.find(e => e.pl && e.pl.via === 'booking-link');
check('booking link: her request shows the deposit', ev4 && ev4.pl.depositAmount === 50, JSON.stringify(ev4 && ev4.pl));

// 5. Her client's own app (the path that never charged): $50 link back to the client, on her copy too.
const cs = (await import(path.join(root, 'api', 'client-submit.js'))).default;
const r5 = await call(cs, { method: 'POST', body: { t: 'TOKA', kind: 'booking', payload: { treatment: 'Signature Hydrating Facial', date: DAY, time: '10:00 AM', _idem: 'k1' } } });
check('client app: deposit link returned', r5.st === 200 && r5.out.depositAmount === 50 && /^https:\/\//.test(r5.out.depositUrl), JSON.stringify(r5.out));
const ev5 = cl.EVENTS[cl.EVENTS.length - 1];
check('client app: her request carries $50 and the link', ev5.p === 'p1' && ev5.pl.depositAmount === 50 && /^https:/.test(ev5.pl.depositUrl || ''), JSON.stringify(ev5.pl));
check('client app: link prefilled with the client email', SQ.links[SQ.links.length - 1].pre_populated_data.buyer_email === 'cam@x.com');
const n5 = SQ.links.length;
const r5b = await call(cs, { method: 'POST', body: { t: 'TOKA', kind: 'booking', payload: { treatment: 'Signature Hydrating Facial', date: DAY, time: '10:00 AM', _idem: 'k1' } } });
check('client app: a retried send asks Square with the SAME key (same link)', SQ.linkKeys[n5] === SQ.linkKeys[n5 - 1], SQ.linkKeys.slice(-2).join(' / '));
const r6 = await call(cs, { method: 'POST', body: { t: 'TOKA', kind: 'booking', payload: { treatment: 'Permanent Jewelry', date: DAY, time: '11:00 AM', _idem: 'k2' } } });
check('client app: permanent jewelry -> no deposit', r6.out && !r6.out.depositAmount && !r6.out.depositUrl, JSON.stringify(r6.out));
const r7 = await call(cs, { method: 'POST', body: { t: 'TOKA', kind: 'booking', payload: { treatment: 'LED Light Therapy Drop-In', _idem: 'k3' } } });
check('client app: LED drop-in -> no deposit', r7.out && !r7.out.depositAmount);
const r8 = await call(cs, { method: 'POST', body: { t: 'TOKA', kind: 'booking', payload: { treatment: 'Something not in her catalog', _idem: 'k4' } } });
check('client app: unknown service is never charged', r8.out && !r8.out.depositAmount);
// Isolation: another provider's client (no Square) is never handed Ashley's rules or a deposit.
const nLinks = SQ.links.length;
const r9 = await call(cs, { method: 'POST', body: { t: 'TOKB', kind: 'booking', payload: { treatment: 'Signature Hydrating Facial', _idem: 'k5' } } });
check('another provider\'s client: no deposit, no Square call', r9.out && !r9.out.depositAmount && SQ.links.length === nLinks, JSON.stringify(r9.out));
const cfg2 = await bk.getBookingConfig('p2');
check('another provider: none of Ashley\'s rules', !cfg2.square && cfg2.leadHours === 12, JSON.stringify(cfg2.square));
// A message is not a booking: no deposit work at all.
const r10 = await call(cs, { method: 'POST', body: { t: 'TOKA', kind: 'message', payload: { text: 'hi', _idem: 'k6' } } });
check('a message never makes a deposit link', r10.out && r10.out.ok && !r10.out.depositAmount && SQ.links.length === nLinks);

// 6. Her client app is told up front what each service needs.
const cd = (await import(path.join(root, 'api', 'client-data.js'))).default;
const r11 = await call(cd, { method: 'GET', query: { t: 'TOKA' }, headers: {} });
const sd = r11.out && r11.out.client && r11.out.client.data && r11.out.client.data.serviceDeposits;
check('client app shows $50 before they book', sd && sd['Signature Hydrating Facial'] === 50 && !('Permanent Jewelry' in sd) && !('LED Light Therapy Drop-In' in sd), JSON.stringify(sd));

// 7. Her Booking link screen reads the same rules, for her own account only.
const cn = (await import(path.join(root, 'api', 'square', 'connection.js'))).default;
const r12 = await call(cn, { method: 'GET', query: { rules: '1' }, headers: { authorization: 'Bearer SESS1' } });
const rr = r12.out && r12.out.rules;
check('her screen: rules + per-service deposits', rr && rr.depositAmount === 50 && rr.services.find(s => s.name === 'Permanent Jewelry').deposit === 0 && rr.services.find(s => s.name === 'Signature Hydrating Facial').deposit === 50, JSON.stringify(rr && rr.services));
const r13 = await call(cn, { method: 'GET', query: { rules: '1' }, headers: {} });
check('signed out: no rules', r13.out && !r13.out.rules && !r13.out.connected, JSON.stringify(r13.out));

// 8. Square without online deposits, and Square unreadable: her SlickChart settings stand.
SQ.profile = { business_booking_profile: { booking_policy: 'ACCEPT_ALL', business_appointment_settings: { online_payment_mode: 'NO_PAYMENT' } } };
await new Promise(r => setTimeout(r, 0));
const bkFresh = await import(path.join(root, 'lib', 'booking.js') + '?b');
const cfgN = await bkFresh.getBookingConfig('p1');
const svN = await bkFresh.listServices('p1', cfgN);
check('no Square deposit: none charged, her mode kept', bkFresh.serviceDeposit(svN.find(s => s.name === 'Signature Hydrating Facial'), cfgN) === 0 && cfgN.mode === 'instant', JSON.stringify(cfgN.square));
SQ.profile = null;
const bkF2 = await import(path.join(root, 'lib', 'booking.js') + '?c');
const cfgU = await bkF2.getBookingConfig('p1');
check('Square unreadable: her own settings, untouched', !cfgU.square && cfgU.leadHours === 12 && cfgU.mode === 'instant');
// Square takes a deposit but writes no amount anywhere: her one typed amount is used, none invented.
SQ.profile = { business_booking_profile: { business_appointment_settings: { online_payment_mode: 'DEPOSIT', cancellation_policy_text: 'Please cancel 24 hours ahead.' } } };
const saveCat = CATALOG.slice(); CATALOG.splice(0, CATALOG.length, item('1', 'Signature Hydrating Facial', { pricing_type: 'FIXED_PRICING', price_money: { amount: 17500, currency: 'USD' }, available_for_booking: true }));
const bkF3 = await import(path.join(root, 'lib', 'booking.js') + '?d');
const cfgA = await bkF3.getBookingConfig('p1'); const svA = await bkF3.listServices('p1', cfgA);
check('no amount in Square: flagged, nothing invented', cfgA.square.needsAmount === true && bkF3.serviceDeposit(svA[0], cfgA) === 0);
db.KV['p1|sc_booking_page'] = JSON.stringify({ on: true, depositAmount: 40 });
const bkF4 = await import(path.join(root, 'lib', 'booking.js') + '?e');
const cfgB = await bkF4.getBookingConfig('p1'); const svB = await bkF4.listServices('p1', cfgB);
check('no amount in Square: her typed $40 is used', bkF4.serviceDeposit(svB[0], cfgB) === 40);
CATALOG.splice(0, CATALOG.length, ...saveCat);

let fail = 0; for (const x of R) { console.log((x.pass ? 'PASS ' : 'FAIL ') + x.n + (x.pass ? '' : '  ' + x.d)); if (!x.pass) fail++; }
console.log(fail ? fail + ' FAILED' : 'ALL ' + R.length + ' PASS'); process.exit(fail ? 1 : 0);
