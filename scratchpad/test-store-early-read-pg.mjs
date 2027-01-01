// The account read starts while the sign-out check runs (2026-12-30, "Make SlickChart load much faster").
// A signed-out session must still get a 401 and none of the data; a live one gets exactly its own account.
// Real PostgreSQL 16, the real api/store.js.
import { execFile } from 'child_process';
import { execFileSync } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path'; import http from 'http';
import { createRequire } from 'module';
const PGBIN = '/usr/lib/postgresql/16/bin';
if (!fs.existsSync(PGBIN)) { console.log('SKIP: no PostgreSQL 16'); process.exit(0); }
const V = new URL('../slickchart-vercel/', import.meta.url).pathname;
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'erl-')), sock = fs.mkdtempSync(path.join(os.tmpdir(), 'erlsock-'));
const PORT = '55527', asRoot = process.getuid() === 0, USER = asRoot ? 'pgtest' : os.userInfo().username;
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

async function read(tok, query, hdr) { let code = 0, out = null, sent = null; const res = { setHeader() {}, status(c) { code = c; return { json(o) { out = o; }, end() {}, send(b) { sent = b; } }; }, end(b) { sent = b; }, write() {} };
  await store({ method: 'GET', headers: Object.assign({ authorization: 'Bearer ' + tok }, hdr || {}), query: query || {} }, res);
  if (!out && sent) { try { out = JSON.parse(String(sent)); } catch (e) {} } return { code, out }; }
await put('TOK-A', { sc_bizinfo: '{"name":"A studio"}', sc_clients: '{"c1":{"name":"Ann"}}' });
await put('TOK-B', { sc_bizinfo: '{"name":"B studio"}' });
let r = await read('TOK-A');
ok(r.code === 200 && r.out && r.out.data && JSON.parse(r.out.data.sc_bizinfo).name === 'A studio' && r.out.data.sc_clients, 'live session reads its own account (' + r.code + ')');
ok(r.out && !JSON.stringify(r.out).includes('B studio'), 'and nothing of the other account');
r = await read('TOK-OUT');
ok(r.code === 401 && !(r.out && r.out.data) && !JSON.stringify(r.out || {}).includes('A studio'), 'signed-out session: 401 and no data (' + r.code + ' ' + JSON.stringify(r.out) + ')');
r = await read('TOK-ERR');
ok(r.code === 200 && r.out && r.out.data && JSON.parse(r.out.data.sc_bizinfo).name === 'B studio', 'check itself failing still does not lock her out (same as before)');
r = await read('BAD');
ok(r.code === 401 && !(r.out && r.out.data), 'bad token: 401, no data');
r = await read('TOK-A', { since: String(Date.now() - 3600000) });
ok(r.code === 200 && r.out && r.out.keep !== undefined, 'changed-only read still answers with keep');
r = await read('TOK-A', { key: 'sc_bizinfo' });
ok(r.code === 200 && r.out && r.out.count === 1 && JSON.parse(r.out.data.sc_bizinfo).name === 'A studio', 'one-key read unchanged');

// X-SC-Have: a just-written key whose fingerprint the device already holds comes back as keep, not in full.
{ const since = String(Date.now() - 60000);
  const md5 = async k => (await q`SELECT md5(v) AS h FROM kv WHERE owner='provA' AND k=${k}`)[0].h;
  const hb = await md5('sc_bizinfo'), hc = await md5('sc_clients');
  let a = await read('TOK-A', { since });
  ok(a.out.data.sc_bizinfo && a.out.data.sc_clients, 'without the header, recent keys come in full (as before)');
  a = await read('TOK-A', { since }, { 'x-sc-have': 'sc_bizinfo=' + hb.slice(0, 16) + ',sc_clients=' + hc.slice(0, 16) });
  ok(!a.out.data.sc_bizinfo && !a.out.data.sc_clients && a.out.keep.sc_bizinfo === hb && a.out.keep.sc_clients === hc, 'with matching fingerprints they come as keep with the full md5');
  a = await read('TOK-A', { since }, { 'x-sc-have': 'sc_bizinfo=0000000000000000,sc_clients=' + hc.slice(0, 16) });
  ok(a.out.data.sc_bizinfo && !a.out.data.sc_clients, 'a key whose fingerprint differs is sent in full');
  a = await read('TOK-A', {}, { 'x-sc-have': 'sc_bizinfo=' + hb.slice(0, 16) });
  ok(a.out.data.sc_bizinfo && !a.out.keep, 'a full read ignores the header');
  a = await read('TOK-A', { since }, { 'x-sc-have': 'garbage,,=,sc_bizinfo=XYZ,%E0%A4%A=1234567890abcdef' });
  ok(a.code === 200 && a.out.data.sc_bizinfo, 'a broken header is ignored');
  a = await read('TOK-B', { since }, { 'x-sc-have': 'sc_bizinfo=' + hb.slice(0, 16) });
  ok(a.code === 200 && (a.out.data.sc_bizinfo ? JSON.parse(a.out.data.sc_bizinfo).name === 'B studio' : true) && !JSON.stringify(a.out).includes('A studio'), "another account's fingerprints never reach into account A");
}
console.log(pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
