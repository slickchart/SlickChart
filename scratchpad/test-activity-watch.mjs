// The hourly provider-activity watch (api/admin/activity-watch.js, 2026-11-19), run against a REAL
// Postgres (PGlite). Seeds the trouble actually seen in live logs on 2026-11-18 (saves refused as too
// large on repeat, someone refused at sign-in twice then asking for a reset, a phone signed out by the
// app, "did not work" messages, a new account stuck in setup, a refused sign-up) next to a healthy
// provider, and requires: each one flagged at the right level with a stable key, nothing older than
// `since` reported, the healthy account silent, a sign-out she asked for not flagged, and no full
// email anywhere in the reply.
//   PGLITE=<dir containing node_modules/@electric-sql/pglite> node scratchpad/test-activity-watch.mjs
import fs from 'fs'; import os from 'os'; import path from 'path'; import { pathToFileURL } from 'url';
const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../slickchart-vercel');
const PGL = process.env.PGLITE || '/tmp/claude-0/9264-pgl';
const { PGlite } = await import(pathToFileURL(path.join(PGL, 'node_modules/@electric-sql/pglite/dist/index.js')));
const db = new PGlite();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watch-'));
for (const d of ['api/admin', 'lib']) fs.mkdirSync(path.join(dir, d), { recursive: true });
for (const f of ['activity-watch.js', 'health-sweep.js']) fs.copyFileSync(path.join(SRC, 'api/admin', f), path.join(dir, 'api/admin', f));
// Every lib file the endpoints import (the list grows as other checks are added); lib/db.js and referral are stubbed below.
for (const f of fs.readdirSync(path.join(SRC, 'lib'))) if (f.endsWith('.js') && f !== 'db.js') fs.copyFileSync(path.join(SRC, 'lib', f), path.join(dir, 'lib', f));
fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
fs.writeFileSync(path.join(dir, 'lib/referral.js'), 'export async function stripeApi(){ return {}; }');
fs.writeFileSync(path.join(dir, 'api/feedback.js'), 'export async function monitorKeyOk(){return true;}');
fs.writeFileSync(path.join(dir, 'lib/db.js'), `
export function dbEnabled(){return true;} export async function ensureProvidersTable(){}
export function sql(){ return async (strs, ...v) => { let t=''; strs.forEach((s,i)=>{t+=s+(i<v.length?'$'+(i+1):'');}); const r = await globalThis.__db.query(t, v); return r.rows; }; }`);
globalThis.__db = db;
const H = 3600 * 1000, now = Date.now(), since = now - 2 * H;
await db.exec(`
CREATE TABLE providers (id text PRIMARY KEY, email text UNIQUE NOT NULL, created_at timestamptz DEFAULT now());
CREATE TABLE sessions (id text PRIMARY KEY, provider_id text NOT NULL, created_at timestamptz DEFAULT now());
CREATE TABLE kv (owner text, k text, v text, PRIMARY KEY(owner,k));
CREATE TABLE login_attempts (email text, ts timestamptz DEFAULT now());
CREATE TABLE signup_problems (email text, kind text, match text, detail text, alerted boolean, at timestamptz DEFAULT now());
`);
const P = [['p_ok', 'happyprovider@gmail.com', 300], ['p_big', 'rosalind@yahoo.com', 300], ['p_new', 'newbie@gmail.com', 4], ['p_fresh', 'fresh@gmail.com', 0.3]];
for (const [id, e, h] of P) await db.query('INSERT INTO providers VALUES ($1,$2,$3)', [id, e, new Date(now - h * H).toISOString()]);
await db.exec(`INSERT INTO sessions VALUES ('s1','p_ok'),('s2','p_big'),('s3','p_new'); INSERT INTO kv VALUES ('p_ok','sc_onboarded','true'),('p_big','sc_onboarded','true');`);
await db.query(`INSERT INTO signup_problems (email, kind, detail, at) VALUES ('tahoo@tahoo.com','checkout-typo','paid as ...@tahoo.com', $1), ('old@x.com','signup-refused','409 old', $2), ('moved@x.com','moved','Ashley moved the payment', $1)`, [new Date(now - 0.5 * H).toISOString(), new Date(now - 30 * H).toISOString()]);
for (let i = 0; i < 4; i++) await db.query('INSERT INTO login_attempts VALUES ($1,$2)', ['stuck@gmail.com', new Date(now - (1 + i * 0.1) * H).toISOString()]);
await db.query('INSERT INTO login_attempts VALUES ($1,$2)', ['longago@gmail.com', new Date(now - 20 * H).toISOString()]);
// Failed 3x, then made her account (a session after the failures): not stuck.
for (let i = 0; i < 3; i++) await db.query('INSERT INTO login_attempts VALUES ($1,$2)', ['fresh@gmail.com', new Date(now - 0.5 * H).toISOString()]);
await db.query("INSERT INTO sessions VALUES ('s4','p_fresh', $1)", [new Date(now - 0.3 * H).toISOString()]);
await db.query('INSERT INTO login_attempts VALUES ($1,$2)', ['longago@gmail.com', new Date(now - 21 * H).toISOString()]);
// 2026-11-22: an unpaid-looking sign-up, then she made the account and signed in: watch, not urgent. One with no account since stays urgent.
await db.query("INSERT INTO signup_problems (email, kind, detail, at) VALUES ('fresh@gmail.com','signup-unpaid','', $1), ('nopay@gmail.com','signup-unpaid','', $1)", [new Date(now - 0.5 * H).toISOString()]);

