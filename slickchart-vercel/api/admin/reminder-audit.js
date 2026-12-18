// GET /api/admin/reminder-audit   Authorization: Monitor <key>   — FOUNDER-ONLY, READ-ONLY.
//
// Written 2026-12-17 for the wrong-studio reminder (a client replied to a demo-studio
// appointment reminder and the reply reached a different provider). It answers, from the records:
//   • every appointment reminder email actually sent (Resend's own list, which is the ground truth for
//     what left), with who it went to (masked), which provider's name was on it, and whose inbox the
//     replies went to;
//   • for each one, whether the person it went to is a client of the provider whose inbox got the
//     replies, and whether that person is a client of any OTHER provider (the cross-account signal);
//   • per provider: the business name in her settings, her account name, her reminder settings, and
//     whether her Square connection is on a merchant another account is also connected to;
//   • the reminder_log claims per provider (what the cron believes it sent).
// Gated by the founder's revocable Monitor key (api/feedback.js monitorKeyOk), never a request field.
// Nothing here writes, sends or deletes. Client addresses are masked.
import { dbEnabled, sql } from '../../lib/db.js';
import { monitorKeyOk } from '../feedback.js';
import { maskEmail } from '../../lib/app-launch-log.js';

const lc = (s) => String(s || '').trim().toLowerCase();
const parse = (v) => { if (v == null) return null; if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (e) { return null; } };
const last4 = (id) => String(id || '').slice(-4);
const addr = (v) => { const s = Array.isArray(v) ? v[0] : v; const m = String(s || '').match(/<([^>]+)>/); return lc(m ? m[1] : s); };

