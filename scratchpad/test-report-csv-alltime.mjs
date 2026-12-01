// The report exports for "All time" carried From 0000-01-01 / To 9999-12-31 rows, a Period of
// "All time (0000-01-01 to 9999-12-31)" and files named ...-0000-01-01.csv (sweep area 6, round 4,
// 2026-12-01). Requires: All time exports have no 0000/9999 anywhere and files end -all-time.csv;
// This month keeps its ISO From/To rows (spreadsheets) and its date in the file name.
// PORT (default 8900) serves slickchart-vercel/. ENGINE=webkit for Safari.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const PORT = process.env.PORT || 8900, ENGINE = process.env.ENGINE || 'chromium';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const TOK = b64({ u: 'prov_ash' }) + '.sig';
const acct = { sc_hide_sample: '1', sc_bizinfo: JSON.stringify({ name: 'Glow', ownerName: 'Ashley Test' }) };
const b = ENGINE === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch();
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
for (const [size, vp] of [['phone', { width: 390, height: 844 }], ['mac', { width: 1440, height: 900 }]]) {
  const ctx = await b.newContext({ viewport: vp, serviceWorkers: 'block', locale: 'en-US' });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  await p.addInitScript(([a, t]) => { localStorage.setItem('sc_token', t); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_cloud_seeded', '1');
    for (const k of Object.keys(a)) localStorage.setItem(k, a[k]); }, [acct, TOK]);
  await p.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: r.request().url().includes('cloud-status') ? '{"enabled":true}' : r.request().url().includes('/api/store') ? JSON.stringify({ data: acct }) : '{"ok":true,"data":{},"clients":[],"events":[],"items":[]}' }));
  await p.route(/^(?!http:\/\/localhost:\d+).*/, r => r.abort());
  await p.goto('http://localhost:' + PORT + '/slickchart.html');
  await p.waitForTimeout(3000);
  const fns = ['_reportExportSummary', '_reportExportTax', '_reportExportMethods', '_reportExportDetail'];
  for (const k of ['all', 'this-month']) {
    const got = await p.evaluate(([k, fns]) => { const out = []; window._downloadCSV = (n, rows) => { out.push({ n, t: JSON.stringify(rows) }); return 'native'; };
      _reportKey = k; for (const f of fns) { if (typeof window[f] === 'function') { try { window[f](); } catch (e) { out.push({ n: f + ' threw', t: String(e) }); } } } return out; }, [k, fns]);
    ok(got.length >= 4, `${size} ${k}: ${got.length} exports ran`);
    for (const g of got) {
      if (k === 'all') { ok(!/0000|9999/.test(g.n + g.t) && /-all-time\.csv$/.test(g.n), `${size} all time ${g.n}: no 0000/9999, named all-time`); }
      else { const ym = new Date().toISOString().slice(0, 7); ok(g.n.includes(ym) && !/all-time/.test(g.n), `${size} this month ${g.n}: keeps its date`);
        if (!/transactions/.test(g.n)) ok(/\d{4}-\d{2}-\d{2}/.test(g.t), `${size} this month ${g.n}: keeps ISO dates inside`); }
    }
  }
  ok(!errs.length, `${size} no page errors ${errs.slice(0, 2)}`);
  await ctx.close();
}
await b.close();
console.log(fail ? fail + ' FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
