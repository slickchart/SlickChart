// 2026-12-17 wrong-studio reminder: an early account whose saved Business info is still the old demo
// studio. On load the provider app must clear those values (name, address, phone, email, site...) and
// keep everything real; a real account is untouched; and boot writes nothing (no sc_bizinfo upload).
//   node scratchpad/test-demo-bizinfo-scrub.mjs            (WebKit)   PW_ENGINE=chromium node ...
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import http from 'http'; import fs from 'fs'; import path from 'path';
const ROOT = new URL('../slickchart-vercel/', import.meta.url).pathname;
const PORT = 8000 + Math.floor(Math.random() * 900);
const srv = http.createServer((q, s) => { const p = decodeURIComponent(q.url.split('?')[0]); const f = p === '/slickchart' ? path.join(ROOT, 'slickchart.html') : path.join(ROOT, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.statusCode = 404; return s.end(); }
  s.setHeader('content-type', /\.html$/.test(f) ? 'text/html' : /\.js$/.test(f) ? 'text/javascript' : /\.css$/.test(f) ? 'text/css' : 'application/octet-stream'); s.end(fs.readFileSync(f)); }).listen(PORT);
const engine = process.env.PW_ENGINE === 'chromium' ? pw.chromium : pw.webkit;
const browser = await engine.launch(process.env.PW_ENGINE === 'chromium' ? { executablePath: '/opt/pw-browsers/chromium' } : {});
let pass = 0, fail = 0; const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' — ' + JSON.stringify(d))); ok ? pass++ : fail++; };
const DEMO = { name: 'Glowing Skin Studio', ownerName: 'Crystal nguyen', email: 'jessica@glowingskinstudio.com', phone: '(510) 882-4401', address: '2810 Telegraph Ave', city: 'Oakland', state: 'CA', zip: '94609', license: 'LE123456', website: 'glowingskinstudio.com', instagram: '@glowingskinstudio' };
const REAL = { name: 'Oak Skin Co', ownerName: 'Jess Park', email: 'jess@oakskin.test', phone: '(510) 555-0101', address: '5 Grand Ave', city: 'Oakland', state: 'CA', zip: '94610', license: 'E-7788', website: 'oakskin.test', instagram: '@oakskin' };
async function boot(biz, wsname) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: 'block' });
  const page = await ctx.newPage(); const errs = []; const ups = [];
  page.on('pageerror', e => errs.push(String(e && e.message || e).slice(0, 200)));
  page.on('dialog', d => d.dismiss().catch(() => {}));
  const seed = { sc_onboarded: '1', sc_professions: JSON.stringify(['esthetician']), sc_bizinfo: JSON.stringify(biz), sc_wsname: wsname };
  await page.addInitScript(([s]) => { try { localStorage.setItem('sc_token', 'T'); localStorage.setItem('sc_login_email', 'p@x.test'); localStorage.setItem('sc_hide_sample', '1'); for (const k in s) localStorage.setItem(k, s[k]); } catch (e) {} }, [seed]);
  await page.route('**/api/**', r => { const u = r.request().url(), m = r.request().method();
    if (m !== 'GET' && /\/api\/store/.test(u)) { const b = r.request().postData() || ''; if (/sc_bizinfo|sc_wsname/.test(b)) ups.push(b.slice(0, 300)); }
    if (u.includes('cloud-status')) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"enabled":true}' });
    if (u.includes('/api/store') && m === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: seed }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); });
  await page.goto(`http://localhost:${PORT}/slickchart`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof bizInfo !== 'undefined' && typeof Cloud !== 'undefined' && !Cloud._booting, null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const st = await page.evaluate(() => ({ biz: JSON.parse(JSON.stringify(bizInfo)), ws: workspace.name }));
  await ctx.close(); return { st, errs, ups };
}
const d = await boot(DEMO, 'Glowing Skin Studio');
const demoLeft = Object.entries(d.st.biz).filter(([k, v]) => typeof v === 'string' && /glowing|telegraph|882-4401|LE123456|oakland|^CA$|94609/i.test(v));
check('demo account: no demo value left in Business info', demoLeft.length === 0, demoLeft);
check('demo account: her own name kept', d.st.biz.ownerName === 'Crystal nguyen', d.st.biz.ownerName);
check('demo account: workspace not named after the demo studio', !/glowing/i.test(d.st.ws || ''), d.st.ws);
check('demo account: loading writes nothing (no Business info upload on boot)', d.ups.length === 0, d.ups);
check('demo account: no page errors', d.errs.length === 0, d.errs);
const r = await boot(REAL, 'Oak Skin Co');
check('real account (also in Oakland): every field exactly as saved', Object.keys(REAL).every(k => r.st.biz[k] === REAL[k]) && r.st.ws === 'Oak Skin Co', [r.st.biz, r.st.ws]);
check('real account: no page errors', r.errs.length === 0, r.errs);
await browser.close(); srv.close();
console.log('\n' + pass + '/' + (pass + fail) + ' passed'); process.exit(fail ? 1 : 0);
