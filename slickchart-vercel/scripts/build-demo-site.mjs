#!/usr/bin/env node
/* The demo's sample website (2026-12-27, Ashley: "make sure all the demos are updated too ... automate
 * this process"). Run by scripts/build-demo.cjs, so check-generated.cjs (CI) fails whenever the
 * provider website code changes and these pages were not rebuilt: the demo can't fall behind.
 *
 *   site-demo/<design>-demo.html   one page per website design, drawn by the REAL lib/site-page.js
 *                                  from the sample in scripts/demo-seed.js (`site`)
 *   stdout                         JSON { templates, sectionLabels } for the demo editor (build-demo.cjs
 *                                  injects it into the provider demo next to the seed)
 *
 * The pages are samples, so they are kept out of search: noindex, no canonical, no structured data
 * (a made-up business must never be described to Google as real), and vercel.json adds X-Robots-Tag.
 * Sample data stays in demo-seed.js only (check-no-demo-data.cjs); the output files end in -demo.html.
 */
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'url';

// lib/public-brand.js and lib/site.js import the database driver, which is not installed in CI or here.
// Nothing below touches the database; this only lets those files load.
register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, n) { if (s === '@neondatabase/serverless') return { url: 'data:text/javascript,export function neon(){return async()=>[]};export function neonConfig(){}', shortCircuit: true }; return n(s, c); }"));

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const lib = f => pathToFileURL(path.join(root, 'lib', f)).href;
const { renderSite } = await import(lib('site-page.js'));
const { TEMPLATES } = await import(lib('site-templates.js'));
const { SECTION_LABELS } = await import(lib('site.js'));

const win = {};
vm.runInNewContext(fs.readFileSync(path.join(root, 'scripts', 'demo-seed.js'), 'utf8'), { window: win });
const S = win.__SC_DEMO_SEED__ && win.__SC_DEMO_SEED__.site;
if (!S || !S.cfg || !S.biz) { console.error('build-demo-site: scripts/demo-seed.js has no `site` sample'); process.exit(1); }

const BANNER = '<div style="position:sticky;top:0;z-index:60;background:#13332c;color:#eaf7f3;font:600 14px/1.4 -apple-system,BlinkMacSystemFont,\'Segoe UI\',sans-serif;text-align:center;padding:10px 14px;">'
  + 'A sample website made with SlickChart. <a href="https://slickchart.app/try" style="color:#7fe0c8;">Make yours free for 14 days</a></div>';

// Book buttons on a sample have nowhere real to go: say what they would do instead of doing nothing.
const BOOK_NOTE = '<script>document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest(\'a[href="#book"]\');if(!a)return;e.preventDefault();var b=document.getElementById("sd-note");if(!b){b=document.createElement("div");b.id="sd-note";b.setAttribute("role","status");b.style.cssText="position:fixed;left:16px;right:16px;bottom:90px;z-index:70;background:#13332c;color:#eaf7f3;border-radius:12px;padding:14px 16px;font:15px/1.45 -apple-system,BlinkMacSystemFont,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.25);text-align:center";document.body.appendChild(b);}b.textContent="On a real website this opens the booking form, with your times, deposits and add-ons.";clearTimeout(b._t);b._t=setTimeout(function(){b.remove();},4000);});</script>';

const outDir = path.join(root, 'site-demo');
fs.mkdirSync(outDir, { recursive: true });
const keep = new Set();
for (const t of TEMPLATES) {
  const cfg = JSON.parse(JSON.stringify(S.cfg));
  cfg.template = t.id;
  let html = renderSite({
    slug: S.slug, origin: 'https://slickchart.app', brand: { name: S.biz.name, accent: '#2bc7ac', logo: '' },
    biz: S.biz, cfg, photos: [], menu: S.menu || [], hours: S.hours || {}, tz: 'America/Los_Angeles',
    profs: S.profs || [], bookHref: '#book', ig: null, preview: false
  });
  html = html
    .replace(/<meta name="robots"[^>]*>/, '<meta name="robots" content="noindex, nofollow">')
    .replace(/<link rel="canonical"[^>]*>\n?/, '')
    .replace(/<meta property="og:url"[^>]*>\n?/, '')
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\n?/, '')
    .replace(/© \d{4} /g, '© ')                                    // same file every year, or CI goes stale on Jan 1
    .replace(/(<body[^>]*>)/, '$1\n' + BANNER)
    .replace(/<\/body>/, BOOK_NOTE + '</body>');
  if (!/noindex/.test(html) || /rel="canonical"|application\/ld\+json/.test(html)) { console.error('build-demo-site: ' + t.id + ' could not be made a sample page'); process.exit(1); }
  const f = t.id + '-demo.html';
  fs.writeFileSync(path.join(outDir, f), html);
  keep.add(f);
}
// A design that was removed takes its sample page with it.
for (const f of fs.readdirSync(outDir)) if (/-demo\.html$/.test(f) && !keep.has(f)) fs.unlinkSync(path.join(outDir, f));

process.stdout.write(JSON.stringify({
  templates: TEMPLATES,
  sectionLabels: SECTION_LABELS
}));
