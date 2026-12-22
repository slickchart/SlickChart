// The daily health sweep (2026-10-29b), run against a REAL Postgres (PGlite) so every query is
// checked for real, not against a stub. Seeds one healthy provider and one of each past incident, and
// requires every check to run, the healthy account to raise nothing, each incident to be flagged, and
// no client name or full email to appear anywhere in the reply.
//   PGLITE=<dir containing node_modules/@electric-sql/pglite> node scratchpad/test-health-sweep.mjs
// Also proves withCronRun records a run with numbers only, and skips a refused (401) caller.
import fs from 'fs'; import os from 'os'; import path from 'path'; import { pathToFileURL } from 'url';
const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../slickchart-vercel');
const PGL = process.env.PGLITE || '/tmp/claude-0/-home-user-SlickChart/69b4016b-0c9f-5f42-97d7-5785f421acd8/scratchpad/pgl';
const { PGlite } = await import(pathToFileURL(path.join(PGL, 'node_modules/@electric-sql/pglite/dist/index.js')));
const db = new PGlite();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sweep-'));
for (const d of ['api/admin', 'lib']) fs.mkdirSync(path.join(dir, d), { recursive: true });
fs.copyFileSync(path.join(SRC, 'api/admin/health-sweep.js'), path.join(dir, 'api/admin/health-sweep.js'));
for (const f of ['cron-runs.js', 'app-build.js', 'app-launch-log.js', 'auth.js', 'founder-settings.js', 'device-report.js', 'cancellations.js', 'email.js', 'pricing.js', 'outbound-guard.js'].filter(f => fs.existsSync(path.join(SRC, 'lib', f)))) fs.copyFileSync(path.join(SRC, 'lib', f), path.join(dir, 'lib', f));
fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
// Trial outcomes (2026-11-11): the real lib, with Stripe answered by globalThis.__stripe.
fs.copyFileSync(path.join(SRC, 'lib/trial-outcomes.js'), path.join(dir, 'lib/trial-outcomes.js'));
fs.writeFileSync(path.join(dir, 'lib/referral.js'), 'export async function stripeApi(m, p, params){ return globalThis.__stripe(m, p, params); }');
fs.writeFileSync(path.join(dir, 'api/feedback.js'), 'export async function monitorKeyOk(){return globalThis.__keyOk;}');
fs.writeFileSync(path.join(dir, 'lib/db.js'), `
export function dbEnabled(){return true;} export async function ensureProvidersTable(){}
export function sql(){ return async (strs, ...v) => { let t=''; strs.forEach((s,i)=>{t+=s+(i<v.length?'$'+(i+1):'');}); const r = await globalThis.__db.query(t, v); return r.rows; }; }`);
globalThis.__db = db;
// app-launch-log imports db helpers; give it what it needs
const H = 3600 * 1000, now = Date.now();
const CUR = (fs.readFileSync(path.join(SRC, 'lib/app-build.js'), 'utf8').match(/APP_BUILD = '([^']+)'/) || [])[1];
await db.exec(`
CREATE TABLE providers (id text PRIMARY KEY, email text UNIQUE NOT NULL, name text, pass_hash text, verified boolean, needs_setup boolean DEFAULT false, created_at timestamptz DEFAULT now());
CREATE TABLE sessions (id text PRIMARY KEY, provider_id text NOT NULL, device text, location text, ip text, created_at timestamptz DEFAULT now(), last_seen_at timestamptz DEFAULT now(), revoked boolean DEFAULT false);
CREATE TABLE kv (owner text, k text, v text, PRIMARY KEY(owner,k));
CREATE TABLE kv_history (id bigserial PRIMARY KEY, owner text NOT NULL, k text NOT NULL, v text, bytes integer, items integer, reason text, saved_at timestamptz DEFAULT now());
CREATE TABLE square_connections (provider_id text PRIMARY KEY, access_token text, refresh_token text, expires_at timestamptz, merchant_id text, location_id text, updated_at timestamptz DEFAULT now());
CREATE TABLE notify_log (id bigserial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), kind text, subject text, skipped text, devices int, sent int, detail text);
CREATE TABLE feedback (id bigserial PRIMARY KEY, provider_id text, email text, rating int, message text, kind text, time_saved text, ts timestamptz DEFAULT now());
CREATE TABLE device_reports (provider_id text NOT NULL, device_key text NOT NULL, report jsonb NOT NULL, updated_at timestamptz DEFAULT now(), PRIMARY KEY (provider_id, device_key));
CREATE TABLE subscriptions (email text PRIMARY KEY, stripe_customer_id text, stripe_subscription_id text, status text NOT NULL DEFAULT 'inactive', plan_amount int, current_period_end timestamptz, updated_at timestamptz DEFAULT now());
CREATE TABLE client_events (id text PRIMARY KEY, client_id text NOT NULL, provider_id text NOT NULL, kind text NOT NULL, payload jsonb DEFAULT '{}'::jsonb, seen int DEFAULT 0, created_at bigint);
CREATE TABLE login_attempts (id bigserial PRIMARY KEY, email text NOT NULL, ts timestamptz DEFAULT now());
CREATE TABLE app_launch_logs (device_key text PRIMARY KEY, provider_id text, email text, platform text, os text, build text, events jsonb NOT NULL DEFAULT '[]'::jsonb, updated_at timestamptz DEFAULT now());
CREATE TABLE native_push_log (owner_id text NOT NULL, at timestamptz NOT NULL DEFAULT now(), platform text, ends text, shape text, outcome text, reason text);
CREATE TABLE clients (id text PRIMARY KEY, provider_id text NOT NULL, token text UNIQUE NOT NULL, name text, email text, phone text, data jsonb DEFAULT '{}'::jsonb, invited_at bigint, opened_at bigint, created_at bigint, updated_at bigint, deleted_at bigint);
INSERT INTO providers (id,email,created_at) VALUES ('good','healthy@ok.com', now()-interval '60 days'),('bad','trouble@x.com', now()-interval '60 days'),('new1','fresh@new.com', now()-interval '2 days'),('other','other@x.com', now()-interval '60 days'),('dupq','dupq@x.com', now()-interval '60 days');
INSERT INTO sessions (id,provider_id,last_seen_at) VALUES ('s1','good',now()),('s2','bad',now()),('s3','new1',now());
INSERT INTO kv VALUES ('good','sc_onboarded','1'),('good','sc_clients','${'x'.repeat(5000)}'),('good','sc_bizinfo','{"name":"Glow"}'),
  ('bad','sc_onboarded','1'),('bad','sc_clients','[]'),('bad','sc_availability','null'),('good','sc_availability','{}'),('bad','sc_deleted_clients','{"c_dead":${now}}');
INSERT INTO client_events (id,client_id,provider_id,kind,payload,created_at) SELECT 'bev'||g,'c1','bad','checkin',jsonb_build_object('photos',jsonb_build_array(repeat('A',500000))),g FROM generate_series(1,10) g;
INSERT INTO client_events (id,client_id,provider_id,kind,payload,created_at) VALUES ('gev1','c2','good','form','{"title":"Intake"}',1);
INSERT INTO kv_history (owner,k,bytes,items,reason,saved_at) VALUES ('bad','sc_clients',40153,120,'shrink',now()-interval '2 hours'),('good','sc_clients',5100,20,'shrink',now()-interval '2 hours'),('new1','sc_courses',977,3,'shrink',now()-interval '2 hours');
INSERT INTO square_connections (provider_id,merchant_id,expires_at) VALUES ('good','M_GOOD',now()+interval '20 days'),('bad','M_SHARED',now()-interval '1 day'),('other','M_SHARED',now()+interval '20 days');
INSERT INTO notify_log (kind,subject,skipped,devices,sent,at) VALUES ('paid-signup','someone@new.com','',2,2,now()-interval '3 hours'),('provider-signup','someone@new.com','already announced by the paid-provider ping',0,0,now()-interval '3 hours'),('feedback','trouble@x.com','no push transport configured',0,0,now()-interval '3 hours');
INSERT INTO feedback (provider_id,message,ts) VALUES ('bad','it broke',now()-interval '5 hours');
INSERT INTO device_reports VALUES ('good','dev-good-1','{"build":"${CUR}","platform":"iPhone","kind":"installed app","unsent":2,"idbWorks":true}',now()),
  ('bad','dev-bad-1','{"build":"2026-10-10a","platform":"Android","kind":"browser","unsent":7,"idbWorks":false,"reloadFails":"loadForms"}',now()),
  ('bad','dev-bad-2','{"build":"${CUR}","platform":"iPhone","kind":"installed app","idbWorks":false,"idbWhy":"open failed: UnknownError Connection to Indexed Database server lost. Refresh the page to try again","idbOff":true,"diskFreeMB":12,"diskQuotaMB":900}',now());
INSERT INTO subscriptions (email,stripe_subscription_id,status,updated_at) VALUES ('healthy@ok.com','sub_1','active',now()-interval '20 days'),('trouble@x.com','sub_2','past_due',now()),('ghost@paid.com','sub_3','active',now()-interval '5 hours'),('unsent@paid.com','sub_4','active',now()-interval '10 hours');
CREATE TABLE nurture_sends (email text NOT NULL, seq text NOT NULL, step int NOT NULL, sent_at timestamptz DEFAULT now(), UNIQUE(email, seq, step));
CREATE TABLE nurture_optout (email text PRIMARY KEY, ts timestamptz DEFAULT now());
INSERT INTO nurture_sends (email,seq,step,sent_at) VALUES ('ghost@paid.com','orphan',0,now()-interval '2 hours');
INSERT INTO login_attempts (email,ts) SELECT 'locked@out.com', now()-interval '1 hour' FROM generate_series(1,5);
INSERT INTO app_launch_logs (device_key,provider_id,email,platform,build,events,updated_at) VALUES ('d1','bad','trouble@x.com','android','2026-10-24f','[{"t":${now - H},"e":"token-dropped","d":"x"},{"t":${now - H},"e":"screen","d":"home"}]',now()),
  ('dso','bad','selfout@x.com','ios','2026-10-24f','[{"t":${now - H},"e":"signout","d":""},{"t":${now - H},"e":"token-dropped","d":"_doLogout"},{"t":${now - H},"e":"signin-ok","d":""}]',now()),
  ('d2','good','healthy@ok.com','ios','${CUR}','[{"t":${now - H},"e":"launch"},{"t":${now - H},"e":"prev-launch-cut-off"}]',now()),
  ('d3','used','swiped@ok.com','android','${CUR}','[{"t":${now - 5*H},"e":"boot-ms","d":"html 500 · done 4000"},{"t":${now - 4*H},"e":"prev-launch-cut-off","d":"last step: screen"},{"t":${now - 4*H},"e":"launch"},{"t":${now - 4*H},"e":"boot-ms","d":"html 300 · done 6000"},{"t":${now - 3*H},"e":"prev-launch-cut-off","d":"last step: visible"},{"t":${now - 3*H},"e":"launch"},{"t":${now - 3*H},"e":"boot-ms","d":"html 300 · done 3000"},{"t":${now - 2*H},"e":"prev-launch-cut-off","d":"last step: screen"},{"t":${now - 2*H},"e":"launch"}]',now()),
  ('d4','stuck','stuck@x.com','ios','${CUR}','[{"t":${now - H},"e":"launch"},{"t":${now - H},"e":"prev-launch-cut-off"},{"t":${now - H},"e":"launch"},{"t":${now - H},"e":"prev-launch-cut-off"},{"t":${now - H},"e":"launch"}]',now());
INSERT INTO native_push_log (owner_id,outcome,reason,at) VALUES ('good','linked','',now()),('bad','send failed','UNREGISTERED',now());
INSERT INTO clients (id,provider_id,token,name,email,created_at) VALUES ('c_dead','bad','t1','Cooper Secretname','cooper@client.com',${now - 30 * 24 * H}),('c_ok','good','t2','Ann Private','ann@client.com',${now - H});
`);
// 'other' deleted 3 of 6 clients and 1 of 3 courses herself: the shrink says so (2026-11-03 fae… case).
{ const six = {}; for (let i = 0; i < 6; i++) six['oc' + i] = { name: 'x'.repeat(400) };
  const three = { oc0: six.oc0, oc1: six.oc1, oc2: six.oc2 };
  await db.query("INSERT INTO kv VALUES ('other','sc_clients',$1),('other','sc_deleted_clients',$2),('other','sc_courses',$3),('other','sc_hidden_courses',$4)",
    [JSON.stringify(three), JSON.stringify({ oc3: now, oc4: now, oc5: -now }), JSON.stringify([{ id: 'k1', t: 'y'.repeat(300) }, { id: 'k2', t: 'y'.repeat(300) }]), JSON.stringify({ k3: now })]);
  const oldC = JSON.stringify(six), oldK = JSON.stringify([{ id: 'k1', t: 'y'.repeat(300) }, { id: 'k2', t: 'y'.repeat(300) }, { id: 'k3', t: 'y'.repeat(900) }]);
  await db.query("INSERT INTO kv_history (owner,k,v,bytes,items,reason,saved_at) VALUES ('other','sc_clients',$1,$2,6,'shrink',now()-interval '1 hour'),('other','sc_courses',$3,$4,3,'shrink',now()-interval '1 hour')", [oldC, oldC.length, oldK, oldK.length]); }