const { ensureAppLaunchTable } = await import(pathToFileURL(path.join(dir, 'lib/app-launch-log.js')));
await ensureAppLaunchTable();
const ev = (mins, e, d = '') => ({ t: now - mins * 60000, e, d });
const logs = [
  ['dev_ok', 'happyprovider@gmail.com', 'ios', [ev(50, 'launch'), ev(49, 'screen', 'home'), ev(30, 'signout'), ev(30, 'token-dropped', 'Object.logout < _doLogout'), ev(600, 'error', 'old error before since')]],
  ['dev_big', 'rosalind@yahoo.com', 'ios', [ev(40, 'store-413', 'sc_autos 5748KB of 1 keys'), ev(39, 'store-413', 'sc_autos 8622KB of 1 keys'), ev(38, 'store-413', 'sc_autos 11497KB of 1 keys'),
    ev(30, 'toast-err', 'clients: Could not save 3 photos'), ev(29, 'toast-err', 'clients: Could not save 5 photos'), ev(28, 'toast-err', 'clients: Could not save 2 photos'), ev(20, 'token-dropped', '_pullInner')]],
  ['dev_door', null, 'ios', [ev(80, 'launch'), ev(80, 'signin-screen', 'welcome'), ev(79, 'signin-screen', 'login'), ev(79, 'signin-refused', 'Email or password is incorrect.'),
    ev(70, 'signin-refused', 'Email or password is incorrect.'), ev(69, 'signin-screen', 'reset'), ev(68, 'signin-screen', 'sent')]],
  // 2026-12-21 Jaimie: tapped Upload your logo again and again, the iPhone picker gave nothing back, nothing logged.
  ['dev_typed', 'typist@gmail.com', 'ios', [ev(20, 'typing-restored', 'client tj-note (154 chars)'), ev(18, 'typing-restored', 'client tj-note (12 chars)')]],
  ['dev_pick', 'jaimie@gmail.com', 'ios', [ev(30, 'pick-open', 'logo'), ev(29, 'pick-none', 'logo'), ev(25, 'pick-open', 'logo'), ev(24, 'pick-none', 'logo (no answer in 2 min)'),
    ev(20, 'pick-open', 'photo'), ev(19, 'pick-none', 'photo'), ev(15, 'pick-open', 'photo'), ev(14, 'pick-got', 'photo 2'), ev(12, 'pick-open', 'guide-file'), ev(11, 'pick-cancel', 'guide-file'), ev(10, 'pick-open', 'guide-file'), ev(9, 'pick-cancel', 'guide-file')]],
  ['dev_web', 'newbie@gmail.com', 'web-mac', [ev(10, 'error', 'TypeError: x is undefined at renderCal'), ev(9, 'prev-launch-cut-off'), ev(5, 'prev-launch-cut-off'), ev(4, 'camera-fail', 'NotAllowedError'), ev(3, 'camera-fail', 'User cancelled photos app'), ev(2, 'camera-closed', 'User cancelled photos app')]],
];
for (const [k, e, plat, events] of logs) await db.query(`INSERT INTO app_launch_logs (device_key, email, platform, build, events, updated_at) VALUES ($1,$2,$3,'2026-11-18f',$4::jsonb, now())`, [k, e, plat, JSON.stringify(events)]);
await db.query(`INSERT INTO app_launch_logs (device_key, email, platform, build, events, updated_at) VALUES ('dev_stale','happyprovider@gmail.com','ios','x','[{"t":1,"e":"error","d":"ancient"}]'::jsonb, now() - interval '3 days')`);
// The phone app's "Can't open SlickChart" page logs each showing under a new random device (build 'shell').
// Two showings while the phone said online, one with no signal, one older than since: one watch item, counted across devices.
for (const [k, d, t] of [['offline-aaaa1111', 'phone says online', now - 0.5 * H], ['offline-bbbb2222', 'phone says online', now - 0.4 * H], ['offline-cccc3333', 'phone says offline', now - 0.3 * H], ['offline-dddd4444', 'phone says online', since - 60000]])
  await db.query(`INSERT INTO app_launch_logs (device_key, email, platform, build, events, updated_at) VALUES ($1,NULL,'app','shell',$2::jsonb, now())`, [k, JSON.stringify([{ t, e: 'offline-page-shown', d }])]);
