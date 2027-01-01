// A save that changes nothing no longer moves kv.updated_at (2026-12-30, thread "Make SlickChart load much
// faster"). The changed-only read sends every key whose updated_at moved, so unchanged re-saves made every
// other device re-download and re-merge them. Real PostgreSQL 16, the real api/store.js.
import { execFile } from 'child_process';
import { execFileSync } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path'; import http from 'http';
import { createRequire } from 'module';
const PGBIN = '/usr/lib/postgresql/16/bin';
if (!fs.existsSync(PGBIN)) { console.log('SKIP: no PostgreSQL 16'); process.exit(0); }
const V = new URL('../slickchart-vercel/', import.meta.url).pathname;
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nch-')), sock = fs.mkdtempSync(path.join(os.tmpdir(), 'nchsock-'));
const PORT = '55517', asRoot = process.getuid() === 0, USER = asRoot ? 'pgtest' : os.userInfo().username;
const sh = c => execFileSync('/bin/sh', ['-c', c], { encoding: 'utf8' });
const pg = c => sh(asRoot ? "su " + USER + " -c '" + c.replace(/'/g, "'\\''") + "'" : c);
if (asRoot) { try { sh('id ' + USER); } catch (e) { sh('useradd -m ' + USER); } sh('chown -R ' + USER + ' ' + root + ' ' + sock + ' && chmod 777 ' + sock); }
let started = false;
process.on('exit', () => { if (started) { try { pg(PGBIN + '/pg_ctl -D ' + root + '/data stop -m immediate'); } catch (e) {} } });
pg(PGBIN + '/initdb -D ' + root + '/data -U ' + USER + ' --auth=trust -E UTF8 >/dev/null');
pg(PGBIN + "/pg_ctl -D " + root + "/data -o '-k " + sock + " -p " + PORT + " -c listen_addresses=' -l " + root + "/log start -w >/dev/null");
started = true;
for (const d of ['lib', 'api']) fs.mkdirSync(path.join(root, d));
fs.writeFileSync(path.join(root, 'package.json'), '{"type":"module"}');
// SQL goes in on stdin (a 4 MB value does not fit in a command line).
fs.writeFileSync(path.join(root, 'lib', 'db.js'), `import { spawn } from 'child_process';
let n = 0;
function lit(v) { if (v === null || v === undefined) return 'NULL'; if (typeof v === 'number') return String(v); if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (Array.isArray(v)) return 'ARRAY[' + v.map(lit).join(',') + ']::text[]'; const tag = 'q' + (n++) + 'x'; return '$' + tag + '$' + String(v) + '$' + tag + '$'; }
function run(text) { const t = text.trim().replace(/;\\s*$/, ''); const isSel = /^(select|with)/i.test(t); const ret = !isSel && /\\breturning\\b/i.test(t);
  const q = isSel ? "SELECT COALESCE(json_agg(row_to_json(t)),'[]') FROM (" + t + ") t" : ret ? "WITH t AS (" + t + ") SELECT COALESCE(json_agg(row_to_json(t)),'[]') FROM t" : t;
  return new Promise((res, rej) => { const p = spawn('${PGBIN}/psql', ['-h', '${sock}', '-p', '${PORT}', '-U', '${USER}', '-d', 'postgres', '-A', '-t', '-X', '-q', '-v', 'ON_ERROR_STOP=1']);
    const ob = []; let err = ''; p.stdout.on('data', d => ob.push(d)); p.stderr.on('data', d => err += d);
    p.on('close', c => { const out = Buffer.concat(ob).toString('utf8'); if (c) return rej(new Error(err)); try { res((isSel || ret) ? JSON.parse(out.trim() || '[]') : []); } catch (e) { res([]); } });
    p.stdin.end(q + ';\\n'); }); }
export function sql() { return (strings, ...vals) => { let s = ''; strings.forEach((x, i) => { s += x; if (i < vals.length) s += lit(vals[i]); }); return run(s); }; }
export function dbEnabled() { return true; }
export async function ensureTable() { await sql()\`CREATE TABLE IF NOT EXISTS kv (owner text NOT NULL, k text NOT NULL, v text, updated_at timestamptz DEFAULT now(), PRIMARY KEY (owner,k))\`; }
export async function ensureProvidersTable() {}
`);
fs.writeFileSync(path.join(root, 'lib', 'auth.js'), `export const verifyToken = t => t === 'TOK-A' ? { u: 'provA', sid: 's1' } : t === 'TOK-B' ? { u: 'provB', sid: 's2' } : null;
export const signToken = () => 'x'; export const isSessionValid = async () => true;`);
fs.writeFileSync(path.join(root, 'lib', 'clients.js'), 'export const reconcileDeletedClients = async () => ({});');
fs.copyFileSync(V + 'lib/kv-history.js', path.join(root, 'lib', 'kv-history.js'));
fs.copyFileSync(V + 'api/store.js', path.join(root, 'api', 'store.js'));
fs.copyFileSync(V + 'lib/kv-delta.js', path.join(root, 'lib', 'kv-delta.js'));
fs.copyFileSync(V + 'lib/exact-repeats.js', path.join(root, 'lib', 'exact-repeats.js'));
fs.copyFileSync(V + 'lib/client-map-union.js', path.join(root, 'lib', 'client-map-union.js'));
process.env.SESSION_SECRET = 'test';
const D = await import(path.join(root, 'lib', 'db.js')); await D.ensureTable(); const q = D.sql();
const store = (await import(path.join(root, 'api', 'store.js'))).default;

let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('ok  ', m); } else { fail++; console.log('FAIL', m); } };
async function put(tok, items) { let code = 0, out = null; const res = { setHeader() {}, status(c) { code = c; return { json(o) { out = o; }, end() {} }; } };
  await store({ method: 'PUT', headers: { authorization: 'Bearer ' + tok }, query: {}, body: { items } }, res); return { code, out }; }
