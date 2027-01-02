// 2027-01-02 sweep: a client tile on the amber palette drew light teal initials (1.92:1). Saved records
// keep tc 'var(--accent)', so the fix is both the palettes (new clients) and a style rule (saved ones).
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const W = process.env.ENGINE === 'webkit'; let fail = 0; const ok = (n, c, d) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (d ? '  ' + d : '')); if (!c) fail++; };
const b = await (W ? pw.webkit : pw.chromium).launch(W ? {} : { executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
for (const dark of [false, true]) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: dark ? 'dark' : 'light', serviceWorkers: 'block' });
  const clients = { c1: { name: 'Ava Lane', initials: 'AL', bg: 'var(--p-amber-bg)', tc: 'var(--accent)' }, c2: { name: 'Bea Stone' } };
  const server = { sc_clients: JSON.stringify(clients), sc_hide_sample: '1', sc_protocols: JSON.stringify([{ id: 'p1', name: 'Peel', steps: ['Cleanse'] }]) };
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.dismiss().catch(() => {}));
  await p.addInitScript(d => { try { localStorage.setItem('sc_token', 'T'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_hide_sample', '1'); if (d) localStorage.setItem('sc_provider_theme', 'dark'); } catch (e) {} }, dark);
  await p.route('**/api/**', r => { const u = r.request().url(), m = r.request().method();
    if (u.includes('cloud-status')) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"enabled":true}' });
    if (u.includes('/api/store') && m === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: server }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"data":{},"clients":[],"events":[]}' }); });
  await p.goto('http://localhost:8899/slickchart.html'); await p.waitForTimeout(6500);
  const measure = () => p.evaluate(() => {
    const lum = s => { const m = s.match(/[\d.]+/g).map(Number); const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(m[0]) + .7152 * f(m[1]) + .0722 * f(m[2]); };
    return [...document.querySelectorAll('body div, body span')].filter(e => /^(AL|BS)$/.test(e.textContent.trim()) && e.children.length === 0).map(e => { const cs = getComputedStyle(e); const a = lum(cs.color), bb = lum(cs.backgroundColor); return [e.textContent.trim(), +((Math.max(a, bb) + .05) / (Math.min(a, bb) + .05)).toFixed(2), cs.backgroundColor]; }).filter(x => !/rgba\(0, 0, 0, 0\)/.test(x[2]));
  });
  for (const [scr, go] of [['client profile', () => nav('client', 'c1')], ['protocol-apply', () => nav('protocol-apply', 'p1')]]) {
    await p.evaluate(go); await p.waitForTimeout(400);
    const r = await measure(); const lo = r.filter(x => x[1] < 4.5);
    ok(`${dark ? 'dark' : 'light'} ${scr}: saved amber tile AL reads at 4.5:1 or more`, r.some(x => x[0] === 'AL') && !lo.length, JSON.stringify(r));
  }
  const gen = await p.evaluate(() => { const s = document.documentElement.innerHTML; return (s.match(/\['var\(--p-amber-bg\)','var\(--accent\)'\]/g) || []).length; });
  ok(`${dark ? 'dark' : 'light'}: no palette hands out light teal on amber any more`, gen === 0, String(gen));
  ok(`${dark ? 'dark' : 'light'}: no page errors`, !errs.length, errs.join(' | '));
  await ctx.close();
}
await b.close(); console.log(fail ? fail + ' FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