// Sample courses (2026-11-08 ros…): a profession change swaps her untouched sample courses for none,
// with no delete record. 'samp' lost only samples (not listed); 'mix' lost a sample and one of her own.
{ const S = (id) => ({ id, title: 'Sample ' + id, status: 'Draft', price: 'Free', modules: 4, enrolled: 0, revenue: 0, progress: 0, desc: 'd'.repeat(250) });
  const oldS = JSON.stringify([S('cs1'), S('cs2'), S('cs3')]);
  const mine = Object.assign(S('my1'), { _ts: 5, title: 'My own course' });
  const oldM = JSON.stringify([S('cs1'), mine, S('cs2')]);
  await db.query("INSERT INTO providers (id,email,created_at) VALUES ('samp','sample@new.com', now()-interval '1 day'),('mix','mixed@x.com', now()-interval '9 days')");
  await db.query("INSERT INTO kv VALUES ('samp','sc_courses','[]'),('mix','sc_courses',$1)", [JSON.stringify([S('cs2')])]);
  // first-read (2026-11-22): a 5 MB account opens on a new device, because reads past 3.5 MB are streamed
  // (api/store.js sendJson; Vercel: "The response body size limit is 4.5 MB, except for streamed responses").
  await db.query("INSERT INTO kv VALUES ('huge','sc_clients',$1)", ['["' + 'x'.repeat(5200000) + '"]']);
  await db.query("INSERT INTO kv_history (owner,k,v,bytes,items,reason,saved_at) VALUES ('samp','sc_courses',$1,$2,3,'shrink',now()-interval '1 hour'),('mix','sc_courses',$3,$4,3,'shrink',now()-interval '1 hour')", [oldS, oldS.length, oldM, oldM.length]); }