const { ensureDeviceReportsTable } = await import(pathToFileURL(path.join(dir, 'lib/device-report.js')));
await ensureDeviceReportsTable();
await db.query(`INSERT INTO device_reports VALUES ('p_big','dev_big',$1::jsonb, now())`, [JSON.stringify({ platform: 'ios', kind: 'app', memOnly: 1, idbWorks: false, unsent: 7, memKeys: 'sc_room_draft_…', storageKB: 5100 })]);
await db.query(`INSERT INTO device_reports VALUES ('p_ok','dev_ok',$1::jsonb, now())`, [JSON.stringify({ platform: 'ios', kind: 'app', unsent: 1, idbWorks: true })]);
// New builds say how many changes have waited over 5 minutes. 6 still going up at launch is a phone saving fine;
// 6 waiting over 5 minutes is not.
await db.query(`INSERT INTO providers VALUES ('p_tr','transit@gmail.com',$1),('p_st','stuckphone@gmail.com',$1)`, [new Date(now - 300 * H).toISOString()]);
await db.query(`INSERT INTO kv VALUES ('p_tr','sc_onboarded','true'),('p_st','sc_onboarded','true')`);
await db.query(`INSERT INTO device_reports VALUES ('p_tr','dev_tr',$1::jsonb, now())`, [JSON.stringify({ platform: 'android', kind: 'app', unsent: 6, unsentStale: 0, idbWorks: true })]);
await db.query(`INSERT INTO device_reports VALUES ('p_st','dev_st',$1::jsonb, now())`, [JSON.stringify({ platform: 'android', kind: 'app', unsent: 6, unsentStale: 6, idbWorks: true })]);

