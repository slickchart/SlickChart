// Per-client maps the SERVER unions on write (2026-12-27).
//
// sc_note_drafts and sc_session_summaries are {clientId: that client's stuff}. A whole-blob write is
// last-writer-wins, so a second device that had not pulled since another device wrote a client's entry
// uploaded its own map WITHOUT that client and erased it for the whole account: an unsaved note draft
// (mek…, 2026-12-27, 154 typed characters) and, in the same reproduction, a saved visit summary. The app
// unions these on PULL (_mergeClientMap), but a device can only merge what it has read, so the
// authoritative union has to happen here, where every device's writes land.
//
// The rule: a client the stored copy has and the incoming copy lacks is KEPT, unless the account says
// that client's entry was meant to go:
//   - the client was deleted (delete newer than any put-back) or merged away, or
//   - (note drafts) the draft was retired: an "nd:<id>" record at or after the draft's own stamp, or
//   - (note drafts) it is a sample draft (_sample), which the app's sample clean-up removes.
// Where both copies have the client, the incoming value wins, exactly as before, so an edit or a
// removal INSIDE one client's entry is untouched. Nothing here can add a client the account never had.
// Pure function: the caller reads the stored value and the delete records (one account only).

export const CLIENT_UNION_KEYS = { sc_note_drafts: 1, sc_session_summaries: 1, sc_summary_drafts: 1 };
// sc_summary_drafts (2026-12-27) is { note:{clientId:text}, obs:{..}, src:{..}, _ts:{note:{..},obs:{..},src:{..}} }:
// the visit-summary wording she is still editing. Same rule per field and client, and where both
// copies have the client the NEWER stamp wins (the app's own _mergeSummaryDrafts), because a stale
// device sends its old text for that client too. Clearing a draft leaves "" with a new stamp, so
// keeping what the incoming copy lacks never brings back text she cleared.
const SD_FIELDS = ['note', 'obs', 'src'];

function obj(v) {
  if (v == null) return null;
  try { const o = typeof v === 'string' ? JSON.parse(v) : v; return o && typeof o === 'object' && !Array.isArray(o) ? o : null; }
  catch (e) { return null; }
}
const num = (x, dflt) => (typeof x === 'number' ? Math.abs(x) : dflt);

