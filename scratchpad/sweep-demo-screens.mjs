// Every screen of the public provider demo, opened the way a visitor would, looking for dead ends
// (2026-12-27, Ashley: "make sure all the demos are updated too and let's automate this process").
// Your website said "Sign in to set up your website." in the demo for twelve days after it shipped,
// because nothing ever opened it there. This opens EVERY screen in the app's own screen list (read from
// slickchart.html, so a new screen is swept automatically) at phone and computer width, in Chromium
// (and WebKit with SC_WEBKIT=1), and fails on a screen that only says "sign in", is blank, or throws.
//
//   node scripts/build-demo.cjs   (from slickchart-vercel/, so the demo is current)
//   node scratchpad/sweep-demo-screens.mjs
//
// Run by the Monday "What's new" run (/mnt/project-files/whats-new/weekly-task.md, step 9), and by hand
// after adding a screen. A screen that truly needs an account goes in ACCOUNT_ONLY with the reason.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pw from '/opt/node22/lib/node_modules/playwright/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.join(here, '..', 'slickchart-vercel');
const src = fs.readFileSync(path.join(app, 'slickchart.html'), 'utf8');

// The screen list: the object that maps a screen name to its render function in nav().
const at = src.indexOf("'appt-reminders':renderApptReminders");
if (at < 0) { console.error('sweep-demo-screens: could not find the screen list in slickchart.html'); process.exit(2); }
let a = at, depth = 0;
for (; a > 0; a--) { const c = src[a]; if (c === '}') depth++; else if (c === '{') { if (depth === 0) break; depth--; } }
let b = at; depth = 0;
for (; b < src.length; b++) { const c = src[b]; if (c === '{') depth++; else if (c === '}') { if (depth === 0) break; depth--; } }
const block = src.slice(a + 1, b);
// Screens that draw on their own (no item to open). Screens that need an item (`()=>renderX(data)`)
// are opened from their list screens, which this sweep covers.
const screens = [...new Set([...block.matchAll(/(?:^|[,{\s])'?([a-z][a-z0-9-]*)'?\s*:\s*render[A-Z]\w*\s*(?=[,\n}])/g)].map(m => m[1]))];
if (screens.length < 40) { console.error('sweep-demo-screens: only ' + screens.length + ' screens found; the list parser is out of date'); process.exit(2); }

// Screens that are about the account itself: there is no sample version of a login or a bill.
const ACCOUNT_ONLY = {
  'account-email': 'changing the login email needs a login',
  'password-security': 'sessions and password need a login',
  'subscription-billing': 'billing is the real Stripe account',
  'feedback-inbox': 'founder-only',
  'beta-stats': 'founder-only',
  'recover-clients': 'founder-only',
  'square-sync': 'connecting Square needs a login (Square OAuth)'
};
const DEAD = /\b(sign in to|log in to|please log in|log in first|sign in first)\b|couldn.t load|something went wrong/i;

const engines = [['chromium', pw.chromium]];
if (process.env.SC_WEBKIT) engines.push(['webkit', pw.webkit]);
const problems = [];
for (const [ename, eng] of engines) {
  const br = await eng.launch();
  for (const [w, h] of [[390, 844], [1280, 900]]) {
    const ctx = await br.newContext({ viewport: { width: w, height: h } });
    const p = await ctx.newPage();
    let errs = [];
    p.on('pageerror', e => { const m = String(e && e.message || e); if (!/access control checks/.test(m)) errs.push(m.slice(0, 160)); });   // WebKit refuses fetch from file:// (a test artifact; the app catches it)
    await p.route('**/api/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
    await p.route(/^https?:\/\/(?!cdn\.jsdelivr|fonts\.g)/, r => r.abort());
    await p.goto('file://' + (process.env.SC_DEMO_FILE || path.join(app, 'slickchart-provider-demo.html')));
    await p.waitForTimeout(3500);
    for (const s of screens) {
      if (ACCOUNT_ONLY[s]) continue;
      errs = [];
      const r = await p.evaluate(s => { try { document.querySelectorAll('.ov,[id$="-ov"]').forEach(x => x.remove()); nav(s); return ''; } catch (e) { return String(e && e.message || e); } }, s);
      await p.waitForTimeout(450);
      const text = await p.evaluate(() => { const el = document.getElementById('sc') || document.querySelector('.content') || document.body; return (el.innerText || '').trim(); });
      const body = text.replace(/Live demo[\s\S]*?Reset demo/, '').trim();
      const why = r ? 'nav threw: ' + r : DEAD.test(body) && body.length < 400 ? 'dead end: "' + (body.match(DEAD) || [''])[0] + '"' : body.length < 20 ? 'blank screen' : errs.length ? 'error: ' + errs[0] : '';
      if (why) problems.push(`${ename} ${w}px  ${s}: ${why}`);
    }
    await ctx.close();
  }
  await br.close();
}
console.log(`swept ${screens.length} screens (${Object.keys(ACCOUNT_ONLY).length} account-only skipped) x 2 widths x ${engines.length} engine(s)`);
if (problems.length) { console.log('DEMO PROBLEMS:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log('demo: every screen opens with something to see');
