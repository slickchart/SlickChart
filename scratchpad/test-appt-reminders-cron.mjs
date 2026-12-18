// Appointment reminders on the provider's own schedule (Ashley 2026-12-17): lib/appt-reminders.js rules
// and api/cron-appt-reminders.js with stubbed db / Square / email / push.
//   node scratchpad/test-appt-reminders-cron.mjs
import fs from 'fs'; import os from 'os'; import path from 'path';
const V = new URL('../slickchart-vercel/', import.meta.url).pathname;
let pass = 0, fail = 0; const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' — ' + JSON.stringify(d))); ok ? pass++ : fail++; };
const R = await import(V + 'lib/appt-reminders.js');
const H = 3600e3, D = 24 * H;

// ── rules ──
const d = R.normConfig(null);
check('starts at 72 h and 24 h before, email + app, on', d.on && d.list.length === 2 && d.list[0].n === 72 && d.list[1].n === 24 && d.list.every(r => r.email && r.app && r.unit === 'hours'), d);
check('a saved empty list stays empty (she removed them all)', R.normConfig({ on: true, list: [] }).list.length === 0);
check('off stays off', R.normConfig({ on: false }).on === false);
check('junk reminders are dropped, not guessed', R.normConfig({ list: [{ kind: 'dayAt', at: '25:00' }, null, 'x', { kind: 'before', n: 2, unit: 'days' }] }).list.length === 1);
check('lead capped at four weeks', R.normReminder({ kind: 'before', n: 9, unit: 'weeks' }, 0).n === 4);
check('lead at least 15 minutes', R.normReminder({ kind: 'before', n: 1, unit: 'minutes' }, 0).n === 15);
check('duplicate ids collapse', R.normConfig({ list: [{ id: 'a', n: 1, unit: 'hours' }, { id: 'a', n: 2, unit: 'hours' }] }).list.length === 1);
check('describe', R.describe({ kind: 'before', n: 1, unit: 'days' }) === '1 day before' && R.describe({ kind: 'dayAt', days: 1, at: '18:00' }) === 'The day before at 6:00 PM' && R.describe({ kind: 'dayAt', days: 0, at: '08:00' }) === 'The day of the visit at 8:00 AM', [R.describe({ kind: 'dayAt', days: 1, at: '18:00' })]);
// 2:30 PM New York on 2027-01-14 = 19:30 UTC
const appt = Date.UTC(2027, 0, 14, 19, 30), NY = 'America/New_York';
check('72 hours before', R.sendAtFor({ kind: 'before', n: 72, unit: 'hours' }, appt, NY) === appt - 72 * H);
check('the day before at 6 PM on HER clock', R.sendAtFor({ kind: 'dayAt', days: 1, at: '18:00' }, appt, NY) === Date.UTC(2027, 0, 13, 23, 0));
check('the day of at 8 AM', R.sendAtFor({ kind: 'dayAt', days: 0, at: '08:00' }, appt, NY) === Date.UTC(2027, 0, 14, 13, 0));
check('the day of at 3 PM for a 2:30 visit never sends', R.sendAtFor({ kind: 'dayAt', days: 0, at: '15:00' }, appt, NY) === 0);
// DST: 2027-03-14 spring forward in NY. Visit 3/15 10:00 EDT (14:00Z); the day before at 9 PM = 3/14 21:00 EDT = 3/15 01:00Z
check('day-before across a clock change', R.sendAtFor({ kind: 'dayAt', days: 1, at: '21:00' }, Date.UTC(2027, 2, 15, 14, 0), NY) === Date.UTC(2027, 2, 15, 1, 0));
const r24 = { kind: 'before', n: 24, unit: 'hours' }, cfgOn = { skipLate: true }, cfgOff = { skipLate: false };
check('due right at its time', R.isDue(r24, appt, NY, appt - 24 * H, 0, cfgOn));
check('not due before its time', !R.isDue(r24, appt, NY, appt - 25 * H, 0, cfgOn));
check('due up to 2 h late, not after', R.isDue(r24, appt, NY, appt - 22.1 * H, 0, cfgOn) && !R.isDue(r24, appt, NY, appt - 21.9 * H, 0, cfgOn));
check('booked after the reminder time: skipped (setting on)', !R.isDue(r24, appt, NY, appt - 23.5 * H, appt - 23.9 * H, cfgOn));
check('booked after the reminder time: sent (setting off)', R.isDue(r24, appt, NY, appt - 23.5 * H, appt - 23.9 * H, cfgOff));
check('never within 10 minutes of the visit', !R.isDue({ kind: 'before', n: 15, unit: 'minutes' }, appt, NY, appt - 5 * 60e3, 0, cfgOn));
check('lookahead covers the longest reminder', R.lookaheadMs(R.normConfig({ list: [{ kind: 'before', n: 2, unit: 'weeks' }] })) >= 14 * D);

