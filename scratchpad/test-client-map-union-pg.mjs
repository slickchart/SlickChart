// api/store.js unions the per-client maps sc_note_drafts and sc_session_summaries on write (lib/client-map-union.js),
// against a real PostgreSQL 16. A device that had not read another device's client entry used to erase it.
// mek… 2026-12-27: an unsaved 154-character note draft left the account this way.
// Reuses the db stub from sweep-dup-server-pg.mjs.  node scratchpad/test-server-merge-pg.mjs
import { execFileSync } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
const VERCEL = new URL('../slickchart-vercel', import.meta.url).pathname+'';
const PGBIN = '/usr/lib/postgresql/16/bin';
if (!fs.existsSync(PGBIN)) { console.log('SKIP: no PostgreSQL 16'); process.exit(0); }
const src = fs.readFileSync(new URL('./', import.meta.url).pathname+'sweep-dup-server-pg.mjs', 'utf8');
const DBSTUB_RAW = src.slice(src.indexOf('const DBSTUB = `') + 16, src.indexOf('`;\nconst AUTHSTUB'));
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cmupg-')), sock = fs.mkdtempSync(path.join(os.tmpdir(), 'cmusock-'));
const PORT = '55497', asRoot = process.getuid() === 0, USER = asRoot ? 'pgtest' : os.userInfo().username;
const sh = c => execFileSync('/bin/sh', ['-c', c], { encoding: 'utf8' });
const pg = c => sh(asRoot ? "su " + USER + " -c '" + c.replace(/'/g, "'\\''") + "'" : c);
if (asRoot) { try { sh('id ' + USER); } catch (e) { sh('useradd -m ' + USER); } sh('chown -R ' + USER + ' ' + root + ' ' + sock + ' && chmod 777 ' + sock); }
let started = false; process.on('exit', () => { if (started) try { pg(PGBIN + '/pg_ctl -D ' + root + '/data stop -m immediate'); } catch (e) {} });
pg(PGBIN + '/initdb -D ' + root + '/data -U ' + USER + ' --auth=trust >/dev/null');
pg(PGBIN + "/pg_ctl -D " + root + "/data -o '-k " + sock + " -p " + PORT + " -c listen_addresses=' -l " + root + "/log start -w >/dev/null"); started = true;
const DBSTUB = eval('`' + DBSTUB_RAW + '`');
const lib = path.join(root, 'lib'), api = path.join(root, 'api'); fs.mkdirSync(lib); fs.mkdirSync(api);
fs.writeFileSync(path.join(lib, 'db.js'), DBSTUB);
fs.writeFileSync(path.join(lib, 'auth.js'), "export function signToken(){ return 'x'; }\nexport function verifyToken(t){try{return JSON.parse(Buffer.from(String(t),'base64').toString('utf8'));}catch(e){return null;}}\nexport async function isSessionValid(){return true;}\n");
fs.writeFileSync(path.join(lib, 'kv-history.js'), "export async function snapshotBeforeWrite(){}\nexport async function rescueDeviceCopy(){}\n");
fs.copyFileSync(path.join(VERCEL, 'lib/clients.js'), path.join(lib, 'clients.js'));
fs.copyFileSync(path.join(VERCEL, 'api/store.js'), path.join(api, 'store.js'));
fs.copyFileSync(path.join(VERCEL, 'lib/exact-repeats.js'), path.join(lib, 'exact-repeats.js'));
fs.copyFileSync(path.join(VERCEL, 'api/clients.js'), path.join(api, 'clients.js'));
for (const f of fs.readdirSync(path.join(VERCEL, 'lib'))) if (!fs.existsSync(path.join(lib, f))) fs.copyFileSync(path.join(VERCEL, 'lib', f), path.join(lib, f));
fs.writeFileSync(path.join(root, 'package.json'), '{"type":"module"}');
process.env.SESSION_SECRET = 'x';
const store = (await import(path.join(api, 'store.js'))).default;
const clientsApi = (await import(path.join(api, 'clients.js'))).default;
const C = await import(path.join(lib, 'clients.js'));
const { sql } = await import(path.join(lib, 'db.js'));
const tok = u => 'Bearer ' + Buffer.from(JSON.stringify({ u })).toString('base64');
const call = (h, method, owner, body) => new Promise(res => { const r = { code: 200, status(c) { this.code = c; return this; }, json(j) { res({ code: this.code, j }); }, setHeader() {}, end() { res({ code: this.code }); } }; h({ method, headers: { authorization: tok(owner) }, body, query: {} }, r); });
let pass = 0, fail = 0; const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  — ' + d)); ok ? pass++ : fail++; };
const q = sql();
const put = (owner, k, v) => call(store, 'PUT', owner, { items: { [k]: JSON.stringify(v) } });
const get = async (owner, k) => { const r = await q`SELECT v FROM kv WHERE owner=${owner} AND k=${k}`; return r[0] ? JSON.parse(r[0].v) : null; };
let d;
let r0 = await call(store, 'PUT', 'A', { items: { sc_x: '1' } });
const M = (r0.code === 200 && r0.j && r0.j.saved) ? 'PUT' : 'POST';
const nd = (txt, extra) => Object.assign({ date: '2026-12-26', templateId: 'serviceRecord', sections: { esr1: txt }, ts: 1000 }, extra || {});
// 1. the reported case: device A wrote c1's unsaved draft, stale device B writes c2 only
await call(store, M, 'A', { items: { sc_note_drafts: JSON.stringify({ c1: nd('x'.repeat(154)) }) } });
await call(store, M, 'A', { items: { sc_note_drafts: JSON.stringify({ c2: nd('B note') }) } });
d = await get('A', 'sc_note_drafts');
check('a stale device writing c2 keeps the other device\'s unsaved c1 draft', d && d.c1 && d.c2, JSON.stringify(d));
// 2. same client on both: the incoming copy wins (an edit inside one client is unchanged)
await call(store, M, 'A', { items: { sc_note_drafts: JSON.stringify({ c1: nd('edited'), c2: nd('B note') }) } });
d = await get('A', 'sc_note_drafts');
check('where both copies have the client, the incoming value wins', d && d.c1.sections.esr1 === 'edited', JSON.stringify(d));
// 3. a retired draft (nd: record newer than the draft) may leave
await call(store, M, 'A', { items: { sc_deleted_note_drafts: JSON.stringify({ 'nd:c1': 5000 }), sc_note_drafts: JSON.stringify({ c2: nd('B note') }) } });
d = await get('A', 'sc_note_drafts');
check('a draft retired by an nd: record (same request) is allowed to leave', d && !d.c1 && d.c2, JSON.stringify(d));
// 4. a draft newer than an old retirement stays
await call(store, M, 'A', { items: { sc_note_drafts: JSON.stringify({ c1: nd('new visit', { ts: 9000 }), c2: nd('B note') }) } });
await call(store, M, 'A', { items: { sc_note_drafts: JSON.stringify({ c2: nd('B note') }) } });
d = await get('A', 'sc_note_drafts');
check('a draft written after its old retirement is kept when a stale device omits it', d && d.c1 && d.c1.ts === 9000, JSON.stringify(d));
// 5. deleted client may leave; put-back client stays
await call(store, M, 'A', { items: { sc_deleted_clients: JSON.stringify({ c1: 10000 }) } });
await call(store, M, 'A', { items: { sc_note_drafts: JSON.stringify({ c2: nd('B note') }) } });
d = await get('A', 'sc_note_drafts');
check('a deleted client\'s draft may leave', d && !d.c1, JSON.stringify(d));
await call(store, M, 'A', { items: { sc_note_drafts: JSON.stringify({ c3: nd('c3'), c2: nd('B note') }) } });
await call(store, M, 'A', { items: { sc_merged_ids: JSON.stringify(['c3']) } });
await call(store, M, 'A', { items: { sc_note_drafts: JSON.stringify({ c2: nd('B note') }) } });
d = await get('A', 'sc_note_drafts');
check('a merged-away client\'s draft may leave', d && !d.c3, JSON.stringify(d));
await call(store, M, 'A', { items: { sc_note_drafts: JSON.stringify({ c4: nd('c4'), c2: nd('B note') }) } });
await call(store, M, 'A', { items: { sc_deleted_clients: JSON.stringify({ c4: 100 }), sc_undeleted_clients: JSON.stringify({ c4: 200 }) } });
await call(store, M, 'A', { items: { sc_note_drafts: JSON.stringify({ c2: nd('B note') }) } });
d = await get('A', 'sc_note_drafts');
check('a client put back after a delete keeps its draft', d && d.c4, JSON.stringify(d));
// 6. sample draft may leave
await call(store, M, 'A', { items: { sc_note_drafts: JSON.stringify({ maya: nd('sample', { _sample: true }), c2: nd('B note'), c4: nd('c4') }) } });
await call(store, M, 'A', { items: { sc_note_drafts: JSON.stringify({ c2: nd('B note'), c4: nd('c4') }) } });
d = await get('A', 'sc_note_drafts');
check('a sample draft may leave', d && !d.maya, JSON.stringify(d));
// 7. session summaries: a saved visit on c1 survives a stale device saving c2
await call(store, M, 'A', { items: { sc_session_summaries: JSON.stringify({ s1: [{ ts: 1, note: 'visit A' }] }) } });
await call(store, M, 'A', { items: { sc_session_summaries: JSON.stringify({ s2: [{ ts: 2, note: 'visit B' }] }) } });
d = await get('A', 'sc_session_summaries');
check('a saved visit summary for s1 survives a stale device saving s2', d && d.s1 && d.s2, JSON.stringify(d));
// 8. isolation + other keys
await call(store, M, 'B', { items: { sc_note_drafts: JSON.stringify({ z: nd('other account') }) } });
d = await get('A', 'sc_note_drafts');
check('another account\'s write never reaches A', d && !d.z, JSON.stringify(d));
let e = await get('B', 'sc_note_drafts');
check('and A\'s drafts never reach B', e && !e.c2 && e.z, JSON.stringify(e));
await call(store, M, 'A', { items: { sc_client_recs: JSON.stringify({ c1: ['p1'] }) } });
await call(store, M, 'A', { items: { sc_client_recs: JSON.stringify({ c2: ['p2'] }) } });
d = await get('A', 'sc_client_recs');
check('removable maps (product plans) still overwrite, so a removed plan is not resurrected', d && !d.c1, JSON.stringify(d));
// 9. merge(X,X) = X
const before = await get('A', 'sc_note_drafts');
await call(store, M, 'A', { items: { sc_note_drafts: JSON.stringify(before) } });
d = await get('A', 'sc_note_drafts');
check('writing the same copy twice changes nothing', JSON.stringify(d) === JSON.stringify(before), JSON.stringify(d));
console.log(pass + '/' + (pass + fail) + ' passed'); process.exit(fail ? 1 : 0);
