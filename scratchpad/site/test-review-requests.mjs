// 2026-12-17: Google review requests after a visit (lib/review-requests.js) with a stubbed database,
// Square, email and message log. No network. Run: node scratchpad/site/test-review-requests.mjs
process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-secret-xyz';
process.env.APP_ORIGIN = 'https://slickchart.app';
const RR = await import('../../slickchart-vercel/lib/review-requests.js');
const { cleanRR } = await import('../../slickchart-vercel/lib/site.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const H = 3600e3, NOW = Date.parse('2026-12-17T22:00:00Z');
const PROV = 'prov_jo';

function world(o = {}) {
  const log = new Map(Object.entries(o.log || {}));   // rkey -> sent_at
  const optouts = new Set(o.optouts || []);
  const q = (strs, ...vals) => {
    const t = strs.join('?');
    if (/CREATE TABLE/.test(t)) return Promise.resolve([]);
    if (/FROM providers/.test(t)) return Promise.resolve(vals[0] === PROV ? [{ id: PROV, name: 'Jo', email: 'jo@studio.test' }] : []);
    if (/FROM subscriptions/.test(t)) return Promise.resolve(o.locked ? [{ status: 'canceled' }] : []);
    if (/FROM clients WHERE provider_id/.test(t)) return Promise.resolve(vals[0] === PROV ? (o.clients || []) : []);
    if (/FROM client_events/.test(t)) return Promise.resolve(o.events || []);
    if (/max\(sent_at\)/.test(t)) { const pre = vals[1].replace('%', ''); let m = 0; for (const [k, v] of log) if (k.startsWith(pre)) m = Math.max(m, v); return Promise.resolve([{ t: m || null }]); }
    if (/FROM review_optouts/.test(t)) return Promise.resolve(optouts.has(vals[0] + '|' + vals[1]) ? [{ 1: 1 }] : []);
    if (/FROM client_prefs/.test(t)) return Promise.resolve([]);
    return Promise.resolve([]);
  };
  const sent = [], msgs = [];
  const kvs = Object.assign({ sc_bizinfo: JSON.stringify({ name: 'Jo Brows' }) }, o.kv || {});
  const deps = {
    q, site: { rr: cleanRR(Object.assign({ on: true, link: 'https://g.page/r/abc/review', delayH: 3, onAt: NOW - 30 * 24 * H }, o.rr || {})) },
    getKVValue: async (p, k) => p === PROV ? (kvs[k] || null) : null,
    conn: o.conn || null, tz: 'UTC', bookCfg: { services: [{ name: 'Brow Lamination', mins: 60 }] },
    BM: { currentState: async ({ payload }) => payload._st || null },
    squareFetch: o.squareFetch,
    claimReminder: async (_c, k) => { if (log.has(k)) return false; log.set(k, NOW); return true; },
    releaseReminder: async (_c, k) => { log.delete(k); },
    sendEmail: async m => { if (o.emailFails) throw new Error('down'); sent.push(m); },
    logEvent: async (p, cid, kind, payload) => { msgs.push({ p, cid, kind, payload }); }
  };
  return { deps, sent, msgs, log };
}
const ann = { id: 'c1', token: 'tok1', name: 'Ann Lee', email: 'ann@x.test', phone: '5551112222' };
const bo = { id: 'c2', token: 'tok2', name: 'Bo', email: '', phone: '' };
const appt = (id, clientId, hoursAgoStart, extra) => Object.assign({ id, clientId, date: new Date(NOW - hoursAgoStart * H).toISOString().slice(0, 10), time: new Date(NOW - hoursAgoStart * H).toISOString().slice(11, 16), tx: 'Brow Lamination' }, extra || {});

// pure timing
const rr = { on: true, delayH: 3, onAt: 0 };
ok(RR.isDueNow(NOW - 3 * H, rr, NOW) === true, 'due exactly at delay');
ok(RR.isDueNow(NOW - 2 * H, rr, NOW) === false, 'not before the delay');
ok(RR.isDueNow(NOW - 3 * H - 47 * H, rr, NOW) === true, 'late run inside 48h still asks');
ok(RR.isDueNow(NOW - 3 * H - 49 * H, rr, NOW) === false, 'too old: left alone');
ok(RR.isDueNow(NOW - 4 * H, { on: true, delayH: 3, onAt: NOW - 1 * H }, NOW) === false, 'visit before she switched it on is never asked');
ok(RR.isDueNow(NOW - 4 * H, { on: false, delayH: 3 }, NOW) === false, 'off');

// 1. an app appointment that ended 3h+ ago: email + message, once
{
  const w = world({ clients: [ann], kv: { sc_manual_appts: JSON.stringify([appt('a1', 'c1', 4.5)]) } });   // started 4.5h ago, 60 min, ended 3.5h ago
  const r = await RR.runProvider(PROV, NOW, w.deps);
  ok(r.asked === 1 && w.sent.length === 1 && w.msgs.length === 1, 'asked once by email and app ' + JSON.stringify(r));
  const m = w.sent[0];
  ok(m && m.to === 'ann@x.test' && m.replyTo === 'jo@studio.test', 'to the client, replies to her');
  ok(m.subject === 'How was your visit with Jo Brows?', 'subject');
  ok(m.html.includes('https://g.page/r/abc/review') && m.html.includes('Hi Ann') && m.html.includes(RR.DEFAULT_MSG.slice(0, 30)), 'link + name + words');
  ok(m.headers && /^<https:\/\/slickchart\.app\/api\/review-optout\?t=/.test(m.headers['List-Unsubscribe']) && m.headers['List-Unsubscribe-Post'] === 'List-Unsubscribe=One-Click', 'one-click unsubscribe headers');
  ok(!m.headers['List-Unsubscribe'].includes('ann@'), 'no email address in the link');
  ok(w.msgs[0].kind === 'provider_message' && w.msgs[0].cid === 'c1' && w.msgs[0].p === PROV && w.msgs[0].payload.text.includes('g.page'), 'thread message to her own client');
  const again = await RR.runProvider(PROV, NOW + 15 * 60e3, w.deps);
  ok(again.asked === 0 && w.sent.length === 1, 'second run does not ask again');
  // a later visit: once-ever (repeatDays 0) means never again
  const w2 = world({ clients: [ann], log: Object.fromEntries(w.log), kv: { sc_manual_appts: JSON.stringify([appt('a2', 'c1', 4.5)]) } });
  const r2 = await RR.runProvider(PROV, NOW, w2.deps);
  ok(r2.asked === 0 && r2.skipped === 1, 'once ever: a client already asked is not asked again');
}
// 2. repeat after N days
{
  const pk = 'revreq:';
  const w0 = world({ clients: [ann], kv: { sc_manual_appts: JSON.stringify([appt('a1', 'c1', 4.5)]) } });
  await RR.runProvider(PROV, NOW, w0.deps);
  const old = Object.fromEntries([...w0.log].map(([k]) => [k, NOW - 100 * 24 * H]));
  const w = world({ clients: [ann], log: old, rr: { repeatDays: 90 }, kv: { sc_manual_appts: JSON.stringify([appt('b1', 'c1', 5)]) } });
  const r = await RR.runProvider(PROV, NOW, w.deps);
  ok(r.asked === 1, 'repeat after 90 days: asked again after 100 days');
  const w3 = world({ clients: [ann], log: old, rr: { repeatDays: 180 }, kv: { sc_manual_appts: JSON.stringify([appt('b1', 'c1', 5)]) } });
  ok((await RR.runProvider(PROV, NOW, w3.deps)).asked === 0, 'repeat 180 days: not yet');
}
// 3. too soon, deleted, no-show, not a client of hers
{
  const w = world({ clients: [ann, bo], kv: {
    sc_manual_appts: JSON.stringify([appt('s1', 'c1', 1.5), appt('d1', 'c1', 4.5), appt('x1', 'cX', 4.5)]),
    sc_deleted_appts: JSON.stringify(['d1']) } });
  ok((await RR.runProvider(PROV, NOW, w.deps)).asked === 0 && !w.sent.length, 'too soon / deleted / unknown client: nothing');
  const start = NOW - 4.5 * H;
  const wn = world({ clients: [ann], kv: { sc_manual_appts: JSON.stringify([appt('n1', 'c1', 4.5)]), sc_attendance: JSON.stringify({ c1: [{ id: 'e', k: 'no_show', appt: start }] }) } });
  ok((await RR.runProvider(PROV, NOW, wn.deps)).asked === 0, 'no-show is never asked');
}
// 4. app-only client (no email): message only; email off
{
  const w = world({ clients: [bo], kv: { sc_manual_appts: JSON.stringify([appt('m1', 'c2', 4.5)]) } });
  const r = await RR.runProvider(PROV, NOW, w.deps);
  ok(r.asked === 1 && !w.sent.length && w.msgs.length === 1, 'no email on file: in-app message only');
  const we = world({ clients: [ann], rr: { email: false }, kv: { sc_manual_appts: JSON.stringify([appt('m2', 'c1', 4.5)]) } });
  await RR.runProvider(PROV, NOW, we.deps);
  ok(!we.sent.length && we.msgs.length === 1, 'email switched off: app only');
}
// 5. off / no google link / locked account / opted out
{
  const mk = o => world(Object.assign({ clients: [ann], kv: { sc_manual_appts: JSON.stringify([appt('o1', 'c1', 4.5)]) } }, o));
  let w = mk({ rr: { on: false } }); ok((await RR.runProvider(PROV, NOW, w.deps)).asked === 0, 'off');
  w = mk({ rr: { link: 'https://www.yelp.com/biz/jo' } }); ok((await RR.runProvider(PROV, NOW, w.deps)).asked === 0 && !w.sent.length, 'non-google link never sent');
  w = mk({ locked: true }); ok((await RR.runProvider(PROV, NOW, w.deps)).asked === 0, 'locked account');
  w = mk({ optouts: [PROV + '|' + RR.emailHash('ANN@x.test ')], rr: { app: false } }); const r = await RR.runProvider(PROV, NOW, w.deps);
  ok(r.asked === 0 && !w.sent.length, 'opted out (case/space-insensitive)');
  w = mk({ emailFails: true, rr: { app: false } }); const rf = await RR.runProvider(PROV, NOW, w.deps);
  ok(rf.asked === 0 && w.log.size === 0, 'email failed: claim released for the next run');
}
// 6. incentive line is never sent
{
  const w = world({ clients: [ann], rr: { msg: 'Leave us 5 stars and get 20% off!' }, kv: { sc_manual_appts: JSON.stringify([appt('i1', 'c1', 4.5)]) } });
  await RR.runProvider(PROV, NOW, w.deps);
  ok(w.sent[0] && !/20% off|5 stars/.test(w.sent[0].html) && w.sent[0].html.includes('Thank you for coming in'), 'incentive words replaced by the default');
  const wm = world({ clients: [ann], rr: { msg: 'So glad you came in today, Jo here!' }, kv: { sc_manual_appts: JSON.stringify([appt('i2', 'c1', 4.5)]) } });
  await RR.runProvider(PROV, NOW, wm.deps);
  ok(wm.sent[0].html.includes('So glad you came in today'), 'her own line used');
}
// 7. link booking confirmed + Square kept / cancelled
{
  const st = { status: 'confirmed', date: new Date(NOW - 4.5 * H).toISOString().slice(0, 10), time: new Date(NOW - 4.5 * H).toISOString().slice(11, 16), treatment: 'Brow Lamination' };
  const w = world({ clients: [ann], events: [{ id: 'ev1', client_id: 'c1', created_at: NOW - 5 * 24 * H, payload: JSON.stringify({ date: st.date, _st: st }) }, { id: 'ev2', client_id: 'c1', created_at: NOW - 5 * 24 * H, payload: JSON.stringify({ date: st.date, _st: Object.assign({}, st, { status: 'cancelled' }) }) }] });
  ok((await RR.runProvider(PROV, NOW, w.deps)).asked === 1, 'confirmed link booking asked once (cancelled one not)');
  const sq = async (path) => {
    if (path === '/v2/locations') return { locations: [{ id: 'L1' }] };
    if (path.startsWith('/v2/bookings')) return { bookings: [
      { id: 'b1', status: 'ACCEPTED', customer_id: 'cu1', start_at: new Date(NOW - 5 * H).toISOString(), appointment_segments: [{ duration_minutes: 90 }] },
      { id: 'b2', status: 'NO_SHOW', customer_id: 'cu2', start_at: new Date(NOW - 5 * H).toISOString() },
      { id: 'b3', status: 'CANCELLED_BY_CUSTOMER', customer_id: 'cu2', start_at: new Date(NOW - 5 * H).toISOString() }] };
    if (path === '/v2/customers/cu1') return { customer: { email_address: 'ANN@x.test', given_name: 'Ann' } };
    if (path === '/v2/customers/cu2') return { customer: { email_address: 'zed@x.test', given_name: 'Zed' } };
    return {};
  };
  const ws = world({ clients: [ann], conn: { token: 'sq-own' }, squareFetch: sq });
  const rs = await RR.runProvider(PROV, NOW, ws.deps);
  ok(rs.asked === 1 && ws.sent.length === 1 && ws.sent[0].to === 'ann@x.test' && !ws.sent.some(m => m.to === 'zed@x.test'), 'Square: kept visit asked, no-show/cancel not ' + JSON.stringify(rs));
}
// 8. opt-out token
{
  const t = RR.optoutToken(PROV, 'ann@x.test');
  const r = RR.readOptoutToken(t);
  ok(r && r.providerId === PROV && r.emailHash === RR.emailHash('ann@x.test'), 'token round trip');
  ok(!t.includes('ann'), 'token has no email');
  const parts = t.split('.');
  ok(RR.readOptoutToken(Buffer.from('prov_other').toString('base64url') + '.' + parts[1] + '.' + parts[2]) === null, 'token for another provider refused');
  ok(RR.readOptoutToken(parts[0] + '.' + 'a'.repeat(40) + '.' + parts[2]) === null, 'tampered hash refused');
  ok(RR.readOptoutToken('garbage') === null, 'garbage refused');
}
console.log(`${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
