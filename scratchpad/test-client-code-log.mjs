// 2026-12-06: a client on the iPhone app went round "I'm a client" -> code screen three times in 13 minutes
// and never got in; nothing told the hourly watch why, and the code screen never said what to do when no
// code comes (a code only goes to an email the provider has on file, and the reply never says which).
// Requires: the code screen says to check spam / ask the provider which email they have, and the launch
// log records sent / refused (with the reason) / ok, with no email in it. Phone, iPad, computer.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import http from 'http'; import fs from 'fs'; import path from 'path';
const ROOT = process.env.ROOT || new URL('../slickchart-vercel/', import.meta.url).pathname;
const PORT = 8000 + Math.floor(Math.random() * 900);
const srv = http.createServer((q, s) => { const p = decodeURIComponent(q.url.split('?')[0]); const f = path.join(ROOT, p); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.statusCode = 404; return s.end(); } s.setHeader('content-type', /\.html$/.test(f) ? 'text/html' : 'application/octet-stream'); s.end(fs.readFileSync(f)); }).listen(PORT);
const isChromium = process.env.PW_ENGINE !== 'webkit';
const browser = await (isChromium ? pw.chromium : pw.webkit).launch(isChromium ? { executablePath: '/opt/pw-browsers/chromium' } : {});
const fail = []; const errs = [];
const SIZES = { phone: { width: 390, height: 844 }, ipad: { width: 1032, height: 1376 }, computer: { width: 1440, height: 900 } };
for (const [name, vp] of Object.entries(SIZES)) {
  const page = await (await browser.newContext({ viewport: vp, serviceWorkers: 'block', hasTouch: name !== 'computer' })).newPage();
  page.on('pageerror', e => errs.push(String(e.message).slice(0, 200)));
  let tries = 0;
  await page.route('**/api/**', r => { const u = r.request().url();
    if (u.includes('cloud-status')) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"enabled":true}' });
    if (u.includes('/api/client-code')) { const b = JSON.parse(r.request().postData() || '{}');
      if (!b.code) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"message":"If that email is on file..."}' });
      tries++; return r.fulfill({ status: 200, contentType: 'application/json', body: tries < 2 ? '{"ok":false,"error":"That code has expired — request a new one."}' : '{"ok":true,"token":"tok123"}' }); }
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
  await page.route(/^(?!http:\/\/localhost:\d+).*/, r => r.abort());
  await page.route(/\/(client|slickchart-space)(\/|\?|$)/, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>care space</p>' }));
  await page.goto('http://localhost:' + PORT + '/slickchart.html', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof _setLoginMode === 'function', null, { timeout: 15000 });
  await page.evaluate(() => { window._alOn = () => true; window._alSend = () => {}; localStorage.removeItem('scnat_log'); });
  await page.evaluate(() => _setLoginMode('client')); await page.waitForSelector('#client-email');
  await page.fill('#client-email', 'cara@ex.com'); await page.click('text=Email me a sign-in code');
  await page.waitForSelector('#client-code', { timeout: 5000 });
  const help = await page.evaluate(() => { const h = document.getElementById('client-code-help'); if (!h) return null; const r = h.getBoundingClientRect(); return { txt: h.textContent, vis: r.width > 0 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1 }; });
  if (!help || !/spam/i.test(help.txt) || !/which email/i.test(help.txt)) fail.push(name + ': no help line on the code screen ' + JSON.stringify(help));
  else if (!help.vis) fail.push(name + ': help line off screen');
  await page.screenshot({ path: '/tmp/claude-0/cc-' + (isChromium ? 'chromium' : 'webkit') + '-' + name + '.png' }).catch(() => {});
  await page.fill('#client-code', '111111'); await page.click('text=Open my care space'); await page.waitForTimeout(500);
  const m1 = await page.evaluate(() => document.getElementById('client-code-msg').textContent);
  if (!/expired/.test(m1)) fail.push(name + ': refusal not shown: ' + m1);
  await page.fill('#client-code', '222222'); await page.click('text=Open my care space'); await page.waitForTimeout(500); const landed = page.url(); if (!/client|space/.test(landed)) fail.push(name + ': did not open the care space: ' + landed);
  const log = await page.evaluate(() => JSON.parse(localStorage.getItem('scnat_log') || '[]').map(e => e.e + (e.d ? ':' + e.d : '')));
  const want = ['client-code:sent', 'client-code-refused:verify: That code has expired', 'client-code-ok'];
  let i = 0; for (const l of log) if (i < want.length && l.startsWith(want[i])) i++;
  if (i !== want.length) fail.push(name + ': log missing ' + want[i] + ' in ' + JSON.stringify(log));
  if (log.some(l => /cara@|ex\.com/.test(l))) fail.push(name + ': email in the log');
  await page.context().close();
}
console.log(fail.length ? 'FAIL\n' + fail.join('\n') : 'PASS (code screen says what to do when no code comes; sent / refused with reason / ok logged, no email; phone, iPad, computer)', errs.length ? '\npage errors: ' + errs.join(' | ') : '');
await browser.close(); srv.close(); process.exit(fail.length || errs.length ? 1 : 0);
