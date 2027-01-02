// GET /api/admin/health-sweep   Authorization: Monitor <key>  (or a founder session)
//
// The daily health sweep (2026-10-29). Ashley: "build your own system to sweep, monitor, and fix
// ongoing issues from now on". Every check here is a past incident in SESSION-HANDOFF.md turned into
// something the server can see BEFORE a provider has to report it: a shared Square merchant, a library
// that shrank, settings saved as `null`, a founder alert that reached no phone, a device whose saves
// are not reaching the account, a job that stopped running, a provider who cannot get in.
//
// Read-only. Counts and masked emails only: no client names, notes, messages or contact details ever
// leave this endpoint (a client is named by the last 4 characters of its id at most). Same owner-made,
// revocable key as push-state / new-providers / app-launches. Each check runs on its own, so one that
// fails is reported as "could not run" and never hides the others.
//
// Response: { at, build, checks: [{ id, title, level: 'ok'|'warn'|'alert', count, items: [text] }],
//             problems: [text], trials: {...} }   — problems lists every warn/alert line, worst first;
//             trials is who left after a free trial (lib/trial-outcomes.js), never a problem.
import { getFounderSettings } from '../../lib/founder-settings.js';
import { dbEnabled, sql, ensureProvidersTable } from '../../lib/db.js';
import { verifyToken, isSessionValid } from '../../lib/auth.js';
import { monitorKeyOk } from '../feedback.js';
import { maskEmail } from '../../lib/app-launch-log.js';
import { APP_BUILD } from '../../lib/app-build.js';
import { ensureCronRunsTable } from '../../lib/cron-runs.js';
import { syncTrialsFromStripe, trialReport } from '../../lib/trial-outcomes.js';
import { cancellationReport } from '../../lib/cancellations.js';
import { billingReconcileReport } from '../../lib/billing-reconcile.js';
import { residueLikePatterns, isResidueLogKey } from '../../lib/outbound-guard.js';

async function founderSession(req, q) {
  const secret = process.env.SESSION_SECRET || '';
  const h = req.headers['authorization'] || '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : '';
  const p = secret && tok ? verifyToken(tok, secret) : null;
  if (!p) return false;
  try { if (p.sid && !(await isSessionValid(q, p.sid))) return false; } catch (e) {}
  const founders = String(process.env.FOUNDER_EMAILS || process.env.OWNER_EMAIL || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean);
  return founders.includes(String(p.e || '').toLowerCase());
}

// Libraries whose shrink means lost work (kv-history TRACKED keeps the copy from before the write).
const SHRINK_KEYS = ['sc_clients', 'sc_session_summaries', 'sc_client_recs', 'sc_client_homecare', 'sc_workspace', 'sc_forms', 'sc_brand_colors', 'sc_courses', 'sc_guides', 'sc_appts', 'sc_note_drafts'];
// Settings that once saved as the literal text `null` and reset a provider's hours/branding (§2q).
const SETTINGS_KEYS = ['sc_availability', 'sc_bizinfo', 'sc_brand_colors', 'sc_business_hours', 'sc_workspace', 'sc_forms'];
// Each scheduled job and the most time that may pass without a successful run (2-3x its schedule).
const CRONS = { 'cron-reminders': 45, 'cron-appt-reminders': 45, 'cron-review-requests': 45, 'cron-provider-reminders': 45, 'cron-checkins': 150, 'cron-automations': 150, 'cron-events': 150, 'cron-nurture': 150, 'cron-orphan-checkout': 150, 'cron-ship': 1560 };

const buildDate = b => { const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(b || '')); return m ? Date.parse(m[1] + 'T00:00:00Z') : 0; };
const tail = id => '…' + String(id || '').slice(-4);

// WHAT shrank, in counts, so a shrink can be judged from the brief without opening the provider's
// data (2026-10-30: "sc_forms went from 49970 to 3239 bytes" said nothing about whether a form was
// lost or one form was simply edited shorter). Compound libraries are broken down by part (the part
// names are the app's own, e.g. tmpls/guides), forms say how many went missing and how many of those
// she deleted herself. Only counts and the app's part names: never a client id, name or any content.
const COMPOUND = { sc_forms: 1, sc_workspace: 1 };
const entries = x => Array.isArray(x) ? x.length : (x && typeof x === 'object' ? Object.keys(x).length : 0);
// The delete record(s) the app keeps for each library (slickchart.html _TOMB_OBJ). A shrink whose
// missing ids are all in these is the provider deleting things, not data loss (2026-11-03: a provider
// tidying 3 clients, 2 courses and a finished note draft read as an ALERT).
export const DELETE_KEYS = { sc_clients: ['sc_deleted_clients', 'sc_merged_ids'], sc_courses: ['sc_hidden_courses'],
  sc_guides: ['sc_hidden_guides'], sc_appts: ['sc_deleted_appts'], sc_note_drafts: ['sc_deleted_note_drafts'], sc_forms: ['sc_hidden_forms'] };
// Same count as lib/kv-history.js contentWeight: entries, plus what each entry holds.
function _weight(str) {
  let v; try { v = JSON.parse(String(str == null ? '' : str)); } catch (e) { return 0; }
  if (Array.isArray(v)) return v.length;
  if (!v || typeof v !== 'object') return 0;
  let n = 0;
  for (const k of Object.keys(v)) { n++; const i = v[k]; if (Array.isArray(i)) n += i.length; else if (i && typeof i === 'object') n += Object.keys(i).length; }
  return n;
}
// The per-client maps whose value is a LIST that grows (slickchart.html _CLIENT_MAP_LIST), with the
// same entry key the app merges by. "2 entries before, 2 now" said nothing when dri…'s
// sc_session_summaries lost 678 bytes on 2026-12-18: the clients were all there, and the question was
// whether a visit summary inside one went missing or one was edited shorter. Counts only.
const LIST_ITEM_KEY = {
  sc_session_summaries: x => x ? String(x._draftDate || x.ts || x.date || '') : '',
  sc_photo_index: x => x ? String(x.pid || x.ts || '') : '',
  sc_attendance: x => x ? String(x.id || '') : '',
};
export function explainListItems(k, a, b) {
  const keyFn = LIST_ITEM_KEY[k];
  if (!keyFn || !a || typeof a !== 'object' || Array.isArray(a)) return '';
  const bb = (b && typeof b === 'object' && !Array.isArray(b)) ? b : {};
  let before = 0, now = 0, gone = 0, shorter = 0, keyless = 0;
  for (const cid of Object.keys(a)) {
    const la = Array.isArray(a[cid]) ? a[cid] : [], lb = Array.isArray(bb[cid]) ? bb[cid] : [];
    before += la.length;
    const byKey = {};
    lb.forEach(x => { const kk = keyFn(x); if (kk) byKey[kk] = x; });
    for (const x of la) {
      const kk = keyFn(x);
      if (!kk) { keyless++; continue; }
      if (!(kk in byKey)) { gone++; continue; }
      if (JSON.stringify(byKey[kk]).length < JSON.stringify(x).length * 0.75) shorter++;
    }
  }
  for (const cid of Object.keys(bb)) now += Array.isArray(bb[cid]) ? bb[cid].length : 0;
  let out = '. Items inside: ' + before + ' before, ' + now + ' now; ' + gone + ' gone, ' + shorter + ' edited much shorter';
  if (keyless) out += ', ' + keyless + ' with no key';
  return out;
}
// Ids of a library: an object keyed by id, or a list of {id}. null when the shape is neither.
function idsOf(x) {
  if (Array.isArray(x)) { const ids = x.map(e => e && typeof e === 'object' && e.id != null ? String(e.id) : null); return ids.every(Boolean) ? ids : null; }
  return (x && typeof x === 'object') ? Object.keys(x) : null;
}
// A delete record is {id: stamp} or [id, ...]; a negative stamp is a put-back (lib/clients.js).
function deletedSet(vals) {
  const out = {};
  for (const v of vals) { let o; try { o = JSON.parse(v); } catch (e) { continue; }
    if (Array.isArray(o)) o.forEach(id => { out[String(id)] = 1; });
    else if (o && typeof o === 'object') for (const [id, st] of Object.entries(o)) if (!(typeof st === 'number' && st < 0)) out[id] = 1; }
  return out;
}
// sc_note_drafts is {clientId: draft}. A draft leaves the map for one of four reasons, and only the
// last one can be work at risk. Its delete record keys are "nd:<clientId>" (slickchart.html
// _expireCommittedDraft), so a plain id lookup read every expiry as "not deleted by her" and raised a
// false alert. Counts and characters only, never text.
export function explainNoteDrafts(oldV, nowV, tomb, goneClients) {
  let a, b; try { a = JSON.parse(oldV); b = nowV == null ? {} : JSON.parse(nowV); } catch (e) { return ''; }
  if (!a || typeof a !== 'object' || Array.isArray(a)) return '';
  if (!b || typeof b !== 'object') b = {};
  tomb = tomb || {}; goneClients = goneClients || {};
  const typed = d => { let n = 0; try { const sec = d && d.sections; if (sec && typeof sec === 'object') for (const v of Object.values(sec)) n += String(v == null ? '' : v).trim().length; } catch (e) {} return n; };
  let expired = 0, client = 0, saved = 0, open = 0, openChars = 0, moved = 0;
  const gone = Object.keys(a).filter(id => !(id in b));
  for (const id of gone) {
    const d = a[id] || {};
    if (('nd:' + id) in tomb) expired++;
    else if (id in goneClients) client++;
    else if (d.committed) saved++;
    else { open++; openChars += typed(d); }
  }
  // An entry still there under the same id but now empty of typing is "moved/cleared", reported apart.
  for (const id of Object.keys(a)) if (id in b && typed(a[id]) > 0 && typed(b[id]) === 0) moved++;
  const mine = expired + client + saved;
  let out = '. Entries: ' + Object.keys(a).length + ' before, ' + Object.keys(b).length + ' now (' + mine + ' of the ' + gone.length + ' gone were deleted by her)';
  out += '. Gone: ' + expired + ' expired (visit saved), ' + client + ' client removed or merged, ' + saved + ' saved visit, ' + open + ' UNSAVED (' + openChars + ' typed characters)';
  if (moved) out += '; ' + moved + ' emptied in place';
  return out;
}
// A new provider's Courses tab starts with her profession's sample courses. Changing her profession
// swaps that untouched set for the new one (often none), with no delete record because she deleted
// nothing (slickchart.html _reseedCoursesIfDefault). Read live it raised a warning for every new
// provider (2026-10-29, 2026-11-08 ros…). A course she made or edited carries _ts; a sample she never
// touched is a Draft with no _ts, no lessons, no cover and nobody enrolled.
// A "prev-launch-cut-off" is logged at the START of a launch about the launch before it. That earlier
// launch only died mid-launch if it never logged its boot timings ("boot-ms ... done"); if it did, the
// app had fully opened and was closed later while in use. Reporting both as "mid-launch" was a false alarm.
// Why a device's storage failed, in words, from its own report (builds from 2026-11-11 on).
export function storageWhy(p) {
  const bits = [];
  const w = String((p && p.idbWhy) || '').slice(0, 140);
  if (w) bits.push('the phone said: ' + w);
  else if (p && p.idbWhy === '') bits.push('no error given');
  if (p && p.idbOff) bits.push('switched off for this session after 3 failed opens');
  if (p && p.memKeys) bits.push('held in memory: ' + String(p.memKeys).slice(0, 120));
  if (p && p.storageKB != null && (p.memOnly || 0) > 0) bits.push('settings box ' + p.storageKB + ' KB');
  if (p && p.diskFreeMB != null && p.diskQuotaMB) bits.push(p.diskFreeMB + ' MB free of ' + p.diskQuotaMB + ' MB' + (Number(p.diskFreeMB) < 50 ? ' (nearly full)' : ''));
  return bits.length ? ' (' + bits.join('; ') + ')' : '';
}

