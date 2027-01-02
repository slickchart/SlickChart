// test-trial-followup-pg (2027-01-02): /api/trial-checkout, the reset 'no account yet' email, the one
// trial reminder and the admin dry run, against a REAL PostgreSQL 16. Harness copied from test-signup-rescue-pg: (lib/signup-rescue.js, api/signup.js, api/login.js,
// api/request-reset.js, api/admin/orphans.js 'move') against a REAL PostgreSQL 16, running the real
// api/ + lib/ files copied next to stubs (same harness as test-change-email-pg). Nothing in api/ or lib/
// is modified.
import { execFileSync } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
const VERCEL = new URL('../slickchart-vercel', import.meta.url).pathname+'';
const PGBIN = '/usr/lib/postgresql/16/bin';
if (!fs.existsSync(PGBIN)) { console.log('SKIP: no PostgreSQL 16'); process.exit(0); }
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'trfu-'));
const sock = fs.mkdtempSync(path.join(os.tmpdir(), 'trfusock-'));
const PORT = '55541';
const asRoot = process.getuid && process.getuid() === 0;
const USER = asRoot ? 'pgtest' : os.userInfo().username;
const sh = c => execFileSync('/bin/sh', ['-c', c], { encoding: 'utf8' });
const pg = c => sh(asRoot ? "su " + USER + " -c '" + c.replace(/'/g, "'\\''") + "'" : c);
if (asRoot) { try { sh('id ' + USER); } catch (e) { sh('useradd -m ' + USER); } sh('chown -R ' + USER + ' ' + root + ' ' + sock + ' && chmod 777 ' + sock); }
let started = false;
process.on('exit', () => { if (started) { try { pg(PGBIN + '/pg_ctl -D ' + root + '/data stop -m immediate'); } catch (e) {} } });
pg(PGBIN + '/initdb -D ' + root + '/data -U ' + USER + ' --auth=trust >/dev/null');
pg(PGBIN + "/pg_ctl -D " + root + "/data -o '-k " + sock + " -p " + PORT + " -c listen_addresses=' -l " + root + "/log start -w >/dev/null");
started = true;
const realDb = fs.readFileSync(VERCEL + '/lib/db.js', 'utf8').replace(/^import \{ neon \}.*$/m, '');
const DBSTUB = `import { execFileSync } from 'child_process';
let n = 0;
function lit(v){ if(v===null||v===undefined)return 'NULL'; if(typeof v==='number')return String(v); if(typeof v==='boolean')return v?'true':'false';
  if(Array.isArray(v))return 'ARRAY['+v.map(lit).join(',')+']::text[]'; const t='q'+(n++); return '$'+t+'$'+String(v)+'$'+t+'$'; }
function run(text){ const t=text.trim().replace(/;\\s*$/,''); const sel=/^(select|with)/i.test(t)&&!/^with[\\s\\S]*\\b(update|insert|delete)\\b/i.test(t); const ret=!sel&&/\\breturning\\b/i.test(t);
  const q=sel?"SELECT COALESCE(json_agg(row_to_json(t)),'[]') FROM ("+t+") t":ret?"WITH t AS ("+t+") SELECT COALESCE(json_agg(row_to_json(t)),'[]') FROM t":t;
  const out=execFileSync('${PGBIN}/psql',['-h','${sock}','-p','${PORT}','-U','${USER}','-d','postgres','-A','-t','-X','-q','-v','ON_ERROR_STOP=1','-c',q],{encoding:'utf8'});
  return (sel||ret)?JSON.parse(out.trim()||'[]'):[]; }
function neon(){ return (s,...v)=>{ let x=''; s.forEach((p,i)=>{x+=p; if(i<v.length)x+=lit(v[i]);}); return Promise.resolve().then(()=>run(x)); }; }
` + realDb;


const lib = root + '/lib', api = root + '/api';
fs.mkdirSync(lib, { recursive: true }); fs.mkdirSync(api + '/admin', { recursive: true });
fs.writeFileSync(root + '/package.json', '{"type":"module"}');
for (const f of fs.readdirSync(VERCEL + '/lib')) if (f.endsWith('.js')) fs.copyFileSync(VERCEL + '/lib/' + f, lib + '/' + f);
fs.writeFileSync(lib + '/db.js', DBSTUB);
// The real outbound guard runs on every email here (the stub keeps its check), so sample data would fail.
const GUARD = (await import(VERCEL + '/lib/outbound-guard.js'));
fs.writeFileSync(lib + '/email.js', `import { blockedReason } from './outbound-guard.js'; export async function sendEmail(m){ const b=blockedReason([m.to,m.subject,m.html,m.text]); if(b){ globalThis.__BLOCKED.push(b); return { skipped:true, blocked:b }; } globalThis.__MAIL.push(m); return {}; } export function trustedOrigin(){ return 'https://slickchart.app'; } export async function addToAudience(){} export function welcomeEmailHtml(){return 'w';} export function welcomeEmailText(){return 'w';}`);
fs.writeFileSync(lib + '/fcm.js', `export function founderPushConfigured(){ return true; } export async function pushFoundersReport(p){ return { devices: 0, sent: 0 }; } export async function pushFounders(){ return {}; }`);
fs.writeFileSync(lib + '/nurture.js', `import { sql } from './db.js'; export function unsubToken(e){ return 'tok'; } export async function ensureNurtureTables(q){ q=q||sql(); await q\`CREATE TABLE IF NOT EXISTS nurture_sends (email text NOT NULL, seq text NOT NULL, step int NOT NULL, sent_at timestamptz DEFAULT now(), UNIQUE(email, seq, step))\`; await q\`CREATE TABLE IF NOT EXISTS nurture_optout (email text PRIMARY KEY, ts timestamptz DEFAULT now())\`; } export function wrap(b,e){ return b+'<p>Unsubscribe: https://slickchart.app/api/unsubscribe?e='+encodeURIComponent(e)+'</p>'; } export async function resendUnsubscribedSet(){ return new Set(); }`);
fs.writeFileSync(api + '/feedback.js', `export async function monitorKeyOk(req){ return (req.headers.authorization||'') === 'Monitor KEY'; }`);
globalThis.__MAIL = []; globalThis.__BLOCKED = [];
for (const f of ['trial-checkout.js', 'request-reset.js', 'login.js']) fs.copyFileSync(VERCEL + '/api/' + f, api + '/' + f);
fs.copyFileSync(VERCEL + '/api/admin/trial-followup.js', api + '/admin/trial-followup.js');
fs.copyFileSync(VERCEL + '/api/admin/orphans.js', api + '/admin/orphans.js');
if (asRoot) sh('chown -R ' + USER + ' ' + root);
const FOUNDER = 'founder@test.example';
process.env.SESSION_SECRET = 'sess'; process.env.DATABASE_URL = 'stub'; process.env.STRIPE_SECRET_KEY = 'sk_test';
process.env.FOUNDER_EMAILS = FOUNDER; process.env.OWNER_EMAIL = FOUNDER;
const PR = await import(lib + '/pricing.js'); const MONTH = PR.signupPricing().checkoutUrl, YEAR = PR.signupPricing().checkoutUrlYear;
// Stripe, faked from the real shapes read 2027-01-02.
const LINKS = [{ id: 'plink_M', url: MONTH, allow_promotion_codes: true, after_completion: { type: 'redirect', redirect: { url: 'https://slickchart.app/welcome?plan=m&paid={CHECKOUT_SESSION_ID}' } }, subscription_data: { trial_period_days: 14, trial_settings: { end_behavior: { missing_payment_method: 'create_invoice' } } } },
               { id: 'plink_Y', url: YEAR, allow_promotion_codes: true, after_completion: { type: 'redirect', redirect: { url: 'https://slickchart.app/welcome?plan=y&paid={CHECKOUT_SESSION_ID}' } }, subscription_data: { trial_period_days: 14 } }];
const SESS = {}; const CREATED = []; let sessN = 0; let refusePromotions = false; let stripeDown = false; let subsLive = new Set();
globalThis.fetch = async (url, opt) => {
  const u = new URL(url); const ok = j => ({ ok: true, status: 200, json: async () => j, text: async () => '' });
  const bad = (st, msg) => ({ ok: false, status: st, json: async () => ({ error: { message: msg } }), text: async () => '' });
  if (stripeDown) return bad(500, 'down');
  if (u.pathname === '/v1/payment_links') return ok({ data: LINKS });
  const li = u.pathname.match(/^\/v1\/payment_links\/(.+)\/line_items$/);
  if (li) return ok({ data: [{ price: { id: li[1] === 'plink_M' ? 'price_M17' : 'price_Y170' } }] });
  if (u.pathname === '/v1/checkout/sessions' && opt && opt.method === 'POST') {
    const p = new URLSearchParams(opt.body); CREATED.push(p);
    if (refusePromotions && p.get('consent_collection[promotions]')) return bad(400, 'You cannot use consent_collection[promotions] until you accept the terms of service.');
    const id = 'cs_test_' + (++sessN); SESS[id] = { id, status: 'open', url: 'https://checkout.stripe.com/c/pay/' + id, after_expiration: { recovery: { url: null } } };
    return ok(SESS[id]);
  }
  const cs = u.pathname.match(/^\/v1\/checkout\/sessions\/(.+)$/);
  if (cs) return SESS[cs[1]] ? ok(SESS[cs[1]]) : bad(404, 'No such session');
  if (u.pathname === '/v1/customers') { const em = u.searchParams.get('email'); return ok({ data: subsLive.has(em) ? [{ id: 'cus_' + em }] : [] }); }
  if (u.pathname === '/v1/subscriptions') return ok({ data: [] });
  return bad(404, 'nope');
};
const D = await import(lib + '/db.js'); const A = await import(lib + '/auth.js');
const TC = (await import(api + '/trial-checkout.js')).default;
const RESET = (await import(api + '/request-reset.js')).default;
const LOGIN = (await import(api + '/login.js')).default;
const DRY = (await import(api + '/admin/trial-followup.js')).default;
const ORPH = (await import(api + '/admin/orphans.js')).default;
const FU = await import(lib + '/trial-followup.js');
const REF = await import(lib + '/referral.js');
const q = D.sql();
await D.ensureProvidersTable();
const call = async (h, method, { body, query, headers } = {}) => { const r = { code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, setHeader() {}, end() {}, send(b) { this.body = b; } };
  await h({ method, headers: Object.assign({ 'user-agent': 'x', 'x-real-ip': '1.2.3.4' }, headers || {}), query: query || {}, body: body || {} }, r); return r; };
let fails = 0; const check = (name, cond, detail) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(detail))); if (!cond) fails++; };
const PW = 'Secret123!';
await q`INSERT INTO providers (id,email,name,pass_hash,verified) VALUES ('p_f',${FOUNDER},'F',${A.hashPassword(PW)},true),('p_a','has.account@x.com','H',${A.hashPassword(PW)},true)`;
const founderTok = (await call(LOGIN, 'POST', { body: { email: FOUNDER, password: PW } })).body.token;