// ── the cron, stubbed ──
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'car-')); fs.mkdirSync(root + '/lib'); fs.mkdirSync(root + '/api');
fs.writeFileSync(root + '/package.json', '{"type":"module"}');
fs.copyFileSync(V + 'api/cron-appt-reminders.js', root + '/api/cron-appt-reminders.js');
fs.copyFileSync(V + 'lib/appt-reminders.js', root + '/lib/appt-reminders.js');
fs.copyFileSync(V + 'lib/biz-info.js', root + '/lib/biz-info.js');
const now = Date.now();
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const hm = ms => { const x = new Date(ms); const h = x.getUTCHours(), m = x.getUTCMinutes(); return ((h % 12) || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' AM' : ' PM'); };
// Provider p1 (UTC): manual appt for c1 in 24h (made 3 days ago), a deleted one, one with no client,
// a confirmed link booking for c2 in 72h, a pending one for c3, and Square bookings: one for c1's SAME
// visit (must not double) and one for a Square-only customer. p2: reminders OFF. p3: paused account.
const at24 = Math.ceil((now + 24 * H) / 60000) * 60000 - 60000 * 5;   // 5 min ago it crossed 24h
const at72 = Math.ceil((now + 72 * H) / 60000) * 60000 - 60000 * 5;
const KV = {
  p1: { sc_manual_appts: JSON.stringify([
      { id: 'm1', clientId: 'c1', client: 'Amy One', tx: 'Facial', date: iso(at24), time: hm(at24), _ts: now - 3 * D },
      { id: 'm2', clientId: 'c3', client: 'Cy Three', tx: 'Peel', date: iso(at24), time: hm(at24), _ts: now - 3 * D },
      { id: 'm3', client: 'No Id', tx: 'Wax', date: iso(at24), time: hm(at24), _ts: now - 3 * D }]),
    sc_deleted_appts: JSON.stringify({ m2: now }), sc_bizinfo: JSON.stringify({ name: 'Glow Studio', phone: '555-0100', address: '1 Main St' }) },
  p2: { sc_appt_reminders: JSON.stringify({ on: false }), sc_manual_appts: JSON.stringify([{ id: 'x', clientId: 'd1', tx: 'Facial', date: iso(at24), time: hm(at24), _ts: now - 3 * D }]) },
  p3: { sc_manual_appts: JSON.stringify([{ id: 'y', clientId: 'e1', tx: 'Facial', date: iso(at24), time: hm(at24), _ts: now - 3 * D }]) }
};
const CLIENTS = { p1: [{ id: 'c1', token: 't1', name: 'Amy One', email: 'amy@x.test', phone: '5551110000' }, { id: 'c2', token: 't2', name: 'Bea Two', email: 'bea@x.test', phone: '' }, { id: 'c3', token: 't3', name: 'Cy Three', email: 'cy@x.test', phone: '' }],
  p2: [{ id: 'd1', token: 'u1', name: 'Dee', email: 'dee@x.test' }], p3: [{ id: 'e1', token: 'v1', name: 'Eve', email: 'eve@x.test' }] };
const EVENTS = { p1: [{ id: 'ev1', client_id: 'c2', created_at: now - 5 * D, payload: { date: iso(at72), time: hm(at72), treatment: 'Lash lift', via: 'booking-link', autoConfirmed: true } },
  { id: 'ev2', client_id: 'c3', created_at: now - 5 * D, payload: { date: iso(at24), time: hm(at24), treatment: 'Brows', via: 'booking-link' } }] };
