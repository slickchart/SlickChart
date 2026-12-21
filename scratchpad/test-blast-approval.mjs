// Ashley 2026-12-21: an email to many providers goes out ONLY after she taps Send it on her phone.
// Runs the real endpoints (provider-email, provider-email-approve, announcements' email path) and the
// real lib/blast-approval.js + lib/announce-email.js against a real Postgres (PGlite). Resend, push and
// sessions are stubbed and recorded.
//   PGLITE=/tmp/pgl node scratchpad/test-blast-approval.mjs
// CONTROL=1 runs the OLD provider-email.js from git (HEAD~ or $OLD_REF) and MUST fail: it sends at once.
import fs from 'fs'; import os from 'os'; import path from 'path'; import { pathToFileURL } from 'url'; import { execSync } from 'child_process';
const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../slickchart-vercel');
const PGL = process.env.PGLITE || '/tmp/pgl';
const { PGlite } = await import(pathToFileURL(path.join(PGL, 'node_modules/@electric-sql/pglite/dist/index.js')));
const db = new PGlite(); globalThis.__db = db;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blast-'));
for (const d of ['api/admin', 'lib']) fs.mkdirSync(path.join(dir, d), { recursive: true });
const cp = f => fs.copyFileSync(path.join(SRC, f), path.join(dir, f));
['api/admin/provider-email-approve.js', 'api/announcements.js', 'lib/blast-approval.js', 'lib/announce-email.js', 'lib/outbound-guard.js'].forEach(cp);
if (process.env.CONTROL) fs.writeFileSync(path.join(dir, 'api/admin/provider-email.js'), execSync('git -C ' + SRC + ' show ' + (process.env.OLD_REF || 'origin/claude/friendly-dirac-n55456') + ':slickchart-vercel/api/admin/provider-email.js'));
else cp('api/admin/provider-email.js');
fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
fs.writeFileSync(path.join(dir, 'lib/db.js'), `export function dbEnabled(){return true;} export async function ensureProvidersTable(){}
export function sql(){ return async (strs, ...v) => { let t=''; strs.forEach((s,i)=>{t+=s+(i<v.length?'$'+(i+1):'');}); const r = await globalThis.__db.query(t, v); return r.rows; }; }`);
fs.writeFileSync(path.join(dir, 'lib/auth.js'), `export async function sessionOk(){return true;} export function verifyToken(t){ return t==='founder-tok'?{u:'p-ash',e:'ashley@x.test',sid:'s1'}:(t==='prov-tok'?{u:'p-other',e:'other@x.test',sid:'s2'}:null); } export async function isSessionValid(){return true;}`);
fs.writeFileSync(path.join(dir, 'api/feedback.js'), `export async function monitorKeyOk(req){ return String(req.headers.authorization||'')==='Monitor good-key'; }`);
fs.writeFileSync(path.join(dir, 'lib/app-launch-log.js'), `export function maskEmail(e){return String(e).replace(/^(.).*@/,'$1***@');}`);
fs.writeFileSync(path.join(dir, 'lib/email.js'), `export async function sendEmail(m){ (globalThis.__mail ||= []).push(m); return {ok:true}; }`);
fs.writeFileSync(path.join(dir, 'lib/nurture.js'), `export function wrap(h,e){return '<html>'+h+'</html>';} export function footerText(){return '\\nunsub';} export async function resendUnsubscribedSet(){return new Set();} export async function ensureNurtureTables(q){ await q\`CREATE TABLE IF NOT EXISTS nurture_optout (email text primary key)\`; }`);
fs.writeFileSync(path.join(dir, 'lib/fcm.js'), `export function nativePushConfigured(){return true;}
export async function founderAccounts(){ return {emails:['ashley@x.test'], byEmail:['p-ash'], bySession:[]}; }
export async function pushReport(kind,id,payload){ (globalThis.__push ||= []).push({kind,id,payload}); const n = globalThis.__phones ?? 1; return {sent:n, devices:n, results:[]}; }
export async function pushFoundersReport(p){ (globalThis.__webAndPhone ||= []).push(p); return {sent:1,devices:1}; }`);
// announcements.js imports
fs.writeFileSync(path.join(dir, 'lib/announce-push.js'), `export async function pushAnnouncementToProviders(){ return {sent:0,devices:0}; }`);
const annSrc = fs.readFileSync(path.join(dir, 'api/announcements.js'), 'utf8');
for (const m of annSrc.matchAll(/from '\.\.\/lib\/([a-z-]+)\.js'/g)) if (!fs.existsSync(path.join(dir, 'lib', m[1] + '.js'))) fs.writeFileSync(path.join(dir, 'lib', m[1] + '.js'), 'export default {};');
process.env.RESEND_API_KEY = 'k'; process.env.FOUNDER_EMAILS = 'ashley@x.test'; process.env.OWNER_EMAIL = 'ashley@x.test'; process.env.SESSION_SECRET = 's';
const resend = []; globalThis.fetch = async (url, o) => { resend.push(JSON.parse(o.body)); return { ok: true, status: 200, json: async () => ({}) }; };