// ---- 1. trial-checkout: mirrors the payment link, keeps the email, recovery on, lead saved
let r = await call(TC, 'POST', { body: { email: ' New.Person@Gmail.com ', plan: 'm', where: 'signin' } });
let p = CREATED[CREATED.length - 1];
check('answers a Stripe checkout address', r.code === 200 && /^https:\/\/checkout\.stripe\.com\//.test(r.body.url), r.body);
check('same price, trial, end behaviour and after-payment page as the live monthly link', p.get('line_items[0][price]') === 'price_M17' && p.get('subscription_data[trial_period_days]') === '14' && p.get('subscription_data[trial_settings][end_behavior][missing_payment_method]') === 'create_invoice' && p.get('success_url') === 'https://slickchart.app/welcome?plan=m&paid={CHECKOUT_SESSION_ID}' && p.get('mode') === 'subscription' && p.get('payment_method_collection') === 'always', Object.fromEntries(p));
check('her email filled in (lowercased) and recovery on', p.get('customer_email') === 'new.person@gmail.com' && p.get('after_expiration[recovery][enabled]') === 'true' && p.get('consent_collection[promotions]') === 'auto', Object.fromEntries(p));
const ref = p.get('client_reference_id');
check('source tag is one Stripe keeps, and reads back as slickchart-app / signin', /^[A-Za-z0-9_-]{1,200}$/.test(ref) && (REF.parseClientRef(ref) || {}).source === 'slickchart-app' && REF.parseClientRef(ref).campaign === 'signin', ref);
let lead = await q`SELECT * FROM trial_leads`;
check('the lead is kept', lead.length === 1 && lead[0].email === 'new.person@gmail.com' && lead[0].lead_from === 'signin' && lead[0].session_id === 'cs_test_1', lead);
r = await call(TC, 'POST', { body: { email: 'y@x.com', plan: 'y', where: 'reset', ref: 'utm__instagram__reel1__a__landing' } });
p = CREATED[CREATED.length - 1];
check('yearly uses the yearly price; an ad source she came from wins', p.get('line_items[0][price]') === 'price_Y170' && p.get('client_reference_id') === 'utm__instagram__reel1__a__landing' && p.get('success_url').includes('plan=y'));
r = await call(TC, 'POST', { body: { email: 'z@x.com', where: 'evil', ref: 'utm__a/b' } });
p = CREATED[CREATED.length - 1];
check('bad where and a ref Stripe would drop are replaced', p.get('metadata[lead_from]') === 'signin' && p.get('client_reference_id') === 'utm__slickchart-app__signin');
refusePromotions = true; const before = CREATED.length;
r = await call(TC, 'POST', { body: { email: 'c@x.com' } });
check('Stripe refusing the consent box: retried without it, still a checkout', /checkout\.stripe\.com/.test(r.body.url || '') && CREATED.length === before + 2 && !CREATED[CREATED.length - 1].get('consent_collection[promotions]'));
refusePromotions = false;
stripeDown = true; r = await call(TC, 'POST', { body: { email: 'd@x.com' } }); stripeDown = false;
check('Stripe down: answers fallback (the app opens the payment link)', r.code === 200 && r.body.fallback === true && !r.body.url, r.body);
r = await call(TC, 'POST', { body: {} });
check('no email: still a checkout, no lead row', /checkout\.stripe\.com/.test(r.body.url || '') && !CREATED[CREATED.length - 1].get('customer_email'));
check('answer reveals nothing about accounts (same shape for an account holder)', JSON.stringify(Object.keys((await call(TC, 'POST', { body: { email: 'has.account@x.com' } })).body)) === '["url"]');
let limited = false; for (let i = 0; i < 8; i++) { const x = await call(TC, 'POST', { body: { email: 'spam@x.com' } }); if (x.body.fallback) limited = true; }
check('rate limited per email (falls back, never errors)', limited);

// ---- 2. reset with no account: nothing while off, one email when on, once per 30 days
{ const FS = await import(lib + '/founder-settings.js');
  check('both emails ON by default (Ashley said yes 2027-01-02)', FS.FOUNDER_SETTINGS.reset_trial_email_on.def === 1 && FS.FOUNDER_SETTINGS.trial_reminder_on.def === 1);
  await FS.setFounderSetting(q, 'reset_trial_email_on', 0); await FS.setFounderSetting(q, 'trial_reminder_on', 0); }
__MAIL.length = 0;
await call(RESET, 'POST', { body: { email: 'reset.new@x.com' } });
check('reset email switched OFF in Admin: nothing sent', !__MAIL.some(m => m.to === 'reset.new@x.com'));
await (await import(lib + '/founder-settings.js')).setFounderSetting(q, 'reset_trial_email_on', 1);
const rr = await call(RESET, 'POST', { body: { email: 'reset.new@x.com' } });
const rm = __MAIL.filter(m => m.to === 'reset.new@x.com');
check('on: one email, says there is no account, 14-day trial link with her email', rm.length === 1 && /no account under this email/.test(rm[0].text) && /14-day free trial/.test(rm[0].text) && rm[0].html.includes('prefilled_email=reset.new%40x.com'), rm.map(m => m.text));
check('reset email carries an unsubscribe link and says why they got it', /Unsubscribe: https?:\/\/\S+\/api\/unsubscribe\?e=/.test(rm[0].text) && /asked to reset a SlickChart password/.test(rm[0].text) && /Unsubscribe<\/a>/.test(rm[0].html));
check('reset answer unchanged', rr.code === 200 && rr.body.ok === true);
await call(RESET, 'POST', { body: { email: 'reset.new@x.com' } });
check('a second reset in 30 days sends nothing more', __MAIL.filter(m => m.to === 'reset.new@x.com').length === 1);
__MAIL.length = 0; await call(RESET, 'POST', { body: { email: 'has.account@x.com' } });
check('an account holder gets the real reset, not the trial email', __MAIL.some(m => m.to === 'has.account@x.com' && /Reset your SlickChart password/.test(m.subject)) && !__MAIL.some(m => /no account/.test(m.text || '')));
__MAIL.length = 0; await call(RESET, 'POST', { body: { email: FOUNDER } });
check('no trial email to a founder', !__MAIL.some(m => /no account/.test(m.text || '')));

// ---- 3. reminder: off by default, then one per person, right people only
await q`DELETE FROM trial_leads`;
await q`INSERT INTO trial_leads (email, lead_from, plan, session_id, at) VALUES
  ('left.checkout@x.com','signin','m','cs_test_1', now() - interval '30 hours'),
  ('too.soon@x.com','signin','m',null, now() - interval '2 hours'),
  ('has.account@x.com','signin','m',null, now() - interval '30 hours'),
  ('paid.now@x.com','signin','m',null, now() - interval '30 hours'),
  ('finished@x.com','signin','m','cs_done', now() - interval '30 hours'),
  ('optout@x.com','signin','y',null, now() - interval '30 hours'),
  ('old.lead@x.com','signin','m',null, now() - interval '20 days')`;
SESS.cs_done = { id: 'cs_done', status: 'complete' };
SESS.cs_test_1.status = 'expired'; SESS.cs_test_1.after_expiration = { recovery: { url: 'https://checkout.stripe.com/c/pay/recover_1' } };
await q`INSERT INTO subscriptions (email, stripe_customer_id, stripe_subscription_id, status) VALUES ('paid.now@x.com','cus_P','sub_P','trialing')`;
await q`INSERT INTO nurture_optout (email) VALUES ('optout@x.com')`;
__MAIL.length = 0;
let run = await FU.runTrialReminders(q);
check('reminder switched OFF in Admin: nothing sent', run.on === false && run.sent === 0 && !__MAIL.length, run);
const dry = await call(DRY, 'GET', { headers: { authorization: 'Monitor KEY' } });
check('dry run: exact wording of both emails, off, and who would get it (masked)', dry.code === 200 && dry.body.settings.trial_reminder_on === 0 && /no account under this email/.test(dry.body.resetEmail.text) && /Your 14-day free trial is waiting/.test(dry.body.reminderEmail.subject)
  && dry.body.reminderWouldGoTo.length === 1 && !JSON.stringify(dry.body.reminderWouldGoTo).includes('left.checkout@') && dry.body.reminderWouldGoTo[0].stripeRecoveryLink === true, dry.body);
check('dry run sent nothing', !__MAIL.length);
check('dry run needs the owner', (await call(DRY, 'GET', {})).code === 403 && (await call(DRY, 'GET', { headers: { authorization: 'Monitor nope' } })).code === 403);
// her tick in Admin tools saves through orphans.js (founder session only)
const sv = await call(ORPH, 'POST', { headers: { authorization: 'Bearer ' + founderTok }, body: { trial_reminder_on: 1, trial_reminder_hours: 24 } });
check('her Admin tools tick saves the switch', sv.code === 200 && sv.body.settings && sv.body.settings.trial_reminder_on === 1, sv.body);
run = await FU.runTrialReminders(q);
const sent = __MAIL.map(m => m.to);
check('on: exactly one reminder, to the person who left checkout', run.sent === 1 && sent.length === 1 && sent[0] === 'left.checkout@x.com', [run, sent]);
const m0 = __MAIL[0] || {};
check('the reminder uses Stripe\u2019s recovery link, says 14 days, has an unsubscribe', (m0.html || '').includes('recover_1') && /14 days/.test(m0.text || '') && /unsubscribe/i.test(m0.html || ''), m0);
check('skipped for the right reasons', run.skipped['has an account'] === 1 && run.skipped['already paid'] === 1 && run.skipped['finished checkout'] === 1 && run.skipped['unsubscribed'] === 1, run.skipped);
__MAIL.length = 0; run = await FU.runTrialReminders(q);
check('the next hour sends nothing more (once per person)', run.sent === 0 && !__MAIL.length, run);
// ---- 4. words: no em dashes, nothing the outbound guard blocks
const all = [FU.resetNoAccountEmail('a@b.com'), FU.trialReminderEmail('a@b.com', 'https://checkout.stripe.com/x')];
check('no em dashes in either email', all.every(m => !/\u2014/.test(m.text + m.html)));
check('outbound guard passes both', all.every(m => !GUARD.blockedReason([m.subject, m.text, m.html])) && !__BLOCKED.length, __BLOCKED);
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
