#!/usr/bin/env node
// CI: the deploy build's iPhone code pieces (scripts/build-app-split.cjs, 2026-12-30) must add up to EXACTLY
// the one code file, and the page must still carry the one-file fallback and the service worker's lists.
// Runs the real build step on a copy (--force --out=<tmp>); slickchart.html in the repo is not touched.
// The browser side (opens from pieces, only changed pieces download, fallbacks, offline) is
// scratchpad/test-code-parts.mjs in WebKit and Chromium.
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'code-parts-'));
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const log = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build-app-split.cjs'), '--force', '--out=' + out], { cwd: ROOT }).toString();
ok(/iPhone pieces/.test(log), 'the build made iPhone pieces (' + (log.match(/\d+ iPhone pieces/) || ['none: ' + log.trim()])[0] + ')');
const sh = fs.readFileSync(path.join(out, 'slickchart.html'), 'utf8');
const full = (sh.match(/<!--sc-code-full <script src="\/(assets\/app-[a-f0-9]+\.js)"><\/script> -->/) || [])[1];
const list = (sh.match(/<!--sc-code-parts ([^>]*?) -->/) || [])[1];
const P = JSON.parse((sh.match(/,P=(\[[^\]]*\]),N=/) || [, 'null'])[1]);
const N = +((sh.match(/,N=(\d+),/) || [])[1]);
ok(full && fs.existsSync(path.join(out, full)), 'the one-file fallback is named in the page and exists');
ok(Array.isArray(P) && P.length >= 8 && P.length <= 80, 'piece count is sane (' + (P && P.length) + ')');
ok(list && P && list.split(' ').join(',') === P.map(h => '/assets/app-' + h + '.js').join(','), "the service worker's list names the same pieces in the same order");
if (full && P) {
  const box = {}; for (const h of P) { const f = path.join(out, 'assets', 'app-' + h + '.js'); if (!fs.existsSync(f)) { ok(false, 'piece missing ' + h); continue; } new Function('self', fs.readFileSync(f, 'utf8'))({ __scP: box }); }
  const joined = P.map(h => box[h]).join('');
  const one = fs.readFileSync(path.join(out, full), 'utf8').replace(/\n\/\/# sourceMappingURL=[^\n]*\n$/, '');
  ok(joined === one, 'the pieces joined are exactly the one file (' + joined.length + ' chars)');
  ok(joined.length === N, 'the length the page checks matches');
  ok(/^window\.__scMain=1;/.test(joined), 'the code still starts with the boot marker');
}
ok(!/<script>\s*\nwindow\.__scMain=1/.test(sh), 'the big inline script left the page');
ok(/document\.write\('<script src="'\+F\+'"><\\\/script>'\)/.test(sh), 'the loader can fall back to the one file');
fs.rmSync(out, { recursive: true, force: true });
console.log(bad ? '\n' + bad + ' problem(s)' : '\ncode pieces ok'); process.exit(bad ? 1 : 0);