await db.exec(`CREATE TABLE subscriptions (email text PRIMARY KEY, status text);
CREATE TABLE providers (id text PRIMARY KEY, email text, created_at timestamptz DEFAULT now());
CREATE TABLE announcements (id bigserial PRIMARY KEY, title text, body text, ts timestamptz DEFAULT now());
INSERT INTO subscriptions VALUES ('a@p.test','active'),('b@p.test','active'),('c@p.test','active'),('gone@p.test','canceled'),('ashley@x.test','active');
INSERT INTO providers (id,email) VALUES ('p1','a@p.test'),('p2','b@p.test');`);

const PE = (await import(pathToFileURL(path.join(dir, 'api/admin/provider-email.js')))).default;
const AP = (await import(pathToFileURL(path.join(dir, 'api/admin/provider-email-approve.js')))).default;
function call(h, { method = 'POST', auth = '', body = {}, query = {} } = {}) {
  return new Promise(resolve => {
    const res = { _h: {}, statusCode: 200, setHeader(k, v) { this._h[k] = v; }, status(c) { this.statusCode = c; return this; },
      json(j) { resolve({ status: this.statusCode, json: j, text: JSON.stringify(j) }); }, send(t) { resolve({ status: this.statusCode, text: String(t), headers: this._h }); } };
    Promise.resolve(h({ method, headers: auth ? { authorization: auth } : {}, body, query }, res)).catch(e => resolve({ status: 599, text: String(e && e.stack) }));
  });
}
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const E = { audience: 'paid', campaign: 'what-changed-2026-12', subject: 'A quick question from Ashley', body: 'Hi there,\n\nWhat has SlickChart changed for you?\n\nAshley', expect: 3 };

// 1. The exact 2026-12-21 call (her browser login) sends NOTHING and pushes her phone.
const r1 = await call(PE, { auth: 'Bearer founder-tok', body: E });
ok(resend.length === 0, 'founder login: nothing emailed (' + resend.length + ' Resend calls)');
ok(r1.status === 202 && r1.json && r1.json.waitingForPhone === true && r1.json.sent === 0, 'founder login: answered "waiting for her phone" (' + r1.status + ')');
ok(!/[A-Za-z0-9_-]{30,}/.test(r1.text), 'response holds no approval code');
const push1 = (globalThis.__push || []).at(-1);
ok(push1 && push1.kind === 'provider' && push1.id === 'p-ash' && push1.payload.kind === 'blast-approve', 'push went to her phone app (native) only');
ok(!(globalThis.__webAndPhone || []).length, 'no web push / all-device report used');
ok(!(globalThis.__mail || []).some(m => /k=/.test(m.text || '')), 'approval link was not emailed');
// 2. Monitor key: same.
const r2 = await call(PE, { auth: 'Monitor good-key', body: { ...E, campaign: 'refer-a-friend-2026-12', subject: 'Give a month, get a month' } });
ok(r2.status === 202 && resend.length === 0, 'Monitor key: nothing emailed');
// 3. Not owner.
ok((await call(PE, { auth: 'Bearer prov-tok', body: E })).status === 403, 'another provider: refused');
// 4. No phone linked: nothing waits, nothing sent.
globalThis.__phones = 0;
const r4 = await call(PE, { auth: 'Bearer founder-tok', body: { ...E, campaign: 'no-phone-test' } });
ok(r4.status === 409 && resend.length === 0, 'no phone: refused, nothing emailed');
globalThis.__phones = 1;
const np = (await db.query(`SELECT status FROM provider_blast_pending WHERE campaign='no-phone-test'`)).rows;
ok(np.length === 1 && np[0].status === 'cancelled', 'no phone: the saved email is cancelled');