export function cutOffKinds(events) {
  const ev = (Array.isArray(events) ? events : []).filter(e => e && e.e);
  let midLaunch = 0, whileOpen = 0, opened = null; // null = nothing seen yet in the window
  for (const e of ev) {
    if (e.e === 'prev-launch-cut-off') {
      if (opened === true) whileOpen++; else midLaunch++;
    } else if (e.e === 'launch') opened = false;
    else if (e.e === 'boot-ms' && /\bdone\b/.test(String(e.d || ''))) opened = true;
  }
  return { midLaunch, whileOpen };
}

export function courseSampleGone(oldV, nowV) {
  let a, b; try { a = JSON.parse(oldV); b = nowV == null ? [] : JSON.parse(nowV); } catch (e) { return null; }
  if (!Array.isArray(a)) return null;
  const now = new Set((Array.isArray(b) ? b : []).map(c => c && c.id));
  const gone = a.filter(c => c && c.id && !now.has(c.id));
  const sample = c => String(c.status || '') === 'Draft' && !c._ts && !(Number(c.enrolled) > 0) && !(Number(c.revenue) > 0) && !(Array.isArray(c.lessons) && c.lessons.length) && !c.cover;
  return { gone: gone.length, samples: gone.filter(sample).length, sampleIds: gone.filter(sample).map(c => c.id) };
}
// A per-client map loses a client's entry when SHE deletes or merges that client (and the sample
// cleanup retires the three sample clients). 2026-12-21 a summaries shrink on a real account could not
// be told apart from the §0.8 sync loss, because nothing said whose clients went. Say it.
export const CLIENT_MAP_KEYS = { sc_session_summaries: 1, sc_client_recs: 1, sc_client_homecare: 1 };
export function explainShrink(k, oldV, nowV, hiddenV, goneClients) {
  let a, b, hid = {};
  try { a = JSON.parse(oldV); b = nowV == null ? null : JSON.parse(nowV); } catch (e) { return ''; }
  if (hiddenV && typeof hiddenV === 'object') hid = hiddenV; else try { hid = JSON.parse(hiddenV || '{}') || {}; } catch (e) {}
  if (!a || typeof a !== 'object') return '';
  if (!COMPOUND[k] || Array.isArray(a)) {
    let out = '. Entries: ' + entries(a) + ' before, ' + entries(b) + ' now';
    const ia = idsOf(a), ib = idsOf(b);
    if (ia && DELETE_KEYS[k]) {
      const now = new Set(ib || []);
      const gone = ia.filter(id => !now.has(id));
      if (gone.length) out += ' (' + gone.filter(id => id in hid).length + ' of the ' + gone.length + ' gone were deleted by her)';
    }
    // A per-client map ({clientId: [...]}) can hold a slot for a client with nothing in it. On
    // 2026-11-24 tif…'s sc_client_homecare went 231 entries -> 0 at ~20 bytes an entry: an id and
    // []. Say how many of the gone entries held nothing, so a cleared set of empty slots is not
    // read as a provider's homecare lost.
    if (!Array.isArray(a)) {
      const nowK = new Set((b && typeof b === 'object' && !Array.isArray(b)) ? Object.keys(b) : []);
      const gone = Object.keys(a).filter(id => !nowK.has(id));
      const isEmpty = v => v == null || v === '' || (Array.isArray(v) ? v.length === 0 : (typeof v === 'object' && Object.keys(v).length === 0));
      if (gone.length && !DELETE_KEYS[k]) out += ' (' + gone.filter(id => isEmpty(a[id])).length + ' of the ' + gone.length + ' gone held nothing)';
      if (gone.length && CLIENT_MAP_KEYS[k] && goneClients && typeof goneClients === 'object') {
        const dc = gone.filter(id => id in goneClients).length;
        const tidy = gone.filter(id => id in goneClients || isEmpty(a[id])).length;
        out += ' (' + dc + ' of the ' + gone.length + ' gone are clients she deleted or merged' + (tidy === gone.length ? '; every one gone was deleted or empty' : '') + ')';
      }
    }
    out += explainListItems(k, a, b);
    return out;
  }
  const bb = (b && typeof b === 'object') ? b : {};
  const parts = [];
  // A per-client map inside the blob (sc_workspace.clientHomecare) holds a slot for clients with
  // nothing in it, same as the dedicated key above. On 2026-11-28 cry…'s clientHomecare went 518 -> 240
  // entries at ~22 bytes an entry and raised an ALERT with no way to tell empty slots from homecare.
  // Count the gone entries that held nothing across every shrunk map, so the caller can tell.
  const isEmptyV = v => v == null || v === '' || (Array.isArray(v) ? v.length === 0 : (typeof v === 'object' && Object.keys(v).length === 0));
  let goneAll = 0, goneEmpty = 0;
  for (const p of Object.keys(a)) {
    const ob = JSON.stringify(a[p] || '').length, nb = JSON.stringify(bb[p] == null ? '' : bb[p]).length;
    const oe = entries(a[p]), ne = entries(bb[p]);
    if (ne < oe || nb < ob * 0.75) {
      parts.push(p + ' ' + oe + '\u2192' + ne + ' entries (' + ob + '\u2192' + nb + ' bytes)');
      const av = a[p], bv = bb[p];
      if (av && typeof av === 'object' && !Array.isArray(av)) {
        const nowK = new Set((bv && typeof bv === 'object' && !Array.isArray(bv)) ? Object.keys(bv) : []);
        const gone = Object.keys(av).filter(id => !nowK.has(id));
        goneAll += gone.length; goneEmpty += gone.filter(id => isEmptyV(av[id])).length;
      } else if (Array.isArray(av)) { goneAll += Math.max(0, av.length - (Array.isArray(bv) ? bv.length : 0)); }
    }
  }
  let out = parts.length ? '. Shrank: ' + parts.slice(0, 6).join(', ') : '';
  if (goneAll && k !== 'sc_forms') out += ' (' + goneEmpty + ' of the ' + goneAll + ' gone held nothing)';
  if (k === 'sc_forms' && a.tmpls && typeof a.tmpls === 'object') {
    const now = (bb.tmpls && typeof bb.tmpls === 'object') ? bb.tmpls : {};
    const gone = Object.keys(a.tmpls).filter(id => !(id in now));
    const deleted = gone.filter(id => id in hid).length;
    const shorter = Object.keys(a.tmpls).filter(id => id in now && JSON.stringify(now[id]).length < JSON.stringify(a.tmpls[id]).length * 0.75).length;
    out += '. Forms: ' + gone.length + ' gone (' + deleted + ' deleted by her), ' + shorter + ' edited much shorter';
  }
  return out;
}

