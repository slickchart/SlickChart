#!/usr/bin/env node
/* Regenerate the public clickable demos from the real apps.
 *
 *   slickchart.html         ->  slickchart-provider-demo.html
 *   slickchart-client.html  ->  slickchart-client-demo.html
 *
 * The demos are the real apps verbatim (so they always reflect the current UX)
 * plus a small "demo isolation" wrapper injected at the <head>/<body> boundary:
 *   - a #sc-demo-banner style
 *   - an in-memory localStorage shim + window.__SC_DEMO__=true, so the public
 *     demo never reads or wipes a logged-in provider's real data on this origin,
 *     and the app boots straight into its built-in sample data (Maya/Sophie/Priya)
 *   - a "Reset demo" banner
 *
 * Run after editing either app:  node scripts/build-demo.cjs
 */
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..');

const BANNER_CSS = `#sc-demo-banner{position:fixed;top:0;left:0;right:0;z-index:99999;background:linear-gradient(90deg,#2a231b,#1a1208);border-bottom:1px solid #3c3227;color:#f3ecdf;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:12.5px;display:flex;align-items:center;justify-content:center;gap:12px;padding:9px 14px;flex-wrap:wrap;text-align:center;}#sc-demo-banner b{color:#C8A882;}#sc-demo-banner button{background:none;border:1px solid #6b5d45;color:#C8A882;border-radius:20px;padding:4px 12px;font-size:11.5px;font-weight:600;cursor:pointer;font-family:inherit;}#sc-demo-banner button:hover{border-color:#C8A882;}html,body{height:100%;margin:0;}body{box-sizing:border-box;padding-top:var(--scdemo-top,0px) !important;padding-bottom:0 !important;}.shell{height:calc(100vh - var(--scdemo-top,0px)) !important;max-height:calc(100vh - var(--scdemo-top,0px)) !important;min-height:0 !important;}`;

// The banner is fixed, and how tall it is depends on how many lines its text wraps to (2 lines in the
// landing page's phone frame, 1 on a computer). The app is laid out BELOW it, with the app's own
// height reduced by exactly that much, so the bottom tabs always sit on the bottom edge. Before this,
// the client demo was a full screen tall AND pushed down 40px by its own sample banner, so its bottom
// tabs were cut off in the landing page's demo phone (Ashley, 2026-11-20).
const BANNER_FIT = `<script>
(function(){try{
  var b=document.getElementById('sc-demo-banner');if(!b)return;
  function fit(){try{document.documentElement.style.setProperty('--scdemo-top',b.offsetHeight+'px');}catch(e){}}
  fit();window.addEventListener('resize',fit);window.addEventListener('load',fit);
  try{new ResizeObserver(fit).observe(b);}catch(e){}
}catch(e){}})();
</script>`;

const ISOLATION = `<script>
/* DEMO ISOLATION: this public demo shares its origin with the real app, so without this it would
   read (and "Reset" would wipe) a logged-in provider's REAL data from localStorage. Replace storage
   with an in-memory store and flag demo mode so the app skips login/Cloud and shows sample data. */
(function(){try{
  window.__SC_DEMO__=true;
  var mem=Object.create(null);
  var shim={
    getItem:function(k){k=String(k);return (k in mem)?mem[k]:null;},
    setItem:function(k,v){mem[String(k)]=String(v);},
    removeItem:function(k){delete mem[String(k)];},
    clear:function(){mem=Object.create(null);},
    key:function(i){return Object.keys(mem)[i]||null;}
  };
  try{Object.defineProperty(shim,"length",{get:function(){return Object.keys(mem).length;}});}catch(e){}
  try{Object.defineProperty(window,"localStorage",{configurable:true,get:function(){return shim;}});}catch(e){}
}catch(e){}})();
</script>`;