const { runWatch, shape, deviceProblems } = await import(pathToFileURL(path.join(dir, 'api/admin/activity-watch.js')));
const r = await runWatch(db.query ? (strs, ...v) => { let t = ''; strs.forEach((s, i) => { t += s + (i < v.length ? '$' + (i + 1) : ''); }); return db.query(t, v).then(x => x.rows); } : null, since);
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const find = (kind, acct) => r.problems.filter(p => p.kind === kind && (!acct || p.account.startsWith(acct)));
console.log(JSON.stringify(r.counts), r.problems.map(p => p.level + ' ' + p.kind + ' ' + p.account + ': ' + p.detail).join('\n'));
ok(r.errors.length === 0, 'no section failed: ' + r.errors.join('; '));
ok(find('save-refused', 'ros')[0]?.level === 'urgent', 'saves refused as too large is urgent');
ok(find('didnt-work', 'ros').length === 1 && find('didnt-work', 'ros')[0].count === 3 && find('didnt-work', 'ros')[0].level === 'fix', '"Could not save N photos" x3 grouped into one fix');
ok(find('typing-restored', 'typ')[0]?.level === 'fix' && /2x/.test(find('typing-restored', 'typ')[0]?.detail || '') && /client tj-note/.test(find('typing-restored', 'typ')[0]?.detail || ''), 'a put-back of unsaved typing is a fix, naming the screen and box');
ok(find('picker-nothing', 'jai').find(p => p.key.endsWith('|logo'))?.level === 'fix', 'logo picker gave nothing back twice: fix');
ok(/2x/.test(find('picker-nothing', 'jai').find(p => p.key.endsWith('|logo'))?.detail || ''), 'it says how many times');
ok(find('picker-nothing', 'jai').find(p => p.key.endsWith('|photo'))?.level === 'watch', 'one empty photo pick (and one that worked): watch');
ok(!find('picker-nothing', 'jai').some(p => p.key.endsWith('|guide-file')), 'a cancel is her choice, not flagged');
ok(find('signed-out', 'ros')[0]?.level === 'urgent', 'app signing her out is urgent');
ok(find('signed-out', 'hap').length === 0, 'a sign-out she asked for is not flagged');
ok(!r.problems.some(p => p.account.startsWith('hap')), 'healthy provider raises nothing (old error, 1 unsent, stale device ignored)');
const door = find('stuck-at-door', '(not');
ok(door.length === 1 && door[0].level === 'urgent' && /reset/.test(door[0].detail), 'refused twice + reset asked = urgent stuck at the door');
ok(find('script-error', 'new')[0]?.level === 'fix', 'script error on a computer flagged');
ok(find('launch-cut-off', 'new').length === 0, 'a closed browser tab is not a crash');
ok(find('camera', 'new').length === 1 && find('camera', 'new')[0].count === 1, 'camera failure flagged; her closing the camera herself is not counted');
ok(find('storage', 'ros').length === 1 && find('not-saving', 'ros').length === 1, 'device report: storage broken + 7 unsaved flagged');
// 2026-12-08: a full phone says WHICH items it is holding and how big its settings box is, so nobody has to ask.
ok(/held in memory: sc_room_draft_…/.test((find('storage', 'ros')[0] || {}).detail || '') && /settings box 5100 KB/.test((find('storage', 'ros')[0] || {}).detail || ''), 'device report: names the held items and the settings box size', find('storage', 'ros'));
ok(find('not-saving', 'tra').length === 0, '6 changes still going up at launch (none older than 5 min) is not flagged');
ok(find('not-saving', 'stu').length === 1, '6 changes waiting over 5 minutes is flagged');
ok(find('failed-sign-in', 'stu')[0]?.level === 'urgent', '4 failed sign-ins in the window is urgent');
ok(find('failed-sign-in', 'fre').length === 0, 'failed 3x then got in another way is not stuck');
ok(find('failed-sign-in', 'lon').length === 0, 'failed sign-ins before since are not reported');
ok(find('setup-stuck', 'new')[0]?.level === 'fix', 'account 4h old, setup never finished');
ok(find('setup-stuck', 'fre').length === 0, 'account 20 minutes old is given time');
ok(find('signup:checkout-typo').length === 1 && find('signup:signup-refused').length === 0, 'sign-up problems inside the window only');
ok(find('signup:moved')[0]?.level === 'watch', 'a payment Ashley moved herself is not urgent');
ok(find('signup:signup-unpaid').find(x => /^fre/.test(x.account))?.level === 'watch' && /not stuck/.test(find('signup:signup-unpaid').find(x => /^fre/.test(x.account))?.detail), 'a sign-up problem followed by a sign-in on that email is a watch line', JSON.stringify(find('signup:signup-unpaid')));
ok(find('signup:signup-unpaid').find(x => /^nop/.test(x.account))?.level === 'urgent', 'a sign-up problem with no sign-in since stays urgent');
ok(Math.abs(find('save-refused', 'ros')[0].last - (now - 38 * 60000)) < 1000, 'last = when the trouble happened, not the device\'s newest event');
ok(r.problems[0].level === 'urgent', 'worst first');