// Note drafts (2026-11-05: three accounts read as alerts because the expiry record is "nd:<id>").
{ const pad = 'z'.repeat(700);
  const old = { nd1: { date: '2026-10-01', sections: { a: pad }, committed: true, ts: 1 }, oc3: { date: '2026-10-02', sections: { a: pad }, ts: 1 },
    nd3: { date: '2026-10-03', sections: { a: pad }, committed: true, ts: 1 }, nd4: { date: '2026-10-04', sections: { a: 'Hello world', b: pad }, ts: 1 }, keep: { date: '2026-11-05', sections: { a: 'x' }, ts: 2 } };
  const nowV = JSON.stringify({ keep: old.keep });
  await db.query("INSERT INTO kv VALUES ('other','sc_note_drafts',$1),('other','sc_deleted_note_drafts',$2)", [nowV, JSON.stringify({ 'nd:nd1': now })]);
  const allExp = { e1: { sections: { a: pad }, committed: true }, e2: { sections: { a: pad }, committed: true }, e3: { sections: { a: pad + pad }, committed: true } };
  await db.query("INSERT INTO kv VALUES ('ndonly','sc_note_drafts','{}'),('ndonly','sc_deleted_note_drafts',$1)", [JSON.stringify({ 'nd:e1': now, 'nd:e2': now, 'nd:e3': now })]);
  await db.query("INSERT INTO kv_history (owner,k,v,bytes,items,reason,saved_at) VALUES ('other','sc_note_drafts',$1,$2,5,'shrink',now()-interval '1 hour'),('ndonly','sc_note_drafts',$3,$4,3,'shrink',now()-interval '1 hour')", [JSON.stringify(old), JSON.stringify(old).length, JSON.stringify(allExp), JSON.stringify(allExp).length]); }
// 2026-11-24 tif… case: a homecare map of EMPTY slots ({clientId: []}) cleared to {} is no work lost,
// so it is not listed; one where the gone entries held products still is, and says so.
{ const empty = {}, real = {};
  for (let i = 0; i < 231; i++) empty['c' + String(i).padStart(12, '0')] = [];
  for (let i = 0; i < 40; i++) real['c' + String(i).padStart(12, '0')] = ['Cleanser AM and PM', 'SPF daily'];
  await db.query("INSERT INTO providers (id,email,created_at) VALUES ('hcempty','hcempty@x.com', now()-interval '60 days'),('hcreal','hcreal@x.com', now()-interval '60 days')");
  await db.query("INSERT INTO kv VALUES ('hcempty','sc_client_homecare','{}'),('hcreal','sc_client_homecare','{}')");
  await db.query("INSERT INTO kv_history (owner,k,v,bytes,items,reason,saved_at) VALUES ('hcempty','sc_client_homecare',$1,$2,231,'shrink',now()-interval '1 hour'),('hcreal','sc_client_homecare',$3,$4,40,'shrink',now()-interval '1 hour')", [JSON.stringify(empty), JSON.stringify(empty).length, JSON.stringify(real), JSON.stringify(real).length]); }
// 2026-11-28 cry… case: sc_workspace.clientHomecare (the compound blob) 518 -> 240 entries where every gone
// entry was an empty slot is no work lost; one where the gone entries held products still is.
{ const mk = (n, val) => { const m = {}; for (let i = 0; i < n; i++) m['c' + String(i).padStart(12, '0')] = val; return m; };
  const wsOld = e => ({ clientHomecare: Object.assign(mk(240, ['Cleanser']), Object.fromEntries(Object.entries(mk(518, e)).slice(240))), clientRecs: { a: ['p1'] }, sessionSummaries: {}, codes: {}, x: 1, y: 2 });
  const wsNow = { clientHomecare: mk(240, ['Cleanser']), clientRecs: { a: ['p1'] }, sessionSummaries: {}, codes: {}, x: 1, y: 2 };
  const oe = wsOld([]), orl = wsOld(['SPF daily']);
  await db.query("INSERT INTO providers (id,email,created_at) VALUES ('wsempty','wsempty@x.com', now()-interval '60 days'),('wsreal','wsreal@x.com', now()-interval '60 days')");
  await db.query("INSERT INTO kv VALUES ('wsempty','sc_workspace',$1),('wsreal','sc_workspace',$1)", [JSON.stringify(wsNow)]);
  await db.query("INSERT INTO kv_history (owner,k,v,bytes,items,reason,saved_at) VALUES ('wsempty','sc_workspace',$1,$2,6,'shrink',now()-interval '1 hour'),('wsreal','sc_workspace',$3,$4,6,'shrink',now()-interval '1 hour')", [JSON.stringify(oe), JSON.stringify(oe).length, JSON.stringify(orl), JSON.stringify(orl).length]); }
