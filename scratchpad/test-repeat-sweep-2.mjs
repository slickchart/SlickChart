// Second repeat sweep (Ashley 2026-12-17 "keep going"): the session room shows a real allergy once
// (in Alerts), "None" still shows in the vitals; the sample-clients Remove is not a second bright button.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const eng = process.env.ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const b = await eng.launch(process.env.ENGINE === 'webkit' ? {} : { executablePath: '/opt/pw-browsers/chromium' });
let f = 0; const ok = (c, m, d) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c ? '' : ' ' + JSON.stringify(d))); if (!c) f++; };
const p = await (await b.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('http://localhost:8899/slickchart-provider-demo.html', { waitUntil: 'load' }); await p.waitForTimeout(2500);
const r = await p.evaluate(() => {
  nav('room', 'maya'); const t1 = S.innerText; const n1 = (t1.match(/Fragrance, retinol/g) || []).length;
  CL.maya.allergies = 'None known'; nav('room', 'maya'); const t2 = S.innerText;
  nav('clients'); const rm = [...S.querySelectorAll('button')].find(x => /^Remove$/.test(x.textContent.trim()));
  const tmp = document.createElement('div'); tmp.style.background = 'var(--accent)'; document.body.appendChild(tmp); const acc = getComputedStyle(tmp).backgroundColor; tmp.remove();
  return { n1, none: /None known/.test(t2), rmBright: rm ? getComputedStyle(rm).backgroundColor === acc : null };
});
ok(r.n1 === 1, 'room: a real allergy shows once', r);
ok(r.none, 'room: "None known" still shows in the vitals', r);
ok(r.rmBright === false, 'clients: the sample-clients Remove is not a bright main button', r);
ok(!errs.length, 'no page errors', errs);
await b.close(); console.log(f ? f + ' FAILED' : 'ALL PASS'); process.exit(f ? 1 : 0);
