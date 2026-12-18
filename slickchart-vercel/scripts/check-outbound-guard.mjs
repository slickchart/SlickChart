#!/usr/bin/env node
// CI (Safety Board, 2026-12-18): the outbound guard (lib/outbound-guard.js) stops anything that
// carries the sample data's details from reaching a person, whatever saved it.
//
//  1. Coverage: every distinctive value in the sample data (scripts/demo-seed.js, demo-seed-client.js)
//     — emails, phone numbers, addresses, licence/policy numbers, links — is caught by the guard. A new
//     sample value that the guard does not know fails here, so the list cannot fall behind the demo.
//  2. Behaviour: demo values are blocked in strings, objects and HTML; real-looking content and a
//     real person who shares a sample client's NAME are not.
//  3. One door out: nothing in api/ or lib/ sends email, web push, FCM or APNs except the four guarded
//     senders, so a new feature cannot go round the guard.
//
//   node scripts/check-outbound-guard.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { demoHits, blockedReason, scrubDemoCatalog, scrubDemoLinks } = await import(path.join(root, 'lib/outbound-guard.js'));
let bad = 0;
const fail = (m) => { console.error('FAIL ' + m); bad++; };

// 1. coverage
const seed = ['scripts/demo-seed.js', 'demo-seed-client.js'].map(f => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
const vals = new Set();
for (const m of seed.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g)) vals.add(m[0]);
for (const m of seed.matchAll(/\(\d{3}\)\s?\d{3}-\d{4}/g)) if (!/555-01/.test(m[0])) vals.add(m[0]);   // fiction numbers are allowed out on purpose
for (const m of seed.matchAll(/(?:number|license|licence|studioAddress|address):\s*["']([^"']+)["']/g)) vals.add(m[1]);
for (const m of seed.matchAll(/[\w-]+\.(?:com|net|co)\/[^'"\s]*/g)) vals.add(m[0]);
for (const m of seed.matchAll(/\bstudio:\s*'([^']+)'/g)) if (/glowing/i.test(m[1])) vals.add(m[1]);
let checked = 0;
for (const v of vals) { checked++; if (!demoHits(v).length) fail(`sample value not caught by the outbound guard: "${v}" — add it to DEMO_FINGERPRINTS / DEMO_PHONES`); }
if (checked < 30) fail(`only ${checked} sample values found; the extractor no longer reads the seed files`);

// 2. behaviour
const must = [
  ['Reminder: your appointment with Glowing Skin Studio', 'demo studio in a subject'],
  [{ title: 'Booked', body: 'See you at 2810 Telegraph Ave' }, 'demo address in a push'],
  ['<p>Call us at (510) 882-4401</p>', 'demo phone formatted'],
  ['call 510.882.4401', 'demo phone dotted'],
  ['<a href="https://skinceuticals.com/ref/jessica">buy</a>', 'demo affiliate link'],
  ['License LE123456', 'demo licence number']
];
for (const [c, why] of must) if (!blockedReason(c)) fail('not blocked: ' + why);
const mustNot = [
  ['Reminder: your appointment with Bloom Skin Bar on Fri, Dec 19 at 10:00 AM', 'a real reminder'],
  ['Hi Priya Patel, your facial is confirmed.', 'a real client who shares a sample NAME'],
  ['Use code GLOW10 for 10% off', 'a real provider discount code'],
  ['Call (510) 555-1234 or 415-882-4402', 'ordinary numbers'],
  ['<div style="color:#26c1b0;padding:14px 28px">Open SlickChart</div>', 'email HTML'],
  ['Oakland, CA 94609', 'a real provider in the demo city'],
  ['Client phone: (415) 555-0100', 'a fiction number a real client typed']
];
for (const [c, why] of mustNot) { const r = blockedReason(c); if (r) fail(`blocked a real message (${why}): ${r}`); }

// 3. one door out
const SENDERS = {
  'api.resend.com/emails': ['lib/email.js', 'lib/announce-email.js', 'api/admin/reminder-audit.js' /* GET list, read-only */],
  'sendNotification(': ['lib/push.js'],
  'fcm.googleapis.com': ['lib/fcm.js'],
  'push.apple.com': ['lib/apns.js']
};
const walk = (d, out = []) => { for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) { const r = path.join(d, e.name); if (e.isDirectory()) walk(r, out); else if (/\.(m?js|cjs)$/.test(e.name)) out.push(r); } return out; };
for (const f of [...walk('api'), ...walk('lib')]) {
  const t = fs.readFileSync(path.join(root, f), 'utf8');
  for (const [needle, allowed] of Object.entries(SENDERS)) {
    if (t.includes(needle) && !allowed.includes(f)) fail(`${f} sends through ${needle} directly — send through the guarded sender instead`);
  }
}
for (const f of ['lib/email.js', 'lib/announce-email.js', 'lib/push.js', 'lib/fcm.js', 'lib/apns.js']) {
  if (!/blockedReason\(/.test(fs.readFileSync(path.join(root, f), 'utf8'))) fail(`${f} no longer checks blockedReason before sending`);
}

// 4. What a client READS: the sample products' demo links never reach a client shop or the public page,
//    and the demo Amazon tag comes off her real products' links (found live, 2026-12-18).
{ const cat = scrubDemoCatalog([
    { name: 'C E Ferulic', site: 'glowingskinstudio.com/shop/ce-ferulic', siteCode: 'GLOW10', url: 'skinceuticals.com/ref/jessica', urlCode: 'JESSICA15', amazon: 'amazon.com/dp/ceferulic?tag=glowingskin-20' },
    { name: 'Her serum', site: 'https://her.shop/serum', amazon: 'https://www.amazon.com/dp/B00012?th=1&tag=glowingskin-20' },
    { name: 'In office only', inOffice: true }]);
  const t = JSON.stringify(cat);
  if (cat.length !== 2 || /Ferulic|glowingskin|jessica/i.test(t)) fail('the sample product or its demo links survived the client shop scrub: ' + t);
  if (!/"https:\/\/www.amazon.com\/dp\/B00012\?th=1"/.test(t) || !/her.shop/.test(t)) fail('her real product lost its links or kept the demo tag: ' + t);
  const d = scrubDemoLinks({ note: 'Loved glowingskinstudio.com, will visit', link: 'https://glowingskinstudio.com/guides/post-peel' });
  if (d.link !== '' || !/glowingskinstudio/.test(d.note)) fail('scrubDemoLinks must empty demo links and never touch free text: ' + JSON.stringify(d));
  for (const [f, fn] of [['api/client-data.js', 'scrubDemoCatalog('], ['api/client-data.js', 'scrubDemoLinks('], ['lib/site-render.js', 'scrubDemoCatalog(']]) {
    if (!fs.readFileSync(path.join(root, f), 'utf8').includes(fn)) fail(`${f} no longer passes what clients read through ${fn.slice(0, -1)}`);
  } }

if (bad) { console.error(`\n${bad} problem(s). See lib/outbound-guard.js.`); process.exit(1); }
console.log(`outbound guard OK: ${checked} sample values covered, ${must.length} blocked, ${mustNot.length} allowed, every sender guarded`);
