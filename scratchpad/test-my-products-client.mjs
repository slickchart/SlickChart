// "Products you use" on the client's Homecare tab (2026-11-29, Cara's request). Real client page,
// files served from disk through page.route (no server), /api/** mocked per link token.
// Covers: add, edit, remove + undo, what is sent, refresh, a second device, her comments and the
// routine step badge, a failed send that is retried, the routine review fix, 390px, and privacy.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs'; import path from 'path';
const ENGINE = process.env.ENGINE || 'chromium';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../slickchart-vercel');
const BASE = 'http://localhost:8899/slickchart-client.html';
let fails = 0; const ok = (c, m, d) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c ? '' : '  ' + JSON.stringify(d || '').slice(0, 400))); if (!c) fails++; };
const browser = ENGINE === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch();
const rec = (id, name, extra) => ({ ok: true, client: { id, name, email: '', data: Object.assign({ providerName: 'Cara', studio: 'Skin by Cara', profile: { email: id + '@ex.com', phone: '5550001', nextVisit: 'Not scheduled', treatment: 'Facial' }, summaries: [], aftercare: ['Gentle cleanser', 'Vitamin C serum (morning)'], products: [], pendingForms: [], forms: [] }, extra || {}) } });
const records = { TOK: rec('c1', 'Jamie Client'), TOKB: rec('c2', 'Bea Other') };
const subs = []; let failSubmit = false;
async function setup(ctx) {
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  if (ENGINE === 'webkit') await ctx.route('**/sw.js', r => r.fulfill({ status: 404, body: '' }));
  await page.route('http://localhost:8899/**', async r => {
    const u = new URL(r.request().url()); const p = u.pathname; const req = r.request();
    const J = (o, s) => r.fulfill({ status: s || 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (p.startsWith('/api/')) {
      const t = u.searchParams.get('t') || (() => { try { return JSON.parse(req.postData() || '{}').t; } catch (e) { return ''; } })();
      if (p === '/api/client-data') return records[t] ? J(records[t]) : J({ error: 'no' }, 404);
      if (p === '/api/client-prefs') return J({ ok: true, prefs: {} });
      if (p === '/api/client-messages') return J({ ok: true, messages: [] });
      if (p === '/api/client-submit') {
        const j = JSON.parse(req.postData() || '{}');
        if (j.kind === 'my_products' && failSubmit) return J({ error: 'down' }, 500);
        subs.push(j);
        if (j.kind === 'my_products') { // what api/client-data would now return as myProductsLive
          const r0 = records[j.t]; if (r0) r0.client.data.myProductsLive = { at: j.payload.at, items: j.payload.items };
        }
        return J({ ok: true, id: 'ev' + subs.length });
      }
      return J({ ok: true });
    }
    const f = path.join(ROOT, decodeURIComponent(p));
    if (fs.existsSync(f) && fs.statSync(f).isFile()) return r.fulfill({ status: 200, body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'application/javascript' : f.endsWith('.css') ? 'text/css' : undefined });
    return r.fulfill({ status: 404, body: '' });
  });
  return { page, errs };
}
const boot = async (page, tok) => { await page.goto(BASE + '?c=' + tok, { waitUntil: 'load' }); await page.waitForFunction(() => typeof client !== 'undefined' && client._real, null, { timeout: 20000 }); await page.waitForTimeout(1200); await page.evaluate(() => nav('homecare')); await page.waitForTimeout(200); };
const mpSubs = () => subs.filter(s => s.kind === 'my_products');

const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
const { page, errs } = await setup(ctx);
await boot(page, 'TOK');
const t0 = await page.evaluate(() => document.getElementById('S').innerText);
ok(/Products you use/.test(t0) && /Add a product you use/.test(t0), 'empty section shows with an add button');
// ADD
await page.click('#mp-add'); await page.fill('#mp-name', 'CeraVe Hydrating Cleanser'); await page.selectOption('#mp-when', 'Both'); await page.fill('#mp-note', 'feels nice'); await page.click('#mp-save');
await page.waitForTimeout(600);
await page.click('#mp-add'); await page.fill('#mp-name', 'Vitamin C serum'); await page.selectOption('#mp-when', 'Morning'); await page.click('#mp-save');
await page.waitForTimeout(900);
let last = mpSubs().slice(-1)[0];
ok(last && last.payload.items.length === 2 && last.payload.items[0].name === 'CeraVe Hydrating Cleanser' && last.payload.items[1].when === 'Morning' && last.payload.items[0].note === 'feels nice', 'add sends the whole list', last && last.payload);
ok(last && last.payload.items.every(x => /^mp[a-z0-9]+$/.test(x.id)), 'each product has an id');
ok(last && !('_lock' in last.payload), 'the device lock is not sent');
// empty name is refused
await page.click('#mp-add'); await page.fill('#mp-name', '   '); await page.click('#mp-save'); await page.waitForTimeout(200);
ok(await page.evaluate(() => _mp.items.length) === 2 && !!(await page.$('#mp-form')), 'blank name is not saved and the form stays open');
await page.evaluate(() => _mpCancel());
// routine badge: "Vitamin C serum (morning)" is step 2 of her routine
let tx = await page.evaluate(() => document.getElementById('mp-section').innerText);
ok(/Step 2 in your routine/.test(tx), 'a product she put in the routine shows its step', tx);
// EDIT
const id0 = await page.evaluate(() => _mp.items[0].id);
await page.evaluate(id => _mpStartEdit(id), id0); await page.fill('#mp-name', 'CeraVe Foaming Cleanser'); await page.click('#mp-save'); await page.waitForTimeout(800);
last = mpSubs().slice(-1)[0];
ok(last.payload.items.length === 2 && last.payload.items[0].name === 'CeraVe Foaming Cleanser' && last.payload.items[0].id === id0, 'edit keeps the id and sends the change', last.payload.items);
// REMOVE + UNDO
const n0 = mpSubs().length;
await page.evaluate(id => _mpRemove(id), id0); await page.waitForTimeout(700);
ok(mpSubs().slice(-1)[0].payload.items.length === 1, 'remove sends the shorter list');
ok(!!(await page.$('#mp-undo')), 'remove offers Undo');
await page.click('#mp-undo button'); await page.waitForTimeout(800);
last = mpSubs().slice(-1)[0];
ok(last.payload.items.length === 2 && last.payload.items[0].id === id0, 'undo puts it back in the same place', last.payload.items.map(x => x.name));
ok(mpSubs().length > n0 + 1, 'each change is sent');
// layout
const lay = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
ok(lay.sw <= lay.cw + 1, 'no sideways scroll at 390px', lay);
// HER COMMENTS arrive in the blob; the routine review she wrote now shows too (was wiped on load)
records.TOK.client.data.myProducts = { at: last.payload.at, items: last.payload.items.map((x, i) => Object.assign({}, x, i === 0 ? { verdict: 'stop', feedback: 'Too stripping for you, swap to a cream cleanser.' } : { verdict: 'keep', feedback: '' })) };
records.TOK.client.data.routineReview = { date: 'Nov 28', note: 'Overall a good start.', items: [{ name: 'Old toner', verdict: 'change', feedback: 'Try a gentler one.' }] };
await boot(page, 'TOK');
tx = await page.evaluate(() => document.getElementById('S').innerText);
ok(/Stop for now/.test(tx) && /Too stripping for you/.test(tx) && /Keep using/.test(tx), 'her Keep / Stop and comment show on each product', tx.slice(0, 900));
ok(/looked over your products/.test(tx) && /Try a gentler one/.test(tx), 'her photo consult routine review now reaches a real client');
ok(await page.evaluate(() => _mp.items.length) === 2, 'list survives a refresh');
// A SECOND DEVICE (fresh storage) gets the list from the server
const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
const d2 = await setup(ctx2);
await boot(d2.page, 'TOK');
ok(await d2.page.evaluate(() => _mp.items.map(x => x.name).join('|')) === 'CeraVe Foaming Cleanser|Vitamin C serum', 'second device shows the same list');
// edit on device 2, device 1 picks it up on next open
await d2.page.evaluate(() => _mpStartAdd()); await d2.page.fill('#mp-name', 'SPF 50'); await d2.page.click('#mp-save'); await d2.page.waitForTimeout(900);
await boot(page, 'TOK');
ok(await page.evaluate(() => _mp.items.length) === 3, 'device 1 sees the product added on device 2');
// OFFLINE: the send fails, the edit is kept and sent at the next open
failSubmit = true;
await page.evaluate(() => _mpStartAdd()); await page.fill('#mp-name', 'Retinol'); await page.click('#mp-save'); await page.waitForTimeout(3500);
ok(await page.evaluate(() => _mp.pending && _mp.items.length === 4), 'a failed send stays on the device, marked unsent');
// the server's (older) copy must not wipe the unsent edit
failSubmit = false;
await boot(page, 'TOK'); await page.waitForTimeout(2000);
ok(await page.evaluate(() => _mp.items.some(x => x.name === 'Retinol')), 'the unsent product is not lost on reopen');
ok(mpSubs().slice(-1)[0].payload.items.some(x => x.name === 'Retinol') && await page.evaluate(() => !_mp.pending), 'and it is sent at the next open');
// merge settles: reopening with no edits sends nothing
const nBefore = mpSubs().length; await boot(page, 'TOK'); await page.waitForTimeout(1500);
ok(mpSubs().length === nBefore, 'opening with no edits sends nothing');
// PRIVACY: another client's link in the same browser
await boot(page, 'TOKB');
const pv = await page.evaluate(() => ({ n: _mp.items.length, ls: localStorage.getItem('sc_my_products') }));
ok(pv.n === 0 && !(pv.ls && /Retinol|CeraVe/.test(pv.ls)), 'client B sees none of client A products', pv);
ok(!subs.some(s => s.t === 'TOKB' && s.kind === 'my_products'), 'nothing of A is sent under B');
ok(errs.length === 0 && d2.errs.length === 0, 'no page errors', errs.concat(d2.errs));
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
