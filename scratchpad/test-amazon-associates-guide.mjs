// Amazon Associates setup guide (Ashley, 2026-12-12: "a guide of how to set up their amazon associates
// account in order to use those links to get a commission").
// Covers: the guide is reachable from Shop and the product form, its steps and links, saving a tracking ID
// (typed, or pulled out of a pasted link), a bad ID warns, the save persists and re-sends to clients,
// her ID replaces a copied one, short links are left alone, and the "As an Amazon Associate" line shows
// on both the provider preview and the client's Buy sheet only when the link earns her something.
// Phone and computer width. Pages are served from disk through page.route (no local server needed).
// usage: node scratchpad/test-amazon-associates-guide.mjs        PW_ENGINE=webkit for Safari's engine
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../slickchart-vercel');
const ORIGIN = 'http://sc.test';
const eng = process.env.PW_ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const b = await eng.launch();
let fails = 0; const ok = (n, c, d) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  ' + JSON.stringify(d))); if (!c) fails++; };
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/json', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
async function serve(ctx, records) {
  await ctx.route('**/*', async r => {
    const u = new URL(r.request().url());
    if (u.origin !== ORIGIN) return r.fulfill({ status: 200, body: '' });
    if (u.pathname.startsWith('/api/')) {
      if (u.pathname === '/api/client-data') { const t = u.searchParams.get('t'); return r.fulfill({ status: records && records[t] ? 200 : 404, contentType: 'application/json', body: JSON.stringify(records && records[t] || { error: 'no' }) }); }
      return r.fulfill({ status: 200, contentType: 'application/json', body: r.request().method() === 'GET' ? '{"data":{}}' : '{"ok":true}' });
    }
    const f = path.join(ROOT, decodeURIComponent(u.pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: '' });
    return r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
}

// ── provider app ──
for (const vp of [{ width: 390, height: 844, label: 'phone' }, { width: 1280, height: 900, label: 'computer' }]) {
  const ctx = await b.newContext({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block' });
  await serve(ctx);
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.goto(ORIGIN + '/slickchart.html', { waitUntil: 'load' });
  await p.waitForTimeout(3500);
  const L = s => '[' + vp.label + '] ' + s;
  await p.evaluate(() => { document.getElementById('login-screen')?.remove(); amazonAssociates.tag = ''; amazonAssociates.store = ''; nav('shop'); });
  await p.waitForTimeout(400);
  let r = await p.evaluate(() => { const bt = document.getElementById('shop-amazon-btn'); return bt ? bt.textContent.trim() : null; });
  ok(L('Shop shows "Earn from Amazon links" before she connects'), r === 'Earn from Amazon links', r);
  await p.click('#shop-amazon-btn'); await p.waitForTimeout(300);
  r = await p.evaluate(() => ({ title: document.getElementById('tt').textContent, open: document.getElementById('az-guide')?.open, steps: document.querySelectorAll('#az-guide .az-step').length, signup: [...document.querySelectorAll('#az-guide a')].map(a => a.href), overflow: document.getElementById('S').scrollWidth > document.getElementById('S').clientWidth + 1 }));
  ok(L('the button opens the guide'), r.title === 'Amazon Associates', r);
  ok(L('guide is open when she is not connected, with 6 steps'), r.open === true && r.steps === 6, r);
  ok(L('guide links to Amazon Associates sign-up'), r.signup.includes('https://affiliate-program.amazon.com/'), r.signup);
  ok(L('guide fits the screen (no sideways scroll)'), !r.overflow, r);
  // a bad ID warns, but does not block
  await p.fill('#az-tag', 'myname'); await p.waitForTimeout(100);
  r = await p.evaluate(() => document.getElementById('az-warn').textContent);
  ok(L('an ID without -20 warns'), /yourname-20/.test(r), r);
  await p.fill('#az-store', 'instagram.com/me'); await p.waitForTimeout(100);
  r = await p.evaluate(() => document.getElementById('az-warn').textContent);
  ok(L('a non-Amazon storefront link warns'), /amazon\.com\/shop/.test(r), r);
  // paste a whole link: the ID is pulled out
  await p.fill('#az-tag', 'https://www.amazon.com/dp/B000123?ref=x&tag=glowskin-20&th=1');
  await p.fill('#az-store', 'https://www.amazon.com/shop/glowskin');
  await p.waitForTimeout(100);
  r = await p.evaluate(() => document.getElementById('az-warn').textContent.trim());
  ok(L('a pasted link with a good ID does not warn'), r === '', r);
  await p.evaluate(() => { window.__syncs = 0; const o = _scheduleClientSync; window._scheduleClientSync = function () { window.__syncs++; return o.apply(this, arguments); }; });
  await p.click('button.btnp:has-text("Save Amazon settings")'); await p.waitForTimeout(400);
  r = await p.evaluate(() => ({ tag: amazonAssociates.tag, store: amazonAssociates.store, ls: localStorage.getItem('sc_amazon_assoc'), title: document.getElementById('tt').textContent, btn: document.getElementById('shop-amazon-btn')?.textContent.trim(), syncs: window.__syncs }));
  ok(L('the ID is pulled out of the pasted link'), r.tag === 'glowskin-20', r);
  ok(L('storefront saved without https/www'), r.store === 'amazon.com/shop/glowskin', r);
  ok(L('saved to storage right away'), r.ls && JSON.parse(r.ls).tag === 'glowskin-20', r.ls);
  ok(L('save re-sends products to clients'), r.syncs >= 1, r);
  ok(L('save returns to Shop, button now says connected'), r.btn === 'Amazon Associates', r);
  // reopen: connected, guide collapsed
  await p.evaluate(() => nav('amazon-store')); await p.waitForTimeout(300);
  r = await p.evaluate(() => ({ open: document.getElementById('az-guide').open, status: document.getElementById('az-status').textContent, val: document.getElementById('az-tag').value }));
  ok(L('reopened: connected status, guide folded away, ID filled in'), r.open === false && /glowskin-20/.test(r.status) && r.val === 'glowskin-20', r);
  // amazonBuyUrl
  r = await p.evaluate(() => ({
    plain: amazonBuyUrl({ amazon: 'amazon.com/dp/B01' }),
    query: amazonBuyUrl({ amazon: 'amazon.com/dp/B01?th=1' }),
    other: amazonBuyUrl({ amazon: 'amazon.com/dp/B01?tag=someblogger-20&th=1' }),
    short: amazonBuyUrl({ amazon: 'amzn.to/3abcDEF' }),
    none: amazonBuyUrl({}),
  }));
  ok(L('her ID is added to a plain link'), r.plain === 'amazon.com/dp/B01?tag=glowskin-20', r);
  ok(L('her ID is added after an existing query'), r.query === 'amazon.com/dp/B01?th=1&tag=glowskin-20', r);
  ok(L("a copied link's ID is replaced by hers"), r.other === 'amazon.com/dp/B01?tag=glowskin-20&th=1', r);
  ok(L('a short amzn.to link is left as pasted'), r.short === 'amzn.to/3abcDEF', r);
  ok(L('no Amazon link falls back to her storefront'), r.none === 'amazon.com/shop/glowskin', r);
  // provider preview shows the disclosure
  r = await p.evaluate(() => { affiliateLinks.push({ id: 'aztest', name: 'Test Serum', brand: 'B', icon: '🧴', amazon: 'amazon.com/dp/B01', active: true }); openBuyOptionsP('aztest'); const d = document.querySelector('#buy-sheet .az-disclose'); const t = d ? d.textContent : null; closeBuySheet(); return t; });
  ok(L('provider preview shows the Amazon Associate line'), r && /As an Amazon Associate, .+ earns from qualifying purchases\./.test(r), r);
  // product form hint
  r = await p.evaluate(() => { const i = affiliateLinks.findIndex(a => a.id === 'aztest'); nav('add-affiliate'); return null; });
  await p.waitForTimeout(300);
  r = await p.evaluate(() => document.getElementById('af-amazon-hint')?.textContent || null);
  ok(L('product form says her ID is added'), r && /glowskin-20/.test(r), r);
  // not connected: no disclosure on a plain link, and the form points to the guide
  r = await p.evaluate(() => { amazonAssociates.tag = ''; amazonAssociates.store = ''; openBuyOptionsP('aztest'); const d = document.querySelector('#buy-sheet .az-disclose'); closeBuySheet(); nav('add-affiliate'); return { d: !!d, hint: document.getElementById('af-amazon-hint')?.textContent || null }; });
  ok(L('no Associate line when the link earns her nothing'), r.d === false, r);
  ok(L('product form points to the guide when not connected'), r.hint && /Earn from Amazon links/.test(r.hint), r);
  r = await p.evaluate(() => JSON.stringify(_findMatches('amazon')));
  ok(L('"Find a setting" finds the Amazon guide'), /amazon-store/.test(r), r.slice(0, 300));
  ok(L('no page errors'), errs.length === 0, errs.slice(0, 3));
  await ctx.close();
}

// ── client app ──
{
  const rec = (products) => ({ ok: true, client: { id: 'c1', name: 'Jo Rivera', email: '', data: { providerName: 'Ashley', studio: 'Studio', profile: { email: 'c1@ex.com', phone: '5550001', nextVisit: 'Not scheduled', treatment: 'Facial' }, summaries: [], aftercare: [], pendingForms: [], forms: [], products } } });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await serve(ctx, { TOK: rec([{ id: 'x', name: 'Tagged', amazon: 'https://amazon.com/dp/B01?tag=glowskin-20' }, { id: 'y', name: 'Plain', amazon: 'https://amazon.com/dp/B02' }, { id: 'z', name: 'Store link only', site: 'https://example.com/a' }]) });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.goto(ORIGIN + '/slickchart-client.html?c=TOK');
  await p.waitForFunction(() => typeof client !== 'undefined' && client._real, null, { timeout: 15000 }); await p.waitForTimeout(800);
  await p.evaluate(() => nav('shop')); await p.waitForTimeout(500);
  const r = await p.evaluate(() => { const out = {}; _buyProducts.forEach((pr, i) => { openBuyOptions(i); const d = document.querySelector('#buy-sheet .az-disclose'); out[pr.name] = d ? d.textContent : null; closeBuySheet(); }); return out; });
  ok('[client] tagged Amazon link shows the Associate line with her name', r.Tagged === 'As an Amazon Associate, Ashley earns from qualifying purchases.', r);
  ok('[client] untagged Amazon link shows no line', r.Plain === null, r);
  ok('[client] non-Amazon product shows no line', r['Store link only'] === null, r);
  ok('[client] no page errors', errs.length === 0, errs.slice(0, 3));
  await ctx.close();
}
await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
