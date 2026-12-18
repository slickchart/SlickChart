// The last line of defence before anything leaves SlickChart for a person (Safety Board, 2026-12-18).
//
// On 2026-12-17 appointment reminders told real clients they were booked with the demo studio, at its
// made-up Oakland address and phone, because nine early accounts still had the demo business details
// saved. The code had been cleaned of sample data on 2026-09-11 (scripts/check-no-demo-data.cjs); the
// DATA already saved in those accounts never was. Fixing the cause (lib/biz-info.js) closes that one
// door. This closes the whole class: every email and push SlickChart sends passes through
// blockedReason(), and anything carrying a value that only ever existed in the sample data is not
// sent, whatever saved it, whichever feature built it.
//
// Only values that cannot belong to a real business are listed: the demo studios' addresses, phone
// numbers, domains, affiliate codes, licence and policy numbers, and the sample clients' example
// addresses. Names alone are NOT listed (a real client can share a sample client's name).
// The list must cover every distinctive value in scripts/demo-seed.js and demo-seed-client.js;
// scripts/check-outbound-guard.cjs (CI) fails when a value there is missing here.
// No imports on purpose: pure, so every sender and every test can use it.

export const DEMO_FINGERPRINTS = [
  // the demo studios (provider demo + the three client demos)
  'glowing skin studio', 'glowingskinstudio', 'jessica lee, le',
  '2810 telegraph ave', '1644 valencia st', '340 grand ave, oakland',
  // the sample clients' addresses
  'maya.r@example.com', 'sophie.t@example.com', 'priya.p@example.com', 'maya@email.com',
  // affiliate links in the sample products (their codes, GLOW10 / JESSICA15, are left out: a real
  // provider can have a code like that)
  'ref/jessica', 'ref/marcus', 'ref/sofia', 'lumierebrow.com', 'glowingskin-20',
  'amazon.com/dp/ceferulic', 'amazon.com/dp/eltamd-uv', 'amazon.com/dp/paulaschoice-bha', 'amazon.com/dp/niacinamide',
  // sample licence, insurance, permit and tax numbers
  'le123456', 'est-2019-04821', 'pol-88472-2025', 'hx-994821', 'sr-ge-2193847', 'sr-pm-0047821',
  '47-2938471', 'arc-cpr-20231104',
  // sample record ids
  'ci_demo1'
];
// Phone numbers, compared by digits so any formatting matches.
export const DEMO_PHONES = ['5108824401', '5104442210', '5104428801', '4155527788'];
// Fiction numbers (555, then 01xx) are NOT blocked here: a real client can type one into a form, and
// that must not stop her provider's email. The daily residue check still counts them on client lists.

const flat = (x, out, depth) => {
  if (x == null || depth > 6 || out.length > 200000) return;
  if (typeof x === 'string') { out.push(x); return; }
  if (typeof x === 'number') { out.push(String(x)); return; }
  if (Array.isArray(x)) { for (const v of x) flat(v, out, depth + 1); return; }
  if (typeof x === 'object') { for (const k of Object.keys(x)) flat(x[k], out, depth + 1); }
};

// Every demo value found in a message (or any value: string, object, array). [] when clean.
export function demoHits(content) {
  const parts = []; flat(content, parts, 0);
  const text = parts.join('\n').toLowerCase();
  if (!text) return [];
  const hits = DEMO_FINGERPRINTS.filter(f => text.includes(f));
  // digits of each run of phone-like characters, so "(510) 882-4401" and "510.882.4401" both match
  const runs = text.match(/[\d()+\-. ]{10,}/g) || [];
  const dig = runs.map(r => r.replace(/\D/g, ''));
  for (const p of DEMO_PHONES) if (dig.some(d => d.includes(p))) hits.push('phone ' + p.slice(-4));
  return hits;
}

// Why this message must not be sent, or '' when it may go.
export function blockedReason(content) {
  const h = demoHits(content);
  return h.length ? 'demo data: ' + h.slice(0, 5).join(', ') : '';
}

// Recorded so the founder's audit and the daily brief see every block. No message content is kept,
// only where it was going (masked) and which demo values it carried. Never throws.
export async function noteBlocked(channel, reason, to) {
  const masked = String(to || '').replace(/^(.)[^@]*(@.*)?$/, (m, a, d) => a + '***' + (d || ''));
  console.error('[outbound-guard] BLOCKED', channel, reason, masked);
  try {
    const db = await import('./db.js');
    if (!db.dbEnabled()) return;
    const q = db.sql();
    await q`CREATE TABLE IF NOT EXISTS outbound_blocked (id bigserial PRIMARY KEY, at timestamptz DEFAULT now(),
      channel text, reason text, to_masked text)`;
    await q`INSERT INTO outbound_blocked (channel, reason, to_masked) VALUES (${String(channel).slice(0, 40)}, ${String(reason).slice(0, 300)}, ${masked.slice(0, 120)})`;
  } catch (e) {}
}

