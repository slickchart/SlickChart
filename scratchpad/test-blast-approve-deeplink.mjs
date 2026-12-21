// Tapping the "Approve an email to N providers?" notification on her phone opens the approval page,
// and nothing else in a push can make the app open another address (2026-12-21).
//   node scratchpad/test-blast-approve-deeplink.mjs   (bash scratchpad/run-in-safari.sh ... for WebKit)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import http from 'http'; import fs from 'fs'; import path from 'path';
const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../slickchart-vercel');
const html = fs.readFileSync(path.join(SRC, 'slickchart.html'));
const srv = http.createServer((q, r) => { if (q.url.startsWith('/slickchart')) { r.setHeader('Content-Type', 'text/html'); r.end(html); } else if (q.url.startsWith('/api/admin/provider-email-approve')) { r.setHeader('Content-Type', 'text/html'); r.end('<h1 id=ap>APPROVAL PAGE</h1>'); } else { r.setHeader('Content-Type', 'application/json'); r.end('{}'); } }).listen(0);
const port = srv.address().port;
const exe = process.env.CHROME_EXE || '';
const browser = await pw.chromium.launch(exe ? { executablePath: exe } : {});
const page = await browser.newPage();
await page.route('**/sw.js', r => r.abort());
await page.goto('http://localhost:' + port + '/slickchart', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => typeof _pushLinkFromData === 'function' && typeof _queueDeepLink === 'function');
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const good = '/api/admin/provider-email-approve?id=abcDEF123&k=' + 'x'.repeat(32);
const res = await page.evaluate(([good]) => ({
  good: _pushLinkFromData({ kind: 'blast-approve', url: good, itemId: 'abcDEF123' }),
  evil1: _pushLinkFromData({ kind: 'blast-approve', url: 'https://evil.test/api/admin/provider-email-approve?id=a&k=b' }),
  evil2: _pushLinkFromData({ kind: 'blast-approve', url: '/slickchart?x=1' }),
  evil3: _pushLinkFromData({ kind: 'blast-approve', url: good + '&then=https://evil.test' }),
  news: _pushLinkFromData({ kind: 'news' })
}), [good]);
ok(res.good && res.good.url === good, 'approval push keeps its link');
ok(!(res.evil1 && res.evil1.url) && !(res.evil2 && res.evil2.url) && !(res.evil3 && res.evil3.url), 'any other address in a push is ignored');
ok(res.news && res.news.kind === 'news' && !res.news.url, 'other pushes unchanged');
await Promise.all([page.waitForURL(/provider-email-approve/, { timeout: 8000 }).catch(() => {}), page.evaluate(([good]) => _queueDeepLink(_pushLinkFromData({ kind: 'blast-approve', url: good })), [good])]);
ok(/provider-email-approve\?id=abcDEF123&k=x{32}$/.test(page.url()), 'tapping it opens the approval page (' + page.url().replace(/k=.*/, 'k=…') + ')');
await browser.close(); srv.close();
console.log(fail ? fail + ' FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
