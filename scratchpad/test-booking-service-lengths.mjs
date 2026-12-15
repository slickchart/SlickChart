// 2026-12-15 (Christa: "For appt times I don't see a 75min option"). The service time box offers
// every 15 min to 4 hours, "Other length" takes any minutes 5-480, and a length not in the list
// still shows as itself (not "Default"). Routed, no local server. Phone width, no errors.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs';
const ROOT = new URL('../slickchart-vercel/', import.meta.url).pathname;
const eng = process.env.SC_ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const b = await eng.launch();
const res = [];
const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'block' });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.addInitScript(() => { localStorage.setItem('sc_token', 'T'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_hide_sample', '1'); });
await p.route('http://sc.test/**', async r => {
  const u = new URL(r.request().url());
  if (u.pathname.startsWith('/api/')) return r.fulfill({ status: 200, contentType: 'application/json', body: u.pathname.includes('cloud-status') ? '{"enabled":true}' : '{"ok":true,"data":{},"clients":[],"events":[]}' });
  const f = ROOT + u.pathname.slice(1);
  if (fs.existsSync(f) && fs.statSync(f).isFile()) return r.fulfill({ status: 200, body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : undefined });
  return r.fulfill({ status: 404, body: '' });
});
await p.goto('http://sc.test/slickchart.html'); await p.waitForTimeout(7000);
await p.evaluate(() => { bookCfg.on = true; bookCfg.services = [{ name: 'Glow facial', mins: 60 }, { name: 'Odd one', mins: 50 }]; saveBookCfg(); nav('booking-link'); });
await p.waitForTimeout(800);
const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('sc_booking_page') || '{}').services);
const sel = 'select[aria-label^="How long Glow facial"]';
const opts = await p.$$eval(sel, s => [...s[0].options].map(o => o.textContent));
res.push(['75 min is offered (1 hr 15 min)', opts.includes('1 hr 15 min'), opts.join(', ')]);
res.push(['Other length is offered', opts.some(o => /Other length/.test(o))]);
await p.selectOption(sel, '75'); await p.waitForTimeout(300);
res.push(['picking 1 hr 15 min saves 75', (await saved())[0].mins === 75]);
res.push(['the box still shows 1 hr 15 min after redraw', await p.$eval(sel, s => s.options[s.selectedIndex].textContent) === '1 hr 15 min']);
const odd = await p.$eval('select[aria-label^="How long Odd one"]', s => s.options[s.selectedIndex].textContent);
res.push(['a length not in the list (50) shows as itself, not Default', odd === '50 min', odd]);
await p.selectOption(sel, '-1'); await p.waitForTimeout(300);
res.push(['Other length opens a box', !!(await p.$('#input-sheet'))]);
await p.fill('#_is-input', '95'); await p.click('#_is-ok'); await p.waitForTimeout(400);
res.push(['typing 95 saves 95', (await saved())[0].mins === 95]);
res.push(['and shows 1 hr 35 min', await p.$eval(sel, s => s.options[s.selectedIndex].textContent) === '1 hr 35 min']);
await p.selectOption(sel, '-1'); await p.waitForTimeout(300);
await p.fill('#_is-input', '9000'); await p.click('#_is-ok'); await p.waitForTimeout(400);
res.push(['a silly number is ignored (stays 95)', (await saved())[0].mins === 95]);
await p.selectOption(sel, '0'); await p.waitForTimeout(300);
res.push(['Default clears it', !('mins' in (await saved())[0])]);
res.push(['no sideways scroll at phone width', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)]);
res.push(['no page errors', errs.length === 0, errs.join(' | ')]);
let bad = 0; for (const [n, ok, d] of res) { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok || !d ? '' : '  :: ' + d)); if (!ok) bad++; }
await b.close(); process.exit(bad ? 1 : 0);
