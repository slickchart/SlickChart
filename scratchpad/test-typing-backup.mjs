// Every text box keeps what was typed on this device, saved or not, and offers to put it back
// (slickchart.html _tj*, 2026-12-27, Ashley: "the whole app should track progress on everything
// whether saved or not"). Real app, real listeners; the fields live in a small screen added to it.
//   python3 -m http.server 8899   (from slickchart-vercel/)     node scratchpad/test-typing-backup.mjs
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENG = process.env.PW_ENGINE || process.env.ENGINE || 'chromium';
const W = Number(process.env.TJ_W || 390);
const results = []; const check = (n, p, d) => results.push({ name: n, pass: !!p, detail: d || '' });
const browser = ENG === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
const ctx = await browser.newContext({ viewport: { width: W, height: 844 }, serviceWorkers: 'block' });
const page = await ctx.newPage(); const errs = [];
page.on('pageerror', e => errs.push(String(e && e.message || e)));
await page.addInitScript(() => { try { localStorage.setItem('sc_token', 'TESTTOKEN'); localStorage.setItem('sc_onboarded', '1'); } catch (e) {} });
await page.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"data":{},"clients":[],"events":[]}' }));
await page.route('**/api/cloud-status*', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"enabled":true}' }));
const URL = 'http://localhost:8899/slickchart.html';
await page.goto(URL, { waitUntil: 'load' }); await page.waitForTimeout(2500);
// A screen with every kind of box, drawn the way the app draws one (innerHTML into #main).
const draw = (vals) => page.evaluate(v => {
  v = v || {};
  _tjScreen = 'tjtest'; _tjCtx = '';
  let m = document.getElementById('tjhost'); if (m) m.remove();
  m = document.createElement('div'); m.id = 'tjhost'; document.body.appendChild(m);
  m.innerHTML = '<div id="tjt"><textarea id="tj-note"></textarea><input id="tj-title" type="text" placeholder="Title">'
    + '<input id="tj-pw" type="password"><input id="tj-search" type="text" placeholder="Search clients">'
    + '<textarea placeholder="Write the email you want to send"></textarea>'
    + '<button id="tj-save">Save</button><button id="tj-cancel">Cancel</button></div>';
  if (v.note != null) document.getElementById('tj-note').value = v.note;
}, vals);
const bars = () => page.evaluate(() => [...document.querySelectorAll('.tj-bar')].map(b => b.previousElementSibling && (b.previousElementSibling.id || b.previousElementSibling.placeholder)));
const store = () => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('sc_typing_backup') || 'null'); } catch (e) { return 'bad'; } });
await draw(); await page.waitForTimeout(400);
await page.fill('#tj-note', 'Client mentioned new retinol use, avoid peel next visit');
await page.fill('#tj-title', 'Retinol note');
await page.fill('#tj-pw', 'hunter2'); await page.fill('#tj-search', 'jenny');
await page.fill('textarea[placeholder^="Write the email"]', 'Hi Jen, see you Friday');
await page.waitForTimeout(700);
let st = await store(); const keys = st && st.e ? Object.keys(st.e) : [];
check('what was typed is kept on the device', keys.some(k => k.endsWith('|tj-note')) && keys.some(k => k.endsWith('|tj-title')), JSON.stringify(keys));
check('a long text box whose prompt mentions email is still kept', keys.some(k => /Write the email/.test(k)), JSON.stringify(keys));
check('passwords and search boxes are never kept', !JSON.stringify(st).includes('hunter2') && !JSON.stringify(st).includes('jenny'), JSON.stringify(st));
check('nothing is marked saved while typing', keys.every(k => st.e[k].s === 0), JSON.stringify(st));
check('it is device-only: never synced to the account', await page.evaluate(() => _syncable('sc_typing_backup') === false));
// The app is closed and opened again, and the screen comes back empty.
await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(2500);
await draw(); await page.waitForTimeout(700);
let b = await bars();
check('after closing the app, an empty box offers its unsaved text back', b.includes('tj-note') && b.includes('tj-title'), JSON.stringify(b));
check('the offer shows when and what, never fills it in on its own', await page.evaluate(() => document.getElementById('tj-note').value === '' && /not saved/.test(document.querySelector('.tj-bar').textContent)));
// Put it back: the text returns and the app's own save sees an input event.
const fired = await page.evaluate(() => { let n = 0; const el = document.getElementById('tj-note'); el.addEventListener('input', () => n++); window._tjFired = () => n; return true; });
await page.evaluate(() => { const b = document.getElementById('tj-note').nextElementSibling; b.querySelector('.tj-put').click(); });
await page.waitForTimeout(200);
check('Put it back restores the text and tells the screen it changed', await page.evaluate(() => document.getElementById('tj-note').value.startsWith('Client mentioned new retinol') && window._tjFired() >= 1));
// Not now hides it for this session.
await page.evaluate(() => { const b = document.getElementById('tj-title').nextElementSibling; b.querySelector('.tj-no').click(); });
await draw(); await page.waitForTimeout(700);
b = await bars();
check('Not now stops offering it again this session', !b.includes('tj-title'), JSON.stringify(b));
// Save: the boxes beside the Save button count as saved, no offer after.
await page.fill('#tj-note', 'Saved version of the note'); await page.waitForTimeout(100);
await page.click('#tj-save'); await page.waitForTimeout(600);
st = await store();
const nk = Object.keys(st.e).find(k => k.endsWith('|tj-note'));
check('tapping Save marks the text beside it as saved', st.e[nk].s === 1 && st.e[nk].v === 'Saved version of the note', JSON.stringify(st.e[nk]));
await draw(); await page.waitForTimeout(700);
check('a saved text is not offered back', !(await bars()).includes('tj-note'));
// Cancel leaves it unsaved.
await page.fill('#tj-note', 'Typed then cancelled'); await page.waitForTimeout(100);
await page.click('#tj-cancel'); await page.waitForTimeout(600);
await draw(); await page.waitForTimeout(700);
check('after Cancel, the text is still offered back', (await bars()).includes('tj-note'));
// The app shows the same text again (it was saved its own way): no offer, marked saved.
await draw({ note: 'Typed then cancelled' }); await page.waitForTimeout(700);
st = await store();
check('when the app shows the same text again it counts as saved', !(await bars()).includes('tj-note') && st.e[nk].s === 1, JSON.stringify(st.e[nk]));
// A box that opens with OTHER text in it is left alone.
await page.fill('#tj-note', 'An unsaved third version'); await page.waitForTimeout(600);
await draw({ note: 'Different saved text' }); await page.waitForTimeout(700);
check('a box that opens with other text is never offered over', !(await bars()).includes('tj-note'));
// Clearing a box on purpose records the clear.
await draw(); await page.waitForTimeout(700);
await page.evaluate(() => { const b = document.getElementById('tj-note').nextElementSibling; if (b && b.classList.contains('tj-bar')) b.remove(); });
await page.fill('#tj-note', 'x'); await page.fill('#tj-note', ''); await page.waitForTimeout(600);
await draw(); await page.waitForTimeout(700);
check('a box she emptied herself is not offered back', !(await bars()).includes('tj-note'));
// Each client keeps its own: the same box on another client's screen does not offer this one's text.
await page.evaluate(() => { _tjScreen = 'client'; _tjCtx = 'c1'; });
await page.evaluate(() => { document.getElementById('tjhost').innerHTML = '<textarea id="tj-cl"></textarea>'; });
await page.waitForTimeout(400); await page.fill('#tj-cl', 'For client one only'); await page.waitForTimeout(600);
await page.evaluate(() => { _tjScreen = 'client'; _tjCtx = 'c2'; document.getElementById('tjhost').innerHTML = '<textarea id="tj-cl"></textarea>'; });
await page.waitForTimeout(700);
check('another client\'s screen never offers this client\'s text', (await bars()).length === 0, JSON.stringify(await bars()));
await page.evaluate(() => { _tjScreen = 'client'; _tjCtx = 'c1'; document.getElementById('tjhost').innerHTML = '<textarea id="tj-cl"></textarea>'; });
await page.waitForTimeout(700);
check('the right client\'s screen does', (await bars()).includes('tj-cl'), JSON.stringify(await bars()));
// Real screens, empty backup: nothing extra appears, nothing breaks.
await page.evaluate(() => { localStorage.removeItem('sc_typing_backup'); _tjMem = null; const h = document.getElementById('tjhost'); if (h) h.remove(); });
for (const s of ['home', 'clients', 'messages', 'forms', 'account', 'more']) { await page.evaluate(s => { try { nav(s); } catch (e) {} }, s); await page.waitForTimeout(500); }
check('real screens with nothing unsaved show no offers', (await bars()).length === 0);
check('the device report counts unsaved text, never the text', await page.evaluate(() => { const s = _tjStats(); return typeof s.n === 'number' && typeof s.c === 'number'; }));
check('no page errors', errs.length === 0, errs.join(' | '));
for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name + (r.pass ? '' : '  — ' + r.detail));
const n = results.filter(r => r.pass).length; console.log('\n' + n + '/' + results.length + ' passed');
await browser.close(); process.exit(n === results.length ? 0 : 1);
