// Cancel reasons never push to Ashley's phone (her ask, 2027-01-02): "I would love to not get
// cancellations on my push notifications. we can keep that just in daily ops."
// Runs api/feedback.js against stand-ins. Proves: a cancel-sheet reason is still saved and emailed,
// sends NO push, and is logged with a "by her choice:" skip the health sweep ignores; ordinary
// feedback still pushes to her devices exactly as before.
import fs from 'fs'; import os from 'os'; import path from 'path'; import { pathToFileURL } from 'url';
const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../slickchart-vercel');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fbcancel-'));
fs.mkdirSync(path.join(dir, 'api')); fs.mkdirSync(path.join(dir, 'lib'));
fs.copyFileSync(path.join(SRC, 'api/feedback.js'), path.join(dir, 'api/feedback.js'));
fs.copyFileSync(path.join(SRC, 'lib/auth.js'), path.join(dir, 'lib/auth.js'));
fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
fs.writeFileSync(path.join(dir, 'lib/db.js'), `
export const S = globalThis.__S = { feedback: [], emails: [], pushes: [], log: [] };
export function dbEnabled() { return true; }
export async function ensureProvidersTable() {}
export function sql() { return async (strs, ...v) => {
  const t = strs.join('?').replace(/\\s+/g, ' ');
  if (/CREATE TABLE/.test(t)) return [];
  if (/SELECT (name|email) FROM providers/.test(t)) return [{ name: 'Jess', email: 'pro@x.com' }];
  if (/SELECT 1 FROM feedback/.test(t)) return [];
  if (/FROM sessions|sessions/.test(t)) return [{ ok: 1 }];
  if (/INSERT INTO feedback /.test(t)) { S.feedback.push({ kind: v[4], message: v[3] }); return [{ id: S.feedback.length }]; }
  return [];
}; }`);
fs.writeFileSync(path.join(dir, 'lib/email.js'), 'export async function sendEmail(m){ globalThis.__S.emails.push(m); }');
fs.writeFileSync(path.join(dir, 'lib/fcm.js'), 'export async function pushFoundersReport(p){ globalThis.__S.pushes.push(p); return { devices: 2, sent: 2 }; } export function founderPushConfigured(){ return true; }');
fs.writeFileSync(path.join(dir, 'lib/notify-log.js'), 'export async function recordNotify(e){ globalThis.__S.log.push(e); }');
process.env.SESSION_SECRET = 'test-secret'; process.env.OWNER_EMAIL = 'owner@x.com'; process.env.FOUNDER_EMAILS = 'owner@x.com';
const { default: handler } = await import(pathToFileURL(path.join(dir, 'api/feedback.js')));
const { signToken } = await import(pathToFileURL(path.join(dir, 'lib/auth.js')));
const S = globalThis.__S;
const call = async (body) => { let code = 0; const res = { status(c) { code = c; return this; }, json() {} }; await handler({ method: 'POST', headers: { authorization: 'Bearer ' + signToken({ u: 'p2', e: 'pro@x.com' }, 'test-secret') }, body, query: {} }, res); return code; };
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };

ok(await call({ kind: 'cancel', message: 'Too expensive for me right now' }) === 200, 'cancel reason is accepted');
ok(S.feedback.length === 1 && S.feedback[0].kind === 'cancel', 'cancel reason is saved to the Feedback Inbox');
ok(S.emails.length === 1 && /cancelling/.test(S.emails[0].subject), 'cancel reason is still emailed');
ok(S.pushes.length === 0, 'cancel reason sends NO push to her phone');
ok(S.log.length === 1 && S.log[0].kind === 'feedback' && /^by her choice:/.test(S.log[0].skipped), 'logged as skipped by her choice (health sweep ignores it)');

ok(await call({ message: 'Forms vanish on my phone' }) === 200, 'ordinary feedback is accepted');
ok(S.pushes.length === 1 && /New feedback/.test(S.pushes[0].title), 'ordinary feedback still pushes');
ok(S.log[1] && S.log[1].skipped === '' && S.log[1].sent === 2, 'ordinary feedback logs a real send');

const sweep = fs.readFileSync(path.join(SRC, 'api/admin/health-sweep.js'), 'utf8');
ok(/NOT LIKE 'by her choice:%'/.test(sweep), 'health sweep leaves out by-her-choice skips');
process.exit(fail ? 1 : 0);
