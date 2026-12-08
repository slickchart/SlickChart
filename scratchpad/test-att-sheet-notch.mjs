// The cancel & reschedule history sheets and the face chart clear the iPhone notch (2026-12-08 sweep).
// The history sheets had a separate tap-to-close backdrop <div onclick> that the app turns into an
// unlabelled role=button reaching up under the notch; the face chart's Close sat at top 37 on an SE.
//   (serve slickchart-vercel on PORT, default 8899)  node scratchpad/test-att-sheet-notch.mjs
//   ENGINE=webkit ...   OLD=1 serves the file from git HEAD~ (must fail on the code before the fix).
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import { execSync } from 'child_process';
const PORT = process.env.PORT || 8899, T = 47, B = 34;
const eng = process.env.ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const browser = await eng.launch(process.env.ENGINE === 'webkit' ? {} : { executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
const OLDSRC = process.env.OLD ? execSync('git -C .. show ' + (process.env.OLD_REF || 'HEAD') + ':slickchart-vercel/slickchart.html', { maxBuffer: 64e6 }).toString() : null;
const results = []; const check = (n, p, d) => results.push({ n, pass: !!p, d: d || '' });
for (const [label, w, h] of [['phone', 390, 844], ['se', 375, 667], ['ipad', 820, 1180], ['computer', 1280, 800]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } }); const page = await ctx.newPage();
  page.on('pageerror', e => check(label + ' no page error', false, e.message));
  await page.route('**/slickchart.html*', async r => { let body = OLDSRC || await (await r.fetch()).text();
    body = body.replace(/env\(\s*safe-area-inset-top\s*(,[^)]*)?\)/g, T + 'px').replace(/env\(\s*safe-area-inset-bottom\s*(,[^)]*)?\)/g, B + 'px').replace(/env\(\s*safe-area-inset-(left|right)\s*(,[^)]*)?\)/g, '0px');
    return r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body }); });
  await page.route('**/api/**', r => r.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"auth"}' }));
  await page.goto('http://localhost:' + PORT + '/slickchart.html', { waitUntil: 'load' }); await page.waitForTimeout(6000);
  const cid = await page.evaluate(() => { CL.c_notch = { name: 'Pat Lee' }; const ls = document.getElementById('login-screen'); if (ls) ls.style.display = 'none'; return 'c_notch'; });
  check(label + ' has a client to open', cid);
  for (const fn of ['_attEdit', '_attSettings']) {
    const r = await page.evaluate(([fn, cid, T]) => { window[fn](cid, ''); try { _a11yEnhance(); } catch (e) {}
      const m = document.getElementById('att-sheet'); if (!m) return { open: false };
      const under = [...m.querySelectorAll('button,[role=button],input,select,textarea')].filter(x => { const b = x.getBoundingClientRect(); return b.width > 1 && b.top < T && b.bottom > 0; }).map(x => x.tagName + ':' + (x.textContent || '').trim().slice(0, 20));
      const dlg = m.querySelector('[role=dialog]').getBoundingClientRect();
      return { open: true, under, top: Math.round(dlg.top) }; }, [fn, cid, T]);
    check(label + ' ' + fn + ' opens', r.open);
    check(label + ' ' + fn + ' nothing tappable under the notch', r.open && !r.under.length, JSON.stringify(r.under));
    check(label + ' ' + fn + ' sheet starts below the notch', r.top >= T, 'top ' + r.top);
    await page.mouse.click(w / 2, 60);   // near the top: outside the sheet unless it reaches that high
    const afterTop = await page.evaluate(([T]) => { const m = document.getElementById('att-sheet'); if (!m) return 'closed'; return m.querySelector('[role=dialog]').getBoundingClientRect().top > 60 ? 'open-outside' : 'open-inside'; }, [T]);
    check(label + ' ' + fn + ' tap outside the sheet closes it', afterTop === 'closed' || afterTop === 'open-inside', afterTop);
    if (await page.evaluate(() => !document.getElementById('att-sheet'))) await page.evaluate(([fn, cid]) => window[fn](cid, ''), [fn, cid]);
    const box = await page.evaluate(() => { const d = document.querySelector('#att-sheet [role=dialog]'); if (!d) return { x: 1, y: 1 }; const b = d.getBoundingClientRect(); return { x: b.left + 30, y: b.top + 8 }; });
    await page.mouse.click(box.x, box.y);
    check(label + ' ' + fn + ' tap inside the sheet keeps it open', await page.evaluate(() => !!document.getElementById('att-sheet')));
    await page.evaluate(() => _attClose());
  }
  const fc = await page.evaluate(([cid, T]) => { _openFaceChart(cid); const ov = document.getElementById('face-chart-ov'); if (!ov) return null;
    const x = ov.querySelector('button[aria-label=Close]').getBoundingClientRect(); const card = ov.firstElementChild;
    return { top: Math.round(x.top), scrolls: card.scrollHeight > card.clientHeight + 1, bottom: Math.round(card.getBoundingClientRect().bottom) }; }, [cid, T]);
  check(label + ' face chart opens', fc);
  check(label + ' face chart Close clears the notch', fc && fc.top >= T, fc && 'top ' + fc.top);
  check(label + ' face chart card clears the home bar', fc && fc.bottom <= h - B, fc && 'bottom ' + fc.bottom + ' of ' + h);
  await ctx.close();
}
await browser.close();
const bad = results.filter(r => !r.pass);
results.forEach(r => { if (!r.pass) console.log('FAIL', r.n, r.d); });
console.log((process.env.ENGINE || 'chromium') + ': ' + (results.length - bad.length) + '/' + results.length + ' pass' + (bad.length ? '' : ' — all clear'));
process.exit(bad.length ? 1 : 0);
