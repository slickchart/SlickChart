// Square screens in a provider's words (area 2 round 5, 2026-12-04). Square Sync showed every connected
// provider a grey "PRODUCTION" tag (Square's developer name for a live account) and said "no token to set
// up", "No tokens to copy" and "each provider connects their own Square account" (words for us, not her).
//  A. connected: no "production", "token", "each provider"; says she is connected and what to tap next
//  B. a sandbox (test) connection says "Test mode"
//  C. not connected: no "production"/"token"; says to tap Connect with Square
//  D. the Square guide has no "token" / "each provider" wording
//  E. no page errors
// PORT (default 8900) serves slickchart-vercel/. PW_ENGINE=webkit for Safari.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const PORT = process.env.PORT || 8900, ENGINE = process.env.PW_ENGINE || process.env.ENGINE || 'chromium';
const b = ENGINE === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch();
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const BAD = /production|token|each provider/i;
for (const [state, conn] of [['connected', { oauth: true, env: 'production' }], ['sandbox', { oauth: true, env: 'sandbox' }], ['none', { oauth: false, env: 'production' }]]) {
  for (const [size, vp] of [['phone', { width: 390, height: 844 }], ['mac', { width: 1440, height: 900 }]]) {
    const ctx = await b.newContext({ viewport: vp, serviceWorkers: 'block' });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(String(e.message).slice(0, 160)));
    await p.addInitScript(() => { localStorage.setItem('sc_token', 'eyJ1IjoicHJvdl9hc2gifQ.sig'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_cloud_seeded', '1'); });
    await p.route('**/api/**', r => { const u = r.request().url(); r.fulfill({ status: 200, contentType: 'application/json', body: u.includes('/api/square/connection') ? JSON.stringify(conn) : u.includes('cloud-status') ? '{"enabled":true}' : u.includes('/api/store') ? '{"data":{}}' : '{"ok":true,"data":{},"clients":[],"events":[],"items":[]}' }); });
    await p.route(/^(?!http:\/\/localhost:\d+).*/, r => r.abort());
    await p.goto('http://localhost:' + PORT + '/slickchart.html'); await p.waitForTimeout(3000);
    await p.evaluate(() => nav('square-sync')); await p.waitForTimeout(1500);
    const t = await p.evaluate(() => (document.getElementById('sq-status') || {}).innerText || '');
    const all = await p.evaluate(() => document.getElementById('S').innerText);
    if (state === 'connected') ok(!BAD.test(all) && /connected to your own Square account/i.test(t) && /Import clients/.test(t), `A ${size}: connected words [${t.replace(/\s+/g, ' ').slice(0, 110)}]` + ((all.match(/.{0,30}(production|token|each provider).{0,30}/i) || [''])[0]));
    if (state === 'sandbox') ok(/Test mode/.test(t) && !/sandbox|production/i.test(t), `B ${size}: sandbox says Test mode [${t.replace(/\s+/g, ' ').slice(0, 80)}]`);
    if (state === 'none') ok(!BAD.test(all) && /Connect with Square/.test(t), `C ${size}: not connected words [${t.replace(/\s+/g, ' ').slice(0, 90)}]` + ((all.match(/.{0,30}(production|token|each provider).{0,30}/i) || [''])[0]));
    if (state === 'none') { await p.evaluate(() => nav('square-guide')); await p.waitForTimeout(800); const g = await p.evaluate(() => document.getElementById('S').innerText); ok(!BAD.test(g) && /Connect with Square/.test(g), `D ${size}: Square guide words ` + ((g.match(/.{0,30}(production|token|each provider).{0,30}/i) || [''])[0])); }
    ok(!errs.length, `E ${state} ${size}: no page errors ` + errs.join(' | '));
    await ctx.close();
  }
}
await b.close();
console.log(fail ? fail + ' FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