// stored, incoming: JSON strings. recs: { deleted, undeleted, merged, noteTomb } as plain objects/arrays/strings.
// Returns the string to store (the incoming string itself when nothing needed keeping).
export function unionClientMap(k, stored, incoming, recs) {
  if (!CLIENT_UNION_KEYS[k]) return incoming;
  const inc = obj(incoming), old = obj(stored);
  if (!inc || !old) return incoming;
  if (k === 'sc_summary_drafts') return unionSummaryDrafts(old, inc, incoming, recs);
  recs = recs || {};
  const del = obj(recs.deleted) || {}, und = obj(recs.undeleted) || {};
  const merged = {}; {
    let m = recs.merged; try { if (typeof m === 'string') m = JSON.parse(m); } catch (e) { m = null; }
    if (Array.isArray(m)) m.forEach(x => { if (x != null) merged[String(x)] = 1; });
    else if (m && typeof m === 'object') Object.keys(m).forEach(x => { merged[x] = 1; });
  }
  const tomb = obj(recs.noteTomb) || {};
  const vtomb = obj(recs.summaryTomb) || {};
  const gone = id => {
    if (id in merged) return true;
    if (!(id in del)) return false;
    const d = num(del[id], 1), u = id in und ? num(und[id], 1) : 0;
    // A negative stamp in the delete record is itself a put-back.
    if (typeof del[id] === 'number' && del[id] < 0) return false;
    return d > u;
  };
  let kept = 0;
  const out = Object.assign({}, inc);
  for (const id of Object.keys(old)) {
    if (id in inc) {
      // Note drafts carry their own stamp: a stale device sends its OLD draft for a client too, and the
      // newer one must win, as it does on every device (_newerStamped). Equal or unstamped: incoming.
      if (k === 'sc_session_summaries' && !gone(id) && Array.isArray(old[id]) && Array.isArray(inc[id])) {
        // A visit list GROWS (2026-12-28): a stale device sends this client's list without the visit
        // another device saved minutes ago. Union by visit, the newer edit stamp winning, and leave out
        // only the visits she deleted (sc_deleted_summaries), as every device does on pull.
        const u = unionVisits(id, old[id], inc[id], vtomb);
        if (u) { out[id] = u; kept++; }
        continue;
      }
      if (k === 'sc_note_drafts' && !gone(id)) {
        const a = old[id], b = inc[id];
        const ta = Number(a && a.ts) || 0, tb = Number(b && b.ts) || 0;
        if (a && typeof a === 'object' && ta > tb) { out[id] = a; kept++; }
      }
      continue;
    }
    if (gone(id)) continue;
    const e = old[id];
    if (k === 'sc_note_drafts') {
      if (e && typeof e === 'object' && e._sample) continue;
      const t = tomb['nd:' + id];
      if (typeof t === 'number' && t > 0) {
        const at = Number(e && (e.ts || e.committedAt)) || 0;
        if (t >= at) continue;
      }
    }
    if (k === 'sc_session_summaries' && Array.isArray(e)) {
      const f = e.filter(x => !visitDeleted(vtomb, id, x));
      if (!f.length) continue;
      out[id] = f; kept++; continue;
    }
    out[id] = e; kept++;
  }
  return kept ? JSON.stringify(out) : incoming;
}
// Same identity and delete rule as the app (_CLIENT_MAP_LIST.sc_session_summaries, _summaryTombHides).
const visitKey = x => (x && typeof x === 'object') ? String(x._draftDate || x.ts || x.date || '') : '';
const tombVal = v => (typeof v === 'number' ? v : (v ? 1 : 0));
function tombHides(t, ts) { t = tombVal(t); if (t <= 0) return false; const i = Number(ts) || 0; if (t <= 1 || !i) return true; return t >= i; }
function visitDeleted(tomb, cid, x) {
  if (!tomb || !x || typeof x !== 'object') return false;
  const at = Number(x._ts || x.ts) || 0, p = 'vs:' + cid + '|', k1 = visitKey(x), k2 = x.ts ? 'ts:' + x.ts : '';
  return !!((k1 && tombHides(tomb[p + k1], at)) || (k2 && tombHides(tomb[p + k2], at)));
}
// Returns the merged list when it differs from the incoming one, else null (incoming stands).
function unionVisits(cid, a, b, tomb) {
  const out = [], idx = {};
  const take = x => {
    if (x == null) return;
    const k = visitKey(x) || ('u:' + JSON.stringify(x));
    if (!(k in idx)) { idx[k] = out.length; out.push(x); return; }
    const cur = out[idx[k]];
    const ca = Number(cur && (cur._ts || cur.ts)) || 0, cb = Number(x && (x._ts || x.ts)) || 0;
    if (cb > ca) out[idx[k]] = x;
  };
  b.forEach(take);                    // incoming first: it wins a tie
  const before = out.length, snap = JSON.stringify(out);
  a.forEach(take);
  const merged = out.filter(x => !visitDeleted(tomb, cid, x));
  merged.sort((p, q) => (Number(q && q.ts) || 0) - (Number(p && p.ts) || 0));
  // Unchanged (same visits, same versions): leave the incoming list exactly as sent.
  const inc = b.filter(x => !visitDeleted(tomb, cid, x));
  if (merged.length === b.length && inc.length === b.length && out.length === before && JSON.stringify(out) === snap) return null;
  return merged;
}
function goneFn(recs) {
  recs = recs || {};
  const del = obj(recs.deleted) || {}, und = obj(recs.undeleted) || {};
  const merged = {};
  let m = recs.merged; try { if (typeof m === 'string') m = JSON.parse(m); } catch (e) { m = null; }
  if (Array.isArray(m)) m.forEach(x => { if (x != null) merged[String(x)] = 1; });
  else if (m && typeof m === 'object') Object.keys(m).forEach(x => { merged[x] = 1; });
  return id => {
    if (id in merged) return true;
    if (!(id in del)) return false;
    if (typeof del[id] === 'number' && del[id] < 0) return false;
    return num(del[id], 1) > (id in und ? num(und[id], 1) : 0);
  };
}
function unionSummaryDrafts(old, inc, incoming, recs) {
  const gone = goneFn(recs);
  const ts = (o, f, id) => { try { return Number(o._ts && o._ts[f] && o._ts[f][id]) || 0; } catch (e) { return 0; } };
  const out = Object.assign({}, inc);
  out._ts = Object.assign({}, (inc._ts && typeof inc._ts === 'object') ? inc._ts : {});
  let kept = 0;
  for (const f of SD_FIELDS) {
    const a = (old[f] && typeof old[f] === 'object') ? old[f] : null;
    if (!a) continue;
    const b = (inc[f] && typeof inc[f] === 'object') ? inc[f] : {};
    const of = Object.assign({}, b), ot = Object.assign({}, (out._ts[f] && typeof out._ts[f] === 'object') ? out._ts[f] : {});
    let touched = false;
    for (const id of Object.keys(a)) {
      if (gone(id)) continue;
      const ta = ts(old, f, id), tb = ts(inc, f, id);
      if (!(id in b) || ta > tb) { of[id] = a[id]; if (ta) ot[id] = ta; touched = true; kept++; }
    }
    if (touched) { out[f] = of; out._ts[f] = ot; }
  }
  return kept ? JSON.stringify(out) : incoming;
}
// How many entries a stored value holds, for "added back N": clients, or for summary drafts the
// non-empty texts across its fields.
export function unionEntryCount(k, str) {
  const o = obj(str); if (!o) return 0;
  if (k !== 'sc_summary_drafts') return Object.keys(o).length;
  let n = 0;
  for (const f of SD_FIELDS) { const m = o[f]; if (m && typeof m === 'object') for (const v of Object.values(m)) if (v !== '' && v != null) n++; }
  return n;
}
