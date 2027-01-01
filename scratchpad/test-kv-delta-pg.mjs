// The client list sent as a small change (2026-12-31, lib/kv-delta.js + api/store.js). Real PostgreSQL 16,
// the real api/store.js: a patch only for a build that asks, only from this owner's own earlier copy, and
// it always rebuilds the stored text exactly. Old builds, unknown copies and other accounts get the full list.
import { execFile } from 'child_process';
import { execFileSync } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path'; import http from 'http';
import { createRequire } from 'module';
const PGBIN = '/usr/lib/postgresql/16/bin';
if (!fs.existsSync(PGBIN)) { console.log('SKIP: no PostgreSQL 16'); process.exit(0); }
const V = new URL('../slickchart-vercel/', import.meta.url).pathname;
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kvd-')), sock = fs.mkdtempSync(path.join(os.tmpdir(), 'kvdsock-'));
const PORT = '55531', asRoot = process.getuid() === 0, USER = asRoot ? 'pgtest' : os.userInfo().username;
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
fs.writeFileSync(path.join(root, 'lib', 'auth.js'), `export const verifyToken = t => t === 'TOK-A' ? { u: 'provA', sid: 's1' } : t === 'TOK-B' ? { u: 'provB', sid: 's2' } : t === 'TOK-OUT' ? { u: 'provA', sid: 'revoked' } : t === 'TOK-ERR' ? { u: 'provB', sid: 'err' } : null;
export const signToken = () => 'x'; export const isSessionValid = async (q, sid) => { await new Promise(r => setTimeout(r, 30)); if (sid === 'err') throw new Error('db down'); return sid !== 'revoked'; };`);
fs.writeFileSync(path.join(root, 'lib', 'clients.js'), 'export const reconcileDeletedClients = async () => ({});');
fs.copyFileSync(V + 'lib/kv-history.js', path.join(root, 'lib', 'kv-history.js'));
fs.copyFileSync(V + 'api/store.js', path.join(root, 'api', 'store.js'));
fs.copyFileSync(V + 'lib/exact-repeats.js', path.join(root, 'lib', 'exact-repeats.js'));
fs.copyFileSync(V + 'lib/client-map-union.js', path.join(root, 'lib', 'client-map-union.js'));
fs.copyFileSync(V + 'lib/kv-delta.js', path.join(root, 'lib', 'kv-delta.js'));
process.env.SESSION_SECRET = 'test';
const D = await import(path.join(root, 'lib', 'db.js')); await D.ensureTable(); const q = D.sql();
const store = (await import(path.join(root, 'api', 'store.js'))).default;

let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('ok  ', m); } else { fail++; console.log('FAIL', m); } };
async function put(tok, items) { let code = 0, out = null; const res = { setHeader() {}, status(c) { code = c; return { json(o) { out = o; }, end() {} }; } };
  await store({ method: 'PUT', headers: { authorization: 'Bearer ' + tok }, query: {}, body: { items } }, res); return { code, out }; }
const get = async (o, k) => { const r = await q`SELECT v FROM kv WHERE owner=${o} AND k=${k}`; return r[0] ? JSON.parse(r[0].v) : null; };

async function read(tok, query, hdr) { let code = 0, out = null, sent = null; const res = { setHeader() {}, status(c) { code = c; return { json(o) { out = o; }, end() {}, send(b) { sent = b; } }; }, end(b) { sent = b; }, write() {} };
  await store({ method: 'GET', headers: Object.assign({ authorization: 'Bearer ' + tok }, hdr || {}), query: query || {} }, res);
  if (!out && sent) { try { out = JSON.parse(String(sent)); } catch (e) {} } return { code, out }; }

