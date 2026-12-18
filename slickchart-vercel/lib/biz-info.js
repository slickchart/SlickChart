// A provider's business details (synced key `sc_bizinfo`), read for anything a CLIENT sees.
//
// 2026-12-17, the wrong-studio reminder: until the provider app stopped defaulting to them, a new
// account started with the demo studio's details filled in (the demo studio name, the demo owner's email, a
// made-up Oakland address and phone, a sample license...), and the first sync saved them to the account. Nine
// early accounts never changed them, so the appointment reminders that shipped that day told their
// clients they were booked with the demo studio at its made-up address and phone.
// A client answered one of those to say she had not booked with that studio.
//
// So every server read of sc_bizinfo goes through readBizInfo(), which drops any field that still
// holds one of those demo values (the caller then falls back exactly as it does for an empty field:
// her account name, or no address line). The provider app clears the same values on load
// (slickchart.html _scrubDemoBizInfo) so the account copy heals too. DEMO_BIZ must match both.
// No imports on purpose: pure, so every caller (and every test that copies a caller) needs only this file.

export const DEMO_BIZ = {
  name: ['glowing skin studio'],
  studio: ['glowing skin studio'],
  ownerName: ['jessica lee', 'jessica lee, le'],
  email: ['jessica@glowingskinstudio.com'],
  phone: ['(510) 882-4401', '5108824401'],
  address: ['2810 telegraph ave', '2810 telegraph ave, oakland ca 94609'],
  city: ['oakland'],
  state: ['ca'],
  zip: ['94609'],
  license: ['le123456'],
  website: ['glowingskinstudio.com', 'www.glowingskinstudio.com', 'https://glowingskinstudio.com'],
  instagram: ['@glowingskinstudio', 'glowingskinstudio']
};

const norm = (v) => String(v == null ? '' : v).trim().toLowerCase();
const digits = (v) => String(v || '').replace(/\D/g, '');

// True when this account's business settings are (still) the demo studio's: the name or the address
// is the demo one. City/state/zip alone are real places, so they only count alongside one of those.
export function isDemoBiz(b) {
  if (!b || typeof b !== 'object') return false;
  return DEMO_BIZ.name.includes(norm(b.name)) || DEMO_BIZ.address.includes(norm(b.address)) ||
    DEMO_BIZ.email.includes(norm(b.email)) || digits(b.phone) === '5108824401';
}

// A copy with every demo value removed. Never changes a real value.
export function scrubDemoBiz(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return {};
  const out = { ...b };
  const demo = isDemoBiz(b);
  for (const k of Object.keys(DEMO_BIZ)) {
    if (!(k in out)) continue;
    const v = norm(out[k]);
    if (!v) continue;
    const hit = DEMO_BIZ[k].includes(v) || (k === 'phone' && digits(out[k]) === '5108824401');
    // A real Oakland, CA provider keeps her city: these three only go with the rest of the demo.
    if (hit && (['city', 'state', 'zip'].includes(k) ? demo : true)) out[k] = '';
  }
  return out;
}

function parse(raw) { if (raw == null) return null; if (typeof raw !== 'string') return raw; try { return JSON.parse(raw); } catch (e) { return null; } }

// Her business settings, scrubbed. {} when she has none.
export async function readBizInfo(owner, kv) {
  let b = null;
  try { b = parse(await kv(owner, 'sc_bizinfo')); } catch (e) { b = null; }
  return scrubDemoBiz(b);
}
