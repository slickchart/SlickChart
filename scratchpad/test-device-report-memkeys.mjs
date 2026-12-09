// The device report names the saved items a full phone is holding only in memory (2026-12-08: two
// devices reported "1 item held only in memory" with nothing saying which one).
//   (serve slickchart-vercel on PORT, default 8899)  node scratchpad/test-device-report-memkeys.mjs   [ENGINE=webkit]
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs'; import os from 'os'; import path from 'path'; import { pathToFileURL } from 'url';
// The server keeps only the fields lib/device-report.js lists, so the proof is what SURVIVES it (CLAUDE.md §1g).
const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../slickchart-vercel');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devrep-')); fs.mkdirSync(tmp + '/lib');
fs.copyFileSync(SRC + '/lib/device-report.js', tmp + '/lib/device-report.js'); fs.writeFileSync(tmp + '/lib/db.js', 'export function sql(){throw new Error("no db");}');
const { cleanReport } = await import(pathToFileURL(tmp + '/lib/device-report.js'));
const PORT = process.env.PORT || 8899;
const eng = process.env.ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const b = await eng.launch(process.env.ENGINE === 'webkit' ? {} : { executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
let fail = 0; const ok = (c, m, d) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c ? '' : '  :: ' + JSON.stringify(d))); if (!c) fail++; };
for (const [label, w, h] of [['phone', 390, 844], ['computer', 1280, 800]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let sent = null;
  await p.route('**/api/**', r => { if (/device-report/.test(r.request().url())) sent = JSON.parse(r.request().postData() || '{}'); r.fulfill({ status: 401, contentType: 'application/json', body: '{}' }); });
  await p.goto('http://localhost:' + PORT + '/slickchart.html'); await p.waitForTimeout(5000);
  await p.evaluate(async () => {
    Cloud.token = 't'; _devRepAt = 0;
    Cloud._mem['sc_room_draft_c_8f3k2j9x'] = '{"a":1}'; Cloud._mem['sc_inventory'] = '[]';
    Cloud._offloaded['sc_clients'] = true; Cloud._mem['sc_clients'] = '{}';      // offloaded: not "held only in memory"
    await _sendDeviceReport();
  });
  const r = (sent && sent.report) || {};
  ok(r.memOnly === 2, label + ': two items held only in memory', r.memOnly);
  ok(/sc_room_draft_(c_)?…/.test(r.memKeys || '') && /(^|,)sc_inventory(,|$)/.test(r.memKeys || ''), label + ': the report names them', r.memKeys);
  ok(!/8f3k2j9x/.test(r.memKeys || '') && !/sc_clients/.test(r.memKeys || ''), label + ': client id masked, offloaded items left out', r.memKeys);
  ok(typeof r.storageKB === 'number', label + ': settings box size is reported', r.storageKB);
  const kept = cleanReport(r);
  ok(kept.memKeys === r.memKeys && kept.memOnly === 2 && kept.storageKB === r.storageKB, label + ': the server keeps the names, count and size', kept);
  ok('idbWhy' in kept && typeof kept.idbOff === 'boolean', label + ': the server keeps why storage failed', kept);
  ok(!errs.length, label + ': no page errors', errs);
}
await b.close();
console.log(fail ? fail + ' FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
