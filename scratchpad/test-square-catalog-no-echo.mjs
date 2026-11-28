// The background Square catalog refresh re-saved an UNCHANGED catalog (new syncedAt) on the first
// refresh after every launch, so each open uploaded sc_square_catalog for nothing (sweep-sync-growth
// echo, sweep area 11 round 3, 2026-11-28). Requires:
//  A. first refresh after launch with the same catalog Square has: sc_square_catalog not rewritten
//  B. a re-priced product: saved once, with the new price
//  C. the same answer again: not rewritten
//  D. an empty saved catalog and Square has products: saved (first connect still works)
//  E. no page errors
// PORT (default 8900) serves slickchart-vercel/. PW_ENGINE=webkit for Safari.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const PORT = process.env.PORT || 8900, ENGINE = process.env.PW_ENGINE || process.env.ENGINE || 'chromium';
const b = ENGINE === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch();
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const CAT = { retail: [{ id: 'r1', name: 'Serum', price: 40, category: 'Skin', variations: [{ id: 'v1', name: 'Reg', price: 40 }] }], services: [{ id: 's1', name: 'Facial', price: 90, variations: [{ id: 'v2', name: '60 min', price: 90 }] }] };
for (const seeded of [true, false]) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(String(e.message).slice(0, 160)));
  await p.addInitScript(([cat, seeded]) => { localStorage.setItem('sc_token', 'eyJ1IjoicHJvdl9hc2gifQ.sig'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_cloud_seeded', '1');
    localStorage.setItem('sc_square_catalog', JSON.stringify(seeded ? Object.assign({ syncedAt: 1000 }, cat) : { retail: [], services: [], syncedAt: 0 })); }, [CAT, seeded]);
  await p.route('**/api/**', r => { const u = r.request().url(); r.fulfill({ status: 200, contentType: 'application/json', body: u.includes('cloud-status') ? '{"enabled":true}' : u.includes('/api/store') ? '{"data":{}}' : '{"ok":true,"data":{},"clients":[],"events":[],"items":[]}' }); });
  await p.route(/^(?!http:\/\/localhost:\d+).*/, r => r.abort());
  await p.goto('http://localhost:' + PORT + '/slickchart.html'); await p.waitForTimeout(3000);
  const run = cat => p.evaluate(async cat => {
    window._sqFetch = async () => JSON.parse(cat);
    const before = localStorage.getItem('sc_square_catalog');
    _autoSyncCatalog._lastAt = 0; await _autoSyncCatalog({ force: true });
    const after = localStorage.getItem('sc_square_catalog');
    return { changed: before !== after, after: JSON.parse(after || '{}') };
  }, JSON.stringify(cat));
  if (seeded) {
    await p.evaluate(() => { _autoSyncCatalog._lastFp = undefined; });
    let r = await run(CAT);
    ok(!r.changed && r.after.syncedAt === 1000, 'A: unchanged catalog on the first refresh is not re-saved ' + JSON.stringify({ changed: r.changed, syncedAt: r.after.syncedAt }));
    const C2 = JSON.parse(JSON.stringify(CAT)); C2.retail[0].price = 45; C2.retail[0].variations[0].price = 45;
    r = await run(C2);
    ok(r.changed && r.after.retail[0].price === 45, 'B: a re-priced product is saved ' + JSON.stringify(r.after.retail && r.after.retail[0]));
    r = await run(C2);
    ok(!r.changed, 'C: the same answer again is not re-saved');
  } else {
    await p.evaluate(() => { _autoSyncCatalog._lastFp = undefined; });
    const r = await run(CAT);
    ok(r.changed && r.after.retail.length === 1 && r.after.services.length === 1, 'D: an empty saved catalog takes Square\'s products ' + JSON.stringify({ changed: r.changed, n: (r.after.retail || []).length }));
  }
  ok(!errs.length, 'E: no page errors ' + errs.join(' | '));
  await ctx.close();
}
await b.close();
console.log(fail ? fail + ' FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