globalThis.__T = { KV, CLIENTS, EVENTS, SENT: [], PUSH: [], CLAIMS: new Set(), SQ: [] };
fs.writeFileSync(root + '/lib/db.js', `const T=globalThis.__T; export const dbEnabled=()=>true;
export const getKVValue=async(o,k)=>(T.KV[o]||{})[k]||null;
export function sql(){ return async (s,...v)=>{ const t=s.join('?');
  if(/FROM kv WHERE k = 'sc_manual_appts'/.test(t)) return [{p:'p1'},{p:'p2'},{p:'p3'}].concat(T.EXTRA||[]);
  if(/FROM providers WHERE id/.test(t)) return [{id:v[0],name:'Prov '+v[0],email:v[0]+'@pro.test'}];
  if(/FROM subscriptions/.test(t)) return v[0]==='p3@pro.test'?[{status:'active',paused_until:new Date(Date.now()+864e5).toISOString()}]:[{status:'active'}];
  if(/FROM clients WHERE provider_id/.test(t)) return T.CLIENTS[v[0]]||[];
  if(/FROM client_events/.test(t)) return T.EVENTS[v[0]]||[];
  if(/FROM client_prefs/.test(t)) return [];
  return []; }; }`);
fs.writeFileSync(root + '/lib/clients.js', `const T=globalThis.__T; export const ensureClientTables=async()=>{};
export const claimReminder=async(c,k)=>{const key=c+'|'+k; if(T.CLAIMS.has(key)) return false; T.CLAIMS.add(key); return true;};
export const releaseReminder=async(c,k)=>{T.CLAIMS.delete(c+'|'+k);};
export const listPushSubs=async(c)=>c==='c1'?[{id:'s'}]:[]; export const deletePushSub=async()=>{};
export const spaceUrl=(t,s)=>'/space/'+t+'#'+s; export const wantsPush=async()=>true;`);
fs.writeFileSync(root + '/lib/square.js', `const T=globalThis.__T;
export const getConnection=async p=>p==='p1'?{token:'TOK-p1'}:null;
export async function squareFetch(u,o,tok){ T.SQ.push({u,tok});
  if(u.startsWith('/v2/locations')) return {locations:[{id:'L1',timezone:'UTC'}]};
  if(u.startsWith('/v2/bookings')) return {bookings:[{id:'B1',status:'ACCEPTED',customer_id:'CU1',start_at:new Date(${at24}).toISOString(),created_at:new Date(${now}-3*864e5).toISOString(),location_id:'L1'},
     {id:'B2',status:'ACCEPTED',customer_id:'CU2',start_at:new Date(${at72}).toISOString(),created_at:new Date(${now}-9*864e5).toISOString(),location_id:'L1'},
     {id:'B3',status:'CANCELLED_BY_SELLER',customer_id:'CU2',start_at:new Date(${at24}).toISOString(),location_id:'L1'}]};
  if(u==='/v2/customers/CU1') return {customer:{phone_number:'+1 555 111 0000',given_name:'Amy'}};
  if(u==='/v2/customers/CU2') return {customer:{email_address:'sq@x.test',given_name:'Sam',family_name:'Q'}};
  return {}; }`);
