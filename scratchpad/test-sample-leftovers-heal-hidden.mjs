// The live shape that did NOT clear on 2026-12-18 (founder detail view, Ashley's own account): the
// account once tapped "Remove sample data" (sc_hide_sample=1), the three sample clients still sit in the
// SAVED client list and as live server rows, their old delete records are OLDER than a put-back record
// (sc_undeleted_clients) written in October, so the put-back wins and they stay. The cleanup must:
// record a delete NEWER than the put-back, drop them from the saved list and the account copy, retire
// the server rows (/api/clients deletedIds), keep every real client, and settle on a second boot.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENGINE = process.env.SC_ENGINE || 'chromium';
const CONTROL = !!process.env.PAGE;   // PAGE=<older build's file> must FAIL (proves the test sees the bug)
const results = []; const check = (n, p, d) => results.push({ name: n, pass: !!p, detail: d || '' });
const browser = ENGINE === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
const page = await browser.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
const pushed = [];
const OLD_DEL = 1789407669465, PUT_BACK = 1792554028303;
await page.addInitScript(({ OLD_DEL, PUT_BACK, CONTROL }) => {
  try {
    if (localStorage.getItem('__seeded')) return; localStorage.setItem('__seeded', '1');
    localStorage.setItem('sc_token', 'TESTTOKEN'); localStorage.setItem('sc_onboarded', '1');
    localStorage.setItem('sc_hide_sample', '1');
    localStorage.setItem('sc_clients', JSON.stringify({
      maya: { name: 'Sample M', email: 'maya.r@example.com', phone: '(510) 555-0142' },
      priya: { name: 'Sample P', email: 'priya.p@example.com' },
      sophie: { name: 'Sample S', email: 'sophie.t@example.com' },
      c_real: { name: 'Rosa Real', email: 'rosa@realmail.com', phone: '(415) 555-1234' },
      c_two: { name: 'Lena Two', email: 'lena@realmail.com' } }));
    localStorage.setItem('sc_deleted_clients', JSON.stringify({ maya: OLD_DEL, priya: OLD_DEL, sophie: OLD_DEL, c_gone: OLD_DEL }));
    localStorage.setItem('sc_undeleted_clients', JSON.stringify({ maya: PUT_BACK, priya: PUT_BACK, sophie: PUT_BACK }));
    localStorage.setItem('sc_bizinfo', JSON.stringify({ name: 'Her Studio', phone: '(415) 222-3333' }));
  } catch (e) {}
}, { OLD_DEL, PUT_BACK, CONTROL });
// Recorded from every request, not inside the route: WebKit sometimes lets a PUT past page.route (it then
// reaches the static server, 501) although the app sent it, and what matters is what the app SENT.
page.on('request', req => { try { if (/\/api\//.test(req.url())) { const b = req.postData(); if (b) pushed.push(req.url() + ' ' + b); } } catch (e) {} });
await page.route('**/api/**', async r => {
  const req = r.request();
  return r.fulfill({ status: 200, contentType: 'application/json', body: req.url().includes('cloud-status') ? '{"enabled":true}' : '{"ok":true,"data":{},"clients":[],"events":[]}' });
});
await page.goto('http://localhost:8899/' + (process.env.PAGE || 'slickchart.html'), { waitUntil: 'load' });
await page.waitForTimeout(6000);
const read = () => page.evaluate(() => {
  const J = k => { try { return JSON.parse((typeof _lsGet === 'function' ? _lsGet(k) : localStorage.getItem(k)) || 'null'); } catch (e) { return null; } };
  return { cl: Object.keys(CL).sort(), stored: Object.keys(J('sc_clients') || {}).sort(), del: J('sc_deleted_clients') || {}, und: J('sc_undeleted_clients') || {}, healed: J('sc_sample_healed') };
});
const r = await read();
check('the sample clients are off the screen', !['maya', 'priya', 'sophie'].some(x => r.cl.includes(x)), JSON.stringify(r.cl));
check('the sample clients are off the SAVED list', JSON.stringify(r.stored) === '["c_real","c_two"]', JSON.stringify(r.stored));
check('every real client stays', r.cl.includes('c_real') && r.cl.includes('c_two'), JSON.stringify(r.cl));
check('the new delete record is newer than the October put-back', ['maya', 'priya', 'sophie'].every(x => +r.del[x] > PUT_BACK), JSON.stringify(r.del));
check('an unrelated old delete record is untouched', r.del.c_gone === OLD_DEL, String(r.del.c_gone));
const up = pushed.join('\n');
const delCall = pushed.filter(p => /\/api\/clients/.test(p) && /deletedIds/.test(p)).join(' ');
check('the server rows are retired (deletedIds for all three)', ['maya', 'priya', 'sophie'].every(x => delCall.includes('"' + x + '"')), delCall.slice(0, 200));
check('no real client is sent for deletion', !/c_real|c_two/.test(delCall), delCall.slice(0, 200));
const lastList = pushed.filter(p => /c_real/.test(p) && /c_two/.test(p)).slice(-1)[0] || '';
check('the account copy of the client list goes up without them', lastList && !/example\.com/.test(lastList), lastList.slice(0, 160));
const storeList = pushed.filter(p => /\/api\/store/.test(p) && /"sc_clients"/.test(p)).slice(-1)[0] || '';
check('the synced client list (account store) goes up without them', storeList && /c_real/.test(storeList) && !/example\.com/.test(storeList), storeList.slice(0, 120));
check('the cleanup recorded it (rows swept once)', r.healed && r.healed.clients === 3 && r.healed.rows === 1, JSON.stringify(r.healed));
// A second boot: nothing more to do, no second round of server deletes.
pushed.length = 0;
await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(6000);
const r2 = await read();
check('second boot: still gone, real clients still there', !['maya', 'priya', 'sophie'].some(x => r2.cl.includes(x)) && r2.cl.includes('c_real') && r2.cl.includes('c_two'), JSON.stringify(r2.cl));
check('second boot settles (no further server deletes)', !pushed.some(p => /deletedIds/.test(p)), pushed.filter(p => /deletedIds/.test(p)).join(' ').slice(0, 200));
// A sample id she made her own (her client's details typed over it) is never retired.
const own = await page.evaluate(() => { localStorage.removeItem('sc_sample_healed'); CL.sophie = { name: 'Her Sophie', email: 'sophie.k@realmail.com', phone: '(925) 555-7777' }; const before = (JSON.parse(localStorage.getItem('sc_deleted_clients') || '{}') || {}).sophie; const d = _healSampleLeftovers(); const after = (JSON.parse(localStorage.getItem('sc_deleted_clients') || '{}') || {}).sophie; return { kept: !!CL.sophie, same: before === after, d }; });
check('a sample id she turned into her own client is not retired', own.kept && own.same, JSON.stringify(own));
check('no page errors', errs.length === 0, errs.join(' | '));
await browser.close();
let bad = 0; for (const x of results) { if (!x.pass) bad++; console.log((x.pass ? 'PASS ' : 'FAIL ') + x.name + (x.detail !== '' ? '  — ' + String(x.detail).slice(0, 300) : '')); }
console.log(`\n[${ENGINE}${CONTROL ? ' CONTROL' : ''}] ${results.length - bad}/${results.length} passed`); process.exit(bad ? 1 : 0);
