// CLIENT LIST SENT AS A SMALL CHANGE, NOT IN FULL (2026-12-31, thread "Make SlickChart load much faster").
//
// Why: the busiest account's client list is 532 KB, and any change to any one client (a note, a next-visit
// stamp, a Square import) made every other device download all 532 KB on its next open. The launch log
// showed "keys clients 532k" on most of her opens.
//
// How: the account keeps its last 3 earlier copies of the list (kv_prev, owner-scoped, pruned on every
// write and after 30 days). A device doing a changed-only read says which copy it holds (the X-SC-Have
// fingerprint it already sends) and that it understands patches (X-SC-Patch: 1). If the account still has
// that copy, it sends only the clients that changed, the ids removed and, when needed, the order. It sends a
// patch ONLY after rebuilding the new list from the old copy with applyPatch (the same function the app
// runs) and getting back the stored text byte for byte. The app checks its copy's whole fingerprint, the
// length and a checksum of what it rebuilt, and reads the whole account on any doubt.
//
// What does NOT change: what is stored in kv, every merge (the app still merges the whole list exactly as
// before, it only got it in fewer bytes), every writer, and every older build (no X-SC-Patch, no patch).
// Identity is only ever the verified token's owner; kv_prev is read and written with that owner only.
// db.js is loaded only when a query runs, so CI's check-kv-delta (no npm install) can import the patch
// functions without the database driver.

export const DELTA_KEYS = { sc_clients: 1 };
const KEEP = 3;

let _ready = false;
export async function ensurePrevTable(q) {
  if (_ready) return;
  q = q || (await import('./db.js')).sql();
  await q`CREATE TABLE IF NOT EXISTS kv_prev (
    owner text NOT NULL,
    k text NOT NULL,
    h text NOT NULL,
    v text NOT NULL,
    at timestamptz DEFAULT now(),
    PRIMARY KEY (owner, k, h)
  )`;
  _ready = true;
}

// Before a write replaces `k`, keep the value it replaces (only when it really changes). Best effort: a
// failure here costs the next reader a full download, never a wrong value.
export async function keepPrevious(q, owner, k, newVal) {
  if (!DELTA_KEYS[k] || !owner || newVal == null) return;
  try {
    await ensurePrevTable(q);
    await q`INSERT INTO kv_prev (owner, k, h, v, at)
            SELECT owner, k, md5(v), v, now() FROM kv
            WHERE owner = ${owner} AND k = ${k} AND v IS NOT NULL AND v IS DISTINCT FROM ${newVal}
            ON CONFLICT (owner, k, h) DO UPDATE SET at = now()`;
    await q`DELETE FROM kv_prev WHERE owner = ${owner} AND k = ${k} AND h NOT IN (
              SELECT h FROM kv_prev WHERE owner = ${owner} AND k = ${k} ORDER BY at DESC LIMIT ${KEEP})`;
  } catch (e) { console.error('[kv-delta] keep failed:', e && e.message); }
}

// The earlier copy whose fingerprint starts with `have` (16 hex characters), for this owner only.
export async function findPrevious(q, owner, k, have) {
  if (!DELTA_KEYS[k] || !owner || !/^[0-9a-f]{16}$/.test(String(have || ''))) return null;
  try {
    await ensurePrevTable(q);
    const r = await q`SELECT h, v FROM kv_prev WHERE owner = ${owner} AND k = ${k} AND left(h, 16) = ${have} LIMIT 1`;
    return r && r[0] ? { h: r[0].h, v: r[0].v } : null;
  } catch (e) { return null; }
}

// 32-bit FNV-1a over UTF-16 code units. Same function in slickchart.html (_fnv32).
export function fnv32(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isMap = (o) => o && typeof o === 'object' && !Array.isArray(o);

// Rebuild the new text from the old text and a patch. Same code in slickchart.html (_applyKvPatch);
// scripts/check-kv-delta.cjs fails CI if the two ever differ.
export function applyPatch(oldStr, p) {
  try {
    const o = JSON.parse(oldStr); if (!isMap(o) || !p || !isMap(p.set)) return null;
    const del = Array.isArray(p.del) ? p.del : [];
    const gone = Object.create(null); del.forEach(k => { gone[k] = 1; });
    const keys = Array.isArray(p.order) ? p.order : Object.keys(o).filter(k => !gone[k]).concat(Object.keys(p.set).filter(k => !own(o, k)));
    const out = {};
    for (const k of keys) {
      if (k === '__proto__') return null;
      if (own(p.set, k)) out[k] = p.set[k]; else if (own(o, k)) out[k] = o[k]; else return null;
    }
    return JSON.stringify(out);
  } catch (e) { return null; }
}

// The patch from oldStr to newStr, or null when a patch cannot reproduce newStr exactly or would not be
// much smaller than sending it whole.
export function makePatch(oldStr, newStr) {
  try {
    if (typeof oldStr !== 'string' || typeof newStr !== 'string' || oldStr === newStr) return null;
    const o = JSON.parse(oldStr), n = JSON.parse(newStr);
    if (!isMap(o) || !isMap(n)) return null;
    const set = {}, del = [];
    for (const k of Object.keys(n)) { if (k === '__proto__') return null; if (!own(o, k) || JSON.stringify(o[k]) !== JSON.stringify(n[k])) set[k] = n[k]; }
    for (const k of Object.keys(o)) if (!own(n, k)) del.push(k);
    const p = { set };
    if (del.length) p.del = del;
    let built = applyPatch(oldStr, p);
    if (built !== newStr) { p.order = Object.keys(n); built = applyPatch(oldStr, p); }
    if (built !== newStr) return null;
    if (JSON.stringify(p).length > newStr.length / 2) return null;
    return p;
  } catch (e) { return null; }
}