fs.writeFileSync(root + '/lib/booking.js', `export const providerTz=async()=>'UTC';
export function toMins(s){const m=String(s||'').trim().match(/^(\\d{1,2}):(\\d{2})\\s*([AaPp][Mm])?$/);if(!m)return null;let h=+m[1];const mi=+m[2];const ap=(m[3]||'').toUpperCase();if(ap==='PM'&&h!==12)h+=12;if(ap==='AM'&&h===12)h=0;return h*60+mi;}
export const isoDay=s=>/^\\d{4}-\\d{2}-\\d{2}$/.test(String(s||''))?String(s):'';
export const slotInstant=(d,m)=>{const[Y,M,D]=d.split('-').map(Number);return Date.UTC(Y,M-1,D,Math.floor(m/60),m%60);};
export const getBookingConfig=async()=>({clientChanges:true});`);
fs.writeFileSync(root + '/lib/booking-manage.js', `export async function currentState(bk){const p=bk.payload;return {date:p.date,time:p.time,dateLabel:p.date,treatment:p.treatment,status:p.autoConfirmed?'confirmed':'pending',squareBookingId:''};}
export const manageUrl=(o,p,id)=>'https://x/booking/manage?m='+id;`);
fs.writeFileSync(root + '/lib/email.js', `const T=globalThis.__T; export const trustedOrigin=()=>'https://x';
export const sendEmail=async(m)=>{T.SENT.push(m);return {id:'e'};};
export const apptReminderEmailHtml=o=>JSON.stringify(o); export const apptReminderEmailText=o=>JSON.stringify(o);`);
fs.writeFileSync(root + '/lib/push.js', 'const T=globalThis.__T; export const pushConfigured=()=>true; export const sendPushToAll=async(s,p)=>{T.PUSH.push(p);return s.length;};');
fs.writeFileSync(root + '/lib/fcm.js', 'export const nativePushConfigured=()=>false; export const sendNativeToClient=async()=>0;');
fs.writeFileSync(root + '/lib/cron-runs.js', 'export const withCronRun=(n,h)=>h;');
process.env.CRON_SECRET = 's';
const run = (await import(root + '/api/cron-appt-reminders.js')).default;
const res = { status(c) { this.c = c; return this; }, json(b) { this.b = b; return this; } };
const T = globalThis.__T;
await run({ headers: { authorization: 'Bearer s' }, query: {} }, res);
check('ran OK', res.c === 200 && res.b.ok, res.b);
const to = T.SENT.map(m => m.to).sort();
check('emails: Amy (24h, once though in the app AND Square), Bea (72h link booking), Sam (Square only, 72h)', JSON.stringify(to) === JSON.stringify(['amy@x.test', 'bea@x.test', 'sq@x.test']), to);
check('no email to a pending request, a deleted appt, a cancelled Square booking, reminders-off or paused accounts', !to.some(e => /cy@|dee@|eve@/.test(e)));
check('replies go to HER', T.SENT.every(m => m.replyTo === 'p1@pro.test'), T.SENT.map(m => m.replyTo));
const amy = T.SENT.find(m => m.to === 'amy@x.test'); const amyO = JSON.parse(amy.html);
check('Amy\'s says Glow Studio, Facial, the address', amyO.bizName === 'Glow Studio' && amyO.treatment === 'Facial' && amyO.address === '1 Main St' && /Glow Studio/.test(amy.subject), amyO);
const bea = JSON.parse(T.SENT.find(m => m.to === 'bea@x.test').html);
check('the link booking carries its change link', /booking\/manage/.test(bea.manageUrl || ''), bea);
check('Amy also gets the app reminder (she has the app)', T.PUSH.length === 1 && /Facial with Glow Studio/.test(T.PUSH[0].body), T.PUSH);
check('her Square read used HER token only', T.SQ.every(c => c.tok === 'TOK-p1'));
const n1 = T.SENT.length;
await run({ headers: { authorization: 'Bearer s' }, query: {} }, res);
check('a second run sends nothing twice', T.SENT.length === n1 && T.PUSH.length === 1, T.SENT.length);
// She adds "the day before at 6 PM" + turns Square off: nothing new now (not due), Square-only customer not counted.
T.KV.p1.sc_appt_reminders = JSON.stringify({ on: true, square: false, list: [{ id: 'x1', kind: 'before', n: 24, unit: 'hours', email: true, app: false }] });
T.CLAIMS.clear(); T.SENT.length = 0; T.PUSH.length = 0; T.SQ.length = 0;
await run({ headers: { authorization: 'Bearer s' }, query: {} }, res);
check('her own schedule: only the 24 h one, email only, Square left to Square', JSON.stringify(T.SENT.map(m => m.to)) === '["amy@x.test"]' && T.PUSH.length === 0 && T.SQ.length === 0, [T.SENT.map(m => m.to), T.PUSH.length, T.SQ.length]);
// Email failing: the claim is released so the next run retries.
T.KV.p1.sc_appt_reminders = null; T.CLAIMS.clear(); T.SENT.length = 0;
fs.writeFileSync(root + '/lib/email2.js', '');
const orig = T.SENT.push; let failOnce = true; T.SENT.push = function (m) { if (failOnce && m.to === 'bea@x.test') { failOnce = false; throw new Error('resend 500'); } return orig.call(this, m); };
await run({ headers: { authorization: 'Bearer s' }, query: {} }, res);
check('a failed email is not marked sent', !T.SENT.some(m => m.to === 'bea@x.test'));
await run({ headers: { authorization: 'Bearer s' }, query: {} }, res);
check('…and goes on the next run', T.SENT.filter(m => m.to === 'bea@x.test').length === 1, T.SENT.map(m => m.to));