// 2026-12-06: a CLIENT went round "I'm a client" -> code screen three times on an iPhone and the watch said nothing.
{
  const T = now - 40 * 60000, E = (m, e, d) => ({ t: T + m * 60000, e, d });
  const base = { email: null, device_key: 'dev-vjuuw9', platform: 'ios', build: '2026-12-05c' };
  // The real event shape from that phone (older build: screens only).
  const real = deviceProblems({ ...base, events: [E(0, 'signin-screen', 'client'), E(1, 'signin-screen', 'clientcode'), E(2, 'hidden'), E(3, 'visible'),
    E(4, 'signin-screen', 'client'), E(5, 'signin-screen', 'clientcode'), E(10, 'launch', '/slickchart'), E(11, 'signin-screen', 'welcome'), E(12, 'signin-screen', 'client'), E(13, 'signin-screen', 'clientcode')] }, since);
  const c1 = real.filter(p => p.kind === 'client-stuck-at-door');
  ok(c1.length === 1 && c1[0].level === 'watch' && /3x/.test(c1[0].detail), 'client round the code screen 3x (old build) is flagged: ' + JSON.stringify(c1));
  ok(!real.some(p => p.kind === 'stuck-at-door'), 'and not as a provider stuck at the door');
  const refused = deviceProblems({ ...base, build: '2026-12-06a', events: [E(0, 'signin-screen', 'client'), E(1, 'client-code', 'sent'), E(1, 'signin-screen', 'clientcode'),
    E(3, 'client-code-refused', 'verify: That code has expired — request a new one.'), E(4, 'client-code-refused', 'verify: That code has expired — request a new one.')] }, since);
  const c2 = refused.filter(p => p.kind === 'client-stuck-at-door');
  ok(c2.length === 1 && c2[0].level === 'urgent' && /expired/.test(c2[0].detail) && /1 codes sent/.test(c2[0].detail), 'two refused codes is urgent and says why: ' + JSON.stringify(c2));
  const got = deviceProblems({ ...base, build: '2026-12-06a', events: [E(0, 'signin-screen', 'clientcode'), E(1, 'client-code-refused', 'verify: no match'), E(2, 'signin-screen', 'clientcode'), E(3, 'client-code-refused', 'verify: no match'), E(4, 'client-code-ok')] }, since);
  ok(!got.some(p => p.kind === 'client-stuck-at-door'), 'a client who got in after two wrong codes is not flagged');
  const old = deviceProblems({ ...base, events: [{ t: since - 60000, e: 'signin-screen', d: 'clientcode' }, { t: since - 50000, e: 'signin-screen', d: 'clientcode' }] }, since);
  ok(!old.some(p => p.kind === 'client-stuck-at-door'), 'nothing older than since');
}
{
  const sh = r.problems.filter(p => p.kind === 'app-shell-offline');
  ok(sh.length === 1, 'app opening page shown while online: ONE item across the random shell devices');
  ok(sh[0] && sh[0].level === 'watch' && sh[0].count === 2 && /2x while the phone said it was online \(\+1x with no signal\)/.test(sh[0].detail), 'counts only showings since `since`, online ones apart: ' + (sh[0] && sh[0].detail));
  ok(!r.problems.some(p => /offline-/.test(String(p.key)) && p.kind !== 'app-shell-offline'), 'no per-device noise for the shell logs');
  const { shellOfflineProblems } = await import(pathToFileURL(path.join(dir, 'api/admin/activity-watch.js')));
  const three = shellOfflineProblems([1, 2, 3].map(i => ({ build: 'shell', events: [{ t: now - i * 1000, e: 'offline-page-shown', d: 'phone says online' }] })), since);
  ok(three.length === 1 && three[0].level === 'fix', '3 showings while online is a fix');
  ok(shellOfflineProblems([{ build: 'shell', events: [{ t: now, e: 'offline-page-shown', d: 'phone says offline' }] }], since).length === 0, 'no signal only: nothing raised');
}
const keys = r.problems.map(p => p.key); ok(new Set(keys).size === keys.length, 'every key is unique');
const r2 = await runWatch((strs, ...v) => { let t = ''; strs.forEach((s, i) => { t += s + (i < v.length ? '$' + (i + 1) : ''); }); return db.query(t, v).then(x => x.rows); }, since);
ok(JSON.stringify(r2.problems.map(p => p.key)) === JSON.stringify(keys), 'keys are stable across runs');
ok(shape('Could not save 3 photos') === shape('Could not save 12 photos'), 'message shape ignores numbers');
const txt = JSON.stringify(r);
ok(!/transit@|stuckphone@|rosalind@|happyprovider@|newbie@|stuck@gmail|tahoo@tahoo|moved@x/.test(txt), 'no full email anywhere in the reply');
console.log(fail ? fail + ' FAILED' : 'ALL PASS');
process.exit(fail ? 1 : 0);
