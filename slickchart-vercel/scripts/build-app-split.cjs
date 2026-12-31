#!/usr/bin/env node
// DEPLOY-TIME ONLY. Moves the provider app's big inline <script> out of slickchart.html into
// assets/app-<hash>.js, so a phone can keep the COMPILED code between launches (browsers code-cache
// external scripts, not inline ones) and the file is cached as immutable. Measured on a 4x-throttled
// phone profile with a 300-client account (2026-10-15): repeat-launch "Home drawn" 1.2-2.7s -> 0.6s.
//
// slickchart.html in the repo is NOT changed: this runs only inside Vercel's build (VERCEL=1), on the
// build container's copy. Every test, sweep and build script keeps reading the single file as before.
// Fail-safe: any error leaves every file untouched and exits 0, so the deploy ships exactly what it
// would have shipped without this step.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const FORCE = process.argv.includes('--force');           // local dry runs write to an out dir instead
const OUT = (process.argv.find(a => a.startsWith('--out=')) || '').slice(6);
// iPhone code pieces (2026-12-30, "Make SlickChart load much faster"). Safari keeps no compiled copy of a
// script between launches, so on an iPhone the single content-hashed file only saves the download, and
// every nightly update changes its name, so 64% of iPhone opens fetched all ~670 KB again. The same code is
// also cut into ~125 pieces at points chosen BY THE CODE ITSELF (a rolling hash over the text, like rsync),
// so an edit only renames the piece or two around it. Measured on the last six real updates: an iPhone
// downloads 1-26% of the code instead of 100%. Each piece is a tiny script that stores its text; the last
// step joins them and runs the result as ONE script, so the app runs exactly the same text it runs today.
// Chrome/Android keep the single file (Chrome keeps the compiled copy, which pieces would lose).
const PART_BITS = 15, PART_MIN = 16000, PART_MAX = 160000;
const GEAR = (() => { const t = new Uint32Array(256); let x = 0x9e3779b9; for (let i = 0; i < 256; i++) { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; t[i] = x; } return t; })();
function cutParts(code) {
  const mask = (1 << PART_BITS) - 1, out = []; let st = 0, h = 0;
  for (let i = 0; i < code.length; i++) {
    h = ((h << 1) + GEAR[code.charCodeAt(i) & 255]) >>> 0; const len = i + 1 - st;
    if ((len >= PART_MIN && (h & mask) === 0) || len >= PART_MAX) { out.push(code.slice(st, i + 1)); st = i + 1; h = 0; }
  }
  if (st < code.length) out.push(code.slice(st));
  return out;
}
const jsStr = (s) => JSON.stringify(s).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
// Which devices take the pieces: anything on Safari's engine (every iPhone and iPad app or browser, as Apple
// requires WebKit there, and Mac Safari), not Chrome/Edge/Firefox/Electron on a computer, never Android. "sc_code_parts_off" in localStorage turns it off on one device.
function loaderTag(full, parts, len) {
  const P = JSON.stringify(parts.map(p => p.h));
  return '<!--sc-code-full <script src="/' + full + '"></script> -->\n<!--sc-code-parts ' + parts.map(p => '/' + p.rel).join(' ') + ' -->\n' +
    '<script>/* Loads the app code: pieces on Safari (only changed ones download after an update), one file elsewhere. Built by scripts/build-app-split.cjs. */\n' +
    '(function(){var F="/' + full + '",P=' + P + ',N=' + len + ',w=0;' +
    'try{var u=navigator.userAgent||"";w=/iPhone|iPad|iPod/.test(u)||(/Macintosh/.test(u)&&/AppleWebKit/.test(u)&&!/Chrome|Chromium|Edg|Firefox|Electron/.test(u));if(w&&localStorage.getItem("sc_code_parts_off"))w=0;}catch(e){w=0;}' +
    'function one(why){window.__scCode=why;window.__scP=null;document.write(\'<script src="\'+F+\'"><\\/script>\');}' +
    'if(!w||typeof document.write!=="function"){one("full");return;}' +
    'window.__scJoin=function(){var p=window.__scP||{},a=[],i,c,e,s;for(i=0;i<P.length;i++){if(typeof p[P[i]]!=="string"){one("full-missing");return;}a.push(p[P[i]]);}' +
    'c=a.join("");window.__scP=null;if(c.length!==N){one("full-length");return;}window.__scCode="parts";' +
    'e=document.createElement("script");e.text=c+"\\n//# sourceMappingURL="+F+".map\\n";s=document.currentScript;(s&&s.parentNode||document.body||document.head).appendChild(e);};' +
    'var h="";for(var i=0;i<P.length;i++)h+=\'<script src="/assets/app-\'+P[i]+\'.js"><\\/script>\';document.write(h+\'<script>window.__scJoin&&window.__scJoin()<\\/script>\');' +
    '})();</script>';
}
function minify(body) {
  try {
    const es = require('esbuild');
    const r = es.transformSync(body, { loader: 'js', minifyWhitespace: true, legalComments: 'none', target: 'esnext', sourcemap: 'external', sourcefile: 'slickchart.html' });
    if (!r || !r.code || r.code.length < body.length * 0.5) return null;   // implausible: ship the original
    return { code: r.code.replace(/\n+$/, ''), map: r.map };
  } catch (e) { console.log('[split] not minified: ' + (e && e.message)); return null; }
}
if (!process.env.VERCEL && !FORCE) { console.log('[split] not a Vercel build, nothing to do'); process.exit(0); }
try {
  const src = path.join(ROOT, 'slickchart.html');
  const html = fs.readFileSync(src, 'utf8');
  const re = /<script>([\s\S]*?)<\/script>/g; let m, last = 0, out = '', moved = 0; const files = [], tagLen = [];
  while ((m = re.exec(html))) {
    const body = m[1]; if (body.length < 50000) continue;
    // Smaller code file (2026-11-07): comments and indentation out, nothing else changed (no renaming,
    // no syntax rewrites). ~3.9 MB -> ~3.2 MB, brotli 768 KB -> 552 KB, and on a 4x-slowed phone the
    // first open after each update drew Home ~0.3 s sooner. A source map sits beside it so Safari's
    // inspector shows the real lines. If esbuild is missing or refuses, the file ships as it was.
    const min = minify(body);
    const code = min ? min.code : body;
    const h = crypto.createHash('sha256').update(code).digest('hex').slice(0, 12);
    const rel = 'assets/app-' + h + '.js';
    files.push([rel, min ? code + '\n//# sourceMappingURL=app-' + h + '.js.map\n' : code]);
    if (min) files.push([rel + '.map', min.map]);
    let tag = '<script src="/' + rel + '"></script>';
    if (min && process.env.SC_CODE_PARTS !== '0') {
      const parts = cutParts(code).map(t => ({ t, h: crypto.createHash('sha256').update(t).digest('hex').slice(0, 12) }));
      if (parts.map(p => p.t).join('') !== code) throw new Error('pieces do not add up to the code');
      if (new Set(parts.map(p => p.h)).size !== parts.length) throw new Error('two pieces have the same name');
      for (const p of parts) { p.rel = 'assets/app-' + p.h + '.js'; files.push([p.rel, '(self.__scP||(self.__scP={}))["' + p.h + '"]=' + jsStr(p.t) + ';\n']); }
      tag = loaderTag(rel, parts, code.length);
      console.log('[split] ' + parts.length + ' iPhone pieces');
    }
    tagLen.push(tag.length);
    out += html.slice(last, m.index) + tag; last = m.index + m[0].length; moved += body.length;
  }
  out += html.slice(last);
  if (!files.length) { console.log('[split] no large inline script found, leaving slickchart.html as is'); process.exit(0); }
  // Sanity: the shell must still carry the app's markup and every non-moved script, and nothing may be lost.
  const lost = html.length - out.length - moved + tagLen.reduce((a, n) => a + n - '<script></script>'.length, 0);
  if (Math.abs(lost) > 0) throw new Error('size check failed by ' + lost + ' bytes');
  const base = OUT || ROOT;
  fs.mkdirSync(path.join(base, 'assets'), { recursive: true });
  for (const [rel, body] of files) fs.writeFileSync(path.join(base, rel), body);
  fs.writeFileSync(path.join(base, 'slickchart.html'), out);
  console.log('[split] ' + (files.some(f => /\.map$/.test(f[0])) ? 'minified, ' : 'NOT minified, ') + 'moved ' + moved + ' bytes into ' + files.length + ' files (' + files.slice(0, 2).map(f => f[0]).join(', ') + (files.length > 2 ? ', ...' : '') + '); shell is ' + out.length + ' bytes');
} catch (e) {
  console.log('[split] skipped, deploy unchanged: ' + (e && e.message));
  process.exit(0);
}