// The link only her phone got.
const url = new URL('https://x' + push1.payload.url); const id = url.searchParams.get('id'), k = url.searchParams.get('k');
// 5. Wrong / guessed codes.
for (const bad of [{ id, k: k.slice(0, -2) + 'AA' }, { id, k: '' }, { id: 'nope', k }, {}]) {
  const g = await call(AP, { method: 'POST', body: { ...bad, action: 'send', n: '3' } });
  ok(g.status >= 400 && resend.length === 0, 'bad link ' + JSON.stringify(Object.keys(bad)) + ': nothing sent (' + g.status + ')');
}
// 6. GET shows the exact text and count, sends nothing.
const g = await call(AP, { method: 'GET', query: { id, k } });
ok(g.status === 200 && g.text.includes('A quick question from Ashley') && g.text.includes('What has SlickChart changed for you?') && /3 paying providers/.test(g.text), 'phone page shows exact subject, text and count 3');
ok(g.headers['Cache-Control'] === 'no-store' && /noindex/.test(g.headers['X-Robots-Tag']), 'page is no-store, noindex');
ok(resend.length === 0, 'opening the page sends nothing');
// 7. List changed since she looked: refused.
await db.exec(`INSERT INTO subscriptions VALUES ('d@p.test','active')`);
const g7 = await call(AP, { method: 'POST', body: { id, k, action: 'send', n: '3' } });
ok(g7.status === 409 && resend.length === 0, 'list grew after she looked: not sent');
await db.exec(`DELETE FROM subscriptions WHERE email='d@p.test'`);
// 8. Send it.
const g8 = await call(AP, { method: 'POST', body: { id, k, action: 'send', n: '3' } });
const tos = resend.flat().map(m => m.to).sort();
ok(g8.status === 200 && JSON.stringify(tos) === JSON.stringify(['a@p.test', 'b@p.test', 'c@p.test']), 'Send it: emailed exactly the 3 paying providers, one each (' + tos.join(',') + ')');
ok(resend.flat().every(m => m.subject === 'A quick question from Ashley'), 'subject is the one she approved');
ok((globalThis.__mail || []).some(m => /you approved it/.test(m.subject)), 'she gets a copy saying she approved it');
// 9. Double tap / replay.
const before = resend.length;
const g9 = await call(AP, { method: 'POST', body: { id, k, action: 'send', n: '3' } });
ok(g9.status >= 400 && resend.length === before, 'second tap / replay: nothing sent again');
// 10. Don't send.
const p2 = (globalThis.__push || []).find(p => /Give a month/.test(p.payload.title + p.payload.body));
const u2 = new URL('https://x' + p2.payload.url);
const g10 = await call(AP, { method: 'POST', body: { id: u2.searchParams.get('id'), k: u2.searchParams.get('k'), action: 'cancel' } });
const g10b = await call(AP, { method: 'POST', body: { id: u2.searchParams.get('id'), k: u2.searchParams.get('k'), action: 'send', n: '3' } });
ok(g10.status === 200 && g10b.status >= 400 && resend.length === before, "Don't send: never goes out, and the link stops working");
// 11. A newer request replaces an older waiting one; the old link can't send the old text.
await call(PE, { auth: 'Bearer founder-tok', body: { ...E, campaign: 'edit-test', body: 'v1' } });
const old = new URL('https://x' + globalThis.__push.at(-1).payload.url);
await call(PE, { auth: 'Bearer founder-tok', body: { ...E, campaign: 'edit-test', body: 'v2' } });
const g11 = await call(AP, { method: 'POST', body: { id: old.searchParams.get('id'), k: old.searchParams.get('k'), action: 'send', n: '3' } });
ok(g11.status >= 400 && resend.length === before, 'replaced (older) text cannot be sent');
// 12. Expired.
const nw = new URL('https://x' + globalThis.__push.at(-1).payload.url);
await db.query(`UPDATE provider_blast_pending SET expires_at = now() - interval '1 minute' WHERE id=$1`, [nw.searchParams.get('id')]);
const g12 = await call(AP, { method: 'POST', body: { id: nw.searchParams.get('id'), k: nw.searchParams.get('k'), action: 'send', n: '3' } });
ok(g12.status >= 400 && resend.length === before, 'after 24 hours: nothing sent');
// 13. Text changed in the database after saving: refused.
await call(PE, { auth: 'Bearer founder-tok', body: { ...E, campaign: 'tamper-test' } });
const tp = new URL('https://x' + globalThis.__push.at(-1).payload.url);
await db.query(`UPDATE provider_blast_pending SET body = 'something else' WHERE id=$1`, [tp.searchParams.get('id')]);
const g13 = await call(AP, { method: 'POST', body: { id: tp.searchParams.get('id'), k: tp.searchParams.get('k'), action: 'send', n: '3' } });
ok(g13.status >= 400 && resend.length === before, 'text changed after saving: nothing sent');
// 14. Code is stored only as a hash.
const rows = (await db.query(`SELECT * FROM provider_blast_pending`)).rows;
ok(!JSON.stringify(rows).includes(k), 'the code itself is not stored');

// 15. What's new post with email:true (Monitor key, as Claude posts them): posted, but NOT emailed.
const AN = (await import(pathToFileURL(path.join(dir, 'api/announcements.js')))).default;
const nb = resend.length;
const a1 = await call(AN, { auth: 'Monitor good-key', body: { title: 'New: photo consults', body: 'You can now...', email: true } });
ok(a1.status === 200 && a1.json.emailed && a1.json.emailed.waitingForPhone === true && resend.length === nb, "What's new with email: posted, nothing emailed, waiting for her phone");
const ap = globalThis.__push.at(-1); ok(ap.payload.kind === 'blast-approve' && /2 providers/.test(ap.payload.title), 'phone asked to approve emailing it to 2 providers');
const a2 = await call(AN, { auth: 'Monitor good-key', body: { retryEmail: a1.json.id } });
ok(resend.length === nb, "re-send of a post's email: nothing emailed");
const au = new URL('https://x' + globalThis.__push.at(-1).payload.url);  // the re-send replaced the first link
const ga = await call(AP, { method: 'GET', query: { id: au.searchParams.get('id'), k: au.searchParams.get('k') } });
ok(/2 providers/.test(ga.text) && ga.text.includes('photo consults'), 'announcement approval page shows its text and count');

console.log(fail ? `\n${fail} FAILED` : '\nALL PASS'); process.exit(fail ? 1 : 0);
