// iPhone code pieces (2026-12-30): the deploy build cuts the app code into pieces that keep their names when
// unchanged; Safari's engine loads the pieces and runs them joined as one script, other browsers the one file.
// Builds two real deploys (VERCEL=1 scripts/build-app-split.cjs) a small edit apart and checks, in WebKit
// and Chromium: the app opens, which way the code came, how much downloads after the update, the fallbacks
// (a missing piece, the off switch), and the service worker opening offline from the saved pieces.
// Run: node scratchpad/test-code-parts.mjs  (WebKit from PLAYWRIGHT_BROWSERS_PATH=/tmp/pw-webkit)
import fs from 'fs'; import path from 'path'; import http from 'http'; import zlib from 'zlib'; import crypto from 'crypto'; import { execSync } from 'child_process';
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const SRC = path.resolve(new URL('../slickchart-vercel', import.meta.url).pathname);
const results = []; const check = (n, p, d) => { results.push({ n, p: !!p }); console.log((p ? 'PASS ' : 'FAIL ') + n + (d !== undefined ? '  — ' + String(d).slice(0, 220) : '')); };
function build(dir, edit) {
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  let html = fs.readFileSync(path.join(SRC, 'slickchart.html'), 'utf8');
  if (edit) { html = html.replace('window.__scMain=1;', 'window.__scMain=1;window.__scEditB=1;'); html = html.replace(/const APP_BUILD='[^']+';/, "const APP_BUILD='test-b';"); }
  fs.writeFileSync(path.join(dir, 'slickchart.html'), html);
  for (const f of ['sw.js', 'manifest.webmanifest', 'icon-192.png', 'apple-touch-icon.png']) if (fs.existsSync(path.join(SRC, f))) fs.copyFileSync(path.join(SRC, f), path.join(dir, f));
  fs.cpSync(path.join(SRC, 'assets', 'fonts'), path.join(dir, 'assets', 'fonts'), { recursive: true });
  fs.copyFileSync(path.join(SRC, 'scripts', 'build-app-split.cjs'), path.join(dir, 'scripts', 'build-app-split.cjs'));
  fs.symlinkSync(path.join(SRC, 'node_modules'), path.join(dir, 'node_modules'));
  return execSync('node scripts/build-app-split.cjs', { cwd: dir, env: { ...process.env, VERCEL: '1' } }).toString();
}
const A = '/tmp/code-parts-A', B = '/tmp/code-parts-B';
const logA = build(A, false), logB = build(B, true);
check('the deploy build makes the pieces', /iPhone pieces/.test(logA) && /minified/.test(logA), logA.split('\n')[0]);
// Same code, both ways: the pieces joined are exactly the one file's code.
{ const sh = fs.readFileSync(path.join(A, 'slickchart.html'), 'utf8'); const full = sh.match(/<!--sc-code-full <script src="\/(assets\/app-[a-f0-9]+\.js)">/)[1];
  const P = JSON.parse(sh.match(/P=(\[[^\]]*\])/)[1]); const box = {}; const self = { __scP: box };
  for (const h of P) new Function('self', fs.readFileSync(path.join(A, 'assets', 'app-' + h + '.js'), 'utf8'))(self);
  const joined = P.map(h => self.__scP[h]).join(''); const one = fs.readFileSync(path.join(A, full), 'utf8').replace(/\n\/\/# sourceMappingURL=[^\n]*\n$/, '');
  check('the pieces joined are exactly the one file', joined === one, P.length + ' pieces, ' + joined.length + ' chars');
  const shB = fs.readFileSync(path.join(B, 'slickchart.html'), 'utf8'); const PB = JSON.parse(shB.match(/P=(\[[^\]]*\])/)[1]);
  const same = PB.filter(h => P.includes(h)).length; check('a small edit renames only the piece it is in', PB.length - same <= 2, (PB.length - same) + ' of ' + PB.length + ' renamed');
}
let root = A; const hits = []; const blocked = new Set(); const cacheZ = new Map();
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]); hits.push(u);
  if (blocked.has(u)) { res.writeHead(404); return res.end(); }
  // The API is answered here, not with Playwright routing: routing turns the browser's HTTP cache off, and
  // the cache is the whole point of this test.
  if (u.startsWith('/api/')) { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); return res.end(u.includes('cloud-status') ? '{"enabled":true}' : '{"ok":true,"data":{},"clients":[]}'); }
  const f = path.join(root, u === '/' ? '/slickchart.html' : u);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  const key = f + fs.statSync(f).mtimeMs; let z = cacheZ.get(key); if (!z) { const raw = fs.readFileSync(f); z = { raw, br: zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } }), et: '"' + crypto.createHash('md5').update(raw).digest('hex') + '"' }; cacheZ.set(key, z); }
  const ext = path.extname(f); const h = { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png' })[ext] || 'application/octet-stream', ETag: z.et, 'Cache-Control': /^\/assets\//.test(u) ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate' };
  if (req.headers['if-none-match'] === z.et) { res.writeHead(304, h); return res.end(); }
  if (/br/.test(req.headers['accept-encoding'] || '')) { h['Content-Encoding'] = 'br'; res.writeHead(200, h); return res.end(z.br); }
  res.writeHead(200, h); res.end(z.raw);
}).listen(0); await new Promise(r => srv.once('listening', r));
const URL0 = 'http://localhost:' + srv.address().port + '/slickchart.html';
const appHits = () => hits.filter(u => /^\/assets\/app-[a-f0-9]+\.js$/.test(u));
async function open(ctx, label) {
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e && e.message || e)));
  const t0 = Date.now(); await p.goto(URL0).catch(e => errs.push('goto ' + e.message));
  const ok = await p.waitForFunction(() => /Good (morning|afternoon|evening)/.test((document.getElementById('S') || {}).innerText || ''), null, { timeout: 20000 }).then(() => true).catch(() => false);
  const st = await p.evaluate(() => ({ code: window.__scCode, main: window.__scMain, edit: !!window.__scEditB, build: typeof APP_BUILD !== 'undefined' ? APP_BUILD : null, nav: typeof nav, fail: !!document.getElementById('sc-boot-fail'), parts: window.__scP })).catch(e => ({ err: e.message }));
  return { p, ok, st, errs, ms: Date.now() - t0 };
}
async function ctxFor(engine, opts = {}) {
  // A persistent profile, like a phone: WebKit's throwaway contexts keep no HTTP cache between pages.
  const exe = engine === 'chromium' && fs.existsSync('/opt/pw-browsers/chromium-1243/chrome-linux64/chrome') ? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' : undefined;
  const ctx = await pw[engine].launchPersistentContext(fs.mkdtempSync('/tmp/code-parts-prof-'), { executablePath: exe, viewport: { width: 390, height: 844 }, serviceWorkers: opts.sw ? 'allow' : 'block', userAgent: opts.ua });
  const b = { close: () => ctx.close() };
  await ctx.addInitScript((off) => { localStorage.setItem('sc_token', 'TESTTOKEN'); localStorage.setItem('sc_onboarded', '1'); if (off) localStorage.setItem('sc_code_parts_off', '1'); }, !!opts.off);
  return { b, ctx };
}
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
// 1. iPhone app (WebKit, no service worker, like the native app): pieces, then an update.
{ root = A; hits.length = 0; const { b, ctx } = await ctxFor('webkit', { ua: IPHONE });
  let r = await open(ctx); const n1 = appHits().length;
  check('iPhone: the app opens from the pieces', r.ok && r.st.code === 'parts' && r.st.main === 1 && r.st.nav === 'function' && !r.st.fail && !r.errs.length, JSON.stringify(r.st) + ' ' + r.errs.join(' | ') + ' ' + r.ms + 'ms');
  check('iPhone: the pieces are let go after joining', r.st.parts === null);
  await r.p.close(); hits.length = 0; r = await open(ctx); const n2 = appHits().length;
  check('iPhone: second open downloads no code', r.ok && n2 === 0, n1 + ' code files first open, ' + n2 + ' second');
  await r.p.close(); root = B; hits.length = 0; r = await open(ctx); const n3 = appHits().length;
  check('iPhone after an update: the new code runs', r.ok && r.st.edit && r.st.build === 'test-b' && r.st.code === 'parts', JSON.stringify(r.st));
  check('iPhone after an update: only the changed pieces download', n3 >= 1 && n3 <= 2, n3 + ' of ' + n1 + ' code files downloaded: ' + appHits().join(' '));
  const line = await r.p.evaluate(() => { try { let got = ''; window._alAdd = function (e, d) { if (e === 'boot-ms') got = d; }; _logBootTimes._did = 0; _logBootTimes(); return got; } catch (e) { return 'err ' + e.message; } });
  check('iPhone: the launch log says how much code came over the network', /js \d+ parts (1|2)\/\d+/.test(line), line);
  // Time to Home, saved code, pieces vs one file (no CPU throttling in WebKit: a rough guard, not a benchmark).
  const t = { parts: [], full: [] };
  for (let i = 0; i < 3; i++) { await r.p.close(); r = await open(ctx); t.parts.push(r.ms); }
  await r.p.evaluate(() => localStorage.setItem('sc_code_parts_off', '1')); await r.p.close(); r = await open(ctx);
  for (let i = 0; i < 3; i++) { await r.p.close(); r = await open(ctx); t.full.push(r.ms); }
  const med = a => a.slice().sort((x, y) => x - y)[1];
  check('iPhone: opening from saved pieces is not slower than the one file', med(t.parts) <= med(t.full) * 1.25 + 60, 'pieces ' + t.parts.join('/') + ' ms, one file ' + t.full.join('/') + ' ms');
  await b.close(); }