// The sample data (Maya/Sophie/Priya, the example licences and retail products, and every seeding
// routine) lives ONLY in scripts/demo-seed.js. The real app ships with none of it and reads
// window.__SC_DEMO_SEED__, which nothing but this build ever sets — so a real provider, and their
// clients, can never be shown an invented person. That used to happen, and it is why this is split.
// Injected before the app script so the seed exists by the time the app initialises.
// The sample website (2026-12-27): scripts/build-demo-site.mjs draws site-demo/<design>-demo.html with the
// REAL website code and returns the designs + section names the demo's Your website editor needs, so the
// demo editor and its Preview always match today's lib/ (check-generated.cjs fails if they fall behind).
const SITE_META = require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'build-demo-site.mjs')], { encoding: 'utf8', maxBuffer: 8 << 20 });
JSON.parse(SITE_META);   // throws (and stops the build) if the generator printed anything but its JSON
const DEMO_SEED = '<scr' + 'ipt>\n' + fs.readFileSync(path.join(__dirname, 'demo-seed.js'), 'utf8') +
  '\ntry{Object.assign(window.__SC_DEMO_SEED__.site,' + SITE_META.replace(/</g, '\\u003c') + ');}catch(e){}\n</scr' + 'ipt>';
// The client app's sample space. In the real client app this is fetched from /demo-seed-client.js only
// when there is no token; inlining it here keeps the public demo self-contained.
const CLIENT_SEED = '<scr' + 'ipt>\n' + fs.readFileSync(path.join(dir, 'demo-seed-client.js'), 'utf8') + '\n</scr' + 'ipt>';

// The landing page is dark, so the provider demo opens in Light to stand out against it (Ashley,
// 2026-10-18). Only the demo: the real app's default stays Dark. The head's theme script has already
// run by this point, so set the attribute as well as the in-memory preference; a visitor can still
// switch in Settings, and Reset demo goes back to Light.
const PROVIDER_LIGHT = `<script>
(function(){try{localStorage.setItem('sc_provider_theme','light');document.documentElement.setAttribute('data-theme','light');
  var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content','#e6efeb');}catch(e){}})();
</script>`;

const RESET = `<script>
function scResetDemo(){try{Object.keys(localStorage).filter(function(k){return k.indexOf("sc_")===0;}).forEach(function(k){localStorage.removeItem(k);});}catch(e){}location.reload();}
</script>`;

function bannerDiv(text) {
  return `<div id="sc-demo-banner">
  <span>${text}</span>
  <button onclick="scResetDemo()">Reset demo</button>
</div>`;
}

const ANCHOR = '</style>\n</head>\n<body>';

function build(srcFile, outFile, bannerText, withSeed, withClientSeed) {
  const srcPath = path.join(dir, srcFile);
  const outPath = path.join(dir, outFile);
  let html = fs.readFileSync(srcPath, 'utf8');

  if (html.indexOf('__SC_DEMO__') === -1) {
    // ok: client app has no gate of its own; isolation flag comes from the wrapper.
  }
  if (html.indexOf(ANCHOR) === -1) {
    throw new Error(`${srcFile}: could not find the </style></head><body> anchor; demo not regenerated.`);
  }
  if (html.indexOf('sc-demo-banner') !== -1) {
    throw new Error(`${srcFile}: already contains demo wrapper markers; refusing to double-inject.`);
  }

  const replacement =
    BANNER_CSS + '\n' + ANCHOR + '\n' +
    ISOLATION + '\n' +
    (withSeed ? PROVIDER_LIGHT + '\n' + DEMO_SEED + '\n' : '') +
    (withClientSeed ? CLIENT_SEED + '\n' : '') +
    bannerDiv(bannerText) + '\n' +
    BANNER_FIT + '\n' +
    RESET + '\n';

  html = html.replace(ANCHOR, replacement);
  fs.writeFileSync(outPath, html);

  // sanity: the wrapper must be present exactly once
  const checks = ['sc-demo-banner', 'window.__SC_DEMO__=true', 'scResetDemo'];
  for (const c of checks) {
    if (html.indexOf(c) === -1) throw new Error(`${outFile}: post-build check failed, missing ${c}`);
  }
  console.log(`built ${outFile}  (${html.length.toLocaleString()} bytes)`);
}

build(
  'slickchart.html',
  'slickchart-provider-demo.html',
  '🧪 <b>Live demo</b> — provider view, 3 sample clients already loaded (Maya, Sophie, Priya). Click around freely.',
  true   // inject the sample data: the provider app itself no longer contains any
);
build(
  'slickchart-client.html',
  'slickchart-client-demo.html',
  '🧪 <b>Live demo</b> — viewing as client Maya Rodriguez, connected to Glowing Skin Studio.',
  false,  // no provider seed
  true    // inject the sample client space: the client app itself no longer contains it
);
console.log('done.');
