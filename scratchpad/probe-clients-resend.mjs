// Probe: with NO edits, does the app push sc_clients again (and so make every other device re-download it)?
// Mock account in memory; two opens of the same device, then a second device. Prints each sc_clients upload
// and what differs from the account's copy (by meaning and by bytes). Chromium by default; PW_ENGINE=webkit.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import http from 'http'; import fs from 'fs'; import path from 'path';
const ROOT = new URL('../slickchart-vercel/', import.meta.url).pathname;
const srv = http.createServer((q, s) => { const p = decodeURIComponent(q.url.split('?')[0]); const f = path.join(ROOT, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.statusCode = 404; return s.end(); }
  s.setHeader('content-type', /\.html$/.test(f) ? 'text/html' : /\.js$/.test(f) ? 'text/javascript' : 'application/octet-stream'); s.end(fs.readFileSync(f)); }).listen(0);
await new Promise(r => srv.once('listening', r)); const PORT = srv.address().port;
const N = +process.env.N || 400, now = Date.now(), day = 864e5;
const clients = {};
for (let i = 0; i < N; i++) { const id = i % 3 ? 'sq_C' + i : 'c_' + i; clients[id] = { id, name: ['Ava', 'Bea', 'Cora', 'Dana'][i % 4] + ' Lane ' + i, email: 'c' + i + '@ex.com', phone: '555010' + String(i).padStart(4, '0'), squareId: i % 3 ? 'C' + i : undefined,
  notes: i % 5 ? '' : 'Prefers fragrance free. Sensitive skin ' + i, visits: i % 7 ? [] : [{ date: new Date(now - 30 * day).toISOString().slice(0, 10), tx: 'Facial', notes: 'ok' }], _uAt: now - (i + 1) * 3600e3, created: now - 90 * day }; }
const manual = []; for (let i = 0; i < 30; i++) { const d = new Date(now + (i % 10 + 1) * day); manual.push({ id: 'ma_' + i, client: clients[Object.keys(clients)[i * 3]].name, clientId: Object.keys(clients)[i * 3], date: d.toISOString().slice(0, 10), time: '10:00 AM', tx: 'Facial', _ts: now - day }); }
const store = { sc_clients: JSON.stringify(clients), sc_manual_appts: JSON.stringify(manual), sc_onboarded: '1', sc_professions: JSON.stringify(['esthetician']),
  sc_bizinfo: JSON.stringify({ name: 'Test Skin Studio', phone: '5550100000', email: 'studio@ex.com' }) };
const ups = [];
function diff(a, b) { const A = JSON.parse(a), B = JSON.parse(b); const ids = new Set([...Object.keys(A), ...Object.keys(B)]); const out = { added: 0, removed: 0, changed: 0, fields: {} };
  for (const id of ids) { if (!(id in A)) { out.added++; continue; } if (!(id in B)) { out.removed++; continue; } const x = A[id], y = B[id]; let ch = false;
    for (const f of new Set([...Object.keys(x || {}), ...Object.keys(y || {})])) if (JSON.stringify(x[f]) !== JSON.stringify(y[f])) { ch = true; out.fields[f] = (out.fields[f] || 0) + 1; }
    if (ch) out.changed++; } return out; }
const engine = process.env.PW_ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const browser = await engine.launch();
async function device(label, opens) {
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { if (!localStorage.getItem('sc_token')) { localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_token', 'TESTTOKEN'); localStorage.setItem('sc_login_email', 'p@spa.com'); localStorage.setItem('sc_hide_sample', '1'); } } catch (e) {} });
  await ctx.route('**/api/**', async r => { const u = r.request().url(); const m = r.request().method();
    if (u.includes('cloud-status')) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"enabled":true}' });
    if (u.includes('/api/store') && m === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: store }) });
    if (u.includes('/api/store') && m === 'PUT') { let b = {}; try { b = JSON.parse(r.request().postData() || '{}'); } catch (e) {} const it = b.items || {};
      for (const k of Object.keys(it)) { if (k === 'sc_clients' && it[k] != null) { ups.push({ label, at: Date.now(), bytesSame: it[k] === store[k], d: diff(store[k], it[k]) }); }
        if (it[k] == null) delete store[k]; else store[k] = it[k]; }
      return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); }
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"data":{},"clients":[],"events":[],"appointments":[],"items":[]}' }); });
  const page = await ctx.newPage(); page.on('pageerror', e => console.log('  pageerror', String(e.message).slice(0, 150)));
  for (let i = 0; i < opens; i++) { const n0 = ups.length; if (i === 0) await page.goto('http://localhost:' + PORT + '/slickchart.html'); else await page.reload();
    await page.waitForTimeout(+process.env.WAIT || 20000);
    if (process.env.TAP) { for (const s of ['clients', 'home', 'calendar', 'home']) { await page.evaluate(s => { try { nav(s); } catch (e) {} }, s); await page.waitForTimeout(1500); } await page.waitForTimeout(6000); }
    console.log(label + ' open ' + (i + 1) + ': ' + (ups.length - n0) + ' sc_clients upload(s)'); ups.slice(n0).forEach(u => console.log('   ', JSON.stringify({ bytesSame: u.bytesSame, ...u.d }))); }
  await ctx.close(); }
await device('phone', 2); await device('computer', 2);
await browser.close(); srv.close();