// 2. A piece cannot download: falls back to the one file and still opens.
{ root = A; hits.length = 0; const P = JSON.parse(fs.readFileSync(path.join(A, 'slickchart.html'), 'utf8').match(/P=(\[[^\]]*\])/)[1]); blocked.add('/assets/app-' + P[P.length >> 1] + '.js');
  const { b, ctx } = await ctxFor('webkit', { ua: IPHONE }); const r = await open(ctx);
  check('a piece that fails to download: opens from the one file instead', r.ok && r.st.code === 'full-missing' && r.st.main === 1 && !r.st.fail && r.st.parts === null, JSON.stringify(r.st) + ' ' + r.errs.join(' | '));
  blocked.clear(); await b.close(); }
// 3. The off switch, and Mac Safari's UA.
{ root = A; hits.length = 0; const { b, ctx } = await ctxFor('webkit', { ua: IPHONE, off: true }); const r = await open(ctx);
  check('off switch: one file', r.ok && r.st.code === 'full' && appHits().length === 1, JSON.stringify(r.st)); await b.close(); }
{ root = A; hits.length = 0; const { b, ctx } = await ctxFor('webkit'); const r = await open(ctx);
  check('Mac Safari (WebKit default UA): pieces', r.ok && r.st.code === 'parts', JSON.stringify(r.st) + ' ' + r.errs.join(' | ')); await b.close(); }