// ── 2026-12-17: an early account that still carries the old demo studio's details ──
// (Crystal's reminder to Helen Mo said "Glowing Skin Studio" with a made-up Oakland address and phone.)
const DEMO = { name: 'Glowing Skin Studio', ownerName: 'Crystal N', email: 'jessica@glowingskinstudio.com', phone: '(510) 882-4401', address: '2810 Telegraph Ave', city: 'Oakland', state: 'CA', zip: '94609', license: 'LE123456', website: 'glowingskinstudio.com', instagram: '@glowingskinstudio' };
T.KV.p1.sc_appt_reminders = null; T.SENT.push = orig;
T.EXTRA = [{ p: 'p4' }];
T.KV.p4 = { sc_bizinfo: JSON.stringify(DEMO), sc_manual_appts: JSON.stringify([{ id: 'h1', clientId: 'f1', tx: 'Facial', date: iso(at24), time: hm(at24), _ts: now - 3 * D }]) };
T.CLIENTS.p4 = [{ id: 'f1', token: 'w1', name: 'Helen M', email: 'helen@x.test' }];
T.CLAIMS.clear(); T.SENT.length = 0; T.PUSH.length = 0;
await run({ headers: { authorization: 'Bearer s' }, query: {} }, res);
const hm4 = T.SENT.find(m => m.to === 'helen@x.test');
const all4 = hm4 ? JSON.stringify(hm4) : '';
check('demo-studio account: the reminder still goes to HER client, replies to HER', !!hm4 && hm4.replyTo === 'p4@pro.test', hm4);
check('…named with her own account name, never the demo studio', !!hm4 && /with Prov p4$/.test(hm4.subject) && JSON.parse(hm4.html).bizName === 'Prov p4', hm4 && hm4.subject);
check('…with no demo address, phone, email or site anywhere in it', !!hm4 && !/glowing|telegraph|882-4401|oakland|LE123456/i.test(all4), all4);
check('…and p1 and p4 never see each other\'s clients', T.SENT.every(m => (m.to === 'helen@x.test') === (m.replyTo === 'p4@pro.test')), T.SENT.map(m => [m.to, m.replyTo]));
const B = await import(root + '/lib/biz-info.js');
const real = { name: 'Bay Skin Co', ownerName: 'Jess', phone: '(510) 555-0101', address: '5 Grand Ave', city: 'Oakland', state: 'CA', zip: '94610' };
check('scrub keeps a real Oakland provider exactly as she is', JSON.stringify(B.scrubDemoBiz(real)) === JSON.stringify(real), B.scrubDemoBiz(real));
check('scrub clears every demo field (city/state/zip only alongside the demo)', Object.entries(B.scrubDemoBiz(DEMO)).every(([k, v]) => k === 'ownerName' ? v === 'Crystal N' : v === ''), B.scrubDemoBiz(DEMO));
check('scrub only clears the demo values a half-edited account still has', JSON.stringify(B.scrubDemoBiz({ ...DEMO, name: 'Crystal Skin', address: '9 Elm St' })) === JSON.stringify({ ...B.scrubDemoBiz(DEMO), name: 'Crystal Skin', address: '9 Elm St', city: '', state: '', zip: '' }), B.scrubDemoBiz({ ...DEMO, name: 'Crystal Skin', address: '9 Elm St' }));
console.log('\n' + pass + '/' + (pass + fail) + ' passed'); process.exit(fail ? 1 : 0);
