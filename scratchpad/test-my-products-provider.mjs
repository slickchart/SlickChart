// Provider side of "Products you use" (2026-11-29). Real slickchart.html, files from disk via
// page.route, /api/** mocked. Covers: the client's event lands on the chart (newest wins, idempotent,
// an older event changes nothing), the Homecare tab shows it, Keep/Change/Stop + comment, Add to
// routine and Add all, the blob the client app reads, the device merge (merge(X,X)=X, newest wins,
// comments union by product), and the notification.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs'; import path from 'path';
const ENGINE = process.env.ENGINE || 'chromium';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../slickchart-vercel');
let fails = 0; const ok = (c, m, d) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c ? '' : '  ' + JSON.stringify(d === undefined ? '' : d).slice(0, 500))); if (!c) fails++; };
const browser = ENGINE === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block' });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.dismiss().catch(() => {}));
const server = { sc_hide_sample: '1', sc_clients: JSON.stringify({ c1: { name: 'Jamie Client', _uAt: 1, _token: 'T1' } }) };
let events = [];
await p.addInitScript(() => { try { if (!localStorage.getItem('sc_token')) { localStorage.setItem('sc_token', 'TESTTOKEN'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_hide_sample', '1'); } } catch (e) {} });
await p.route('http://localhost:8899/**', async r => {
  const u = new URL(r.request().url()); const pth = u.pathname; const m = r.request().method();
  const J = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
  if (pth.startsWith('/api/')) {
    if (pth === '/api/cloud-status') return J({ enabled: true });
    if (pth === '/api/store' && m === 'GET') return J({ data: server });
    if (pth === '/api/store') { try { const j = JSON.parse(r.request().postData() || '{}'); Object.assign(server, j.items || (j.key ? { [j.key]: j.value } : {})); } catch (e) {} return J({ ok: true }); }
    if (pth === '/api/clients' && m === 'GET') return J({ ok: true, clients: [{ id: 'c1', name: 'Jamie Client', token: 'T1' }], events: events.slice().reverse() });
    return J({ ok: true, data: {}, clients: [], events: [] });
  }
  const f = path.join(ROOT, decodeURIComponent(pth));
  if (fs.existsSync(f) && fs.statSync(f).isFile()) return r.fulfill({ status: 200, body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'application/javascript' : f.endsWith('.css') ? 'text/css' : undefined });
  return r.fulfill({ status: 404, body: '' });
});
await p.goto('http://localhost:8899/slickchart.html', { waitUntil: 'load' });
await p.waitForTimeout(3500);
const T = Date.now();
const items1 = [{ id: 'mpa', name: 'CeraVe Foaming Cleanser', when: 'Both', note: 'feels tight after' }, { id: 'mpb', name: 'Vitamin C serum', when: 'Morning', note: '' }, { id: 'mpc', name: 'Night cream', when: 'Night', note: '' }];
events = [{ id: 'ev_mp1', client_id: 'c1', kind: 'my_products', created_at: T, payload: { at: T, items: items1 } }];
const a = await p.evaluate(async () => { await syncClientEvents(); const c = CL.c1 || {}; return { mp: c.myProducts, feed: notifFeed.filter(n => n.type === 'my_products').map(n => n.body) }; });
ok(a.mp && a.mp.items.length === 3 && a.mp.at > 0, 'the client list lands on the chart', a);
ok(a.feed.length === 1 && /Jamie Client added the products they use at home \(3\)/.test(a.feed[0]), 'one notification says what happened', a.feed);
// an OLDER event (a stale device, a retry) changes nothing; a re-read of the same one neither
events = events.concat([{ id: 'ev_mp0', client_id: 'c1', kind: 'my_products', created_at: T - 5000, payload: { at: T - 5000, items: [{ id: 'old', name: 'Old', when: 'Both' }] } }]);
const b = await p.evaluate(async () => { try { _evSeen && _evSeen.delete && _evSeen.delete('ev_mp1'); } catch (e) {} await syncClientEvents(); return { n: CL.c1.myProducts.items.length, feed: notifFeed.filter(n => n.type === 'my_products').length }; });
ok(b.n === 3, 'an older list does not replace the newer one', b);
ok(b.feed === 1, 'no second notification for the same client', b);
// Homecare tab
const c = await p.evaluate(async () => { _clientTab = 'homecare'; _clientTabFor = 'c1'; nav('client', 'c1'); await new Promise(r => setTimeout(r, 300)); const el = document.getElementById('mp-card-c1'); return { has: !!el, txt: el ? el.innerText : '', head: /What Jamie uses at home/i.test(document.getElementById('S').innerText) }; });
ok(c.has && c.head && /CeraVe Foaming Cleanser/.test(c.txt) && /feels tight after/.test(c.txt) && /Morning/.test(c.txt), 'Homecare tab lists what they use with their note', c);
// verdict + comment
await p.evaluate(() => { _mpVerdict('c1', 'mpa', 'stop'); });
await p.fill('#mp-card-c1 textarea >> nth=0', 'Too stripping, try a cream cleanser.');
await p.waitForTimeout(900);
const d = await p.evaluate(() => ({ fb: CL.c1.myProductFb, saved: JSON.parse(localStorage.getItem('sc_clients') || '{}').c1.myProductFb }));
ok(d.fb.mpa.verdict === 'stop' && d.fb.mpa.feedback === 'Too stripping, try a cream cleanser.' && d.fb.mpa._ts > 0, 'Keep/Change/Stop and comment are kept per product', d.fb);
ok(d.saved && d.saved.mpa && d.saved.mpa.feedback === 'Too stripping, try a cream cleanser.', 'the comment is saved after a pause', d.saved);
// tapping the same verdict again clears it
const e1 = await p.evaluate(() => { _mpVerdict('c1', 'mpb', 'keep'); _mpVerdict('c1', 'mpb', 'keep'); const v1 = CL.c1.myProductFb.mpb.verdict; _mpVerdict('c1', 'mpb', 'keep'); return { v1, v2: CL.c1.myProductFb.mpb.verdict }; });
ok(e1.v1 === '' && e1.v2 === 'keep', 'tapping a verdict twice clears it', e1);
// add to routine, then order
const f = await p.evaluate(async () => { const before = getClientHomecare('c1').slice(); _mpAddToRoutine('c1', 'mpb'); _mpAddToRoutine('c1', 'mpb'); await new Promise(r => setTimeout(r, 200)); const after = getClientHomecare('c1').slice(); return { before, after, txt: document.getElementById('mp-card-c1').innerText }; });
ok(f.after.length === f.before.length + 1 && f.after[f.after.length - 1] === 'Vitamin C serum (morning)', 'Add to routine adds one plain line, once', f);
ok(new RegExp('Step ' + f.after.length + ' in the routine').test(f.txt), 'the product shows where it sits in the routine', f.txt);
const g = await p.evaluate(async () => { _mpAddAllToRoutine('c1'); await new Promise(r => setTimeout(r, 200)); const h = getClientHomecare('c1').slice(); return { h }; });
ok(g.h.includes('Night cream (night)') && !g.h.some(x => /CeraVe/.test(x)), 'Add all puts the rest in, skipping one marked Stop', g.h);
const h2 = await p.evaluate(async () => { const hc = getClientHomecare('c1'); const i = hc.indexOf('Night cream (night)'); moveHomecareItem('c1', i, -1, 'profile'); await new Promise(r => setTimeout(r, 200)); return { h: getClientHomecare('c1').slice(), txt: document.getElementById('mp-card-c1').innerText }; });
ok(h2.h.indexOf('Night cream (night)') < h2.h.indexOf('Vitamin C serum (morning)'), 'the existing arrows reorder it', h2.h);
// the blob the client app reads
const bl = await p.evaluate(() => { const d = _assembleClientData('c1'); return { mp: d.myProducts, aftercare: d.aftercare }; });
ok(bl.mp && bl.mp.items.length === 3 && bl.mp.items[0].verdict === 'stop' && bl.mp.items[0].feedback === 'Too stripping, try a cream cleanser.' && bl.mp.items[1].verdict === 'keep', 'the client blob carries her comment on each product', bl.mp);
ok(bl.aftercare.every(x => typeof x === 'string') && bl.aftercare.includes('Vitamin C serum (morning)'), 'routine lines stay plain strings', bl.aftercare);
ok(!bl.mp.items.some(x => '_ts' in x), 'no internal stamps leak to the client', bl.mp.items);
// MERGE (two of her devices)
const mg = await p.evaluate(() => {
  const X = JSON.parse(JSON.stringify(CL.c1)); const Y = JSON.parse(JSON.stringify(CL.c1));
  const same = _mergeMyProducts(X, Y); const sameJSON = JSON.stringify(X) === JSON.stringify(Y);
  // device B has a newer client list and a newer comment on mpc; device A a newer one on mpa
  const A = JSON.parse(JSON.stringify(CL.c1)), B = JSON.parse(JSON.stringify(CL.c1));
  B.myProducts = { at: A.myProducts.at + 10, items: A.myProducts.items.concat([{ id: 'mpd', name: 'SPF', when: 'Morning', note: '' }]) };
  B.myProductFb = Object.assign({}, B.myProductFb, { mpc: { verdict: 'change', feedback: 'B said', _ts: Date.now() + 50 } });
  A.myProductFb = Object.assign({}, A.myProductFb, { mpa: Object.assign({}, A.myProductFb.mpa, { feedback: 'A newer', _ts: Date.now() + 60 }) });
  B.myProductFb.mpa = Object.assign({}, B.myProductFb.mpa, { feedback: 'B older', _ts: 1 });
  const g1 = _mergeMyProducts(A, B);
  const again = _mergeMyProducts(A, JSON.parse(JSON.stringify(A)));
  // and through the real record-level union
  const W = JSON.parse(JSON.stringify(CL.c1)), O = JSON.parse(JSON.stringify(B));
  const viaUnion = _unionClientForms(W, O);
  return { same, sameJSON, g1, n: A.myProducts.items.length, mpa: A.myProductFb.mpa.feedback, mpc: A.myProductFb.mpc.feedback, again, viaUnion, wn: W.myProducts.items.length, wc: W.myProductFb.mpc && W.myProductFb.mpc.feedback };
});
ok(mg.same === false && mg.sameJSON, 'merge(X,X) = X and reports no change', mg);
ok(mg.g1 && mg.n === 4 && mg.mpa === 'A newer' && mg.mpc === 'B said', 'newest list wins, comments union by product with the newest winning', mg);
ok(mg.again === false, 'merging the result with itself again changes nothing', mg);
ok(mg.viaUnion && mg.wn === 4 && mg.wc === 'B said', 'the record-level device merge carries both', mg);
// a sanitised payload: junk fields and oversize values never reach the chart
const sn = await p.evaluate(() => _sanMyProducts({ at: 5, items: [{ id: 'x<script>', name: 'A'.repeat(500), when: 'Midnight', note: 'n', evil: 1 }, { id: '', name: 'no id' }, { id: 'y', name: '  ' }] }));
ok(sn.items.length === 1 && sn.items[0].id === 'xscript' && sn.items[0].name.length === 120 && sn.items[0].when === 'Both' && !('evil' in sn.items[0]), 'payload is cleaned', sn);
// an empty list from the client (they removed everything) clears it, no notification
events = events.concat([{ id: 'ev_mp2', client_id: 'c1', kind: 'my_products', created_at: T + 100000, payload: { at: Date.now() + 100000, items: [] } }]);
const z = await p.evaluate(async () => { await syncClientEvents(); _clientTab = 'homecare'; _clientTabFor = 'c1'; renderClient('c1'); return { n: CL.c1.myProducts.items.length, card: !!document.getElementById('mp-card-c1'), feed: notifFeed.filter(n => n.type === 'my_products').length }; });
ok(z.n === 0 && !z.card, 'an emptied list clears the card', z);
// the notification and deep link open the Homecare tab
const dl = await p.evaluate(() => { const s = document.body.innerHTML; return { action: notifFeed.filter(n => n.type === 'my_products').every(n => n.action === 'client-homecare') }; });
ok(dl.action, 'the notification opens the Homecare tab');
ok(errs.length === 0, 'no page errors', errs);
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
