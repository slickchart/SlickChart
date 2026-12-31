// Her Google events, read for her SlickChart schedule (2026-12-31, Lisa Solomon's YouCanBookMe ask).
// lib/google-cal.js googleEventsBetween + showEventsMode against stubbed Postgres and Google.
// What must hold:
//   - only the CALLER's accounts are read (§0.1): the SQL carries her provider id, nothing else
//   - SlickChart's own events, cancelled, all-day, Free and declined events never come back
//   - the booker added as a guest comes back as a guest (that is how a client is matched)
//   - a second page of results is read, a dead account does not hide the healthy one
//   - the setting reads 'match' until she chooses, and only match/all/off are accepted
//   node scratchpad/test-gcal-events-server.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const SRC = new URL('../slickchart-vercel/lib/google-cal.js', import.meta.url).pathname;
const OUT = '/tmp/sc-gcal-events-undertest.mjs';
const results = []; const check = (n, p, d) => results.push({ n, p: !!p, d: d || '' });

const ROWS = [
  { id: 'lisa:1', provider_id: 'lisa', label: 'lisa@x.com', access_token: 'TOK1', refresh_token: 'r', expires_at: Date.now() + 3600e3, show_events: null, created_at: 1 },
  { id: 'lisa:2', provider_id: 'lisa', label: 'dead', access_token: '', refresh_token: null, expires_at: 0, show_events: null, created_at: 2 },
  { id: 'other:1', provider_id: 'other', label: 'o@x.com', access_token: 'TOKO', refresh_token: 'r', expires_at: Date.now() + 3600e3, show_events: 'all', created_at: 1 },
];
const seenSQL = [];
globalThis.__SCSQL = (strings, values) => {
  const t = strings.join('?').replace(/\s+/g, ' ').trim().toLowerCase();
  seenSQL.push({ t, values });
  if (/^(create|alter)/.test(t)) return [];
  if (t.startsWith('select') && t.includes('from google_accounts')) return ROWS.filter(r => r.provider_id === String(values[0]));
  if (t.startsWith('update google_accounts set show_events')) { ROWS.filter(r => r.provider_id === String(values[2])).forEach(r => r.show_events = values[0]); return []; }
  if (t.startsWith('update')) return [];
  if (t.startsWith('select')) return [];
  if (t.startsWith('insert')) return [];
  throw new Error('unhandled ' + t);
};
let src = readFileSync(SRC, 'utf8');
src = src.replace(/import \{ sql, dbEnabled \} from '\.\/db\.js';/, "const dbEnabled=()=>true;\nconst sql=()=>((s,...v)=>globalThis.__SCSQL(s,v));");
writeFileSync(OUT, src);
const calls = [];
globalThis.fetch = async (url, opts = {}) => {
  const auth = String((opts.headers && opts.headers.Authorization) || '');
  calls.push({ url: String(url), auth });
  if (String(url).includes('oauth2')) return { ok: false, status: 400, json: async () => ({ error: 'invalid_grant' }) };
  const u = new URL(url);
  const page = u.searchParams.get('pageToken');
  const ev = (id, extra) => Object.assign({ id, status: 'confirmed', summary: 'Ev ' + id,
    start: { dateTime: '2027-01-05T18:00:00Z' }, end: { dateTime: '2027-01-05T19:00:00Z' } }, extra || {});
  if (!page) return { ok: true, status: 200, json: async () => ({ nextPageToken: 'P2', items: [
    ev('ycbm1', { summary: 'Jane Doe', description: 'Phone: 805-555-1212', attendees: [{ email: 'LISA@x.com', self: true, responseStatus: 'accepted' }, { email: 'Jane@Example.com', displayName: 'Jane Doe' }] }),
    ev('ours', { extendedProperties: { private: { slickchartApptId: 'ma_1' } } }),
    ev('gone', { status: 'cancelled' }),
    ev('allday', { start: { date: '2027-01-05' }, end: { date: '2027-01-06' } }),
    ev('free', { transparency: 'transparent' }),
    ev('declined', { attendees: [{ email: 'lisa@x.com', self: true, responseStatus: 'declined' }] }),
  ] }) };
  return { ok: true, status: 200, json: async () => ({ items: [ev('page2')] }) };
};
const M = await import(OUT + '?' + Date.now());
const r = await M.googleEventsBetween('lisa', Date.parse('2027-01-01'), Date.parse('2027-02-01'));
const ids = r.events.map(e => e.id).sort();
check('keeps the booking and the second page only', JSON.stringify(ids) === JSON.stringify(['page2', 'ycbm1']), JSON.stringify(ids));
const y = r.events.find(e => e.id === 'ycbm1') || {};
check('the booker comes back as a guest, lowercased, and she does not', y.guests && y.guests.length === 1 && y.guests[0].email === 'jane@example.com', JSON.stringify(y.guests));
check('notes and times come through', /805-555-1212/.test(y.desc) && y.start === '2027-01-05T18:00:00.000Z', y.desc + ' ' + y.start);
check('only her own account token was used for Google', calls.filter(c => c.url.includes('/events')).every(c => c.auth === 'Bearer TOK1'), JSON.stringify(calls.map(c => c.auth)));
check('the dead account is reported, not fatal', r.accounts === 1 && r.reconnect.length === 1, JSON.stringify(r));
check('every account SELECT is scoped to her id', seenSQL.filter(s => s.t.startsWith('select')).every(s => s.values.includes('lisa')), '');
check('showing Google events starts Off (opt-in)', M.showEventsMode(ROWS.filter(x => x.provider_id === 'lisa')) === 'off');
check('sending to Google starts On (what every connection already does)', M.pushEventsOn(ROWS.filter(x => x.provider_id === 'lisa')) === true);
check('bad mode refused', (await M.setShowEvents('lisa', 'everything')) === false);
await M.setShowEvents('lisa', 'all');
check('her choice is saved on her rows only', ROWS.filter(x => x.provider_id === 'lisa').every(x => x.show_events === 'all') && ROWS.find(x => x.id === 'other:1').show_events === 'all', '');
await M.setShowEvents('lisa', 'off');
check('off sticks and the other provider is untouched', M.showEventsMode(ROWS.filter(x => x.provider_id === 'lisa')) === 'off' && ROWS.find(x => x.id === 'other:1').show_events === 'all', '');
globalThis.__SCSQL_orig = globalThis.__SCSQL;
globalThis.__SCSQL = (st, v) => { const t = st.join('?').replace(/\s+/g, ' ').trim().toLowerCase();
  if (t.startsWith('update google_accounts set push_events')) { ROWS.filter(r => r.provider_id === String(v[2])).forEach(r => r.push_events = v[0]); return []; }
  return globalThis.__SCSQL_orig(st, v); };
check('a non-yes/no push value is refused', (await M.setPushEvents('lisa', 'no')) === false);
await M.setPushEvents('lisa', false);
check('sending off is saved on her rows only', M.pushEventsOn(ROWS.filter(x => x.provider_id === 'lisa')) === false && ROWS.find(x => x.id === 'other:1').push_events === undefined, '');
// The API forces an empty list when sending is off, so an old build cannot keep writing.
const api = readFileSync(new URL('../slickchart-vercel/api/google-cal.js', import.meta.url), 'utf8');
check('POST reconciles against an empty list when sending is off', /syncApptsToGoogle\(providerId, pushOn \? appts\.slice\(0, 500\) : \[\]\)/.test(api));
let bad = 0; for (const x of results) { console.log((x.p ? 'PASS ' : 'FAIL ') + x.n + (x.p ? '' : '  ' + x.d)); if (!x.p) bad++; }
console.log(bad ? bad + ' FAILED' : 'ALL ' + results.length + ' PASS'); process.exit(bad ? 1 : 0);