export async function runSweep(q) {
  const checks = [];
  const emails = {};
  try { (await q`SELECT id, email FROM providers`).forEach(r => { emails[r.id] = maskEmail(r.email); }); } catch (e) {}
  const who = id => emails[id] || ('account ' + tail(id));
  async function check(id, title, fn) {
    try {
      const r = await fn();
      checks.push({ id, title, level: r.level || (r.items && r.items.length ? 'warn' : 'ok'), count: r.items ? r.items.length : 0, items: (r.items || []).slice(0, 25), note: r.note });
    } catch (e) {
      checks.push({ id, title, level: 'warn', count: 0, items: ['could not run: ' + String((e && e.message) || e).slice(0, 120)] });
    }
  }

  // 1. §0: two provider accounts on one Square merchant is the original cross-account incident.
  await check('isolation-square', 'No two accounts share a Square business', async () => {
    const rows = await q`SELECT merchant_id, array_agg(provider_id) AS ids FROM square_connections
      WHERE merchant_id IS NOT NULL AND merchant_id <> '' GROUP BY merchant_id HAVING count(DISTINCT provider_id) > 1`;
    return { level: rows.length ? 'alert' : 'ok', items: rows.map(r => 'Square business …' + String(r.merchant_id).slice(-4) + ' is connected to ' + r.ids.length + ' accounts: ' + r.ids.map(who).join(', ')) };
  });

  // 2. A library that shrank in the last day (kv_history keeps the copy from before each shrink).
  await check('data-shrink', 'No saved library shrank sharply in the last day', async () => {
    // Sizes first; the two values are read one pair at a time, only for a shrink worth explaining.
    // Reading 60 pairs of full client lists in one answer can pass the database's 64 MB answer limit
    // (the kv-size check failed exactly that way on 2026-11-18).
    const rows = await q`SELECT h.id AS hid, h.owner, h.k, h.items AS old_items, h.bytes AS old_bytes, length(kv.v) AS now_bytes, h.saved_at
      FROM kv_history h LEFT JOIN kv ON kv.owner = h.owner AND kv.k = h.k
      WHERE h.reason = 'shrink' AND h.saved_at > now() - interval '26 hours' AND h.k = ANY(${SHRINK_KEYS})
      ORDER BY h.saved_at DESC LIMIT 60`;
    // First run on live data (2026-10-29): a new provider clearing the 3 starter courses read as an
    // alert. A shrink of a few hundred bytes is a provider tidying up; an alert needs real work at stake.
    const seen = new Set(), items = []; let big = false;
    for (const r of rows) {
      const key = r.owner + '|' + r.k;
      if (seen.has(key) || !((r.old_bytes || 0) > 200 && (r.now_bytes || 0) < (r.old_bytes || 0) * 0.8)) continue;
      seen.add(key);
      try {
        const pv = await q`SELECT h.v AS old_v, kv.v AS now_v FROM kv_history h LEFT JOIN kv ON kv.owner = h.owner AND kv.k = h.k
          WHERE h.id = ${r.hid} AND h.owner = ${r.owner}`;
        r.old_v = pv[0] && pv[0].old_v; r.now_v = pv[0] && pv[0].now_v;
      } catch (e) { r.old_v = null; r.now_v = null; }
      let del = {};
      if (DELETE_KEYS[r.k]) { try { del = deletedSet((await q`SELECT v FROM kv WHERE owner = ${r.owner} AND k = ANY(${DELETE_KEYS[r.k]})`).map(x => x.v)); } catch (e) {} }
      let why;
      if (r.k === 'sc_note_drafts') {
        let gc = {};
        try { gc = deletedSet((await q`SELECT v FROM kv WHERE owner = ${r.owner} AND k = ANY(${['sc_deleted_clients', 'sc_merged_ids']})`).map(x => x.v)); } catch (e) {}
        why = explainNoteDrafts(r.old_v, r.now_v, del, gc);
      } else {
        let gc = null;
        if (CLIENT_MAP_KEYS[r.k]) { try { gc = deletedSet((await q`SELECT v FROM kv WHERE owner = ${r.owner} AND k = ANY(${['sc_deleted_clients', 'sc_merged_ids']})`).map(x => x.v)); } catch (e) { gc = null; } }
        why = explainShrink(r.k, r.old_v, r.now_v, del, gc);
      }
      // Every missing entry is one she deleted (or a finished draft): tidying, not loss. Still listed.
      const m = / \((\d+) of the (\d+) gone were deleted by her\)/.exec(why);
      let allHers = !!(m && m[1] === m[2]);
      if (r.k === 'sc_courses') {
        const cs = courseSampleGone(r.old_v, r.now_v);
        if (cs && cs.samples) {
          const hidden = cs.sampleIds.filter(id => id in del).length;
          // Only untouched sample courses went: a profession reseed, nothing of hers. Not listed.
          if (cs.samples === cs.gone) continue;
          why += '. Gone: ' + cs.samples + ' untouched sample courses, ' + (cs.gone - cs.samples) + ' of her own';
          if (m && Number(m[1]) + cs.samples - hidden >= Number(m[2])) allHers = true;
        }
      }
      // A note draft that left because its visit was saved is the app working (2026-11-19: every new
      // provider's first visit raised this warn). Listed only when something unsaved went with it.
      if (r.k === 'sc_note_drafts' && allHers && / 0 UNSAVED /.test(why)) continue;
      // Every entry that went was an empty slot and nothing that stayed got shorter: no work lost.
      const em = / \((\d+) of the (\d+) gone held nothing\)/.exec(why);
      if (em && em[1] === em[2] && _weight(r.now_v) >= _weight(r.old_v) - Number(em[2])) continue;
      // Every entry that went was empty or belonged to a client she deleted or merged: tidying, still listed.
      if (/; every one gone was deleted or empty\)/.test(why)) allHers = true;
      if ((r.old_bytes || 0) > 2000 && !allHers) big = true;
      items.push(who(r.owner) + ': ' + r.k + ' went from ' + r.old_bytes + ' to ' + (r.now_bytes || 0) + ' bytes (' + (r.old_items != null ? r.old_items + ' items before; ' : '') + 'earlier copy kept)' + why);
    }
    return { level: big ? 'alert' : (items.length ? 'warn' : 'ok'), items };
  });

  // 3. Settings stored as an empty value (§2q: hours saved as `null` reset every device).
  await check('settings-empty', 'No settings saved as empty', async () => {
    // Only accounts in use (signed in on some device in the last 2 days). The app repairs an empty
    // copy from the device the moment it opens (_healAvailability, _mergeStamped), so an empty value
    // on an account nobody has opened is harmless and waits for that; on an account in use it is a bug.
    const rows = await q`SELECT owner, k FROM kv WHERE k = ANY(${SETTINGS_KEYS}) AND (v IS NULL OR btrim(v) IN ('null', '', '""'))
      AND EXISTS (SELECT 1 FROM sessions s WHERE s.provider_id = kv.owner AND s.last_seen_at > now() - interval '2 days' AND NOT coalesce(s.revoked, false))`;
    return { items: rows.map(r => who(r.owner) + ': ' + r.k + ' is empty on the server') };
  });

  // 4. Founder alerts that reached no phone, and feedback that was never alerted (§0b, 2026-10-21).
  await check('founder-alerts', 'Every alert to Ashley went out', async () => {
    const rows = await q`SELECT kind, subject, skipped, devices, sent, detail, at FROM notify_log
      WHERE at > now() - interval '26 hours' AND (coalesce(sent, 0) = 0 OR coalesce(skipped, '') <> '' OR detail LIKE '%failed%')
      AND coalesce(skipped, '') NOT LIKE 'already announced%' AND coalesce(skipped, '') NOT LIKE 'by her choice:%' AND coalesce(detail, '') NOT LIKE '%already covered%'
      ORDER BY at DESC LIMIT 20`;
    const items = rows.map(r => r.kind + ' alert' + (r.subject ? ' (' + maskEmail(r.subject) + ')' : '') + ': ' + (r.skipped ? 'skipped, ' + String(r.skipped).slice(0, 80) : 'reached ' + (r.sent || 0) + ' of ' + (r.devices || 0) + ' phones') + (r.detail ? '; ' + String(r.detail).slice(0, 80) : ''));
    try {
      const fb = await q`SELECT f.id FROM feedback f WHERE f.ts > now() - interval '26 hours' AND f.ts < now() - interval '10 minutes'
        AND coalesce(f.message, '') <> '' AND NOT EXISTS (SELECT 1 FROM notify_log n WHERE n.kind = 'feedback' AND n.at BETWEEN f.ts AND f.ts + interval '10 minutes')`;
      if (fb.length) items.push(fb.length + ' feedback message(s) with no alert record');
    } catch (e) {}
    return { level: items.length ? 'alert' : 'ok', items };
  });

  // 5. Devices whose saves are not reaching the account, or whose storage / loaders are failing.
  // The provider app's events list is ONE response, and Vercel refuses one over ~4.5 MB. Past that,
  // every poll failed and no form or check-in reached the provider (Josie, 2026-11-06). The list is
  // slimmed since build 2026-11-04i; this says how big the whole thing would be, per account.
  // 2026-11-18: sc_autos and sc_imported_products copied themselves on every sync until the save was
  // refused as too large (Lisa 85 MB). Devices only report it from build 2026-11-17a, so read the
  // ACCOUNT copies too: any saved value near the 4.5 MB save limit, and how much of it is repeats.
  await check('kv-size', 'Every saved list fits in one save', async () => {
    // Sizes only: on its first live run (2026-11-18) reading the values themselves came to over 64 MB
    // and the database refused the whole answer. Repeats are counted inside the database, one row at
    // a time, so one odd value can only lose its own repeat count.
    const rows = await q`SELECT owner, k, octet_length(v)::bigint AS bytes FROM kv WHERE octet_length(v) > 1500000 ORDER BY octet_length(v) DESC LIMIT 40`;
    const items = [];
    for (const r of rows) {
      let rep = '';
      try {
        const c = await q`SELECT jsonb_array_length(v::jsonb)::int AS n, (SELECT count(DISTINCT e)::int FROM jsonb_array_elements(v::jsonb) e) AS u
          FROM kv WHERE owner = ${r.owner} AND k = ${r.k} AND left(ltrim(v), 1) = '['`;
        if (c[0] && c[0].u < c[0].n) rep = ', ' + c[0].n + ' rows of which ' + (c[0].n - c[0].u) + ' are exact repeats';
      } catch (e) {}
      items.push(who(r.owner) + ': ' + r.k + ' is ' + (Number(r.bytes) / 1e6).toFixed(1) + ' MB' + rep + (Number(r.bytes) > 4300000 ? ' (over one request: only builds from 2026-11-18e save it, in pieces)' : ''));
    }
    return { items, level: rows.some(r => Number(r.bytes) > 4300000) ? 'warn' : (rows.length ? 'warn' : 'ok') };
  });

  // A new device (or one whose saved copy is stale) reads the WHOLE account in one response.
  // Vercel refuses a BUFFERED response over 4.5 MB, but not a streamed one ("The response body size
  // limit is 4.5 MB, except for streamed responses", Vercel Functions Limits), and since 2026-11-18c
  // api/store.js streams any read over 3.5 MB (sendJson). So a big account still opens; this lists
  // the big ones for capacity only and never alerts on size alone (it alerted on a 5.3 MB account that
  // was opening fine, 2026-11-22). Measured as JSON-escaped, the form the response carries.
  await check('first-read', 'Every account fits in one first read on a new device', async () => {
    const rows = await q`SELECT owner, sum(octet_length(to_json(v)::text))::bigint AS bytes FROM kv
      GROUP BY owner HAVING sum(octet_length(to_json(v)::text)) > 3000000 ORDER BY 2 DESC LIMIT 20`;
    const items = rows.map(r => who(r.owner) + ': whole account is ' + (Number(r.bytes) / 1e6).toFixed(1) + ' MB'
      + (Number(r.bytes) > 3500000 ? ' (a new device reads it in pieces)' : ''));
    return { items, level: rows.length ? 'warn' : 'ok' };
  });

  await check('events-size', 'Client submissions fit in one download', async () => {
    const rows = await q`SELECT provider_id, count(*)::int AS n, sum(octet_length(payload::text))::bigint AS bytes FROM (
        SELECT provider_id, payload, row_number() OVER (PARTITION BY provider_id ORDER BY created_at DESC) AS rn FROM client_events) t
      WHERE rn <= 2000 GROUP BY provider_id HAVING sum(octet_length(payload::text)) > 2500000 ORDER BY bytes DESC`;
    const items = rows.map(r => who(r.provider_id) + ': newest ' + r.n + ' events weigh ' + (Number(r.bytes) / 1e6).toFixed(1) + ' MB'
      + (Number(r.bytes) > 4300000 ? ' (over the 4.5 MB limit: builds before 2026-11-04i get NO submissions)' : ''));
    return { items, level: rows.some(r => Number(r.bytes) > 4300000) ? 'warn' : 'ok' };
  });

  // Two questions in one form on ONE id (2026-11-26, Maddie: "My form answers are all messed up and not
  // matching with the correct questions"). The client's answers are saved by question id, so the two
  // share one answer. Build 2026-11-26b stops new ones and splits old ones as each device opens them;
  // this says which accounts still hold one, and how many recent submissions were filled that way.
  // Counts only, worked out inside the database one account at a time (§0.9: never every value at once).
  await check('form-shared-ids', 'No form has two questions on one id', async () => {
    const owners = await q`SELECT owner FROM kv WHERE k = 'sc_forms' AND left(ltrim(v), 1) = '{' LIMIT 3000`;
    const forms = {};
    for (const o of owners) {
      try {
        const r = await q`SELECT count(*)::int AS n FROM (
            SELECT t.key FROM kv, jsonb_each(CASE WHEN jsonb_typeof(kv.v::jsonb->'tmpls') = 'object' THEN kv.v::jsonb->'tmpls' ELSE '{}'::jsonb END) t,
              jsonb_array_elements(CASE WHEN jsonb_typeof(t.value->'qs') = 'array' THEN t.value->'qs' ELSE '[]'::jsonb END) qq
            WHERE kv.owner = ${o.owner} AND kv.k = 'sc_forms' AND qq->>'id' IS NOT NULL
            GROUP BY t.key, qq->>'id' HAVING count(*) > 1) d`;
        if (r[0] && r[0].n) forms[o.owner] = r[0].n;
      } catch (e) {}
    }
    const since = Date.now() - 30 * 86400000;
    const subs = {};
    try {
      const r = await q`SELECT provider_id, count(*)::int AS n FROM client_events
        WHERE kind = 'form' AND created_at > ${since} AND jsonb_typeof(payload->'qs') = 'array'
          AND (SELECT count(*) FROM jsonb_array_elements(payload->'qs') x WHERE x->>'id' IS NOT NULL)
            > (SELECT count(DISTINCT x->>'id') FROM jsonb_array_elements(payload->'qs') x WHERE x->>'id' IS NOT NULL)
        GROUP BY provider_id`;
      r.forEach(x => { subs[x.provider_id] = x.n; });
    } catch (e) {}
    const ids = [...new Set(Object.keys(forms).concat(Object.keys(subs)))];
    const items = ids.map(id => who(id) + ': ' + (forms[id] || 0) + ' pair(s) of questions sharing an id in her saved forms (each device splits them on open; saved for good when she next saves that form), '
      + (subs[id] || 0) + ' client submission(s) in the last 30 days filled that way (shown as one answer for both questions)');
    return { items, level: items.length ? 'warn' : 'ok' };
  });

  // The same fault in ANY saved list (2026-11-27, Ashley: "make sure to permanently fix this and anything
  // like it"): two DIFFERENT rows under one id. Everything that merges, edits or deletes by id then
  // treats them as one, so one of them shows in the other's place or quietly drops on the next sync
  // (custom products made on different days were all "cust1"). Exact repeats are the kv-size check's
  // business, not this one. Counted inside the database, one saved list at a time, ids only.
  await check('dup-row-ids', 'No saved list has two different rows on one id', async () => {
    const by = {};
    const add = (o, k, n) => { if (n) (by[o] = by[o] || []).push(k + ' ' + n); };
    try {
      // One pass inside the database; a value that is not valid JSON is skipped, never fatal.
      const r = await q`WITH ok AS MATERIALIZED (SELECT owner, k, v::jsonb AS j FROM kv
          WHERE left(ltrim(v), 1) = '[' AND octet_length(v) BETWEEN 20 AND 4500000
            AND pg_input_is_valid(v, 'jsonb'))
        SELECT owner, k, count(*)::int AS n FROM (SELECT owner, k, e->>'id' AS id FROM ok, jsonb_array_elements(ok.j) e
          WHERE jsonb_typeof(e) = 'object' AND coalesce(e->>'id', '') <> ''
          GROUP BY owner, k, e->>'id' HAVING count(DISTINCT (e - '_ts' - 'clicks' - 'earnings' - 'inOffice')::text) > 1) d
        GROUP BY owner, k ORDER BY owner, k LIMIT 500`;
      r.forEach(x => add(x.owner, x.k, x.n));
    } catch (e) {
      // No pg_input_is_valid (Postgres before 16): one saved list at a time, so a bad value loses only itself.
      const rows = await q`SELECT owner, k FROM kv WHERE left(ltrim(v), 1) = '[' AND octet_length(v) BETWEEN 20 AND 4500000
        ORDER BY owner, k LIMIT 3000`;
      for (const x of rows) {
        try {
          const c = await q`SELECT count(*)::int AS n FROM (SELECT e->>'id' AS id FROM kv, jsonb_array_elements(kv.v::jsonb) e
              WHERE kv.owner = ${x.owner} AND kv.k = ${x.k} AND jsonb_typeof(e) = 'object' AND coalesce(e->>'id', '') <> ''
              GROUP BY e->>'id' HAVING count(DISTINCT (e - '_ts' - 'clicks' - 'earnings' - 'inOffice')::text) > 1) d`;
          add(x.owner, x.k, c[0] && c[0].n);
        } catch (e2) {}
      }
    }
    const items = Object.keys(by).map(o => who(o) + ': ' + by[o].join(', ') + ' id(s) held by two different rows');
    return { items, level: items.length ? 'warn' : 'ok' };
  });

  await check('device-health', 'Every device is saving to the account', async () => {
    const rows = await q`SELECT provider_id, device_key, report, updated_at FROM device_reports WHERE updated_at > now() - interval '3 days'`;
    const items = [];
    for (const r of rows) {
      const p = r.report || {}, bad = [];
      // 1 or 2 is a save still in its few-second delay when the report was taken (first live run).
      if (_stuck(p) >= 5) bad.push(_stuck(p) + ' changes not yet saved to the account');
      if ((p.memOnly || 0) > 0) bad.push(p.memOnly + ' items held only in memory');
      if (p.idbWorks === false) bad.push('device storage not working' + storageWhy(p));
      if (p.reloadFails) bad.push('screens failing to reload: ' + String(p.reloadFails).slice(0, 80));
      if ((p.evPollFails || 0) >= 3) bad.push('client submissions are not reaching it: the last ' + p.evPollFails + ' checks for new forms and check-ins failed (status ' + (p.evPollStatus || '?') + ')');
      if ((p.storageKB || 0) > 4300) bad.push('device storage nearly full (' + p.storageKB + ' KB of about 5000)');
      if (bad.length) items.push(who(r.provider_id) + ', ' + (p.platform || '?') + ' ' + (p.kind || '') + ' …' + String(r.device_key).slice(-4) + ': ' + bad.join('; '));
    }
    return { items };
  });

  // 6. Scheduled jobs (client reminders, check-ins, automations): ran recently and finished OK.
  await check('scheduled-jobs', 'Every scheduled job is running', async () => {
    await ensureCronRunsTable(q);
    const rows = await q`SELECT DISTINCT ON (name) name, finished_at, ok, status, summary FROM cron_runs WHERE finished_at IS NOT NULL ORDER BY name, finished_at DESC`;
    const okRows = await q`SELECT name, max(finished_at) AS last_ok, count(*) FILTER (WHERE NOT ok AND finished_at > now() - interval '26 hours') AS fails
      FROM cron_runs WHERE finished_at IS NOT NULL GROUP BY name`;
    // Started and never finished (lib/cron-runs.js writes a row at the start): stopped for time.
    const stuck = {}, stuckAt = {}, speed = {};
    try { (await q`SELECT name, count(*)::int AS n, array_agg(to_char(started_at AT TIME ZONE 'UTC', 'HH24:MI') ORDER BY started_at) AS at FROM cron_runs WHERE finished_at IS NULL
      AND started_at < now() - interval '15 minutes' AND started_at > now() - interval '26 hours' GROUP BY name`).forEach(r => { stuck[r.name] = r.n; stuckAt[r.name] = r.at || []; }); } catch (e) {}
    // How long the FINISHED runs took, so a run that did not finish can be read against them: near
    // the platform's time limit means the job is too slow; far under it means something hung.
    try { (await q`SELECT name, count(*)::int AS n,
        round(max(extract(epoch FROM finished_at - started_at)))::int AS slowest,
        round(percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM finished_at - started_at)))::int AS typical
      FROM cron_runs WHERE finished_at IS NOT NULL AND started_at > now() - interval '26 hours' GROUP BY name`).forEach(r => { speed[r.name] = r; }); } catch (e) {}
    const last = {}; rows.forEach(r => { last[r.name] = r; });
    const lastOk = {}; okRows.forEach(r => { lastOk[r.name] = r; });
    const anyRecorded = rows.length > 0;
    const items = []; let level = 'ok';
    for (const [name, maxMin] of Object.entries(CRONS)) {
      const r = last[name];
      if (stuck[name]) {
        const sp = speed[name];
        const at = (stuckAt[name] || []).slice(0, 6).join(', ');
        items.push(name + ': started ' + stuck[name] + 'x in the last day and never finished (stopped for running too long?)'
          + (at ? '; started at ' + at + ' UTC' : '')
          + (sp ? '; the ' + sp.n + ' that finished took ' + sp.typical + 's typically, ' + sp.slowest + 's at most' : ''));
        level = 'alert';
      }
      if (!r) { if (anyRecorded && !stuck[name]) { items.push(name + ': no run recorded'); level = 'alert'; } continue; }
      const mins = Math.round((Date.now() - new Date(r.finished_at).getTime()) / 60000);
      if (mins > maxMin) { items.push(name + ': last ran ' + mins + ' minutes ago'); level = 'alert'; }
      const sm = (r.summary && typeof r.summary === 'object') ? r.summary : {};
      if (!r.ok && name === 'cron-ship' && sm.noToken) { items.push('cron-ship: the nightly update starter has no GitHub key yet (GITHUB_DEPLOY_TOKEN in Vercel), so approved changes wait for GitHub\'s own late schedule'); if (level === 'ok') level = 'warn'; }
      else if (!r.ok) { items.push(name + ': last run failed (status ' + r.status + ')'); if (level === 'ok') level = 'warn'; }
      const f = lastOk[name] && Number(lastOk[name].fails);
      if (f > 2) items.push(name + ': ' + f + ' failed runs in the last day');
    }
    return { level, items, note: anyRecorded ? undefined : 'no runs recorded yet (recording starts with build 2026-10-29b)' };
  });

  // 7. Square connections that should have refreshed and did not.
  await check('square-tokens', 'Every Square connection is current', async () => {
    let rows;
    try { rows = await q`SELECT provider_id, expires_at, refresh_error FROM square_connections WHERE expires_at IS NOT NULL AND expires_at < now() + interval '6 days'`; }
    catch (e) { rows = await q`SELECT provider_id, expires_at FROM square_connections WHERE expires_at IS NOT NULL AND expires_at < now() + interval '6 days'`; }
    const items = rows.map(r => who(r.provider_id) + ': Square sign-in ' + (new Date(r.expires_at) < new Date() ? 'EXPIRED ' : 'expires ') + new Date(r.expires_at).toISOString().slice(0, 10) + ' and has not refreshed' + (r.refresh_error ? ' (Square said: ' + String(r.refresh_error).slice(0, 80) + ')' : ''));
    return { level: rows.some(r => new Date(r.expires_at) < new Date()) ? 'alert' : (items.length ? 'warn' : 'ok'), items };
  });

  // 7b. A booking link that cannot see her calendar drops every visitor to "request a time" and
  // never shows an open slot (Kristen, 2026-11-17: "my link isn't working"). The reason is recorded
  // by lib/booking.js noteBookingBlind each time the page asks for times and cannot get them.
  await check('booking-blind', 'Every instant booking link can see its calendar', async () => {
    let rows = [];
    try { rows = await q`SELECT provider_id, reason, at FROM booking_blind WHERE at > now() - interval '3 days' ORDER BY at DESC`; }
    catch (e) { return { items: [], note: 'nothing recorded yet' }; }
    return { items: rows.map(r => who(r.provider_id) + ': booking link could not read her calendar (' + String(r.reason || 'unknown').slice(0, 160) + '), last ' + new Date(r.at).toISOString().slice(0, 16).replace('T', ' ') + ' UTC') };
  });

  // 8. Billing: a provider using the app on a lapsed plan, or a paid plan with no account to use it.
  await check('billing', 'Every paying provider can get in', async () => {
    const items = [];
    const lapsed = await q`SELECT s.email, s.status FROM subscriptions s JOIN providers p ON lower(p.email) = lower(s.email)
      WHERE s.status IN ('past_due', 'unpaid', 'incomplete') AND EXISTS (SELECT 1 FROM sessions x WHERE x.provider_id = p.id AND x.last_seen_at > now() - interval '7 days')`;
    // Board B2 (2026-12-31): did her phone alert go out? lib/billing-alert.js records one row per
    // failed payment in billing_alerts; without reading it nobody could tell whether the alert reached
    // her. Read only her own row, by her email.
    for (const r of lapsed) {
      let note = '';
      try {
        const a = await q`SELECT to_char(sent_at AT TIME ZONE 'America/Los_Angeles', 'Mon DD') AS d, devices FROM billing_alerts
          WHERE lower(email) = lower(${r.email}) AND sent_at > now() - interval '40 days' ORDER BY sent_at DESC LIMIT 1`;
        note = a && a.length ? ' (phone alert sent ' + a[0].d + ' to ' + (a[0].devices || 0) + ' device' + (a[0].devices === 1 ? '' : 's') + ')'
          : ' (no phone alert on record)';
      } catch (e) { note = ' (no phone alert on record)'; }
      items.push(maskEmail(r.email) + ': payment ' + r.status.replace('_', ' ') + ', still using the app' + note);
    }
    // And what the automatic "finish your account" email (cron-orphan-checkout) did for each, so the
    // brief can say "emailed Nov 1, still nothing" instead of guessing whether anyone was told.
    let orphan = [];
    try {
      orphan = await q`SELECT s.email, s.updated_at,
          (SELECT to_char(sent_at AT TIME ZONE 'UTC', 'Mon DD HH24:MI') FROM nurture_sends n WHERE n.email = lower(s.email) AND n.seq = 'orphan' AND n.step = 0) AS emailed,
          (SELECT to_char(sent_at AT TIME ZONE 'UTC', 'Mon DD HH24:MI') FROM nurture_sends n WHERE n.email = lower(s.email) AND n.seq = 'orphan' AND n.step = 1) AS alerted,
          EXISTS (SELECT 1 FROM nurture_optout o WHERE o.email = lower(s.email)) AS unsub
        FROM subscriptions s WHERE s.status = 'active' AND s.updated_at < now() - interval '3 hours'
        AND s.updated_at > now() - interval '30 days' AND NOT EXISTS (SELECT 1 FROM providers p WHERE lower(p.email) = lower(s.email) AND NOT coalesce(p.needs_setup, false))
        AND coalesce(s.stripe_subscription_id, '') <> ''`;
    } catch (e) {
      orphan = await q`SELECT s.email FROM subscriptions s WHERE s.status = 'active' AND s.updated_at < now() - interval '3 hours'
        AND s.updated_at > now() - interval '30 days' AND NOT EXISTS (SELECT 1 FROM providers p WHERE lower(p.email) = lower(s.email) AND NOT coalesce(p.needs_setup, false))
        AND coalesce(s.stripe_subscription_id, '') <> ''`;
    }
    // Ashley 2026-11-11: "i dont need to know that in my health screens". Paid-but-no-account is not
    // listed any more. The one case still shown is the automatic setup email NOT having gone out
    // (she wants that email sent), counted after the email's own wait so nobody mid-signup shows.
    let graceH = 3; try { graceH = (await getFounderSettings(q)).orphan_email_hours; } catch (e) {}
    const unsent = orphan.filter(r => ('emailed' in r) && !r.emailed && !r.unsub
      && (!r.updated_at || new Date(r.updated_at).getTime() < Date.now() - (graceH + 2) * 3600 * 1000));
    unsent.forEach(r => items.push(maskEmail(r.email) + ': paid, has no account, and the automatic setup email did not go out'));
    return { level: unsent.length ? 'alert' : (items.length ? 'warn' : 'ok'), items };
  });

  // 8b. Board B2 (2026-12-31): every failed payment since the phone alert went live (build 2026-12-24,
  // live 2026-12-25) should have its billing_alerts row. The check above only lists providers still
  // opening the app; this one covers everyone past due, so a missed alert cannot hide. Each lookup is
  // that provider's own row, by her email.
  await check('billing-alerts', 'Every failed payment got its phone alert', async () => {
    const rows = await q`SELECT email, status FROM subscriptions WHERE status IN ('past_due', 'unpaid')
      AND updated_at > timestamptz '2026-12-25T08:00:00Z'`;
    const items = [];
    for (const r of rows) {
      let a = [];
      try {
        a = await q`SELECT to_char(sent_at AT TIME ZONE 'America/Los_Angeles', 'Mon DD') AS d, devices FROM billing_alerts
          WHERE lower(email) = lower(${r.email}) AND sent_at > now() - interval '40 days' ORDER BY sent_at DESC LIMIT 1`;
      } catch (e) {}
      if (!a.length) items.push(maskEmail(r.email) + ': payment ' + r.status.replace('_', ' ') + ', no phone alert on record');
      else if (!a[0].devices) items.push(maskEmail(r.email) + ': payment ' + r.status.replace('_', ' ') + ', alert tried ' + a[0].d + ' but she has no phone linked (only the in-app banner can reach her)');
    }
    return { level: items.length ? 'warn' : 'ok', items };
  });

  // 9. Someone who keeps failing to sign in (rows are cleared on a successful sign-in).
  await check('sign-in', 'Nobody is stuck at sign-in', async () => {
    // Someone who got in another way after failing (made the account, or a reset) is not stuck: the
    // attempts are only cleared by a password sign-in (2026-11-19, cm…: 3 failures, then signed up).
    const rows = await q`SELECT lower(a.email) AS email, count(*)::int AS n, max(a.ts) AS last FROM login_attempts a
      WHERE a.ts > now() - interval '26 hours'
        AND NOT EXISTS (SELECT 1 FROM providers p JOIN sessions s ON s.provider_id = p.id
          WHERE lower(p.email) = lower(a.email) AND s.created_at > a.ts)
      GROUP BY lower(a.email) HAVING count(*) >= 3 ORDER BY n DESC LIMIT 15`;
    const known = new Set((await q`SELECT lower(email) AS e FROM providers`).map(r => r.e));
    return { items: rows.map(r => maskEmail(r.email) + ': ' + r.n + ' failed sign-ins, still not in' + (known.has(r.email) ? '' : ' (no account with this email)')) };
  });

  // 10. App launch logs: the app signing someone out, or erroring.
  await check('app-logs', 'No phone was signed out or hit an error', async () => {
    const rows = await q`SELECT device_key, email, platform, build, events FROM app_launch_logs WHERE updated_at > now() - interval '26 hours'`;
    const since = Date.now() - 26 * 3600 * 1000, items = [];
    for (const r of rows) {
      const ev = (Array.isArray(r.events) ? r.events : []).filter(e => e && Number(e.t) > since);
      // A sign-out she tapped herself is logged as 'signout' first (2026-12-01: smi… signed out on her
      // iPhone and the sweep reported it as the app signing her out). Same rule as activity-watch.
      const dropped = Math.max(0, ev.filter(e => e.e === 'token-dropped').length - ev.filter(e => e.e === 'signout').length);
      const errs = ev.filter(e => e.e === 'error').length;
      const offline = ev.filter(e => e.e === 'offline-page-shown').length;
      const { midLaunch: cut, whileOpen } = cutOffKinds(ev);
      const bits = [];
      if (dropped) bits.push('signed out by the app ' + dropped + 'x');
      if (errs) bits.push(errs + ' error(s)');
      if (offline) bits.push('offline page shown ' + offline + 'x');
      // Saves the server refused as too large (the 2026-11-17 huge-list bug showed up here 34x and no
      // check read it): her changes on that device were not reaching the account.
      const big = ev.filter(e => e.e === 'store-413' || e.e === 'store-big-failed');
      if (big.length) bits.push('saves refused as too large ' + big.length + 'x (' + [...new Set(big.map(e => (/^(sc_[a-z0-9_]+)/i.exec(String(e.d || '')) || [])[1] || '?'))].join(', ') + ')');
      // Browsers log too since 2026-11-18 (web-*); a closed tab is not a crash, so only the apps count cut-offs.
      const web = /^web/.test(String(r.platform || ''));
      if (cut > 1 && !web) bits.push('app closed mid-launch ' + cut + 'x');
      // Messages that told her something did not work, so "several things didn't work" has names.
      const te = ev.filter(e => e.e === 'toast-err');
      if (te.length >= 3) bits.push(te.length + ' "did not work" messages, e.g. ' + [...new Set(te.map(e => String(e.d || '').slice(0, 70)))].slice(0, 3).map(x => '"' + x + '"').join(', '));
      // Closed after it had fully opened (swiped away, or the phone reclaimed it while she used it):
      // only worth a line when it keeps happening.
      if (whileOpen > 3 && !web) bits.push('app closed while open ' + whileOpen + 'x (it had finished opening)');
      if (bits.length) items.push((maskEmail(r.email) || '(not signed in)') + ', ' + r.platform + ' ' + (r.build || '') + ': ' + bits.join(', '));
    }
    return { items };
  });

  // 11. Devices still on an old build after a few days (they never relaunched, or cannot update).
  await check('stale-builds', 'Every active device is on a current build', async () => {
    const rows = await q`SELECT provider_id, device_key, report FROM device_reports WHERE updated_at > now() - interval '2 days'`;
    const live = buildDate(APP_BUILD);
    const items = rows.filter(r => live && buildDate(r.report && r.report.build) && live - buildDate(r.report.build) > 5 * 86400000)
      .map(r => who(r.provider_id) + ', ' + ((r.report && r.report.platform) || '?') + ': still on ' + r.report.build);
    return { items };
  });

  // 12. Push to provider phones failing (native_push_log), grouped by reason.
  await check('phone-push', 'Phone notifications are being accepted', async () => {
    const rows = await q`SELECT outcome, reason, count(*)::int AS n, to_char(max(at) AT TIME ZONE 'UTC', 'Mon DD HH24:MI') AS last FROM native_push_log WHERE at > now() - interval '26 hours'
      AND (outcome LIKE 'removed%' OR outcome LIKE 'send failed%') GROUP BY outcome, reason ORDER BY n DESC LIMIT 10`;
    // The LAST time each failure happened, so a fix (e.g. the Apple key added) can be confirmed by
    // reading: a failure that stopped before the fix only ages out of the 26-hour window.
    return { items: rows.map(r => r.n + 'x ' + r.outcome + (r.reason ? ': ' + String(r.reason).slice(0, 80) : '') + (r.last ? ' (last ' + r.last + ' UTC)' : '')) };
  });

  // 13. New providers who signed in but never finished setup (2026-10-24).
  await check('new-setup', 'Every new provider finished setup', async () => {
    const rows = await q`SELECT p.id FROM providers p WHERE p.created_at < now() - interval '6 hours' AND p.created_at > now() - interval '7 days'
      AND EXISTS (SELECT 1 FROM sessions s WHERE s.provider_id = p.id)
      AND NOT EXISTS (SELECT 1 FROM kv WHERE kv.owner = p.id AND kv.k = 'sc_onboarded')`;
    return { items: rows.map(r => who(r.id) + ': signed in but setup never saved') };
  });

  // 14. Duplicate bursts: many clients created at once, or the same email twice (2026-10-15 "47 bookings").
  await check('duplicates', 'No burst of duplicate clients', async () => {
    const dayAgo = Date.now() - 86400000;
    // A provider who joined this week is importing her list (542 in a day on the first live run).
    const burst = await q`SELECT c.provider_id, count(*)::int AS n FROM clients c JOIN providers p ON p.id = c.provider_id
      WHERE c.created_at > ${dayAgo} AND c.deleted_at IS NULL AND p.created_at < now() - interval '7 days'
      GROUP BY c.provider_id HAVING count(*) > 40`;
    // A shared email on its own is normal (a mum booking for her daughters, a couple), and a standing
    // count repeated it as a warning every morning without anything changing (2026-10-31: six accounts,
    // 31-79 each, the same numbers day after day). Warn only on what is NEW: a shared email whose newest
    // copy was made in the last day. The standing totals stay in the note, split into same name (likely
    // one person twice) and different names (family members), so nothing is hidden.
    const dup = await q`SELECT provider_id, count(*)::int AS n,
        sum(CASE WHEN names = 1 THEN 1 ELSE 0 END)::int AS same,
        sum(CASE WHEN newest > ${dayAgo} THEN 1 ELSE 0 END)::int AS fresh,
        sum(CASE WHEN newest > ${dayAgo} AND names = 1 THEN 1 ELSE 0 END)::int AS fresh_same
      FROM (SELECT provider_id, count(DISTINCT lower(trim(coalesce(name, '')))) AS names, max(created_at) AS newest FROM clients
        WHERE deleted_at IS NULL AND coalesce(email, '') <> '' GROUP BY provider_id, lower(email) HAVING count(*) > 1) d
      GROUP BY provider_id`;
    const fresh = dup.filter(r => r.fresh >= 5);
    const standing = dup.filter(r => r.n >= 25);
    // WHERE the same-name copies are (2026-11-02, Ashley: "find out why it's happening"). Counts only.
    // A copy she can SEE is one whose id is still in her app's own list (kv sc_clients); a copy that
    // is only a server row was already merged or removed in the app and is invisible to her. And WHEN
    // the newest copy of each pair was made, so a leftover from the 2026-10-15 fix reads differently
    // from something still being created.
    const detail = {};
    for (const r of standing.filter(x => x.same > 0).slice(0, 12)) {
      try {
        const groups = await q`SELECT array_agg(id) AS ids, max(created_at) AS newest,
            array_agg(DISTINCT CASE WHEN left(id, 3) = 'sq_' THEN 'sq' WHEN left(id, 5) = 'c_bk_' THEN 'bk' WHEN left(id, 2) = 'c_' THEN 'c_' ELSE 'c' END) AS kinds
          FROM clients WHERE provider_id = ${r.provider_id} AND deleted_at IS NULL AND coalesce(email, '') <> ''
          GROUP BY lower(email) HAVING count(*) > 1 AND count(DISTINCT lower(trim(coalesce(name, '')))) = 1`;
        let mine = null;
        try { const kv = await q`SELECT v FROM kv WHERE owner = ${r.provider_id} AND k = 'sc_clients'`; const o = kv[0] && JSON.parse(kv[0].v); if (o && typeof o === 'object' && !Array.isArray(o)) mine = new Set(Object.keys(o)); } catch (e) {}
        const d = { seen: 0, serverOnly: 0, d7: 0, d30: 0, older: 0, kinds: {} };
        const wk = Date.now() - 7 * 86400000, mo = Date.now() - 30 * 86400000;
        for (const g of groups) {
          if (mine) { const inList = (g.ids || []).filter(id => mine.has(String(id))).length; if (inList > 1) d.seen++; else d.serverOnly++; }
          const t = Number(g.newest) || Date.parse(g.newest) || 0;
          if (t > wk) d.d7++; else if (t > mo) d.d30++; else d.older++;
          const k = (g.kinds || []).slice().sort().join('+'); d.kinds[k] = (d.kinds[k] || 0) + 1;
        }
        detail[r.provider_id] = (mine ? d.seen + ' both in her list, ' + d.serverOnly + ' only one in her list' : 'her list not readable')
          + '; newest copy: ' + d.d7 + ' this week, ' + d.d30 + ' this month, ' + d.older + ' older'
          + '; id kinds ' + Object.entries(d.kinds).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => k + ' ' + n).join(', ')
        // What her own app did about them at its last automatic merge (device report, counts and field
        // names only): left copies and the field that differed, so a pair left for her is explained.
        try {
          const dr = await q`SELECT report FROM device_reports WHERE provider_id = ${r.provider_id} AND report ? 'dupesLeft' ORDER BY updated_at DESC LIMIT 1`;
          const rep = dr[0] && dr[0].report;
          if (rep) detail[r.provider_id] += '; her app last merged ' + (Number(rep.dupesMerged) || 0) + ', left ' + (Number(rep.dupesLeft) || 0) + ' for her' + (rep.dupesWhy ? ' (' + rep.dupesWhy + ')' : '');
        } catch (e) {}
      } catch (e) { detail[r.provider_id] = 'detail failed: ' + (e && e.message); }
    }
    return { items: burst.map(r => who(r.provider_id) + ': ' + r.n + ' clients added in the last day')
      .concat(fresh.map(r => who(r.provider_id) + ': ' + r.fresh + ' emails newly on more than one client today (' + r.fresh_same + ' with the same name)')),
      note: standing.length ? 'Shared emails, standing (not new): ' + standing.map(r => who(r.provider_id) + ' ' + r.n + ' (' + r.same + ' same name' + (detail[r.provider_id] ? ': ' + detail[r.provider_id] : '') + ')').join(', ') : undefined };
  });

  // 15. A client the provider deleted that is still live on the server (Cooper Howard, 2026-10-21).
  await check('deleted-but-live', 'Deleted clients stay deleted', async () => {
    const rows = await q`SELECT owner, k, v FROM kv WHERE k IN ('sc_deleted_clients', 'sc_undeleted_clients')`;
    const del = {}, und = {};
    rows.forEach(r => { let o = null; try { o = JSON.parse(r.v); } catch (e) {} if (o && typeof o === 'object' && !Array.isArray(o)) (r.k === 'sc_deleted_clients' ? del : und)[r.owner] = o; });
    const items = [];
    for (const owner of Object.keys(del)) {
      const st = v => (typeof v === 'number' && Number.isFinite(v)) ? v : (v ? 1 : 0);
      // Same rule as the app and lib/clients.js reconcileDeletedClients: a negative stamp is a put-back.
      const ids = Object.keys(del[owner]).filter(id => { const d = st(del[owner][id]), u = st((und[owner] || {})[id]); return d > 0 && d > u; });
      if (!ids.length) continue;
      const live = await q`SELECT count(*)::int AS n FROM clients WHERE provider_id = ${owner} AND deleted_at IS NULL AND id = ANY(${ids.slice(0, 2000)})`;
      if (live[0] && live[0].n > 0) items.push(who(owner) + ': ' + live[0].n + ' client(s) she deleted are still live on the server');
    }
    return { items };
  });

  // 16. Who left after a free trial (2026-11-11, Ashley: "track when a provider cancels after their trial
  // ends and put that into my daily ops monitoring"). Re-read from Stripe first so a missed webhook can't
  // hide one. A business signal, not a fault: level 'ok' so it never lands in `problems`; the brief
  // prints it from the top-level `trials` field. First name + masked email only.
  let trials = null;
  await check('trial-outcomes', 'Providers who left after a free trial (last 24 hours)', async () => {
    const sync = await syncTrialsFromStripe(q, 60);
    const t = await trialReport(q, 30);
    const line = r => (r.firstName ? r.firstName + ' ' : '') + '(' + maskEmail(r.email) + '): ' + r.label
      + (r.plan ? ', ' + r.plan : '') + (r.feedback || r.comment ? '. Said: ' + [r.feedback, r.comment].filter(Boolean).join(', ').slice(0, 200) : '');
    trials = { summary: t.summary, counts: t.counts, trialsEnded: t.trialsEnded, conversionPct: t.conversionPct,
      last24h: t.last24h.map(line), last30d: t.recentLeft.map(line).slice(0, 25),
      convertedLast24h: t.converted24h.map(line), convertedLast30d: t.recentConverted.map(line).slice(0, 25),
      endingSoon: t.endingSoon.map(r => (r.firstName ? r.firstName + ' ' : '') + '(' + maskEmail(r.email) + ') trial ends ' + String(r.trialEnd).slice(0, 10)),
      stripeSync: sync.error ? 'could not re-read Stripe: ' + sync.error : 'checked ' + sync.read + ' recent subscriptions in Stripe' };
    return { level: 'ok', items: trials.last24h, note: t.summary + (sync.error ? ' (Stripe re-read failed: ' + sync.error + ')' : '') };
  });

  // 17. Every cancellation, paying or not, straight from Stripe (2026-11-19, Ashley: "sweep should show all
  // cancels - especially people who were paying"). The trial check above only sees trials. Paying customers
  // are listed first. A business signal like the trials (level ok); the brief prints the top-level field.
  let cancellations = null;
  await check('cancellations', 'Everyone who cancelled (last 30 days, paying customers first)', async () => {
    const c = await cancellationReport(q, 30, maskEmail);
    cancellations = { summary: c.summary, last24h: c.last24h, last30d: c.lines.slice(0, 40),
      stripe: c.error ? 'could not read Stripe: ' + c.error : 'read ' + c.read + ' subscriptions in Stripe' };
    return { level: 'ok', items: c.last24h, note: c.summary + (c.error ? ' (Stripe read failed: ' + c.error + ')' : '') };
  });

  // 17a. Our membership records match Stripe (2026-12-29, Ashley: "can you look into why the numbers dont
  // match please"). Live in Stripe but not active here = a paying provider could be shut out; two live
  // memberships with one charged = paying twice; active here with nothing live in Stripe = free access
  // or a stale row in the sign-up count. Read-only, masked.
  let billing = null;
  await check('billing-match', 'Our membership records match Stripe', async () => {
    const b = await billingReconcileReport(q, maskEmail);
    if (b.error) return { level: 'warn', items: ['could not read Stripe: ' + b.error] };
    billing = { stripeLive: b.stripeLive, stripeEmails: b.stripeEmails, oursActive: b.oursActive,
      shutOut: b.shutOut, payingTwice: b.twice, samePersonTwice: b.samePerson, activeWithoutStripe: b.noStripe };
    const items = [...b.shutOut.map(x => 'could be shut out: ' + x), ...b.twice.map(x => 'paying twice: ' + x),
      ...b.samePerson.map(x => 'maybe paying twice (check by hand): ' + x),
      ...b.noStripe.map(x => 'not in Stripe: ' + x)];
    return { level: (b.shutOut.length || b.twice.length) ? 'alert' : ((b.noStripe.length || b.samePerson.length) ? 'warn' : 'ok'), items,
      note: b.stripeLive + ' live memberships in Stripe for ' + b.stripeEmails + ' emails; ' + b.oursActive + ' active in our records' };
  });

  // 17b. Every bulk email to providers in the last 24 hours, and whether Ashley approved it (2026-12-21,
  // her rule: never email providers without her yes to that exact email). Unapproved = alert, so the
  // hourly watch tells her within the hour instead of her finding out from a provider.
  await check('provider-blasts', 'Every bulk email to providers was approved by Ashley (last 24 hours)', async () => {
    const has = await q`SELECT to_regclass('provider_blast_emails') AS b, to_regclass('announcement_emails') AS a, to_regclass('provider_blast_pending') AS p`;
    const h = has[0] || {};
    let sends = [];
    if (h.b) sends = sends.concat(await q`SELECT 'blast:' || campaign AS key, count(*)::int AS n, min(sent_at) AS first_at FROM provider_blast_emails WHERE sent_at > now() - interval '24 hours' GROUP BY campaign`);
    if (h.a) sends = sends.concat(await q`SELECT 'announce:' || announcement_id::text AS key, count(*)::int AS n, min(sent_at) AS first_at FROM announcement_emails WHERE sent_at > now() - interval '24 hours' GROUP BY announcement_id`);
    if (!sends.length) return { level: 'ok', items: [] };
    const approvals = h.p ? await q`SELECT (CASE WHEN kind = 'announce' THEN 'announce:' || coalesce(announcement_id::text, '') ELSE 'blast:' || coalesce(campaign, '') END) AS key, status, decided_at
      FROM provider_blast_pending WHERE decided_at > now() - interval '3 days'` : [];
    const f = blastFindings(sends, approvals);
    return { level: f.some(x => !x.approved) ? 'alert' : 'ok', items: f.map(x => x.line) };
  });

  // 18. Sample data still saved in a real account (Safety Board, 2026-12-18). The wrong-studio reminder
  // happened because the CODE was cleaned of sample data in September and the DATA already saved in
  // early accounts never was. This looks for any sample-only value (demo studio, its address, phones,
  // affiliate links, licence numbers, sample clients' addresses) in any saved library, every day, so a
  // leftover is found before a feature shows it to a client. Only key names and which demo values come
  // back, never the data. Big values (photos) are skipped by size.
  await check('demo-residue', 'No real account still holds sample (demo) data', async () => {
    const pats = residueLikePatterns();
    const rows = await q`SELECT owner, k, pg_column_size(v) AS bytes,
        array(SELECT p FROM unnest(${pats}::text[]) p WHERE kv.v ILIKE p) AS hits
      FROM kv WHERE pg_column_size(v) < 3000000 AND v ILIKE ANY(${pats}::text[]) ORDER BY owner, k LIMIT 400`;
    const by = new Map();
    for (const r of rows) {
      if (isResidueLogKey(r.k)) continue;   // a read/delete log of ids, not sample data
      const l = by.get(r.owner) || []; by.set(r.owner, l);
      l.push(r.k + ' (' + [...new Set((r.hits || []).map(h => h.replace(/^%|%$/g, '').replace(/\\/g, '')))].slice(0, 4).join(', ') + ')');
    }
    let cl = [];
    try {
      cl = await q`SELECT provider_id, count(*)::int AS n FROM clients WHERE deleted_at IS NULL
        AND lower(email) IN ('maya.r@example.com','sophie.t@example.com','priya.p@example.com','maya@email.com')
        -- by the sample addresses only: a real client can type a fiction 555-01xx number (2026-12-18,
        -- one real client was flagged that way)
        GROUP BY provider_id`;
    } catch (e) {}
    for (const c of cl) { const l = by.get(c.provider_id) || []; by.set(c.provider_id, l); l.push(c.n + ' sample client(s) on the client list'); }
    const items = [...by.entries()].map(([o, l]) => who(o) + ': ' + l.join('; '));
    return { level: items.length ? 'alert' : 'ok', items, note: items.length ? 'Clearing these is a change to live data: ask Ashley first (CLAUDE.md §0c).' : '' };
  });

  // 19. Anything the outbound guard stopped (lib/outbound-guard.js). Each one is a message that would
  // have shown a person the sample data's details. Masked address and the demo values only.
  await check('outbound-blocked', 'No message was stopped for carrying sample data (last day)', async () => {
    let rows = [];
    try { rows = await q`SELECT at, channel, reason, to_masked FROM outbound_blocked WHERE at > now() - interval '26 hours' ORDER BY at DESC LIMIT 50`; }
    catch (e) { if (/does not exist/i.test(String(e && e.message))) return { level: 'ok', items: [] }; throw e; }
    return { level: rows.length ? 'alert' : 'ok', items: rows.map(r => new Date(r.at).toISOString().slice(0, 16) + ' ' + r.channel + ' to ' + (r.to_masked || '(device)') + ': ' + r.reason) };
  });

  const rank = { alert: 0, warn: 1, ok: 2 };
  checks.sort((a, b) => rank[a.level] - rank[b.level]);
  const problems = [];
  checks.filter(c => c.level !== 'ok').forEach(c => c.items.forEach(i => problems.push((c.level === 'alert' ? 'ALERT ' : '') + c.title + ': ' + i)));
  return { at: new Date().toISOString(), build: APP_BUILD, checks, problems, trials, cancellations, billing };
}