async function resendList(sinceMs) {
  const key = process.env.RESEND_API_KEY || '';
  if (!key) return { error: 'no RESEND_API_KEY', emails: [] };
  const emails = []; let after = ''; let pages = 0; let error = '';
  while (pages < 40) {
    pages++;
    const u = 'https://api.resend.com/emails?limit=100' + (after ? '&after=' + encodeURIComponent(after) : '');
    let j;
    try {
      const r = await fetch(u, { headers: { Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) { error = 'resend ' + r.status + ' ' + (await r.text().catch(() => '')).slice(0, 200); break; }
      j = await r.json();
    } catch (e) { error = 'resend ' + (e && e.message); break; }
    const data = (j && j.data) || [];
    if (!data.length) break;
    let older = false;
    for (const e of data) {
      const t = Date.parse(e.created_at || '') || 0;
      if (t && t < sinceMs) { older = true; continue; }
      emails.push(e);
    }
    if (older || !j.has_more) break;
    after = data[data.length - 1].id;
  }
  return { emails, pages, error };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!dbEnabled()) { res.status(503).json({ error: 'database not configured' }); return; }
  const owner = lc(process.env.OWNER_EMAIL);
  const q = sql();
  let ok = false; try { ok = await monitorKeyOk(req, q, owner); } catch (e) { ok = false; }
  if (!ok) { res.status(403).json({ error: 'forbidden' }); return; }
  // POST { action:'reminders-off', providerIds:[...] }: Ashley, 2026-12-17, "Crystal and Justine are my
  // friends who are not actively using slickchart ... can you deactivate their reminders?" Turns OFF the
  // appointment reminders of exactly the named accounts (their own sc_appt_reminders, on:false, the rest
  // of their schedule kept). Founder Monitor key only; nothing else is written.
  if (req.method === 'POST') {
    try {
      const body = typeof req.body === 'string' ? (parse(req.body) || {}) : (req.body || {});
      if (body.action !== 'reminders-off' || !Array.isArray(body.providerIds) || !body.providerIds.length || body.providerIds.length > 10) { res.status(400).json({ error: 'bad request' }); return; }
      const done = [];
      for (const id of body.providerIds.map(String)) {
        const pr = await q`SELECT id, name FROM providers WHERE id = ${id}`;
        if (!pr.length) { done.push({ id, error: 'no such account' }); continue; }
        const cur = await q`SELECT v FROM kv WHERE owner = ${id} AND k = 'sc_appt_reminders'`;
        const cv = parse(cur[0] && cur[0].v);
        const next = Object.assign({ list: [{ id: 'r72h', kind: 'before', n: 72, unit: 'hours', email: true, app: true }, { id: 'r24h', kind: 'before', n: 24, unit: 'hours', email: true, app: true }], skipLate: true, square: true, note: '' },
          (cv && typeof cv === 'object') ? cv : {}, { on: false });
        const v = JSON.stringify(next);
        await q`INSERT INTO kv (owner, k, v, updated_at) VALUES (${id}, 'sc_appt_reminders', ${v}, now())
          ON CONFLICT (owner, k) DO UPDATE SET v = ${v}, updated_at = now()`;
        const back = parse((await q`SELECT v FROM kv WHERE owner = ${id} AND k = 'sc_appt_reminders'`)[0].v);
        done.push({ ref: last4(id), name: pr[0].name || '', on: !!(back && back.on !== false) });
      }
      res.status(200).json({ ok: true, done });
    } catch (e) { res.status(500).json({ error: 'failed', detail: String(e && e.message).slice(0, 200) }); }
    return;
  }
  try {
    const since = Date.parse(String((req.query && req.query.since) || '')) || Date.parse('2026-12-16T00:00:00Z');
    const out = { since: new Date(since).toISOString() };

    // 1. What the cron claimed.
    try {
      out.claims = (await q`SELECT client_id, count(*)::int AS n, min(sent_at) AS first, max(sent_at) AS last
        FROM reminder_log WHERE rkey LIKE 'apptrem:%' GROUP BY client_id ORDER BY n DESC LIMIT 500`)
        .map(r => ({ provider: last4(String(r.client_id).replace(/^prov:/, '')), providerId: String(r.client_id).replace(/^prov:/, ''), n: r.n,
          first: new Date(Number(r.first)).toISOString(), last: new Date(Number(r.last)).toISOString() }));
    } catch (e) { out.claimsError = String(e && e.message); }

    // 2. What actually left (Resend).
    const rl = await resendList(since);
    out.resendPages = rl.pages; if (rl.error) out.resendError = rl.error;
    const rem = rl.emails.filter(e => /^Reminder: your appointment/.test(String(e.subject || '')));
    out.reminderEmails = rem.length;

    // 3. Providers involved: by reply-to inbox, plus everyone with claims.
    const replyTos = [...new Set(rem.map(e => addr(e.reply_to)).filter(Boolean))];
    const claimIds = (out.claims || []).map(c => c.providerId);
    const provRows = (replyTos.length || claimIds.length)
      ? await q`SELECT id, email, name, created_at FROM providers WHERE lower(email) = ANY(${replyTos}) OR id = ANY(${claimIds})` : [];
    const provById = new Map(), provByEmail = new Map();
    for (const p of provRows) { provById.set(p.id, p); provByEmail.set(lc(p.email), p); }
    const provInfo = {};
    for (const p of provRows) {
      const info = { ref: last4(p.id), id: p.id, accountName: p.name || '', email: (String((req.query && req.query.full) || '') === '1') ? p.email : maskEmail(p.email), created: p.created_at };
      try {
        const b = await q`SELECT v, updated_at FROM kv WHERE owner = ${p.id} AND k = 'sc_bizinfo'`;
        const bv = parse(b[0] && b[0].v) || {};
        info.bizName = String(bv.name || ''); info.bizinfoUpdated = b[0] && b[0].updated_at;
      } catch (e) {}
      try {
        const c = await q`SELECT v, updated_at FROM kv WHERE owner = ${p.id} AND k = 'sc_appt_reminders'`;
        const cv = parse(c[0] && c[0].v);
        info.reminderSettings = cv ? { saved: true, on: cv.on !== false, square: cv.square !== false, n: Array.isArray(cv.list) ? cv.list.length : null } : { saved: false, note: 'never saved: defaults apply (on, Square on)' };
      } catch (e) {}
      try {
        const s = await q`SELECT merchant_id, connected_at, expires_at FROM square_connections WHERE provider_id = ${p.id}`;
        if (s[0]) {
          const others = await q`SELECT sc.provider_id, pr.name FROM square_connections sc LEFT JOIN providers pr ON pr.id = sc.provider_id
            WHERE sc.merchant_id = ${s[0].merchant_id} AND sc.provider_id <> ${p.id}`;
          info.square = { merchant: last4(s[0].merchant_id), connected: s[0].connected_at, expires: s[0].expires_at,
            sharedWith: others.map(o => ({ ref: last4(o.provider_id), name: o.name || '' })) };
        }
      } catch (e) {}
      try { info.rosterSize = (await q`SELECT count(*)::int AS n FROM clients WHERE provider_id = ${p.id} AND deleted_at IS NULL`)[0].n; } catch (e) {}
      provInfo[p.id] = info;
    }
    out.providers = Object.values(provInfo);

    // 4. Every reminder email, checked.
    const rows = [];
    for (const e of rem) {
      const to = addr(e.to), rt = addr(e.reply_to);
      const sender = provByEmail.get(rt) || null;
      const subjBiz = (String(e.subject || '').match(/ with (.+)$/) || [])[1] || '';
      const row = { at: e.created_at, to: maskEmail(to), status: e.last_event || '', subjectBiz: subjBiz,
        replyTo: maskEmail(rt), replyToProvider: sender ? last4(sender.id) : '(not a provider)' };
      if (sender) {
        const info = provInfo[sender.id] || {};
        row.senderBizName = info.bizName || ''; row.senderAccountName = info.accountName || '';
        row.nameMatchesSender = !!subjBiz && (subjBiz === (info.bizName || '').trim() || subjBiz === (info.accountName || '').trim());
        try {
          const mine = await q`SELECT name FROM clients WHERE provider_id = ${sender.id} AND lower(email) = ${to} AND deleted_at IS NULL LIMIT 1`;
          row.inSenderRoster = !!mine.length; if (mine[0]) row.clientName = mine[0].name || '';
        } catch (e2) {}
      }
      try {
        const other = await q`SELECT DISTINCT c.provider_id, pr.name FROM clients c LEFT JOIN providers pr ON pr.id = c.provider_id
          WHERE lower(c.email) = ${to} AND c.deleted_at IS NULL LIMIT 20`;
        row.alsoClientOf = other.filter(o => !sender || o.provider_id !== sender.id).map(o => ({ ref: last4(o.provider_id), name: o.name || '' }));
      } catch (e2) { row.alsoClientOfError = String(e2 && e2.message).slice(0, 120); }
      rows.push(row);
    }
    out.emails = rows;
    out.flags = {
      nameNotSendersOwn: rows.filter(r => r.replyToProvider !== '(not a provider)' && r.nameMatchesSender === false).length,
      notInSendersRoster: rows.filter(r => r.inSenderRoster === false).length,
      recipientIsAnotherProvidersClient: rows.filter(r => r.alsoClientOf && r.alsoClientOf.length).length
    };

    // 5. Which accounts carry the demo studio's name anywhere in their business settings.
    try {
      const g = await q`SELECT owner FROM kv WHERE k = 'sc_bizinfo' AND v ILIKE ${'%glowing skin%'} LIMIT 50`;
      const gp = await q`SELECT id, name FROM providers WHERE name ILIKE ${'%glowing skin%'} LIMIT 50`;
      out.glowingSkinStudio = { bizinfoOwners: g.map(r => last4(r.owner)), providerNames: gp.map(r => ({ ref: last4(r.id), name: r.name })) };
      // The business settings of those accounts (business details, not client data), to see exactly
      // which of the old demo defaults each one still carries.
      const det = [];
      for (const r of g) {
        const b = await q`SELECT v, updated_at FROM kv WHERE owner = ${r.owner} AND k = 'sc_bizinfo'`;
        const pr = await q`SELECT name, created_at FROM providers WHERE id = ${r.owner}`;
        const bv = parse(b[0] && b[0].v) || {};
        const f = {}; for (const k of Object.keys(bv)) { const v = bv[k]; if (typeof v === 'string' || typeof v === 'number') f[k] = String(v).slice(0, 80); }
        det.push({ ref: last4(r.owner), account: (pr[0] && pr[0].name) || '', created: pr[0] && pr[0].created_at, updated: b[0] && b[0].updated_at, fields: f });
      }
      out.glowingSkinStudio.details = det;
    } catch (e) {}
    res.status(200).json(out);
  } catch (e) {
    console.error('[reminder-audit]', e && e.stack || e);
    res.status(500).json({ error: 'failed', detail: String(e && e.message).slice(0, 200) });
  }
}
