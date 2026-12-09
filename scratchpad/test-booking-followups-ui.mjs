// 2026-12-08: the booking link screen lets her write what a service includes and set its follow-up
// visits. Routed, no local server. Checks: both editors save into sc_booking_page, follow-up summary
// shows on the row, removing the follow-up service clears the follow-up, phone width, no errors.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs';
const ROOT = new URL('../slickchart-vercel/', import.meta.url).pathname;
const b = await pw.chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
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
await p.evaluate(() => { _consultSlug = 'ib'; bookCfg.on = true; bookCfg.services = [{ name: 'Consult bundle (3 visits)', mins: 60 }, { name: 'Follow-up consult', mins: 30 }]; saveBookCfg(); nav('booking-link'); });
await p.waitForTimeout(800);
if (process.env.DBG) { console.log(errs, await p.evaluate(() => document.getElementById('tt').innerText + ' :: ' + document.body.innerText.slice(0, 1500))); }
const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('sc_booking_page') || '{}').services);
// description
await p.click('text=+ What it includes >> nth=0'); await p.waitForTimeout(200);
await p.fill('#_is-input', 'A 60 minute video call.\nThen two 30 minute check-ins.');
await p.press('#_is-input', 'Enter'); // Enter adds a line in a multi-line box, it does not save
res.push(['Enter in the description box does not close it', !!(await p.$('#input-sheet'))]);
await p.click('#_is-ok'); await p.waitForTimeout(400);
let s = await saved();
res.push(['description saved with its line break', /video call\.\nThen two 30 minute check-ins\.\n?$/.test(s[0].desc || ''), JSON.stringify(s[0])]);
res.push(['description shows on the row', /Then two 30 minute check-ins/.test(await p.evaluate(() => document.body.innerText))]);
// follow-ups
await p.click('text=+ Follow-up visits >> nth=0'); await p.waitForTimeout(200);
await p.selectOption('#fu-n', '2'); await p.selectOption('#fu-svc', 'Follow-up consult'); await p.selectOption('#fu-min', '6'); await p.selectOption('#fu-max', '4');
await p.check('#fu-only');
await p.click('#fu-ok'); await p.waitForTimeout(400);
s = await saved();
res.push(['"only as a follow-up" is saved on the follow-up service and shown on its row', s[1].fuOnly === true && !s[0].fuOnly && /Only as a follow-up/.test(await p.evaluate(() => document.body.innerText)), JSON.stringify(s)]);
res.push(['follow-ups saved, a backwards window is put the right way round', JSON.stringify(s[0].fu) === JSON.stringify({ n: 2, svc: 'Follow-up consult', minW: 4, maxW: 6 }), JSON.stringify(s[0].fu)]);
const body = await p.evaluate(() => document.body.innerText);
res.push(['the row says what it does', /2 follow-ups \(Follow-up consult\), 4 to 6 weeks apart/.test(body)]);
res.push(['no sideways scroll at phone width', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)]);
await p.screenshot({ path: '/tmp/claude-0/booking-link-fu.png', fullPage: true });
// "show it" turns it back off
await p.click('text=Only as a follow-up · show it'); await p.waitForTimeout(300);
res.push(['"show it" puts it back in the main list', !(await saved())[1].fuOnly]);
// None turns it off
await p.click('text=2 follow-ups (Follow-up consult), 4 to 6 weeks apart'); await p.waitForTimeout(200);
await p.selectOption('#fu-n', '0'); await p.click('#fu-ok'); await p.waitForTimeout(300);
res.push(['None turns follow-ups off', !(await saved())[0].fu]);
// removing the follow-up service clears the follow-up that pointed at it
await p.evaluate(() => { bookCfg.services[0].fu = { n: 2, svc: 'Follow-up consult', minW: 4, maxW: 6 }; saveBookCfg(); _bookSvcRemove(1); });
s = await saved();
res.push(['removing the follow-up service clears the follow-up', s.length === 1 && !s[0].fu, JSON.stringify(s)]);
// set up from the menu carries a menu description
await p.evaluate(() => { bookCfg.services = []; _svcMenu.length = 0; _svcMenu.push({ name: 'Glow facial', price: 90, desc: 'Cleanse, peel, mask.' }); _bookUseMenu(); });
s = await saved();
res.push(['"set them up here" keeps a menu description', s[0] && s[0].desc === 'Cleanse, peel, mask.', JSON.stringify(s)]);
// clearing a description removes it
await p.evaluate(() => _bookSvcDesc(0)); await p.waitForTimeout(200); await p.fill('#_is-input', ''); await p.click('#_is-ok'); await p.waitForTimeout(300);
res.push(['an empty description is removed', !(await saved())[0].desc]);
res.push(['no page errors', !errs.length, errs.join('|')]);
await b.close();
let all = true; for (const [n, v, d] of res) { console.log((v ? 'PASS ' : 'FAIL ') + n + (v ? '' : ' :: ' + (d || ''))); all = all && !!v; }
console.log(all ? 'ALL PASS' : 'FAILURES'); process.exit(all ? 0 : 1);
