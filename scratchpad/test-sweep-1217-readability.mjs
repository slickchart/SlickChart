// All-day sweep 2026-12-17: four labels read under 4.5:1, a 10px label, and a developer-only
// "vision endpoint" box shown to every provider. Run with the static server on :8899; ENGINE=webkit for Safari.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const eng = process.env.ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const b = await eng.launch(process.env.ENGINE === 'webkit' ? {} : { executablePath: '/opt/pw-browsers/chromium' });
let f = 0; const ok = (c, m, d) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c ? '' : ' ' + JSON.stringify(d))); if (!c) f++; };
for (const theme of ['light', 'dark']) {
  const p = await (await b.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 900 } })).newPage();
  await p.addInitScript(t => { try { localStorage.setItem('sc_provider_theme', t); localStorage.setItem('sc_theme', t); } catch (e) {} }, theme);
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8899/slickchart-provider-demo.html', { waitUntil: 'load' }); await p.waitForTimeout(2500);
  const r = await p.evaluate(() => {
    const rgb = s => { const m = (s.match(/[\d.]+/g) || []).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; };
    const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(c.r) + .7152 * f(c.g) + .0722 * f(c.b); };
    const bg = e => { let x = e; while (x) { const c = rgb(getComputedStyle(x).backgroundColor); if (c.a > .5) return c; x = x.parentElement; } return { r: 255, g: 255, b: 255 }; };
    const cr = e => { const a = lum(rgb(getComputedStyle(e).color)), c = lum(bg(e)); return +((Math.max(a, c) + .05) / (Math.min(a, c) + .05)).toFixed(2); };
    const find = t => [...document.querySelectorAll('#S *')].find(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim() === t));
    const o = {};
    nav('payments'); o.collected = cr(find('Collected this month')); o.unpaid = find('Unpaid') ? cr(find('Unpaid')) : 9;
    nav('home'); const h = find('Tap to open the form'); o.hint = h ? cr(h) : 9;
    nav('clients'); const badge = [...document.querySelectorAll('#S button span')].find(s => /^\d+$/.test(s.textContent.trim())); o.badge = badge ? cr(badge) : 9;
    nav('client', 'maya'); const lab = [...document.querySelectorAll('#S div')].find(d => d.textContent.trim() === 'Concerns' && !d.children.length); o.labelPx = lab ? parseFloat(getComputedStyle(lab).fontSize) : 99;
    nav('ai-settings'); o.endpoint = /vision endpoint|Save endpoint/i.test(S.innerText);
    return o;
  });
  ok(r.collected >= 4.5, theme + ': "Collected this month" reads at 4.5:1', r);
  ok(r.unpaid >= 4.5, theme + ': Unpaid tag reads at 4.5:1', r);
  ok(r.hint >= 4.5, theme + ': "Tap to open the form" reads at 4.5:1', r);
  ok(r.badge >= 4.5, theme + ': client count badge reads at 4.5:1', r);
  ok(r.labelPx >= 12, theme + ': client file labels at least 12px', r);
  ok(!r.endpoint, theme + ': no developer endpoint box in AI settings', r);
  ok(!errs.length, theme + ': no page errors', errs);
}
await b.close(); console.log(f ? f + ' FAILED' : 'ALL PASS'); process.exit(f ? 1 : 0);