// 'dupe' has 26 same-name pairs: 10 old ones she sees twice in her list, 16 made this week where her
// list holds only one of the two (merged in the app, still a row on the server).
await db.query("INSERT INTO providers (id,email,created_at) VALUES ('dupe','dupes@x.com', now()-interval '60 days')");
{ const list = {};
  for (let i = 0; i < 26; i++) { const seen = i < 10; const t = seen ? now - 40 * 24 * H : now - 2 * 24 * H;
    for (const id of ['sq_D' + i, 'cD' + i]) await db.query('INSERT INTO clients (id,provider_id,token,name,email,created_at) VALUES ($1,$2,$3,$4,$5,$6)', [id, 'dupe', 't' + id, 'Same Person' + i, 'same' + i + '@c.com', t]);
    list['sq_D' + i] = { name: 'x' }; if (seen) list['cD' + i] = { name: 'x' }; }
  await db.query("INSERT INTO kv VALUES ('dupe','sc_clients',$1)", [JSON.stringify(list)]);
  await db.query(`INSERT INTO device_reports VALUES ('dupe','dev-dupe','{"build":"${CUR}","dupesMerged":0,"dupesLeft":4,"dupesWhy":"notes 3, both links used 1"}',now())`); }
// shared emails: 'other' has 30 old ones (family members), 'bad' gets 6 made today (same person twice)
for (let i = 0; i < 30; i++) for (const n of ['Mum', 'Kid']) await db.query('INSERT INTO clients (id,provider_id,token,name,email,created_at) VALUES ($1,$2,$3,$4,$5,$6)', ['o' + i + n, 'other', 'to' + i + n, n + ' Fam' + i, 'fam' + i + '@home.com', now - 40 * 24 * H]);
for (let i = 0; i < 6; i++) for (const k of ['a', 'b']) await db.query('INSERT INTO clients (id,provider_id,token,name,email,created_at) VALUES ($1,$2,$3,$4,$5,$6)', ['b' + i + k, 'bad', 'tb' + i + k, 'Twice Person' + i, 'twice' + i + '@c.com', k === 'b' ? now - H : now - 20 * 24 * H]);
let fail = 0; const ok = (c, m, d) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c || !d ? '' : '  :: ' + d)); if (!c) fail++; };

// 2026-10-30: a forms shrink must say WHAT shrank (one form edited shorter, one she deleted, one gone).
{ const oldF = JSON.stringify({ tmpls: { f_long: { t: 'q'.repeat(9000) }, f_del: { t: 'a' }, f_gone: { t: 'b' } }, guides: {} });
  const nowF = JSON.stringify({ tmpls: { f_long: { t: 'short' } }, guides: {} });
  await db.query("INSERT INTO kv VALUES ('other','sc_forms',$1),('other','sc_hidden_forms',$2)", [nowF, JSON.stringify({ f_del: now })]);
  await db.query("INSERT INTO kv_history (owner,k,v,bytes,items,reason,saved_at) VALUES ('other','sc_forms',$1,$2,5,'shrink',now()-interval '1 hour')", [oldF, oldF.length]); }
// 2026-11-27: a form with two questions on one id (Maddie, 2026-11-26) is named with counts only; a clean
// form, a malformed saved value and an old submission are not.
{ const bad = { tmpls: { f1: { name: 'Facial intake', qs: [{ id: 'q20', label: 'Allergies' }, { id: 'q21', label: 'Skin' }, { id: 'q20', label: 'Meds' }] }, f2: { qs: [{ id: 'q1' }, { id: 'q2' }] } } };
  const good = { tmpls: { f1: { qs: [{ id: 'q20' }, { id: 'q21' }] } } };
  await db.query("INSERT INTO kv VALUES ('dupq','sc_forms',$1),('good','sc_forms',$2),('new1','sc_forms','{not json')", [JSON.stringify(bad), JSON.stringify(good)]);
  await db.query("INSERT INTO client_events (id,client_id,provider_id,kind,payload,created_at) VALUES ('fq1','c1','dupq','form',$1,$3),('fq2','c1','dupq','form',$1,1),('fq3','c2','good','form',$2,$3)",
    [JSON.stringify({ qs: bad.tmpls.f1.qs, answers: { q20: 'x' } }), JSON.stringify({ qs: good.tmpls.f1.qs }), now - H]); }
// 2026-11-28: two DIFFERENT rows on one id in any saved list is named (custom products were all "cust1");
// an exact repeat, a row whose only difference is its click count, and a bad value are not.
{ await db.query("INSERT INTO kv VALUES ('dupq','sc_affiliate_links',$1),('good','sc_affiliate_links',$2),('new1','sc_guides','[{not json')",
    [JSON.stringify([{ id: 'cust1', name: 'Serum' }, { id: 'cust1', name: 'Cream' }, { id: 'a1', name: 'X' }]), JSON.stringify([{ id: 'cust1', name: 'Serum', clicks: 1 }, { id: 'cust1', name: 'Serum', clicks: 4 }, { id: 'b', name: 'B' }, { id: 'b', name: 'B' }])]); }
// Sample data left in a real account (Safety Board 2026-12-18): demo affiliate links in her products, the
// demo studio in her settings, a sample client with a fiction number. A real "Oakland" provider and a real
// client who shares a sample NAME must not be flagged.
{ await db.query("INSERT INTO providers (id,email,created_at) VALUES ('demoleft','leftover@x.com', now()-interval '150 days'),('oak','oakland@x.com', now()-interval '90 days')");
  await db.query("INSERT INTO kv VALUES ('demoleft','sc_affiliate_links',$1),('demoleft','sc_bizinfo',$2),('oak','sc_bizinfo',$3)",
    [JSON.stringify([{ id: 'a1', name: 'C E Ferulic', url: 'skinceuticals.com/ref/jessica' }]), JSON.stringify({ name: 'Glowing Skin Studio', phone: '(510) 882-4401' }), JSON.stringify({ name: 'Oak Skin', city: 'Oakland', zip: '94609' })]);
  await db.query("INSERT INTO clients (id,provider_id,token,name,email,phone,created_at) VALUES ('c_demo','demoleft','t9','Maya Rodriguez','maya.r@example.com','(510) 555-0142',1),('c_priya','oak','t10','Priya Patel','priya@realmail.com','(510) 555-0123',1)");
  await db.query("CREATE TABLE outbound_blocked (id bigserial PRIMARY KEY, at timestamptz DEFAULT now(), channel text, reason text, to_masked text)");
  await db.query("INSERT INTO outbound_blocked (channel, reason, to_masked) VALUES ('email','demo data: glowing skin studio','c***@client.com')"); }