// Bulk emails to providers in the last day, each matched to Ashley's own Send it (2026-12-21: two
// campaigns reached 59 paying providers she never approved, and nothing here noticed). A group of sends
// is approved when a provider_blast_pending row for the same campaign or announcement was decided (not
// cancelled or replaced) between a day before its first send and five minutes after it.
export function blastFindings(sends, approvals) {
  const ok = new Set(['sending', 'sent', 'failed']);
  return (sends || []).map(g => {
    const first = new Date(g.first_at).getTime();
    const hit = (approvals || []).some(a => a.key === g.key && ok.has(String(a.status || '')) && a.decided_at
      && new Date(a.decided_at).getTime() <= first + 5 * 60000 && new Date(a.decided_at).getTime() >= first - 86400000);
    const what = (g.key.startsWith('announce:') ? 'announcement ' : 'campaign ') + g.key.replace(/^(announce|blast):/, '');
    return { approved: hit, line: what + ': ' + g.n + ' provider email(s) sent ' + new Date(first).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
      + (hit ? ' (she approved it on her phone)' : ' — NOT approved by Ashley') };
  });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') { res.status(405).json({ error: 'Method not allowed' }); return; }
  if (!dbEnabled()) { res.status(503).json({ error: 'database not configured' }); return; }
  const q = sql();
  const owner = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
  let ok = false;
  try { ok = (await monitorKeyOk(req, q, owner)) || (await founderSession(req, q)); } catch (e) { ok = false; }
  if (!ok) { res.status(403).json({ error: 'Owner-only.' }); return; }
  try { await ensureProvidersTable(); } catch (e) {}
  // ?cancel_contacts=1[&days=N]: the full email of each person who cancelled, so a feedback ask can be
  // drafted to them (Ashley, 2026-11-19: "can i give you permission to get their emails yourself?").
  // Owner-only like the rest of this endpoint, read-only, and only the people who cancelled. The sweep
  // itself stays masked.
  if (String((req.query || {}).cancel_contacts || '') === '1') {
    const c = await cancellationReport(q, (req.query || {}).days || 30);
    res.status(200).json({ days: c.days, error: c.error || '', contacts: c.items.map(r => ({ name: r.name, email: r.email,
      paying: r.paying, state: r.state, at: r.at, ends: r.ends, plan: r.plan, chosen: r.chosen, feedback: r.feedback, comment: r.comment })) });
    return;
  }
  res.status(200).json(await runSweep(q));
}
// Changes still waiting: builds from 2026-11-20a also say how many have waited over 5 minutes, which is the
// real "not saving" signal; older builds only send the plain count.
function _stuck(p) { return ('unsentStale' in p) ? (+p.unsentStale || 0) : (+p.unsent || 0); }
