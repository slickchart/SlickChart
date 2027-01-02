// GET /api/admin/client-forms?name=<part of a name>   Authorization: Monitor <key>
//
// Read-only. Where did ONE of the founder's own clients' forms go? (Josie, 2026-11-07: her intake,
// done at home AND with Sign here, never showed on her profile through four fixes.) Ashley said yes to
// Claude reading this with the key she already made for the alert diagnosis (push-state). It answers
// for the OWNER_EMAIL account only, never another provider: the account is resolved from the server's
// own env, not from the request. Form names, dates, ids and counts; never an answer, note or contact.
import { dbEnabled, sql } from '../../lib/db.js';
import { monitorKeyOk } from '../feedback.js';
import { linkHitsFor } from '../../lib/link-hits.js';

const tail = v => String(v || '').slice(-6);
const iso = v => { const n = Number(v); return n ? new Date(n).toISOString() : (v ? String(v) : null); };
function parse(t) { try { return typeof t === 'string' ? JSON.parse(t) : t; } catch (e) { return null; } }
function recs(v) { const o = parse(v); if (!o) return []; return Array.isArray(o) ? o.map(r => [r && r.id, r]) : Object.entries(o); }
function formsOf(r) {
  return (Array.isArray(r && r.submittedForms) ? r.submittedForms : []).map(f => ({ formId: f && f.formId, title: f && f.title, ev: f && f.evId ? tail(f.evId) : null, at: iso(f && f.at), signed: !!(f && f.signed), by: (f && (f.filledBy || (f.sod ? 'sign here' : ''))) || '' }));
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') { res.status(405).json({ error: 'Method not allowed' }); return; }
  if (!dbEnabled()) { res.status(503).json({ error: 'database not configured' }); return; }
  const q = sql();
  const owner = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
  let ok = false;
  try { ok = await monitorKeyOk(req, q, owner); } catch (e) { ok = false; }
  if (!ok) { res.status(403).json({ error: 'Owner-only.' }); return; }
  const name = String((req.query && req.query.name) || '').trim().toLowerCase();
  if (name.length < 3) { res.status(400).json({ error: 'name: at least 3 letters' }); return; }
  const pr = await q`SELECT id FROM providers WHERE lower(email) = ${owner} LIMIT 1`;
  if (!pr.length) { res.status(404).json({ error: 'no account' }); return; }
  const p = pr[0].id;
  const like = '%' + name + '%';
  const out = { name };
  const rows = await q`SELECT id, name, deleted_at, invited_at, opened_at, created_at, updated_at, (token IS NOT NULL AND token <> '') AS has_token,
      jsonb_array_length(CASE WHEN jsonb_typeof(data->'forms')='array' THEN data->'forms' ELSE '[]'::jsonb END) AS blob_forms
    FROM clients WHERE provider_id = ${p} AND lower(coalesce(name,'')) LIKE ${like}`;
  const ids = rows.map(r => String(r.id));
  out.serverRows = rows.map(r => ({ id: r.id, name: r.name, removed: r.deleted_at ? iso(r.deleted_at) : null, invited: iso(r.invited_at), opened: iso(r.opened_at), created: iso(r.created_at), updated: iso(r.updated_at), hasLink: r.has_token, formsInBlob: r.blob_forms }));
  const ev = ids.length ? await q`SELECT id, client_id, kind, payload->>'formId' AS fid, payload->>'title' AS title, payload->>'signed' AS signed, created_at
    FROM client_events WHERE provider_id = ${p} AND client_id = ANY(${ids}::text[]) ORDER BY created_at DESC LIMIT 200` : [];
  out.events = ev.map(e => ({ ev: tail(e.id), client: e.client_id, kind: e.kind, formId: e.fid, title: e.title, signed: e.signed, at: iso(e.created_at) }));
  // Forms anywhere in the account in the last 10 days (no names), and forms on ids with no client row.
  const since = Date.now() - 10 * 86400000;
  const recent = await q`SELECT e.id, e.client_id, e.kind, e.payload->>'formId' AS fid, e.payload->>'title' AS title, e.created_at, (c.id IS NULL) AS no_row, c.deleted_at
    FROM client_events e LEFT JOIN clients c ON c.id = e.client_id AND c.provider_id = ${p}
    WHERE e.provider_id = ${p} AND e.kind = 'form' AND e.created_at > ${since} ORDER BY e.created_at DESC LIMIT 60`;
  out.recentForms = recent.map(e => ({ ev: tail(e.id), client: ids.includes(String(e.client_id)) ? e.client_id : '…' + tail(e.client_id), formId: e.fid, title: e.title, at: iso(e.created_at), noClientRow: e.no_row, rowRemoved: !!e.deleted_at }));
  const orph = await q`SELECT count(*)::int AS n FROM client_events e WHERE e.provider_id = ${p} AND e.kind = 'form'
    AND NOT EXISTS (SELECT 1 FROM clients c WHERE c.id = e.client_id AND c.provider_id = ${p})`;
  out.formEventsWithNoClientRow = orph[0] ? orph[0].n : 0;
  // The account's own list (what every device loads) and its delete / merge records.
  const kv = await q`SELECT k, v FROM kv WHERE owner = ${p} AND k IN ('sc_clients','sc_merged_into','sc_deleted_clients','sc_undeleted_clients')`;
  const K = {}; kv.forEach(r => { K[r.k] = r.v; });
  const match = (id, r) => r && String(r.name || '').toLowerCase().includes(name);
  out.accountList = recs(K.sc_clients).filter(([id, r]) => match(id, r)).map(([id, r]) => ({ id, name: r.name, forms: formsOf(r), signedForms: Array.isArray(r.signedForms) ? r.signedForms : [], pending: (Array.isArray(r.pendingForms) ? r.pendingForms : []).map(x => x && x.formId), hasLink: !!r._token, squareId: r.squareId ? tail(r.squareId) : null, appInvited: !!r.appInvited, fvpForms: r.fvpForms || null, uAt: iso(r._uAt) }));
  // Does the link her app hands out for this client OPEN? (Sandra, 2026-12-29: "her links haven't
  // been working".) The app builds every form / summary link from the record's own _token, so compare
  // it with the server rows: which row holds it, and is that row live. Never the token itself.
  try {
    const listed = recs(K.sc_clients).filter(([id, r]) => match(id, r) && r && r._token);
    for (const [id, r] of listed) {
      const hit = await q`SELECT id, deleted_at FROM clients WHERE token = ${String(r._token)} AND provider_id = ${p} LIMIT 1`;
      const own = await q`SELECT deleted_at, (token = ${String(r._token)}) AS same FROM clients WHERE id = ${String(id)} AND provider_id = ${p} LIMIT 1`;
      const a = out.accountList.find(x => String(x.id) === String(id));
      // The shape of the link as a phone sees it, never the token: a text app that stops the link at
      // a trailing "-" or "_" (or any odd character) would send the client to a token that is not hers.
      const tk = String(r._token);
      if (a) a.linkShape = { len: tk.length, onlyUrlSafe: /^[A-Za-z0-9_-]+$/.test(tk), endsWith: /[A-Za-z0-9]$/.test(tk) ? 'letter/number' : JSON.stringify(tk.slice(-1)), hasDash: tk.includes('-'), hasUnderscore: tk.includes('_') };
      // What her page would get, without marking it opened: the stored blob's size and the lists in it.
      try {
        const row = await q`SELECT data, email, phone FROM clients WHERE token = ${tk} AND provider_id = ${p} AND deleted_at IS NULL LIMIT 1`;
        if (row[0]) { const dd = row[0].data || {}; a.page = { bytes: JSON.stringify(dd).length, keys: Object.keys(dd).length, summaries: Array.isArray(dd.summaries) ? dd.summaries.length : typeof dd.summaries, pendingForms: Array.isArray(dd.pendingForms) ? dd.pendingForms.length : typeof dd.pendingForms, forms: Array.isArray(dd.forms) ? dd.forms.length : typeof dd.forms, photos: Array.isArray(dd.progressPhotos) ? dd.progressPhotos.length : typeof dd.progressPhotos, hasPhoneOnRow: !!row[0].phone, hasEmailOnRow: !!row[0].email }; }
      } catch (e) { if (a) a.page = 'unreadable: ' + String(e && e.message || e).slice(0, 120); }
      if (a) a.listPhone = r.phone ? ('…' + String(r.phone).replace(/\D/g, '').slice(-2)) : 'none';
      if (a) a.link = {
        opens: !!(hit[0] && !hit[0].deleted_at),
        heldBy: hit[0] ? (String(hit[0].id) === String(id) ? 'this client' : hit[0].id) : 'no row',
        heldByRemoved: hit[0] && hit[0].deleted_at ? iso(hit[0].deleted_at) : null,
        ownRowMatches: own[0] ? !!own[0].same : null,
        ownRowRemoved: own[0] && own[0].deleted_at ? iso(own[0].deleted_at) : null,
      };
    }
    // The whole account: how many of her clients' saved links open, and how many do not (counts and
    // ids only), so one client's report tells us whether others have the same dead link.
    const all = recs(K.sc_clients).filter(([id, r]) => r && r._token && !r._deleted);
    const toks = all.map(([, r]) => String(r._token));
    const live = toks.length ? await q`SELECT token FROM clients WHERE provider_id = ${p} AND deleted_at IS NULL AND token = ANY(${toks}::text[])` : [];
    const ok = new Set(live.map(x => x.token));
    const bad = all.filter(([, r]) => !ok.has(String(r._token)));
    // Links that were actually SENT to this client: every link inside her thread (the account's
    // message store) and the server's provider messages, by shape and whether its token opens today.
    const sent = [];
    const linkRe = /https?:\/\/([^\/\s]+)(\/(?:space|client)[^\s]*)/g;
    const judge = async (text, where, at, extra) => {
      const s = String(text || ''); let m; linkRe.lastIndex = 0; let any = false;
      while ((m = linkRe.exec(s))) {
        any = true;
        let tok = ''; try { const u = new URL('https://x' + m[2]); tok = u.searchParams.get('c') || (u.pathname.match(/^\/(?:space|client)\/([^\/?#]+)/) || [])[1] || ''; } catch (e) {}
        let opens = null, row = null;
        if (tok) { const h = await q`SELECT id, deleted_at FROM clients WHERE token = ${decodeURIComponent(tok)} AND provider_id = ${p} LIMIT 1`; opens = !!(h[0] && !h[0].deleted_at); row = h[0] ? h[0].id : 'no row'; }
        sent.push(Object.assign({ where, at: iso(at), host: m[1], path: m[2].split('?')[0].replace(/\/[^\/]{12,}$/, '/<token>'), hasToken: !!tok, tokenLen: tok.length, opens, row, status: extra && extra.status }));
      }
      if (!any && extra && extra.always) sent.push({ where, at: iso(at), link: 'none', status: extra.status, chars: extra.chars });
    };
    try {
      const ms = await q`SELECT v FROM kv WHERE owner = ${p} AND k = 'sc_msgstore'`;
      const store = parse(ms[0] && ms[0].v) || {};
      const theIds = new Set(out.accountList.map(x => String(x.id)).concat(ids));
      for (const cid of Object.keys(store)) {
        if (!theIds.has(String(cid))) continue;
        const arr = Array.isArray(store[cid]) ? store[cid] : [];
        for (const mm of arr.slice(-40)) if (mm && mm.from === 'me') await judge(mm.text, 'thread ' + cid, mm.ts, { status: mm.status || '', always: true, chars: String(mm.text || '').length });
      }
      // The whole account: clients she sent something to "in the app" in the last 30 days who have never
      // opened their page, so nothing she sent there could reach them. Counts and ids only.
      const since30 = Date.now() - 30 * 86400000;
      const sentTo = Object.keys(store).filter(cid => (Array.isArray(store[cid]) ? store[cid] : []).some(mm => mm && mm.from === 'me' && Number(mm.ts) > since30));
      if (sentTo.length) {
        const rows2 = await q`SELECT id, opened_at FROM clients WHERE provider_id = ${p} AND deleted_at IS NULL AND id = ANY(${sentTo}::text[])`;
        const never = rows2.filter(r => !r.opened_at).map(r => r.id);
        out.appSendsNeverOpened = { clientsMessaged30d: sentTo.length, withRow: rows2.length, neverOpened: never.length, ids: never.slice(0, 60) };
      }
    } catch (e) { out.msgCheckError = String(e && e.message || e).slice(0, 200); }
    out.sentLinks = sent.slice(-60);
    // Every time one of this client's links was opened since 2026-12-31: the page (a tap, or a texting
    // app's link preview) and her data (the page actually loading her space), with the device label.
    try {
      const hits = await linkHitsFor(p, out.accountList.map(x => String(x.id)).concat(ids), 60);
      // Proof the record itself works: opens of ANY of her clients' links in the last 7 days (counts only).
      try { const t = await q`SELECT kind, count(*)::int AS n FROM client_link_hits WHERE provider_id = ${p} AND at > ${Date.now() - 7 * 86400000} GROUP BY kind`; out.linkOpensAllHerClients7d = Object.fromEntries(t.map(r => [r.kind, r.n])); } catch (e) { out.linkOpensAllHerClients7d = 'none yet'; }
      out.linkOpenLog = hits.map(h => ({ client: h.client_id, what: h.kind, device: h.device, at: iso(h.at) }));
    } catch (e) { out.linkOpenLog = 'unreadable: ' + String(e && e.message || e).slice(0, 120); }
    // What the server itself sent this client (reminders, check-ins, aftercare), and whether links get
    // opened at all lately in her account (counts only; opened_at is the FIRST open).
    try {
      const rl = ids.length ? await q`SELECT client_id, rkey, sent_at FROM reminder_log WHERE client_id = ANY(${ids}::text[]) ORDER BY sent_at DESC LIMIT 40` : [];
      out.serverSent = rl.map(r => ({ client: r.client_id, what: String(r.rkey || '').replace(/[^a-z0-9:_-]/gi, '').slice(0, 60), at: iso(r.sent_at) }));
    } catch (e) { out.serverSent = 'unreadable: ' + String(e && e.message || e).slice(0, 120); }
    try {
      const d7 = Date.now() - 7 * 86400000, d30 = Date.now() - 30 * 86400000;
      const mine = await q`SELECT count(*) FILTER (WHERE opened_at > ${d7})::int AS w, count(*) FILTER (WHERE opened_at > ${d30})::int AS m, count(*) FILTER (WHERE opened_at IS NOT NULL)::int AS ever, count(*)::int AS n FROM clients WHERE provider_id = ${p} AND deleted_at IS NULL`;
      out.linkOpens = { hers: mine[0] };
    } catch (e) { out.linkOpens = 'unreadable'; }
    out.accountLinks = { withLink: all.length, open: all.length - bad.length, dead: bad.length, deadIds: bad.slice(0, 50).map(([id]) => id) };
  } catch (e) { out.linkCheckError = String(e && e.message || e).slice(0, 200); }
  const listIds = out.accountList.map(x => String(x.id)).concat(ids);
  const mi = parse(K.sc_merged_into) || {};
  out.mergedInto = Object.entries(mi).filter(([a, b]) => listIds.includes(String(a)) || listIds.includes(String(b)));
  const dl = parse(K.sc_deleted_clients) || {}, ud = parse(K.sc_undeleted_clients) || {};
  out.deleteRecord = listIds.filter(id => dl[id]).map(id => ({ id, at: iso(dl[id]), undeleted: ud[id] ? iso(ud[id]) : null }));
  // Earlier copies of the list: did any of them hold her forms?
  // One copy at a time: 40 whole client lists in one answer can pass the database's 64 MB limit.
  const hist = await q`SELECT id, reason, saved_at FROM kv_history WHERE owner = ${p} AND k = 'sc_clients' ORDER BY saved_at DESC LIMIT 40`;
  out.earlierCopies = [];
  for (const h of hist) {
    let v = null;
    try { const r = await q`SELECT v FROM kv_history WHERE id = ${h.id} AND owner = ${p}`; v = r[0] && r[0].v; } catch (e) {}
    const m = recs(v).filter(([id, r]) => match(id, r));
    out.earlierCopies.push({ copy: h.id, reason: h.reason, at: h.saved_at, matches: m.map(([id, r]) => ({ id, forms: formsOf(r).map(f => f.formId + (f.ev ? '#' + f.ev : '') + '@' + (f.at || '')) })) });
  }
  res.status(200).json(out);
}
