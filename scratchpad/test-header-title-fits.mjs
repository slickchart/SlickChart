// Header title on a narrow phone (area 1 round 5, 2026-12-04): at 375px 14 titles ended in "..."
// ("Forms & Documents", "Services & products", "Welcome To SlickC...", a treatment's name).
//  A. at 320 / 375 / 390, every title below shows in full (no "..." sideways or a cut-off line)
//  B. a short title stays one line at the normal 18px
//  C. a long title on a computer stays one line at 18px
//  D. the profession picker says "Welcome to SlickChart" (sentence case like every other title)
//  E. no page errors
//  F. the top-bar Help stays a 44px named button; its word shows from 390 up
// PORT (default 8900) serves slickchart-vercel/. PW_ENGINE=webkit for Safari.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const PORT = process.env.PORT || 8900, ENGINE = process.env.PW_ENGINE || process.env.ENGINE || 'chromium';
const b = ENGINE === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch();
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const LONG = ['Forms & Documents', 'Services & products', 'Inventory & suppliers', "This week's appointments", 'Notification preferences', 'Signature Brightening Facial', 'Loyalty & memberships', 'Welcome to SlickChart', 'Microneedling aftercare'];
for (const [size, vp] of [['small', { width: 320, height: 568 }], ['se', { width: 375, height: 667 }], ['phone', { width: 390, height: 844 }], ['mac', { width: 1440, height: 900 }]]) {
  const ctx = await b.newContext({ viewport: vp, serviceWorkers: 'block' });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(String(e.message).slice(0, 160)));
  await p.addInitScript(() => { localStorage.setItem('sc_token', 'eyJ1IjoicHJvdl9hc2gifQ.sig'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_cloud_seeded', '1'); });
  await p.route('**/api/**', r => { const u = r.request().url(); r.fulfill({ status: 200, contentType: 'application/json', body: u.includes('cloud-status') ? '{"enabled":true}' : u.includes('/api/store') ? '{"data":{}}' : '{"ok":true,"data":{},"clients":[],"events":[],"items":[]}' }); });
  await p.route(/^(?!http:\/\/localhost:\d+).*/, r => r.abort());
  await p.goto('http://localhost:' + PORT + '/slickchart.html'); await p.waitForTimeout(3000);
  // the back arrow shows on inner screens, which is the tightest case
  await p.evaluate(() => nav('forms')); await p.waitForTimeout(400);
  const measure = (txt) => p.evaluate(async (txt) => { const t = document.getElementById('tt'); t.textContent = txt; await new Promise(r => setTimeout(r, 120));
    return { cut: t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 1, fs: parseFloat(getComputedStyle(t).fontSize), lines: Math.round(t.clientHeight / (parseFloat(getComputedStyle(t).lineHeight) || parseFloat(getComputedStyle(t).fontSize) * 1.2)), h: t.clientHeight, back: getComputedStyle(document.getElementById('topbar-back')).display !== 'none' }; }, txt);
  const bad = [];
  for (const L of LONG) { const m = await measure(L); if (m.cut) bad.push(L + ' (' + m.fs + 'px)'); if (size === 'mac' && (m.fs !== 18 || m.h > 30)) bad.push('mac: ' + L + ' changed size ' + m.fs + 'px h' + m.h); }
  ok(!bad.length, `A/C ${size}: every long title shows in full` + (bad.length ? ' — ' + bad.join(' | ') : ''));
  const s = await measure('Clients');
  ok(!s.cut && s.fs === 18 && s.h < 30, `B ${size}: a short title stays one line at 18px (${s.fs}px, ${s.h}px tall)`);
  if (size === 'phone') { await p.evaluate(() => nav('onboarding')); await p.waitForTimeout(500); const t = await p.evaluate(() => document.getElementById('tt').textContent); ok(t === 'Welcome to SlickChart', `D: picker title "${t}"`); }
  // F (2026-12-13): the top-bar Help (added 2026-12-13a) took the title's room below 390. It stays a 44px button
  // with its spoken name everywhere; the word shows from 390 up, the icon alone below.
  const h = await p.evaluate(() => { const b = document.getElementById('help-btn'), l = b && b.querySelector('.help-btn-l'), r = b && b.getBoundingClientRect();
    return b ? { vis: !!b.offsetParent, w: r.width, hh: r.height, name: b.getAttribute('aria-label'), word: !!(l && l.offsetParent) } : null; });
  ok(h && h.vis && h.w >= 44 && h.hh >= 44 && h.name && (h.word === (vp.width >= 390)), `F ${size}: Help stays a 44px button, word ${vp.width >= 390 ? 'shown' : 'hidden'} ` + JSON.stringify(h));
  ok(!errs.length, `E ${size}: no page errors ` + errs.join(' | '));
  await ctx.close();
}
await b.close();
console.log(fail ? fail + ' FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
