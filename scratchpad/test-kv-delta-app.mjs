// The client list arrives as a small change (2026-12-31, lib/kv-delta.js). The real app against a mock
// account that builds patches with the REAL lib/kv-delta.js: after another device edits one client, this
// phone gets only that change and ends up with exactly the account's list; a bad patch (wrong checksum,
// wrong base) makes it read the whole account instead, and it still ends up right. ENGINE=webkit for Safari.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import crypto from 'crypto'; import http from 'http'; import fs from 'fs'; import path from 'path';
const ROOT = new URL('../slickchart-vercel/', import.meta.url).pathname;
const K = await import(path.join(ROOT, 'lib', 'kv-delta.js'));
const ENGINE = process.env.ENGINE || 'chromium';
const results = []; const check = (n, p, d) => { results.push(!!p); console.log((p ? 'PASS ' : 'FAIL ') + n + (d ? '  — ' + String(d).slice(0, 200) : '')); };
const stat = http.createServer((q, s) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.statusCode = 404; return s.end(); }
  s.setHeader('content-type', /\.html$/.test(f) ? 'text/html' : 'application/octet-stream'); s.end(fs.readFileSync(f)); }).listen(0); await new Promise(r => stat.once('listening', r));
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const TOK = b64({ u: 'prov_ash' }) + '.sig';
const md5 = v => crypto.createHash('md5').update(v).digest('hex');
const CL = {}; for (let i = 0; i < 400; i++) CL['c' + i] = { id: 'c' + i, name: 'Client' + i + ' Person', notes: 'Prefers fragrance free ' + i, _uAt: 1000 + i, treatment: 'Facial' };
const srv = { sc_clients: { v: JSON.stringify(CL), u: 1 }, sc_hide_sample: { v: '1', u: 1 }, sc_bizinfo: { v: JSON.stringify({ name: 'Glow', ownerName: 'Ashley Test', _ts: 5 }), u: 1 } };
const prev = [];   // earlier client lists, like kv_prev
let clock = 1e12, spoil = '';
const log = [];
const b = ENGINE === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
const p = await ctx.newPage(); p.on('pageerror', e => console.log('  pageerror', e.message));
await p.addInitScript(([t]) => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
  localStorage.setItem('sc_token', t); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_cloud_seeded', '1'); localStorage.setItem('sc_hide_sample', '1'); }, [TOK]);
await p.route('**/api/**', async r => { const req = r.request(); const url = new URL(req.url()); const u = url.pathname;
  const ok = body => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  if (u.includes('cloud-status')) return ok({ enabled: true });
  if (u === '/api/store' && req.method() === 'GET') {
    const since = +(url.searchParams.get('since') || 0); clock += 1000; const H = req.headers();
    const have = {}; String(H['x-sc-have'] || '').split(',').forEach(x => { const i = x.lastIndexOf('='); if (i > 0) have[decodeURIComponent(x.slice(0, i))] = x.slice(i + 1); });
    const data = {}, h = {}, keep = {}; let patch = null;
    for (const k of Object.keys(srv)) { const fresh = !since || srv[k].u > since; const hh = md5(srv[k].v);
      if (since && fresh && have[k] && hh.startsWith(have[k])) keep[k] = hh;
      else if (fresh) { data[k] = srv[k].v; h[k] = hh; } else keep[k] = hh; }
    if (since && H['x-sc-patch'] === '1' && data.sc_clients && have.sc_clients) {
      const old = prev.find(v => md5(v).startsWith(have.sc_clients));
      const pp = old && K.makePatch(old, data.sc_clients);
      if (pp) { patch = { sc_clients: Object.assign({ base: md5(old), n: data.sc_clients.length, f: K.fnv32(data.sc_clients) }, pp) }; delete data.sc_clients;
        if (spoil === 'f') patch.sc_clients.f ^= 1; if (spoil === 'base') patch.sc_clients.base = 'b'.repeat(32); }
    }
    log.push({ since, patchHdr: H['x-sc-patch'] || '', patched: !!patch, fullClients: 'sc_clients' in data });
    const out = { data, h, count: Object.keys(srv).length, asOf: clock }; if (since) out.keep = keep; if (patch) out.patch = patch; return ok(out); }
  if (u === '/api/store') { let bd = {}; try { bd = JSON.parse(req.postData() || '{}'); } catch (e) {} const it = bd.items || {};
    for (const k of Object.keys(it)) { if (it[k] == null) continue; if (srv[k] && srv[k].v === it[k]) continue; if (k === 'sc_clients' && srv[k]) prev.push(srv[k].v); srv[k] = { v: it[k], u: clock + 1 }; } return ok({ ok: true }); }
  return ok({ ok: true, data: {}, clients: [], events: [], appointments: [], items: [] }); });
const URL0 = 'http://localhost:' + stat.address().port + '/slickchart.html';
const open = async () => { log.length = 0; await p.goto(URL0); await p.waitForFunction(() => typeof Cloud !== 'undefined' && Cloud._pulledOnce, null, { timeout: 20000 }); await p.waitForTimeout(2500); };
const appHas = () => p.evaluate(() => ({ n: Object.keys(CL).length, c7: CL.c7 && CL.c7.notes, cNew: !!CL.c_new, c3: !!CL.c3 }));
// Another device edits: one note changed, one client added, one removed (with its delete record, as the app does).
let _edit = 0;
function otherDeviceEdits(tag) { const o = JSON.parse(srv.sc_clients.v); o.c7.notes = 'Edited on the computer ' + tag; o.c7._uAt = 5e12 + (++_edit); o['c_new' + tag] = { id: 'c_new' + tag, name: 'New Person ' + tag, _uAt: 5e12 };
  prev.push(srv.sc_clients.v); srv.sc_clients = { v: JSON.stringify(o), u: clock + 1 }; }
await open();
check('first open: the whole account is read', log[0] && log[0].since === 0 && log[0].fullClients, JSON.stringify(log));
await open();
check('second open, nothing changed: no client list downloaded', log.length && !log.some(x => x.fullClients || x.patched), JSON.stringify(log));
otherDeviceEdits('A'); await open();
let s = await appHas();
check('after another device edits one client: only the change is downloaded', log.length === 1 && log[0].patched && !log[0].fullClients && log[0].patchHdr === '1', JSON.stringify(log));
check('and the phone shows that edit and the new client', s.c7 === 'Edited on the computer A' && await p.evaluate(() => !!CL.c_newA), JSON.stringify(s));
const same = await p.evaluate(() => Cloud._pullBase && Cloud._pullBase.v.sc_clients);
check('the saved copy is byte for byte the account\'s list', same === srv.sc_clients.v);
await open();
check('next open after that: nothing downloaded again', log.length && !log.some(x => x.fullClients || x.patched), JSON.stringify(log));
spoil = 'f'; otherDeviceEdits('B'); await open(); s = await appHas();
check('a patch with the wrong checksum: the whole account is read instead', log.length === 2 && log[0].patched && log[1].since === 0 && log[1].fullClients, JSON.stringify(log));
check('and the phone still has the right list', s.c7 === 'Edited on the computer B' && await p.evaluate(() => !!CL.c_newB));
spoil = 'base'; otherDeviceEdits('C'); await open(); s = await appHas();
check('a patch made from a different copy: the whole account is read instead', log.length === 2 && log[1].since === 0 && log[1].fullClients && s.c7 === 'Edited on the computer C', JSON.stringify(log));
spoil = '';
// This phone edits a client itself: its upload is the new list, and its next open needs nothing.
await p.evaluate(() => { CL.c9.notes = 'Typed on the phone'; CL.c9._uAt = Date.now(); saveClients && saveClients(); });
await p.waitForTimeout(4000); await open(); s = await p.evaluate(() => CL.c9 && CL.c9.notes);
check('its own edit is kept and the next open is right', s === 'Typed on the phone' && JSON.parse(srv.sc_clients.v).c9.notes === 'Typed on the phone', JSON.stringify(log));
const why = await p.evaluate(() => { let got = ''; window._alAdd = function (e, d) { if (e === 'boot-why') got = d; }; _logBootTimes._did = 0; _logBootTimes(); return got; });
console.log('    boot-why now: ' + why);
await b.close(); stat.close();
const bad = results.filter(x => !x).length; console.log(`\n${results.length - bad}/${results.length} passed`); process.exit(bad ? 1 : 0);