const K = await import(path.join(root, 'lib', 'kv-delta.js'));
const md5 = async (o, k) => (await q`SELECT md5(v) AS h FROM kv WHERE owner=${o} AND k=${k}`)[0].h;
const mk = (n, tag) => { const o = {}; for (let i = 0; i < n; i++) o['c' + i] = { id: 'c' + i, name: 'Client ' + i, notes: 'note ' + i + ' ' + 'x'.repeat(200), _uAt: 1000 + i }; return o; };
const A1 = mk(300); const v1 = JSON.stringify(A1);
await put('TOK-A', { sc_clients: v1, sc_bizinfo: '{"name":"A"}' });
const h1 = await md5('provA', 'sc_clients');
const A2 = JSON.parse(v1); A2.c7.notes = 'changed today'; A2.c7._uAt = 9999; delete A2.c3; A2.c_new = { id: 'c_new', name: 'New' }; const v2 = JSON.stringify(A2);
await put('TOK-A', { sc_clients: v2 });
const h2 = await md5('provA', 'sc_clients');
const HV = (h) => ({ 'x-sc-have': 'sc_clients=' + h.slice(0, 16) + ',sc_bizinfo=' + 'f'.repeat(16) });
let r = await read('TOK-A', { since: '1' }, Object.assign(HV(h1), { 'x-sc-patch': '1' }));
const p = r.out && r.out.patch && r.out.patch.sc_clients;
ok(r.code === 200 && p && !('sc_clients' in r.out.data), 'a build that asks gets the client list as a patch, not in full');
ok(p && p.base === h1 && r.out.h.sc_clients === h2, 'the patch names the copy it was made from and the new fingerprint');
const rebuilt = p && K.applyPatch(v1, JSON.parse(JSON.stringify(p)));
ok(rebuilt === v2 && p.n === v2.length && p.f === K.fnv32(v2), 'the patch rebuilds the stored list exactly (length and checksum too)');
ok(p && JSON.stringify(p).length < v2.length / 20, 'and it is small: ' + (p ? JSON.stringify(p).length : 0) + ' bytes instead of ' + v2.length);
r = await read('TOK-A', { since: '1' }, HV(h1));
ok(r.out && !r.out.patch && r.out.data.sc_clients === v2, 'an older build (no X-SC-Patch) gets the full list exactly as before');
r = await read('TOK-A', { since: '1' }, { 'x-sc-have': 'sc_clients=' + 'a'.repeat(16), 'x-sc-patch': '1' });
ok(r.out && !r.out.patch && r.out.data.sc_clients === v2, 'a copy the account does not know: full list');
r = await read('TOK-A', {}, Object.assign(HV(h1), { 'x-sc-patch': '1' }));
ok(r.out && !r.out.patch && r.out.data.sc_clients === v2, 'a full read (no since) never gets a patch');
r = await read('TOK-A', { since: '1' }, Object.assign(HV(h2), { 'x-sc-patch': '1' }));
ok(r.out && !r.out.patch && r.out.keep && r.out.keep.sc_clients === h2, 'a phone that already has the current list gets keep, no patch');
// Isolation: B names A's earlier copy. B must get its OWN list, never a patch built from A's copy.
const B1 = { b1: { id: 'b1', name: 'Bea only' } };
await put('TOK-B', { sc_clients: JSON.stringify(B1) });
r = await read('TOK-B', { since: '1' }, Object.assign(HV(h1), { 'x-sc-patch': '1' }));
const bs = JSON.stringify(r.out || {});
ok(r.code === 200 && !r.out.patch && r.out.data.sc_clients === JSON.stringify(B1) && !/Client 7|changed today/.test(bs), "another account naming A's copy gets only its own list");
const rows = await q`SELECT owner, count(*)::int AS n FROM kv_prev GROUP BY owner ORDER BY owner`;
ok(JSON.stringify(rows) === JSON.stringify([{ owner: 'provA', n: 1 }]), 'earlier copies are kept per account (B has none yet): ' + JSON.stringify(rows));
// A save of the same list keeps no extra copy.
await put('TOK-A', { sc_clients: v2 });
ok((await q`SELECT count(*)::int AS n FROM kv_prev WHERE owner='provA'`)[0].n === 1, 'saving the same list again keeps no extra copy');
// Only the last 3 copies: after 3 more changes the first copy is gone, and naming it gets the full list.
for (let i = 0; i < 3; i++) { const x = JSON.parse(v2); x.c9.notes = 'round ' + i; await put('TOK-A', { sc_clients: JSON.stringify(x) }); }
ok((await q`SELECT count(*)::int AS n FROM kv_prev WHERE owner='provA'`)[0].n === 3, 'at most 3 earlier copies per account');
r = await read('TOK-A', { since: '1' }, Object.assign(HV(h1), { 'x-sc-patch': '1' }));
ok(r.out && !r.out.patch && typeof r.out.data.sc_clients === 'string', 'a copy older than the last 3: full list');
// A signed-out session gets nothing.
r = await read('TOK-OUT', { since: '1' }, Object.assign(HV(h1), { 'x-sc-patch': '1' }));
ok(r.code === 401 && !(r.out && (r.out.patch || r.out.data)), 'a signed-out session gets a 401 and no list or patch');
// A list so changed that the patch is not smaller: full.
const big = JSON.stringify(Object.fromEntries(Object.entries(mk(300)).map(([k, v]) => [k, Object.assign({}, v, { notes: 'all new ' + k })])));
const hNow = await md5('provA', 'sc_clients'); await put('TOK-A', { sc_clients: big });
r = await read('TOK-A', { since: '1' }, Object.assign({ 'x-sc-have': 'sc_clients=' + hNow.slice(0, 16) }, { 'x-sc-patch': '1' }));
ok(r.out && !r.out.patch && r.out.data.sc_clients === big, 'every client changed: sent in full (a patch would not be smaller)');
console.log(`\n${pass}/${pass + fail} passed`); process.exit(fail ? 1 : 0);
