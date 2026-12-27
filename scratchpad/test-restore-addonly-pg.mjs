// lib/kv-history.js restoreVersion: putting back an earlier copy of note drafts / visit summaries only ADDS missing clients (2026-12-27).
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
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rvpg-')), sock = fs.mkdtempSync(path.join(os.tmpdir(), 'rvsock-'));
const PORT = '55498', asRoot = process.getuid() === 0, USER = asRoot ? 'pgtest' : os.userInfo().username;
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
for (const f of fs.readdirSync(path.join(VERCEL, 'lib'))) if (!fs.existsSync(path.join(lib, f))) fs.copyFileSync(path.join(VERCEL, 'lib', f), path.join(lib, f));
fs.writeFileSync(path.join(root, 'package.json'), '{"type":"module"}');
const H = await import(path.join(lib, 'kv-history.js'));
const { sql } = await import(path.join(lib, 'db.js'));
const q = sql();
await q`CREATE TABLE IF NOT EXISTS kv (owner text, k text, v text, updated_at timestamptz DEFAULT now(), PRIMARY KEY (owner, k))`;
await H.ensureHistoryTable();
let pass = 0, fail = 0; const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  — ' + d)); ok ? pass++ : fail++; };
const setKv = (o, k, v) => q`INSERT INTO kv (owner,k,v) VALUES (${o},${k},${JSON.stringify(v)}) ON CONFLICT (owner,k) DO UPDATE SET v=EXCLUDED.v`;
const getKv = async (o, k) => { const r = await q`SELECT v FROM kv WHERE owner=${o} AND k=${k}`; return r[0] ? JSON.parse(r[0].v) : null; };
const hist = async (o, k, v) => (await q`INSERT INTO kv_history (owner,k,v,bytes,items,reason) VALUES (${o},${k},${JSON.stringify(v)},1,1,'shrink') RETURNING id`)[0].id;
const nd = (t, ts) => ({ date: '2026-12-26', sections: { esr1: t }, ts: ts || 1000 });
let out, d;
// 1. the reported case: the copy has c1's unsaved draft, now the map has only c2
let id = await hist('A', 'sc_note_drafts', { c1: nd('x'.repeat(154)) });
await setKv('A', 'sc_note_drafts', { c2: nd('newer') });
out = await H.restoreVersion('A', id); d = await getKv('A', 'sc_note_drafts');
check('putting back the copy ADDS the missing draft and keeps the newer one', out.ok && out.added === 1 && d.c1 && d.c2 && d.c2.sections.esr1 === 'newer', JSON.stringify({ out, d }));
// 2. a client typed again since: the copy never replaces what is there now
id = await hist('A', 'sc_note_drafts', { c1: nd('old text'), c2: nd('old c2') });
await setKv('A', 'sc_note_drafts', { c1: nd('typed since', 5000) });
out = await H.restoreVersion('A', id); d = await getKv('A', 'sc_note_drafts');
check('a draft typed since is left exactly as it is', d.c1.sections.esr1 === 'typed since' && d.c2 && out.added === 1, JSON.stringify(d));
// 3. nothing missing: nothing written, says so
const before = JSON.stringify(await getKv('A', 'sc_note_drafts'));
const hc = (await q`SELECT count(*)::int AS n FROM kv_history WHERE owner='A'`)[0].n;
id = await hist('A', 'sc_note_drafts', { c1: nd('old') });
out = await H.restoreVersion('A', id);
check('nothing missing: nothing changes and it says so', out.ok && out.added === 0 && out.nothingMissing && JSON.stringify(await getKv('A', 'sc_note_drafts')) === before, JSON.stringify(out));
// 4. a client she deleted stays gone; a finished (retired) draft stays gone
await setKv('A', 'sc_deleted_clients', { c9: 9000 });
await setKv('A', 'sc_deleted_note_drafts', { 'nd:c8': 9000 });
id = await hist('A', 'sc_note_drafts', { c9: nd('deleted client'), c8: nd('finished', 1000), c7: nd('keep me') });
out = await H.restoreVersion('A', id); d = await getKv('A', 'sc_note_drafts');
check('a deleted client and a finished draft stay gone; the open one comes back', !d.c9 && !d.c8 && d.c7 && out.added === 1, JSON.stringify(d));
// 5. the current value is kept first, so the restore is undoable
const pre = await q`SELECT v FROM kv_history WHERE owner='A' AND k='sc_note_drafts' AND reason='before-restore' ORDER BY id DESC LIMIT 1`;
check('what was there is kept first (before-restore copy)', pre.length && !JSON.parse(pre[0].v).c7, pre.length ? pre[0].v : 'none');
// 6. visit summaries: missing client's list comes back, a client with a list now keeps it
id = await hist('A', 'sc_session_summaries', { s1: [{ id: 'v1', _ts: 1 }], s2: [{ id: 'v2', _ts: 1 }] });
await setKv('A', 'sc_session_summaries', { s2: [{ id: 'v3', _ts: 2 }, { id: 'v2', _ts: 1 }] });
out = await H.restoreVersion('A', id); d = await getKv('A', 'sc_session_summaries');
check('visit summaries: a missing client comes back, a current list is untouched', d.s1 && d.s2.length === 2 && out.added === 1, JSON.stringify(d));
// 7. another account is never touched, and another account's copy cannot be used
await setKv('B', 'sc_note_drafts', { b1: nd('B') });
out = await H.restoreVersion('B', id);
check('another account cannot use this account\'s copy', !out.ok && JSON.stringify(await getKv('B', 'sc_note_drafts')) === JSON.stringify({ b1: nd('B') }), JSON.stringify(out));
// 8. any other library still goes back to the copy exactly, as before
id = await hist('A', 'sc_forms', [{ id: 'f1' }, { id: 'f2' }]);
await setKv('A', 'sc_forms', [{ id: 'f1' }]);
out = await H.restoreVersion('A', id); d = await getKv('A', 'sc_forms');
check('other libraries: unchanged behaviour (whole copy back)', out.ok && d.length === 2 && out.added === undefined, JSON.stringify(out));
// 9. empty account value: the copy goes back whole
await q`DELETE FROM kv WHERE owner='A' AND k='sc_note_drafts'`;
id = await hist('A', 'sc_note_drafts', { c1: nd('x') });
out = await H.restoreVersion('A', id); d = await getKv('A', 'sc_note_drafts');
check('no current value: the copy goes back', out.ok && d && d.c1, JSON.stringify(out));
console.log('\n' + pass + '/' + (pass + fail) + ' passed'); process.exit(fail ? 1 : 0);
