// The client file has ONE place for each action (Ashley 2026-12-17: "there seems to be redundancy between
// the buttons, tabs, etc. make sure this section is as simple and easy to use as possible").
// Run from the repo root with the static server on :8899. ENGINE=webkit for Safari.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const eng = process.env.ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const browser = await eng.launch(process.env.ENGINE === 'webkit' ? {} : { executablePath: '/opt/pw-browsers/chromium' });
let fails = 0; const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  — ' + JSON.stringify(d))); if (!ok) fails++; };
for (const W of [390, 1280]) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: W, height: 900 } });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto('http://localhost:8899/slickchart-provider-demo.html', { waitUntil: 'load' }); await page.waitForTimeout(2500);
  const r = await page.evaluate(() => {
    nav('client', 'maya');
    const all = [...document.querySelectorAll('#S button,#S [onclick]')];
    const txt = e => (e.textContent || '').replace(/\s+/g, ' ').trim();
    const count = re => all.filter(e => re.test(txt(e))).length;
    const tabs = [...document.querySelectorAll('#S [role=tab]')].map(txt);
    const visit = document.querySelector('.ctab[data-tab="visit"]');
    const out = {
      tabs, invite: count(/^(Invite to the app|Resend app invite)/), sendForm: all.filter(e => /^openClientFormSender\('maya'\)$/.test(e.getAttribute('onclick') || '')).length,
      export: count(/Export/), photoBtns: count(/^Photos$/) + count(/Open their photos/),
      editContact: all.filter(e => /_editClientDetails/.test(e.getAttribute('onclick') || '')).length,
      balanceBanner: /Balance due/.test(S.innerText), pay: txt(document.querySelector('[data-client-pay]') || {}),
      summaryRow: [...visit.querySelectorAll('button')].some(b => /Session summary/.test(txt(b))),
      consultCards: (S.innerText.match(/Photo consult/gi) || []).length,
      primary: [...document.querySelectorAll('#S .ctab:not([hidden]) .btnp')].length
    };
    return out;
  });
  check(W + ': four tabs (Photos folded into Visit)', JSON.stringify(r.tabs) === '["Visit","Journey","Homecare","Their file"]', r.tabs);
  check(W + ': one Invite to the app', r.invite === 1, r.invite);
  check(W + ': one way to send a form', r.sendForm === 1, r.sendForm);
  check(W + ': one Export, and it is in Their file', r.export === 1, r.export);
  check(W + ': one Photos button', r.photoBtns === 1, r.photoBtns);
  check(W + ': one Edit for contact details', r.editContact === 1, r.editContact);
  check(W + ': the balance rides on Take payment', !r.balanceBanner && /Take payment · \$145\.00 due/.test(r.pay), r);
  check(W + ': Session summary is not repeated in Send to', !r.summaryRow, r);
  check(W + ': Photo consult named once', r.consultCards === 1, r.consultCards);
  check(W + ': one primary button on the Visit tab', r.primary === 1, r.primary);
  // every action is still reachable
  const reach = await page.evaluate(async () => {
    const o = {}; const go = t => { nav('client', 'maya'); _setClientTab('maya', t); };
    const tap = (t, re) => { go(t); const p = document.querySelector('.ctab[data-tab="' + t + '"]'); const b = [...p.querySelectorAll('button')].find(x => re.test(x.textContent.replace(/\s+/g, ' ').trim())); if (!b) return 'MISSING'; b.click(); return (typeof _navCur !== 'undefined' && _navCur) ? _navCur.screen : '?'; };
    o.photos = tap('visit', /^Photos$/); o.pay = tap('visit', /^Take payment/); o.journey = tap('journey', /saved summar/);
    let opened = ''; const ex = window.exportClientFile; window.exportClientFile = id => { opened = id; }; o.exportRes = tap('file', /Export or print file/); window.exportClientFile = ex; o.export = opened;
    go('photos'); o.oldPhotosTab = _clientTab;
    nav('client', 'maya'); const b = [...document.querySelectorAll('#S button')].find(x => /_editClientDetails/.test(x.getAttribute('onclick') || '')); b.click(); o.editSheet = !!document.getElementById('cd-email'); document.getElementById('cl-edit')?.remove();
    return o;
  });
  check(W + ': Photos opens their photos', reach.photos === 'photos', reach);
  check(W + ': Take payment opens checkout', reach.pay === 'checkout', reach);
  check(W + ': Journey opens the summaries', reach.journey === 'summary-history', reach);
  check(W + ': Export or print file runs the export', reach.export === 'maya', reach);
  check(W + ': an old link to the Photos tab lands on Visit', reach.oldPhotosTab === 'visit', reach);
  check(W + ': contact Edit opens the details sheet', reach.editSheet, reach);
  // a pet keeps an Edit for its own name (its contact card edits the owner)
  const pet = await page.evaluate(() => { CL.pet1 = { name: 'Biscuit', ownerId: 'maya', species: 'dog' }; CL.maya.animals = ['pet1']; nav('client', 'pet1');
    return { own: typeof _ownerIdOf === 'function' ? _ownerIdOf('pet1') : '', edits: [...document.querySelectorAll('#S button')].filter(x => /_editClientDetails/.test(x.getAttribute('onclick') || '')).map(x => x.getAttribute('onclick')) }; });
  if (pet.own) check(W + ': a pet keeps an Edit for its own name and one for its owner', pet.edits.length === 2 && pet.edits.some(e => /pet1/.test(e)), pet);
  check(W + ': no page errors', !errs.length, errs);
  await ctx.close();
}
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
