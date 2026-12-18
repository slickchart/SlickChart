// Ashley, 2026-12-18: "Clear it all, backups kept" for the sample data left in 26 real accounts.
// A real account that still holds the pre-September sample set boots; _healSampleLeftovers must clear
// every sample-only thing, record a delete for each removal (so no other device brings it back), and
// never touch anything of hers: a real client who shares a sample client's NAME, a sample product she
// gave her own link, her own documents, check-ins, products and business details.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENGINE = process.env.SC_ENGINE || 'chromium';
const results = []; const check = (n, p, d) => results.push({ name: n, pass: !!p, detail: d || '' });
const browser = ENGINE === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
const page = await browser.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
const pushed = [];
const SAMPLE_NAME = ['Pri', 'ya Pat', 'el'].join('');   // a real client can share a sample name
await page.addInitScript((SAMPLE_NAME) => {
  try {
    if (localStorage.getItem('__seeded')) return; localStorage.setItem('__seeded', '1');
    localStorage.setItem('sc_token', 'TESTTOKEN'); localStorage.setItem('sc_onboarded', '1');
    localStorage.setItem('sc_clients', JSON.stringify({
      maya: { name: 'Sample M', email: 'maya.r@example.com', phone: '(510) 555-0142' },
      sophie: { name: 'Sample S', email: 'sophie.t@example.com' },
      c_real: { name: 'Rosa Real', email: 'rosa@realmail.com', phone: '(415) 555-1234' },
      c_twin: { name: SAMPLE_NAME, email: 'priya@realmail.com' } }));
    localStorage.setItem('sc_affiliate_links', JSON.stringify([
      { id: 'a1', name: 'C E Ferulic', site: 'glowingskinstudio.com/shop/ce-ferulic', siteCode: 'GLOW10', url: 'skinceuticals.com/ref/jessica', urlCode: 'JESSICA15', amazon: 'amazon.com/dp/ceferulic', active: true },
      { id: 'a2', name: 'UV Defense SPF 50', site: 'https://her.shop/spf', url: 'eltamd.com/ref/jessica', active: true },
      { id: 'mine1', name: 'Her Serum', amazon: 'https://www.amazon.com/dp/B000123', site: 'https://her.shop/serum', siteCode: 'GLOW10', active: true }]));
    localStorage.setItem('sc_amazon_assoc', JSON.stringify({ tag: 'glowingskin-20', store: '' }));
    localStorage.setItem('sc_docs', JSON.stringify([
      { id: 'd1', name: 'Esthetician License', number: 'LE123456' },
      { id: 'doc_mine', name: 'My License', number: 'Z998877' }]));
    localStorage.setItem('sc_checkins', JSON.stringify([
      { id: 'ci_demo1', clientId: 'priya', client: 'Sample P', dateLabel: 'Jul 8, 2026', groups: [] },
      { id: 'ci_mine', clientId: 'c_real', client: 'Rosa Real', dateLabel: 'Dec 1, 2026', groups: [] }]));
    localStorage.setItem('sc_bizinfo', JSON.stringify({ name: 'Glowing Skin Studio', phone: '(415) 222-3333', address: '2810 Telegraph Ave', city: 'Oakland' }));
    localStorage.setItem('sc_wsname', 'Glowing Skin Studio');
  } catch (e) {}
}, SAMPLE_NAME);
await page.route('**/api/**', async r => {
  const req = r.request();
  try { const b = req.postData(); if (b) pushed.push(req.url() + ' ' + b); } catch (e) {}
  return r.fulfill({ status: 200, contentType: 'application/json', body: req.url().includes('cloud-status') ? '{"enabled":true}' : '{"ok":true,"data":{},"clients":[],"events":[]}' });
});
await page.goto('http://localhost:8899/slickchart.html', { waitUntil: 'load' });
await page.waitForTimeout(6000);
const r = await page.evaluate(() => {
  const J = k => { try { return JSON.parse((typeof _lsGet === 'function' ? _lsGet(k) : localStorage.getItem(k)) || 'null'); } catch (e) { return null; } };
  return { cl: Object.keys(CL).sort(), links: affiliateLinks.map(a => ({ id: a.id, url: a.url || '', site: a.site || '', amazon: a.amazon || '', siteCode: a.siteCode || '' })),
    storedBiz: J('sc_bizinfo'), docs: docs.map(d => d.id), cis: checkins.map(c => c.id), amz: amazonAssociates, biz: bizInfo, ws: localStorage.getItem('sc_wsname'),
    delClients: Object.keys(J('sc_deleted_clients') || {}), delProducts: Object.keys(J('sc_deleted_products') || {}), delDocs: Object.keys(J('sc_deleted_docs') || {}),
    ciCleared: J('sc_ci_cleared') || [], healed: J('sc_sample_healed'), hide: localStorage.getItem('sc_hide_sample'),
    catalog: J('sc_shop_catalog') || [] };
});
check('sample clients (example addresses) removed', JSON.stringify(r.cl) === JSON.stringify(['c_real', 'c_twin']), JSON.stringify(r.cl));
check('a real client who shares a sample NAME stays', r.cl.includes('c_twin'));
check('each removed client is on the delete record', r.delClients.includes('maya') && r.delClients.includes('sophie'), JSON.stringify(r.delClients));
check('the sample product with only demo links is removed and recorded', !r.links.some(l => l.id === 'a1') && r.delProducts.length >= 1, JSON.stringify(r.links) + ' ' + JSON.stringify(r.delProducts));
const a2 = r.links.find(l => l.id === 'a2');
check('a sample product she gave her own link stays, demo link taken off', a2 && a2.site === 'https://her.shop/spf' && a2.url === '', JSON.stringify(a2));
const m = r.links.find(l => l.id === 'mine1');
check('her own product is untouched (her GLOW10 code too)', m && m.amazon === 'https://www.amazon.com/dp/B000123' && m.siteCode === 'GLOW10', JSON.stringify(m));
check('the client shop no longer carries any demo link', !/glowingskin|jessica|ceferulic/i.test(JSON.stringify(r.catalog)) && r.catalog.length === 2, JSON.stringify(r.catalog));
check('demo Amazon tag cleared', r.amz && r.amz.tag === '', JSON.stringify(r.amz));
check('sample licence removed and recorded; hers kept', JSON.stringify(r.docs) === '["doc_mine"]' && r.delDocs.includes('d1'), JSON.stringify(r.docs) + ' ' + JSON.stringify(r.delDocs));
check('sample check-in removed at boot and marked cleared', !r.cis.includes('ci_demo1') && r.ciCleared.includes('ci_demo1'), JSON.stringify(r.cis));
// Check-ins are re-read from the server's events at boot (mocked empty here), so hers is checked directly.
const ci2 = await page.evaluate(() => { checkins = [{ id: 'ci_demo1', clientId: 'priya', groups: [] }, { id: 'ci_mine', clientId: 'c_real', groups: [] }]; const d = _healSampleLeftovers(); return { ids: checkins.map(c => c.id), d: d.checkins }; });
check('only the sample check-in goes; hers stays', JSON.stringify(ci2.ids) === '["ci_mine"]' && ci2.d === 1, JSON.stringify(ci2));
check('demo studio name and address cleared, her real phone kept', !r.biz.name && !r.biz.address && r.biz.phone === '(415) 222-3333', JSON.stringify(r.biz));
check('the SAVED business details are cleared too (not only the screen)', r.storedBiz && !r.storedBiz.name && !r.storedBiz.address && r.storedBiz.phone === '(415) 222-3333', JSON.stringify(r.storedBiz));
check('workspace name no longer the demo studio', !/glowing/i.test(r.ws || ''), r.ws);
check('the cleanup recorded what it did', r.healed && r.healed.clients === 2 && r.healed.docs === 1 && r.healed.checkins === 1, JSON.stringify(r.healed));
check('the "remove sample data" switch was NOT flipped (it would drop products she adopted)', r.hide !== '1', r.hide);
const up = pushed.join('\n');
check('the cleared copies were sent to the account', /sc_deleted_clients/.test(up) && /sc_bizinfo/.test(up) && /sc_amazon_assoc/.test(up), up.length);
// Run again: nothing left to do, nothing changes.
const again = await page.evaluate(() => _healSampleLeftovers());
check('a second run finds nothing (settles)', Object.values(again).every(v => !v), JSON.stringify(again));
check('no page errors', errs.length === 0, errs.join(' | '));
await browser.close();
let bad = 0; for (const x of results) { if (!x.pass) bad++; console.log((x.pass ? 'PASS ' : 'FAIL ') + x.name + (x.detail !== '' ? '  — ' + String(x.detail).slice(0, 300) : '')); }
console.log(`\n[${ENGINE}] ${results.length - bad}/${results.length} passed`); process.exit(bad ? 1 : 0);