const { default: handler, runSweep } = await import(pathToFileURL(path.join(dir, 'api/admin/health-sweep.js')));
// ── Trials: each way a free trial can end, fed through the same calls the Stripe webhook makes.
const T = await import(pathToFileURL(path.join(dir, 'lib/trial-outcomes.js')));
const tq = (await import(pathToFileURL(path.join(dir, 'lib/db.js')))).sql();
{ const S = Math.floor(now / 1000), D = 86400;
  await db.query("INSERT INTO providers (id,email,name,created_at) VALUES ('tq','quit@trial.com','Quinn Quitter',now()),('tu','unpaid@trial.com','Uma Unpaid',now()),('tp','paid@trial.com','Pia Payer',now()),('tl','left@trial.com','Lena Left',now()),('ts','soon@trial.com','Sam Soon',now()),('tz','sync@trial.com','Zoe Stripeonly',now())");
  const price = { items: { data: [{ price: { unit_amount: 1700, recurring: { interval: 'month' } } }] } };
  const sub = (id, o) => Object.assign({ id, customer: 'cus_' + id, trial_start: S - 10 * D, trial_end: S + 4 * D, status: 'trialing' }, price, o);
  const R = T.recordTrialFromSubscription;
  // Quinn: trial, presses cancel (scheduled), trial ends canceled by her choice, said why.
  await R(tq, sub('s_q'), 'quit@trial.com');
  globalThis.__tq1 = (await tq`SELECT outcome FROM trial_outcomes WHERE sub_id = 's_q'`)[0].outcome;
  await R(tq, sub('s_q', { cancel_at_period_end: true }), 'quit@trial.com');
  globalThis.__tq2 = (await tq`SELECT outcome FROM trial_outcomes WHERE sub_id = 's_q'`)[0].outcome;
  await R(tq, sub('s_q', { status: 'canceled', trial_end: S - 60, canceled_at: S - 2 * D, ended_at: S - 60, cancellation_details: { reason: 'cancellation_requested', feedback: 'too_expensive', comment: 'Not right now' } }), 'quit@trial.com');
  // Uma: trial ended, the first bill never went through.
  await R(tq, sub('s_u', { status: 'past_due', trial_end: S - 2 * D }), 'unpaid@trial.com');
  globalThis.__tu1 = (await tq`SELECT outcome FROM trial_outcomes WHERE sub_id = 's_u'`)[0].outcome;
  await R(tq, sub('s_u', { status: 'canceled', trial_end: S - 2 * D, canceled_at: S - 60, cancellation_details: { reason: 'payment_failed' } }), 'unpaid@trial.com');
  // Pia: trial ended, paid. Lena: paid, then canceled.
  await R(tq, sub('s_p', { status: 'active', trial_end: S - 3 * D }), 'paid@trial.com');
  await T.recordTrialPayment(tq, { subscription: 's_p', amount_paid: 1700 });
  await T.recordTrialPayment(tq, { subscription: 's_p', amount_paid: 0 });
  // Lena's first bill lands BEFORE the subscription event that opens her row.
  await T.recordTrialPayment(tq, { subscription: 's_l', customer: 'cus_s_l', amount_paid: 1700 });
  await R(tq, sub('s_l', { status: 'active', trial_end: S - 20 * D }), 'left@trial.com');
  await R(tq, sub('s_l', { status: 'canceled', trial_end: S - 20 * D, canceled_at: S - 3600, cancellation_details: { reason: 'cancellation_requested' } }), 'left@trial.com');
  // Sam: trial ends in 2 days. An old one that left 40 days ago is not "recent".
  await R(tq, sub('s_s', { trial_end: S + 2 * D }), 'soon@trial.com');
  await R(tq, sub('s_old', { status: 'canceled', trial_end: S - 45 * D, canceled_at: S - 46 * D }), 'quit@trial.com');
  await db.query("UPDATE trial_outcomes SET outcome_at = now() - interval '40 days' WHERE sub_id = 's_old'");
  // A subscription not a single webhook told us about: only Stripe knows. The sweep's re-read finds it.
  globalThis.__stripeCalls = [];
  globalThis.__stripe = async (m, p, params) => { globalThis.__stripeCalls.push(p);
    if (p === '/subscriptions') return { ok: true, data: { has_more: false, data: [
      sub('s_z', { status: 'canceled', trial_end: S - 3600, canceled_at: S - 5 * 3600, customer: { id: 'cus_z', email: 'sync@trial.com' }, cancellation_details: { reason: 'cancellation_requested' } }),
      sub('s_p', { status: 'active', trial_end: S - 3 * D, customer: { id: 'cus_p', email: 'paid@trial.com' } }),
      Object.assign(sub('s_none'), { trial_end: null, status: 'active', customer: { id: 'cus_n', email: 'notrial@x.com' } }) ] } };
    if (p === '/invoices') return { ok: true, data: { data: params.subscription === 's_p' ? [{ amount_paid: 1700 }] : [] } };
    return { ok: false, error: 'unexpected ' + p }; };
}

