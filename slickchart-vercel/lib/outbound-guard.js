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
// US numbers reserved for fiction (555, then 01xx): never a real client or studio.
const FICTION_PHONE = /\b555[-. ]?01\d\d\b/;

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
  if (FICTION_PHONE.test(text)) hits.push('555-01xx phone');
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
