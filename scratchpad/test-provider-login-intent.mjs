// A provider whose browser once opened a client link (her own test client) was sent to that care
// space every time she opened /slickchart, and the client page has no way back. On 2026-12-04 Maddie
// followed Stripe's "Update payment method" link (slickchart.app?referer=failed_payment), tapped
// Log in, and landed in a client account with no sign-out, so she could not update her card.
// ?login=1 (homepage Log in links, the failed-payment link) must always reach the provider sign-in.
//   node scratchpad/test-provider-login-intent.mjs   (bash scratchpad/run-in-safari.sh ... for WebKit)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import http from 'http'; import fs from 'fs'; import path from 'path';
const ROOT = [new URL('../slickchart-vercel/', import.meta.url).pathname, new URL('../../slickchart-vercel/', import.meta.url).pathname].find(d => fs.existsSync(d));
const PORT = 8000 + Math.floor(Math.random() * 900);
const srv = http.createServer((q, s) => {
  const p = decodeURIComponent(q.url.split('?')[0]);
  let f = p === '/' ? path.join(ROOT, 'index.html') : p === '/slickchart' ? path.join(ROOT, 'slickchart.html') : (p === '/client' || p.startsWith('/client/')) ? path.join(ROOT, 'slickchart-client.html') : path.join(ROOT, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.statusCode = 404; return s.end(); }
  s.setHeader('content-type', /\.html$/.test(f) ? 'text/html' : /\.js$/.test(f) ? 'text/javascript' : 'application/octet-stream'); s.end(fs.readFileSync(f));
}).listen(PORT);
const engine = process.env.PW_ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const EXE = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const b = await engine.launch(process.env.PW_ENGINE !== 'webkit' && fs.existsSync(EXE) ? { executablePath: EXE } : {});
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const BASE = 'http://localhost:' + PORT;
async function open(url, seed, after) {
  const ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.route('**/api/**', r => r.request().url().includes('cloud-status')
    ? r.fulfill({ status: 200, contentType: 'application/json', body: '{"enabled":true}' })
    : r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }));
  await p.route(/googletagmanager|facebook|connect\.facebook|analytics/, r => r.abort());
  await p.addInitScript(seed => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); for (const k in seed) localStorage.setItem(k, seed[k]); } }, seed);
  await p.goto(BASE + url).catch(() => {});
  if (after) await after(p);
  await p.waitForFunction(() => !!document.getElementById('login-screen') || /\/client/.test(location.pathname), null, { timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(800);
  const res = { url: p.url(), screen: await p.evaluate(() => { const l = document.getElementById('login-screen'); return l ? l.innerText.replace(/\s+/g, ' ').slice(0, 160) : ''; }).catch(() => '') };
  await ctx.close(); return res;
}
const CLIENT = { sc_client_token: 'ctok-own-test-client' };
let r = await open('/slickchart?login=1', CLIENT);
ok(/\/slickchart$/.test(r.url) && /Log in/i.test(r.screen), 'client link saved on this browser + ?login=1: provider sign-in, param stripped: ' + r.url + ' | ' + r.screen);
r = await open('/?referer=failed_payment', CLIENT);
ok(/\/slickchart$/.test(r.url) && /Log in/i.test(r.screen), 'Stripe "Update payment method" link: straight to provider sign-in: ' + r.url);
r = await open('/', CLIENT, async p => { await p.waitForSelector('a.nav-login'); await Promise.all([p.waitForNavigation().catch(() => {}), p.click('a.nav-login')]); });
ok(/\/slickchart$/.test(r.url) && /Log in/i.test(r.screen), 'homepage "Log in" reaches the provider sign-in, not the care space: ' + r.url);
r = await open('/', {});
ok(/\/$/.test(r.url), 'homepage without the failed-payment link stays the homepage: ' + r.url);
r = await open('/slickchart?login=1', { sc_login_email: 'p@x.com' });
ok(/Log in/i.test(r.screen), 'a returning provider with ?login=1 still gets sign-in');
r = await open('/slickchart', CLIENT);
ok(/\/client$/.test(r.url), 'a client opening the app address with no ?login still goes to their care space: ' + r.url);
await b.close(); srv.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