const { withCronRun } = await import(pathToFileURL(path.join(dir, 'lib/cron-runs.js')));
// a recorded cron run (one OK, one failing) and a refused one
const fakeRes = () => { const r = { code: 200, body: null, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; }, setHeader() {} }; return r; };
await withCronRun('cron-reminders', async (req, res) => res.status(200).json({ ok: true, sent: 3, providers: ['a@b.com', 'c@d.com'], note: 'Ann Private' }))({ headers: {} }, fakeRes());
await withCronRun('cron-checkins', async (req, res) => res.status(401).json({ error: 'Unauthorized' }))({ headers: {} }, fakeRes());
// A run that started and never finished (the platform stopped it): only the START row exists.
// Bulk provider emails (2026-12-21): two campaigns reached 59 providers that Ashley never approved.
// One unapproved campaign (alert), one announcement she approved on her phone, one old campaign (ignored).
await db.exec(`
CREATE TABLE provider_blast_emails (campaign text NOT NULL, email text NOT NULL, sent_at timestamptz DEFAULT now(), PRIMARY KEY (campaign, email));
CREATE TABLE announcement_emails (announcement_id bigint NOT NULL, email text NOT NULL, sent_at timestamptz DEFAULT now(), PRIMARY KEY (announcement_id, email));
CREATE TABLE provider_blast_pending (id text PRIMARY KEY, kind text NOT NULL, campaign text, audience text, subject text NOT NULL, body text NOT NULL, cta_url text, cta_label text, announcement_id bigint, content_hash text NOT NULL, code_hash text NOT NULL, requested_by text, status text NOT NULL DEFAULT 'waiting', created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, decided_at timestamptz, result text);
INSERT INTO provider_blast_emails (campaign,email,sent_at) VALUES ('holiday-promo','p1@x.com',now()-interval '3 hours'),('holiday-promo','p2@x.com',now()-interval '3 hours'),('holiday-promo','p3@x.com',now()-interval '3 hours'),('oldie','p1@x.com',now()-interval '5 days');
INSERT INTO announcement_emails (announcement_id,email,sent_at) VALUES (7,'p1@x.com',now()-interval '2 hours'),(7,'p2@x.com',now()-interval '2 hours');
INSERT INTO provider_blast_pending (id,kind,campaign,announcement_id,subject,body,content_hash,code_hash,status,expires_at,decided_at) VALUES
  ('a1','announce',NULL,7,'s','b','h','c','sent',now()+interval '1 day',now()-interval '2 hours 1 minute'),
  ('a2','blast','holiday-promo',NULL,'s','b','h','c','cancelled',now()+interval '1 day',now()-interval '4 hours');
`);
await db.query("INSERT INTO cron_runs (name, started_at, finished_at) VALUES ('cron-events', now()-interval '2 hours', NULL)");
const runs = (await db.query('SELECT name, ok, status, summary FROM cron_runs WHERE finished_at IS NOT NULL')).rows;
ok(runs.length === 1 && runs[0].name === 'cron-reminders' && runs[0].ok, 'a cron run is recorded; a refused caller is not', JSON.stringify(runs));
ok(JSON.stringify(runs[0].summary) === JSON.stringify({ ok: true, sent: 3, providers_count: 2 }), 'the run record keeps numbers only (no emails or names)', JSON.stringify(runs[0].summary));