// ── Reads that a CLIENT (or the public) sees ──────────────────────────────────────────────────────
// The first live residue check (2026-12-18) found the sample products, with the demo studio's shop
// links and affiliate codes, still published in some providers' client shop (sc_shop_catalog), and the
// demo Amazon Associates tag saved as some providers' own tag, so her REAL products' Amazon links
// carried it. Until each account is healed (her yes), every server read a client sees goes through
// scrubDemoLinks(): the demo Amazon tag is taken off a link, and a value that is only a link to a demo
// place is emptied. Free text (notes, names, descriptions) is never touched here.
const DEMO_AMAZON_TAGS = ['glowingskin-20'];
const LINKY = /^\s*(https?:\/\/)?[\w.-]+\.[a-z]{2,}(\/\S*)?\s*$/i;
function cleanLink(s) {
  let v = s;
  for (const t of DEMO_AMAZON_TAGS) {
    if (!v.toLowerCase().includes(t)) continue;
    v = v.replace(new RegExp('([?&])tag=' + t.replace(/[-]/g, '\\-') + '(&|$)', 'i'), (m, a, b) => (b ? a : '')).replace(/[?&]$/, '');
  }
  if (LINKY.test(v) && demoHits(v).length) return '';
  return v;
}
export function scrubDemoLinks(x, depth = 0) {
  if (depth > 8 || x == null) return x;
  if (typeof x === 'string') return x.length <= 2000 ? cleanLink(x) : x;
  if (Array.isArray(x)) return x.map(v => scrubDemoLinks(v, depth + 1));
  if (typeof x === 'object') { const o = {}; for (const k of Object.keys(x)) o[k] = scrubDemoLinks(x[k], depth + 1); return o; }
  return x;
}
// A shop list with the sample products' demo links removed; an item left with no way to buy and not
// sold in office is dropped (it was a sample product).
export function scrubDemoCatalog(arr) {
  if (!Array.isArray(arr)) return arr;
  const ways = p => ['site', 'url', 'amazon'].some(k => String(p[k] || '').trim()) || !!p.inOffice;
  const out = [];
  for (const p of arr) {
    if (!p || typeof p !== 'object') continue;
    const had = ways(p);
    const c = scrubDemoLinks(p);
    for (const k of ['siteCode', 'urlCode']) if (c[k] && demoHits([p.site, p.url]).length && !String(c.site || c.url || '').trim()) c[k] = '';
    if (had && !ways(c)) continue;
    out.push(c);
  }
  return out;
}

// ── Finding sample data saved in real accounts (health sweep + the cleanup backup) ───────────────
// SQL ILIKE patterns for every sample-only value, and the keys that only hold record ids (a "read" or
// "deleted" log naming the old sample check-in id is a delete record, not sample data: never flagged,
// never cleaned, since removing an id from a delete log would bring the item back).
export const RESIDUE_PHONE_TEXT = ['882-4401', '442-8801', '552-7788', '444-2210'];
export function residueLikePatterns() {
  return [...DEMO_FINGERPRINTS, ...RESIDUE_PHONE_TEXT].map(p => '%' + p.replace(/[\\%_]/g, c => '\\' + c) + '%');
}
export function isResidueLogKey(k) {
  return /^sc_(ci_read|ci_cleared|ci_clear_at|ci_dismissed|notif_read|notif_cleared|deleted_|hidden_|merged_ids)/.test(String(k || ''));
}
// What the provider app's cleanup (_healSampleLeftovers) can change, so the backup copies all of it.
export const SAMPLE_CLEANUP_KEYS = ['sc_clients', 'sc_affiliate_links', 'sc_shop_catalog', 'sc_docs', 'sc_checkins',
  'sc_bizinfo', 'sc_wsname', 'sc_amazon_assoc', 'sc_client_recs', 'sc_bookings', 'sc_payments', 'sc_msgstore',
  'sc_threads', 'sc_workspace', 'sc_inventory', 'sc_vendors', 'sc_partners', 'sc_autos', 'sc_note_drafts'];
