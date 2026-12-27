// Recover clients -> Earlier copies -> Put back, for note drafts and visit summaries (2026-12-27).
// Those two only ADD back what is missing (lib/kv-history.js restoreVersion), so the screen says so:
// the dialog asks "Add back what is missing?", and the toast says how many came back or that
// nothing was missing. Every other library keeps its old wording.
//   python3 -m http.server 8899   (from slickchart-vercel/)     node scratchpad/test-recover-addback-ui.mjs
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENG = process.env.PW_ENGINE || process.env.ENGINE || 'chromium';
const results = []; const check = (n, p, d) => results.push({ name: n, pass: !!p, detail: d || '' });
const browser = ENG === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
const page = await ctx.newPage(); const errs = [];
page.on('pageerror', e => errs.push(String(e && e.message || e)));
await page.addInitScript(() => { try { localStorage.setItem('sc_token', 'TESTTOKEN'); localStorage.setItem('sc_onboarded', '1'); } catch (e) {} });
await page.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"data":{},"clients":[],"events":[]}' }));
await page.route('**/api/cloud-status*', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"enabled":true}' }));
let posted = [], reply = { ok: true, key: 'sc_note_drafts', items: 2, added: 1 };
await page.route('**/api/admin/client-recover*', r => {
  const req = r.request();
  if (req.method() === 'POST') { try { posted.push(JSON.parse(req.postData() || '{}')); } catch (e) {} return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reply) }); }
  return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STATE) });
});
const STATE = { ok: true, provider: { email: 'p@example.com', name: 'P' }, clients: [], counts: { rosterIds: 0 }, ghosts: [], nestedUnder: {},
  libraries: {}, typed: { roster: [], noteDrafts: [] }, kv: {}, deletedRecordIds: [], verdict: { line: 'x', safe: [] },
  photos: { onServer: 0, bytes: 0, indexNames: 0, orphanBytes: [], missingBytes: [], byClient: {} },
  history: [
    { id: 71, k: 'sc_note_drafts', bytes: 267, items: 1, reason: 'shrink', saved_at: '2026-12-27T02:49:00.000Z' },
    { id: 72, k: 'sc_forms', bytes: 900, items: 4, reason: 'daily', saved_at: '2026-12-27T02:00:00.000Z' }
  ] };
await page.goto('http://localhost:8899/slickchart.html', { waitUntil: 'load' });
await page.waitForTimeout(2600);
await page.evaluate(st => { _recoverState = st; _recoverPick = {}; nav('client-recover'); renderClientRecover(); }, STATE);
await page.waitForTimeout(400);
const btns = page.locator('button', { hasText: 'Put back' });
check('both earlier copies show a Put back button', await btns.count() >= 2, String(await btns.count()));
const openFor = async k => page.evaluate(k => { const b = [...document.querySelectorAll('button')].find(x => /Put back/.test(x.textContent) && (x.getAttribute('onclick') || '').includes("'" + k + "'")); if (b) b.click(); return !!b; }, k);
// note drafts
check('the note drafts copy has its own button', await openFor('sc_note_drafts'));
await page.waitForTimeout(300);
let t = await page.locator('#_cf-title').textContent().catch(() => ''), b = await page.locator('#_cf-body').textContent().catch(() => '');
check('note drafts: the dialog asks to add back what is missing', t === 'Add back what is missing?', t);
check('note drafts: it says what is there now stays as it is', /stays exactly as it is/.test(b) && /deleted stay deleted/.test(b), b);
await page.click('#_cf-ok'); await page.waitForTimeout(500);
check('it sends this copy\'s id for this provider', posted.length === 1 && posted[0].restoreVersionId === 71 && posted[0].email === 'p@example.com', JSON.stringify(posted));
let toast = await page.locator('#pro-toast').textContent().catch(() => '');
check('the toast says how many came back', /Added back 1/.test(toast), toast);
// nothing missing
reply = { ok: true, key: 'sc_note_drafts', items: 1, added: 0, nothingMissing: true };
await page.evaluate(st => { _recoverState = st; renderClientRecover(); }, STATE); await page.waitForTimeout(200);
await openFor('sc_note_drafts'); await page.waitForTimeout(300); await page.click('#_cf-ok'); await page.waitForTimeout(500);
toast = await page.locator('#pro-toast').textContent().catch(() => '');
check('nothing missing: the toast says nothing changed', /Nothing was missing/.test(toast), toast);
// other library: old wording
reply = { ok: true, key: 'sc_forms', items: 4 };
await page.evaluate(st => { _recoverState = st; renderClientRecover(); }, STATE); await page.waitForTimeout(200);
await openFor('sc_forms'); await page.waitForTimeout(300);
t = await page.locator('#_cf-title').textContent().catch(() => '');
check('other libraries keep the old question', t === 'Go back to this copy?', t);
await page.click('#_cf-ok'); await page.waitForTimeout(500);
toast = await page.locator('#pro-toast').textContent().catch(() => '');
check('other libraries keep the old toast', /Put back . 4 items/.test(toast), toast);
check('no page errors', errs.length === 0, errs.join(' | '));
for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name + (r.pass ? '' : '  — ' + r.detail));
const n = results.filter(r => r.pass).length; console.log('\n' + n + '/' + results.length + ' passed');
await browser.close(); process.exit(n === results.length ? 0 : 1);