ok((await db.query("SELECT count(*)::int AS n FROM cron_runs WHERE name='cron-checkins'")).rows[0].n === 0, 'a refused caller leaves no start row behind');
await db.query("INSERT INTO cron_runs (name, started_at, finished_at, status, ok) VALUES ('cron-events', now()-interval '3 hours', now()-interval '3 hours'+interval '4 seconds', 200, true)");
globalThis.__keyOk = false;
const denied = fakeRes(); await handler({ method: 'GET', headers: {} }, denied);
ok(denied.code === 403, 'no key, no founder session: refused');
globalThis.__keyOk = true;
const res = fakeRes(); await handler({ method: 'GET', headers: { authorization: 'Monitor x' } }, res);
const j = res.body; const by = Object.fromEntries(j.checks.map(c => [c.id, c]));
const NCHECKS = (fs.readFileSync(path.join(SRC, 'api/admin/health-sweep.js'), 'utf8').match(/await check\('/g) || []).length;
ok(res.code === 200 && j.checks.length === NCHECKS, 'all ' + NCHECKS + ' checks reported', res.code + ' ' + (j.checks || []).length);
ok(j.checks.every(c => !(c.items[0] || '').startsWith('could not run')), 'every check ran against real SQL', JSON.stringify(j.checks.filter(c => (c.items[0] || '').startsWith('could not run')).map(c => c.id + ': ' + c.items[0])));
{ const fs2 = by['form-shared-ids'] || { items: [] }; const t = fs2.items.join(' | ');
  ok(fs2.level === 'warn' && fs2.items.length === 1 && /dup…@x.com: 1 pair\(s\) of questions sharing an id/.test(t) && /1 client submission\(s\) in the last 30 days/.test(t) && !/Allergies|Meds|Facial/.test(t),
    'a form with two questions on one id is named, counts only (a clean form, a bad value and an old submission are not)', t); }
{ const d = by['dup-row-ids'] || { items: [] }; const t = d.items.join(' | ');
  ok(d.level === 'warn' && d.items.length === 1 && /dup…@x.com: sc_affiliate_links 1 id\(s\) held by two different rows/.test(t) && !/Serum|Cream/.test(t),
    'two different rows on one id are named (ids and counts only); repeats and a bad value are not', t); }
{ const dr = by['demo-residue'], t = JSON.stringify(dr);
  ok(dr && dr.level === 'alert' && dr.items.length === 1 && /^lef…@x.com: /.test(dr.items[0]) && /sc_affiliate_links \(ref\/jessica\)/.test(dr.items[0]) && /sc_bizinfo \(glowing skin studio, 882-4401\)/.test(dr.items[0]) && /1 sample client/.test(dr.items[0]),
    'sample data left in a real account is an ALERT naming the libraries and demo values', t);
  ok(!/oak|Oak Skin|Priya|Maya|example\.com/.test(t), 'a real Oakland provider and a real client sharing a sample name are not flagged; no names or addresses leak', t);
  const ob = by['outbound-blocked'];
  ok(ob && ob.level === 'alert' && ob.items.length === 1 && /email to c\*\*\*@client.com: demo data: glowing skin studio/.test(ob.items[0]), 'a message the outbound guard stopped is an ALERT', JSON.stringify(ob)); }
ok(by['isolation-square'].level === 'alert' && /2 accounts/.test(by['isolation-square'].items[0]), 'shared Square business is an ALERT');
ok(by['data-shrink'].level === 'alert' && by['data-shrink'].items.filter(i => !/oth…|…only|mix…|hcr…|wsr…/.test(i)).length === 2 && /fre…@new.com: sc_courses/.test(by['data-shrink'].items.join()) && by['data-shrink'].items.some(i => /^tro…@x.com: sc_clients went from 40153 to 2/.test(i)), 'the big shrink is flagged (ALERT), a small one listed, the healthy one not', JSON.stringify(by['data-shrink'].items));
ok(by['first-read'] && by['first-read'].level !== 'alert' && by['first-read'].items.some(i => /whole account is 5\.\d MB/.test(i) && /in pieces/.test(i) && !/cannot open/.test(i)), 'a 5 MB account is not an alert: its first read is streamed', JSON.stringify(by['first-read']));
ok(by['settings-empty'].items.length === 1 && /sc_availability/.test(by['settings-empty'].items[0]), 'hours saved as null are flagged; hours never set ({}) are not');
ok(by['founder-alerts'].level === 'alert' && by['founder-alerts'].items.some(i => /feedback alert/.test(i)) && !by['founder-alerts'].items.some(i => /paid-signup|provider-signup/.test(i)), 'the skipped feedback alert is flagged; a good one and a deliberate de-dup are not', JSON.stringify(by['founder-alerts'].items));
ok(by['events-size'].level === 'warn' && by['events-size'].items.length === 1 && /tro…@x.com: newest 10 events weigh 5.0 MB \(over the 4.5 MB limit/.test(by['events-size'].items[0]), 'an account whose submissions are too big for one download is flagged; the small one is not', JSON.stringify(by['events-size'].items));
ok(/7 changes not yet saved/.test(by['device-health'].items.join()) && /storage not working/.test(by['device-health'].items.join()) && by['device-health'].items.length === 2, 'the failing devices are flagged; 2 unsent (save in its delay) is not', JSON.stringify(by['device-health'].items));
{ const it = by['device-health'].items.find(i => /…ad-2/.test(i)) || '';
  ok(/the phone said: open failed: UnknownError Connection to Indexed Database server lost/.test(it) && /switched off for this session/.test(it) && /12 MB free of 900 MB \(nearly full\)/.test(it), 'a storage failure says why, and how much space is free', it);
  const old = by['device-health'].items.find(i => /…ad-1/.test(i)) || '';
  ok(/device storage not working(;|$)/.test(old), 'an older build with no reason still reads plainly', old); }
ok(by['scheduled-jobs'].level === 'alert' && by['scheduled-jobs'].items.some(i => /cron-checkins: no run recorded/.test(i)) && !by['scheduled-jobs'].items.some(i => /cron-reminders/.test(i)), 'a job with no run is flagged once recording has started', JSON.stringify(by['scheduled-jobs'].items));
ok(by['scheduled-jobs'].items.some(i => /cron-events: started 1x in the last day and never finished/.test(i)) && !by['scheduled-jobs'].items.some(i => /cron-events: no run recorded/.test(i)), 'a run that started and never finished is named as such', JSON.stringify(by['scheduled-jobs'].items));
{ const it = by['scheduled-jobs'].items.find(i => /cron-events: started/.test(i)) || '';
  ok(/started at \d\d:\d\d UTC/.test(it) && /the 1 that finished took 4s typically, 4s at most/.test(it), 'a run that never finished says when it started and how long the finished runs took', it); }
ok(by['square-tokens'].level === 'alert' && by['square-tokens'].items.length === 1 && /EXPIRED/.test(by['square-tokens'].items[0]), 'the expired Square sign-in is an ALERT');
ok(by['billing'].level === 'alert' && by['billing'].items.some(i => /past due/.test(i)) && !by['billing'].items.some(i => /^gho/.test(i)) && by['billing'].items.some(i => /^uns…@paid.com: paid, has no account, and the automatic setup email did not go out/.test(i)), 'past-due-but-using is flagged; paid-with-no-account is NOT listed (Ashley 2026-11-11) unless its setup email never went out', JSON.stringify(by['billing'].items));
ok(by['sign-in'].items.length === 1 && /5 failed sign-ins/.test(by['sign-in'].items[0]), 'someone stuck at sign-in is flagged');
const _al = by['app-logs'].items;
ok(_al.some(i => /^tro…/.test(i) && /signed out by the app 1x/.test(i)) && !_al.some(i => /^hea…/.test(i)), 'a sign-out in the launch log is flagged; one mid-launch close is not', JSON.stringify(_al));
ok(!_al.some(i => /^sel…/.test(i)), 'a sign-out she tapped herself is not called the app signing her out (2026-12-01)', JSON.stringify(_al));
ok(!_al.some(i => /^swi…/.test(i)), 'closes AFTER the app finished opening (3x) are not called mid-launch', JSON.stringify(_al));
ok(_al.some(i => /^stu…/.test(i) && /mid-launch 2x/.test(i)), 'launches that never finished opening are still flagged mid-launch', JSON.stringify(_al));
ok(by['stale-builds'].items.length === 1 && /2026-10-10a/.test(by['stale-builds'].items[0]), 'the device on an old build is flagged', JSON.stringify(by['stale-builds'].items));
ok(by['phone-push'].items.length === 1 && /send failed: UNREGISTERED/.test(by['phone-push'].items[0]), 'a refused phone push is flagged, a link is not');
ok(/\(last [A-Z][a-z]{2} \d\d \d\d:\d\d UTC\)$/.test(by['phone-push'].items[0] || ''), 'a phone push failure says when it last happened', by['phone-push'].items[0]);
ok(by['new-setup'].items.length === 1 && /fre…@new.com/.test(by['new-setup'].items[0]), 'the new provider who never finished setup is flagged');
ok(!by['data-shrink'].items.some(i => /hce…@x.com/.test(i)), 'a homecare map of empty slots cleared to {} is not listed (no work lost)', JSON.stringify(by['data-shrink'].items));
{ const f = by['data-shrink'].items.find(i => /hcr…@x.com: sc_client_homecare/.test(i)) || '';
  ok(/0 of the 40 gone held nothing/.test(f) && !/Cleanser/.test(f), 'a homecare map that held products is still flagged, says none of the gone were empty, and shows no content', f); }
ok(!by['data-shrink'].items.some(i => /wse…@x.com/.test(i)), 'a workspace whose clientHomecare lost only empty slots is not listed (no work lost)', JSON.stringify(by['data-shrink'].items));
{ const f = by['data-shrink'].items.find(i => /wsr…@x.com: sc_workspace/.test(i)) || '';
  ok(/Shrank: clientHomecare 518\u2192240 entries/.test(f) && /0 of the 278 gone held nothing/.test(f) && !/SPF|Cleanser/.test(f), 'a workspace whose gone homecare held products is still flagged, says none were empty, no content', f); }
{ const f = by['data-shrink'].items.find(i => /oth…@x.com: sc_forms/.test(i)) || '';
  ok(/Shrank: tmpls 3\u21921 entries/.test(f) && /Forms: 2 gone \(1 deleted by her\), 1 edited much shorter/.test(f) && !/f_long|f_del|qqq/.test(f), 'a forms shrink says which part shrank and how many forms she deleted, with no ids or content', f); }
ok(by['duplicates'].items.length === 1 && /tro…@x.com: 6 emails newly on more than one client today \(6 with the same name\)/.test(by['duplicates'].items[0]) && /oth…@x.com 30 \(0 same name/.test(by['duplicates'].note || ''), 'shared emails warn only when new today; the standing family ones are a note, not a warning', JSON.stringify(by['duplicates']));
ok(by['deleted-but-live'].items.length === 1 && /1 client/.test(by['deleted-but-live'].items[0]), 'a deleted client still live on the server is flagged');
{ const n = by['duplicates'].note || '';
  ok(/dup…@x.com 26 \(26 same name: 10 both in her list, 16 only one in her list; newest copy: 16 this week, 0 this month, 10 older; id kinds c\+sq 26/.test(n), 'the standing same-name copies say how many she can see, when the newest was made, and what kind of ids', n);
  ok(/her app last merged 0, left 4 for her \(notes 3, both links used 1\)/.test(n), 'the note says what her app left for her at its last automatic merge, and why', n); }
{ const items = by['data-shrink'].items;
  const cl = items.find(i => /oth…@x.com: sc_clients/.test(i)) || '', co = items.find(i => /oth…@x.com: sc_courses/.test(i)) || '';
  ok(/Entries: 6 before, 3 now \(2 of the 3 gone were deleted by her\)/.test(cl), 'a clients shrink counts the ones she deleted (a put-back stamp does not count)', cl);
  ok(/Entries: 3 before, 2 now \(1 of the 1 gone were deleted by her\)/.test(co), 'a courses shrink (a list of {id}) counts the ones she hid', co); }
{ const items = by['data-shrink'].items;
  const nd = items.find(i => /oth…@x.com: sc_note_drafts/.test(i)) || '', ne = items.find(i => /…only: sc_note_drafts/.test(i)) || '';
  ok(/Entries: 5 before, 1 now \(3 of the 4 gone were deleted by her\)\. Gone: 1 expired \(visit saved\), 1 client removed or merged, 1 saved visit, 1 UNSAVED \(711 typed characters\)/.test(nd), 'a note-draft shrink sorts each gone draft: expired, client removed, saved visit, unsaved with its typed characters', nd);
  ok(ne === '', 'drafts that all expired (visit saved, nothing unsaved) are the app working: not listed (2026-11-19)', ne);
  ok(!/Hello world|zzzz/.test(JSON.stringify(items)), 'no draft text in the reply'); }
{ const items = by['data-shrink'].items;
  ok(!items.some(i => /sam…@new.com/.test(i)), 'only untouched sample courses gone (a profession change): not listed', JSON.stringify(items));
  const mx = items.find(i => /mix…@x.com: sc_courses/.test(i)) || '';
  ok(/\(0 of the 2 gone were deleted by her\)\. Gone: 1 untouched sample courses, 1 of her own/.test(mx), 'a course of her own going is still listed, with the samples counted apart', mx); }
ok(!JSON.stringify(j).match(/healthy@ok|trouble@x|Cooper|Secretname|cooper@client|Ann Private|ann@client|fam0@home|twice0@c|Twice Person|locked@out|ghost@paid|unsent@paid|M_SHARED|M_GOOD/), 'no client name, full email or full merchant id in the reply');
ok(j.problems.length > 0 && j.problems[0].startsWith('ALERT'), 'problems list is worst first');
ok(!JSON.stringify(j).match(/hea…@ok\.com/), 'the healthy account appears nowhere');
{ ok(__tq1 === 'trialing' && __tq2 === 'cancel_scheduled', 'a trial reads trialing, then cancel-scheduled once she presses cancel', __tq1 + ' ' + __tq2);
  ok(__tu1 === 'payment_failing', 'a failing first bill after the trial reads as failing', __tu1);
  const rows = Object.fromEntries((await db.query('SELECT sub_id, outcome, paid_invoices FROM trial_outcomes')).rows.map(r => [r.sub_id, r]));
  ok(rows.s_q.outcome === 'canceled_in_trial' && rows.s_u.outcome === 'trial_unpaid' && rows.s_p.outcome === 'converted' && rows.s_p.paid_invoices === 1 && rows.s_l.outcome === 'canceled_after_paying' && rows.s_s.outcome === 'trialing', 'each way a trial ends gets its own outcome; a $0 invoice is not a payment', JSON.stringify(rows));
  ok(rows.s_z && rows.s_z.outcome === 'canceled_in_trial' && !rows.s_none, 'the sweep re-reads Stripe and finds a cancellation no webhook reported; a plan with no trial is skipped', JSON.stringify(rows.s_z));
  ok(rows.s_p.paid_invoices === 1, 'the re-read does not double-count a payment already recorded', rows.s_p.paid_invoices);
  const tr = by['trial-outcomes'], t = j.trials || {};
  ok(tr && tr.level === 'ok' && !j.problems.some(x => /free trial/.test(x)), 'leaving after a trial is reported, never as a fault in problems', JSON.stringify(tr));
  const l24 = (t.last24h || []).join(' | ');
  ok(t.last24h.length === 4 && /Quinn \(qui…@trial.com\): Canceled the trial, never paid, \$17\/month\. Said: too expensive, Not right now/.test(l24) && /Uma \(unp…@trial.com\): Trial ended, first bill never went through/.test(l24) && /Lena \(lef…@trial.com\): Paid, then canceled/.test(l24) && /Zoe \(syn…@trial.com\)/.test(l24), 'the last 24 hours names each one who left, with why she said', l24);
  ok(!/Pia|Sam/.test(l24) && !(t.last30d || []).some(x => /45/.test(x)), 'the one who paid, the one still on trial, and an old one are not in it', l24);
  ok((t.endingSoon || []).length === 1 && /Sam \(soo…@trial.com\) trial ends/.test(t.endingSoon[0]), 'trials ending in the next 3 days are listed', JSON.stringify(t.endingSoon));
  ok(t.trialsEnded === 6 && t.conversionPct === 33 && /4 left in the last 24 hours/.test(t.summary) && /2 of 6 ended trials became paying \(33%\)/.test(t.summary), 'the summary gives the conversion rate', t.summary + ' ' + t.trialsEnded);
  ok(/checked 3 recent subscriptions in Stripe/.test(t.stripeSync || ''), 'the reply says Stripe was re-read', t.stripeSync);
  ok(!/quit@trial|unpaid@trial|left@trial|sync@trial|Quitter|Stripeonly/.test(JSON.stringify(j)), 'first names and masked emails only'); }
{ const pb = by['provider-blasts'] || { items: [] }; const t = pb.items.join(' | ');
  ok(pb.level === 'alert' && pb.items.length === 2 && /campaign holiday-promo: 3 provider email\(s\) sent .* NOT approved by Ashley/.test(t) && /announcement 7: 2 provider email\(s\) sent .*she approved it on her phone/.test(t) && !/oldie|p1@x/.test(t),
    'a bulk provider email she did not approve is an ALERT (a cancelled approval does not count; her approved one is listed as approved; old sends ignored)', t); }
console.log(fail ? fail + ' FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