const get = async (o, k) => { const r = await q`SELECT v FROM kv WHERE owner=${o} AND k=${k}`; return r[0] ? JSON.parse(r[0].v) : null; };

const stamp = async (o, k) => { const r = await q`SELECT (extract(epoch from updated_at)*1000)::bigint AS ms, v FROM kv WHERE owner=${o} AND k=${k}`; return r[0] ? { t: Number(r[0].ms), v: r[0].v } : null; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const X = JSON.stringify({ name: 'Studio', phone: '555' });
let r = await put('TOK-A', { sc_bizinfo: X, sc_home_dismissed: '["a","b"]', sc_deleted_clients: '{"c1":100}', sc_attn_seen: '{"k":5}', sc_merged_into: '{"x":"y"}' });
ok(r.code === 200, 'first save accepted');
const s1 = {}; for (const k of ['sc_bizinfo', 'sc_home_dismissed', 'sc_deleted_clients', 'sc_attn_seen', 'sc_merged_into']) s1[k] = await stamp('provA', k);
await wait(1200);
// The same values again (what a second device re-sending its copy looks like).
r = await put('TOK-A', { sc_bizinfo: X, sc_home_dismissed: s1.sc_home_dismissed.v, sc_deleted_clients: s1.sc_deleted_clients.v, sc_attn_seen: s1.sc_attn_seen.v, sc_merged_into: s1.sc_merged_into.v });
ok(r.code === 200 && r.out && r.out.ok, 'unchanged save still answers ok');
for (const k of Object.keys(s1)) { const s2 = await stamp('provA', k); ok(s2.t === s1[k].t && s2.v === s1[k].v, k + ': unchanged save keeps value and updated_at'); }
await wait(1200);
// Real changes still land and move the stamp.
r = await put('TOK-A', { sc_bizinfo: JSON.stringify({ name: 'Studio 2' }), sc_home_dismissed: '["c"]', sc_deleted_clients: '{"c2":200}' });
let b = await stamp('provA', 'sc_bizinfo'); ok(b.t > s1.sc_bizinfo.t && JSON.parse(b.v).name === 'Studio 2', 'a real edit is saved and moves updated_at');
let h = await stamp('provA', 'sc_home_dismissed'); ok(h.t > s1.sc_home_dismissed.t && JSON.parse(h.v).sort().join() === 'a,b,c', 'union key still unions (' + h.v + ') and moves the stamp');
let d = await stamp('provA', 'sc_deleted_clients'); const dv = JSON.parse(d.v); ok(d.t > s1.sc_deleted_clients.t && dv.c1 === 100 && dv.c2 === 200, 'delete record still merges both ids');
// A union key re-sent with an element it already has, in a different text: merged as before (no loss).
r = await put('TOK-A', { sc_home_dismissed: '["b"]' }); h = await stamp('provA', 'sc_home_dismissed'); ok(JSON.parse(h.v).sort().join() === 'a,b,c', 'subset re-send keeps everything');
// A new key is inserted as before.
r = await put('TOK-A', { sc_new_thing: '"v"' }); ok((await stamp('provA', 'sc_new_thing')).v === '"v"', 'new key inserted');
// Isolation: B saving A's exact values creates B's own rows and never touches A's stamp.
const aBefore = await stamp('provA', 'sc_bizinfo');
r = await put('TOK-B', { sc_bizinfo: aBefore.v });
const bRow = await stamp('provB', 'sc_bizinfo'), aAfter = await stamp('provA', 'sc_bizinfo');
ok(bRow && bRow.v === aBefore.v && aAfter.t === aBefore.t, 'B gets its own row; A untouched');
console.log(pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