// 4. Chrome / Android keep the one file.
for (const ua of [undefined, 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36']) {
  root = A; hits.length = 0; const { b, ctx } = await ctxFor('chromium', { ua }); const r = await open(ctx);
  check('Chrome' + (ua ? ' (Android)' : '') + ': one file, opens', r.ok && r.st.code === 'full' && appHits().length === 1 && r.st.main === 1 && !r.errs.length, JSON.stringify(r.st) + ' ' + appHits().length + ' ' + r.errs.join(' | '));
  await b.close(); }
// 5. Safari with the service worker: saved pieces open the app with no signal.
{ root = A; hits.length = 0; const { b, ctx } = await ctxFor('webkit', { sw: true });
  let r = await open(ctx); await r.p.waitForTimeout(2500); await r.p.reload(); await r.p.waitForTimeout(2500);
  const saved = await r.p.evaluate(async () => { let n = 0; for (const k of await caches.keys()) for (const q of await (await caches.open(k)).keys()) if (/\/assets\/app-/.test(q.url)) n++; return n; });
  await ctx.setOffline(true); await r.p.reload().catch(() => {});
  const off = await r.p.waitForFunction(() => /Good (morning|afternoon|evening)/.test((document.getElementById('S') || {}).innerText || ''), null, { timeout: 15000 }).then(() => true).catch(() => false);
  const code = await r.p.evaluate(() => window.__scCode).catch(() => null);
  check('Safari with the service worker: opens with no signal from the saved pieces', off && code === 'parts', saved + ' code files saved, code=' + code);
  await ctx.setOffline(false); await b.close(); }
srv.close();
const bad = results.filter(x => !x.p).length; console.log(`\n${results.length - bad}/${results.length} passed`); process.exit(bad ? 1 : 0);
