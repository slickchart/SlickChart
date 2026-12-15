// 2026-12-15: the provider's add-on editor on Settings > Booking link (+ Add-ons per service). Saves name,
// price and extra time (No extra time = 0) into sc_booking_page, dedupes, drops blank rows, removes,
// shows "N add-ons · change", Cancel keeps nothing, phone width, no errors. Routed, no local server.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs';
const ROOT = new URL('../slickchart-vercel/', import.meta.url).pathname;
const eng = process.env.SC_ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const b = await eng.launch(); const res = [];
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
await p.evaluate(() => { bookCfg.on = true; bookCfg.services = [{ name: 'Glow facial', mins: 60 }, { name: 'Brow tidy', mins: 30 }]; saveBookCfg(); nav('booking-link'); });
await p.waitForTimeout(800);
const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('sc_booking_page') || '{}').services);
res.push(['each service has + Add-ons', (await p.$$('text=+ Add-ons')).length === 2]);
await p.click('text=+ Add-ons >> nth=0'); await p.waitForTimeout(200);
res.push(['the editor opens with one empty row', (await p.$$('#addon-sheet .ao-row')).length === 1]);
await p.fill('.ao-name >> nth=0', 'Dermaplaning'); await p.fill('.ao-price >> nth=0', '$25'); await p.selectOption('.ao-mins >> nth=0', '15');
await p.click('#ao-more'); await p.fill('.ao-name >> nth=1', 'Take-home serum'); await p.fill('.ao-price >> nth=1', '40');
await p.click('#ao-more'); await p.fill('.ao-name >> nth=2', 'dermaplaning');
await p.click('#ao-more');   // a blank row
res.push(['no sideways scroll with the editor open', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)]);
await p.screenshot({ path: '/tmp/claude-0/booking-addons-editor.png' });
await p.click('#ao-ok'); await p.waitForTimeout(400);
let s = await saved();
res.push(['saved: names, prices, minutes, No extra time as 0, duplicate and blank dropped', JSON.stringify(s[0].adds) === JSON.stringify([{ name: 'Dermaplaning', mins: 15, price: 25 }, { name: 'Take-home serum', mins: 0, price: 40 }]), JSON.stringify(s[0].adds)]);
res.push(['the row says 2 add-ons · change', /2 add-ons · change/.test(await p.evaluate(() => document.body.innerText))]);
res.push(['the other service is untouched', !s[1].adds]);
await p.click('text=2 add-ons · change'); await p.waitForTimeout(200);
res.push(['reopening shows what was saved', await p.inputValue('.ao-name >> nth=1') === 'Take-home serum' && await p.inputValue('.ao-mins >> nth=0') === '15']);
await p.click('.ao-del >> nth=0'); await p.click('#ao-cancel'); await p.waitForTimeout(300);
res.push(['Cancel keeps it as it was', (await saved())[0].adds.length === 2]);
await p.click('text=2 add-ons · change'); await p.waitForTimeout(200);
await p.click('.ao-del >> nth=0'); await p.click('#ao-ok'); await p.waitForTimeout(300);
s = await saved();
res.push(['removing one saves the rest', s[0].adds.length === 1 && s[0].adds[0].name === 'Take-home serum', JSON.stringify(s[0].adds)]);
await p.click('text=1 add-on · change'); await p.waitForTimeout(200);
await p.click('.ao-del >> nth=0'); await p.click('#ao-ok'); await p.waitForTimeout(300);
res.push(['removing the last one clears add-ons', !('adds' in (await saved())[0]) && (await p.$$('text=+ Add-ons')).length === 2]);
res.push(['no page errors', !errs.length, errs.join('|')]);
await b.close();
let bad = 0; for (const [n, v, d] of res) { console.log((v ? 'PASS ' : 'FAIL ') + n + (v ? '' : ' :: ' + (d || ''))); if (!v) bad++; }
process.exit(bad ? 1 : 0);
