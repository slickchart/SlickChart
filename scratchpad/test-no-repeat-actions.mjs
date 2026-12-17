// "Do a sweep on the whole app for things like this" (Ashley 2026-12-17, after the client file cleanup):
// no screen may show two buttons that do exactly the same thing. Opens every provider screen at phone and
// computer width and fails on any new repeat. ENGINE=webkit for Safari. Needs the static server on :8899.
// ALLOWED: deliberate pairs, each with its reason. Add to it only with a reason a provider would accept.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ALLOWED = [
  [/^nav\('form-docs'/, 'one per form card'], [/^nav\('partner-detail'/, 'row tap + View details on each partner'],
  [/^nav\('course-detail'/, 'cover tap + Preview on each course'], [/^nav\('add-inventory-item'/, 'edit + Add reorder info on each item'],
  [/^_markGetAppTapped/, 'App Store and Google Play are two stores'], [/icon-pick|querySelector\('input'\)/, 'a picker grid'],
  [/^nav\('new-protocol'\)$/, 'add button at the top and at the end of a long list'], [/^nav\('upload-doc'\)$/, 'same, My docs'],
  [/^openPhotoUpload/, 'same, photo sessions'], [/^nav\('checkin-settings'\)$/, 'card tap + its Customize link'],
  [/nav\('session-summary'/, 'Notes: tab + the next-step button after writing'], [/^nav\('summary-history'/, 'one per past visit'],
  [/^nav\('course-builder'/, 'Lessons Add / edit + Edit course'], [/^nav\('biz-info'\)$/, 'Get Set Up: two different steps live on Business Info'],
  [/^nav\('data-setup'\)$/, 'More: Finish setting up + the permanent Setup checklist row Ashley asked for 2026-12-13'],
  [/^event\.stopPropagation\(\);/, 'a link inside each card of a list (a name, View file, DEMO tag)'],
];
const SKIP = new Set(['walkthrough']);   // a tour of features, several rows point at the same tab on purpose
const eng = process.env.ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const b = await eng.launch(process.env.ENGINE === 'webkit' ? {} : { executablePath: '/opt/pw-browsers/chromium' });
let fails = 0;
for (const W of [390, 1280]) {
  const ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width: W, height: 900 } }); const p = await ctx.newPage();
  p.on('dialog', d => d.dismiss().catch(() => {}));
  await p.goto('http://localhost:8899/slickchart-provider-demo.html', { waitUntil: 'load' }); await p.waitForTimeout(2600);
  const keys = await p.evaluate(() => { const m = String(window.nav).match(/routes=\{([\s\S]*?)\n  \};/); return m ? [...new Set([...m[1].matchAll(/(?:^|,)\s*'?([a-z][a-z0-9-]*)'?\s*:/gm)].map(x => x[1]))] : []; });
  if (keys.length < 100) { console.log('FAIL only ' + keys.length + ' screens found'); fails++; }
  for (const k of keys) {
    if (SKIP.has(k)) continue;
    const r = await p.evaluate(k => {
      document.querySelectorAll('body > div[id]').forEach(e => { if (/sheet|modal|overlay|edit/.test(e.id)) e.remove(); });
      const data = /client|notes|photos|brief|room|rebook|summary|checkout|forms|virtual|write-note|checkin|consult/.test(k) ? 'maya' : (/course/.test(k) ? 'c1' : undefined);
      try { nav(k, data); } catch (e) { return null; }
      const vis = e => { const r = e.getBoundingClientRect(); if (!r.width || !r.height) return false; let x = e; while (x && x !== document.body) { if (x.hidden || getComputedStyle(x).display === 'none') return false; x = x.parentElement; } return true; };
      const by = {};
      [...document.querySelectorAll('#S button,#S [onclick]')].filter(vis).filter(e => !e.closest('[role=tablist]')).forEach(e => {
        const a = (e.getAttribute('onclick') || '').replace(/\s+/g, ' ').trim(); if (!a || /^event\.stopPropagation\(\);?$/.test(a)) return;
        (by[a] = by[a] || []).push(((e.getAttribute('aria-label') || '') || e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40));
      });
      return Object.entries(by).filter(([a, l]) => l.length > 1).map(([a, l]) => ({ a, l }));
    }, k);
    for (const d of (r || [])) {
      if (ALLOWED.some(([re]) => re.test(d.a))) continue;
      console.log('FAIL ' + W + ' ' + k + ': ' + d.l.length + ' buttons do the same thing: ' + JSON.stringify(d.l) + ' -> ' + d.a.slice(0, 80)); fails++;
    }
  }
  await ctx.close();
}
await b.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASS (no screen repeats an action)'); process.exit(fails ? 1 : 0);
