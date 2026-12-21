// GET  /api/announcements            → { items, canPost, you, ownerSet }
// POST /api/announcements {title,body,notify,email} → owner-only (provider email === OWNER_EMAIL) publish.
//   email:true asks Ashley's PHONE to approve emailing it to every provider (lib/blast-approval.js, since
//   2026-12-21; before that it emailed straight away). Nothing is emailed until she taps Send it.
//   retryEmail:<id> emails an earlier post to whoever it has not reached yet.
//   dryRun:true posts nothing and sends nothing: it says how many providers the email would reach.
//   Also pushes it to every provider's phone and browser unless notify === false (2026-10-23).
// The same POST/GET with `Authorization: Monitor <key>` (her feedback-brief key, api/feedback.js
//   monitorKeyOk) lets Claude post one she asked for (Ashley, 2026-10-31: "yes please build that").
//   It goes to every provider's phone, so: at most 3 a day this way, marked source='claude', and
//   every one is emailed to her the moment it goes up, so a post she did not expect cannot go unseen.
import { sql, ensureProvidersTable, dbEnabled } from '../lib/db.js';
import { verifyToken, sessionOk } from '../lib/auth.js';
import { pushAnnouncementToProviders } from '../lib/announce-push.js';
import { monitorKeyOk } from './feedback.js';
import { sendEmail } from '../lib/email.js';
import { announcementRecipients } from '../lib/announce-email.js';
import { createPending, cancelPending, pushApprovalToPhone } from '../lib/blast-approval.js';

// Emailing a post to every provider never happens from here (Ashley 2026-12-21, "never do that
// again"): it is saved and her phone gets a link to read it and tap Send it (lib/blast-approval.js).
async function askPhoneToEmail(q, id, title, body, viaKey) {
  const n = (await announcementRecipients(q)).emails.length;
  const p = await createPending(q, { kind: 'announce', announcementId: Number(id), subject: title, body, requestedBy: viaKey ? 'monitor-key' : 'founder-session' });
  const ph = await pushApprovalToPhone(p.id, p.code, title, n);
  if (!ph.sent) { await cancelPending(q, p.id, ph.error); return { sent: 0, waitingForPhone: false, error: 'Not emailed: the approval could not reach Ashley\'s phone (' + ph.error + ').' }; }
  return { sent: 0, waitingForPhone: true, recipients: n, note: 'Not emailed yet. It goes out only when Ashley taps Send it on her phone.' };
}

const MONITOR_POSTS_PER_DAY = 3;
function escHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function founderNotifyTo() {
  return String(process.env.FOUNDER_NOTIFY_EMAIL || process.env.FOUNDER_EMAILS || 'botanicalaestheticsbyashley@gmail.com').split(',')[0].trim();
}

// Resolve the logged-in provider's email. Prefer the token's email claim, but
// fall back to a DB lookup by provider id so older tokens (minted before the
// email claim existed) still work.
async function resolveEmail(req, q) {
  const secret = process.env.SESSION_SECRET || '';
  const h = req.headers['authorization'] || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : '';
  const p = secret && t ? verifyToken(t, secret) : null;
  if (!p || !p.u) return null;
  if (p.e) return String(p.e).toLowerCase();
  try {
    const r = await q`SELECT email FROM providers WHERE id = ${p.u}`;
    return (r[0] && r[0].email) ? String(r[0].email).toLowerCase() : null;
  } catch (e) { return null; }
}

export default async function handler(req, res) {
  if (!(await sessionOk(req))) { res.status(401).json({ error: 'This session has been signed out. Please log in again.' }); return; }
  if (!dbEnabled()) { res.status(200).json({ items: [], canPost: false, you: null, ownerSet: false }); return; }
  const owner = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
  try {
    await ensureProvidersTable();
    const q = sql();
    const mon = String(req.headers['authorization'] || '').startsWith('Monitor ');
    let viaKey = false;
    if (mon) { try { viaKey = await monitorKeyOk(req, q, owner); } catch (e) { viaKey = false; } if (!viaKey) { res.status(403).json({ error: 'This key is switched off.' }); return; } }
    const you = viaKey ? owner : await resolveEmail(req, q);
    const isOwner = !!owner && you === owner;
    if (req.method === 'POST') {
      if (!isOwner) { res.status(403).json({ error: 'Only the owner can post updates.' }); return; }
      await q`ALTER TABLE announcements ADD COLUMN IF NOT EXISTS source text`;
      if (viaKey) {
        const n = await q`SELECT count(*)::int AS n FROM announcements WHERE source = 'claude' AND ts > now() - interval '24 hours'`;
        if (n[0] && n[0].n >= MONITOR_POSTS_PER_DAY) { res.status(429).json({ error: 'Already ' + MONITOR_POSTS_PER_DAY + ' posts from Claude today. Post from the app instead.' }); return; }
      }
      const b = req.body || {};
      // Re-send an earlier post's email to the providers it has not reached yet (never twice to anyone).
      if (b.retryEmail != null) {
        const a = (await q`SELECT id, title, body FROM announcements WHERE id = ${Number(b.retryEmail) || 0}`)[0];
        if (!a) { res.status(404).json({ error: 'No such post.' }); return; }
        res.status(200).json({ ok: true, emailed: await askPhoneToEmail(q, a.id, a.title, a.body || '', viaKey) }); return;
      }
      if (b.dryRun === true) {
        const r = await announcementRecipients(q);
        res.status(200).json({ ok: true, dryRun: true, wouldEmail: r.emails.length, optedOut: r.optedOut }); return;
      }
      const title = String(b.title || '').slice(0, 140).trim();
      const body = String(b.body || '').slice(0, 4000).trim();
      if (!title) { res.status(400).json({ error: 'Add a title.' }); return; }
      // A double tap must not post twice or push every provider twice.
      const dup = await q`SELECT id FROM announcements WHERE title = ${title} AND body = ${body} AND ts > now() - interval '10 minutes' LIMIT 1`;
      if (dup.length) { res.status(200).json({ ok: true, duplicate: true }); return; }
      const ins = await q`INSERT INTO announcements (title, body, source) VALUES (${title}, ${body}, ${viaKey ? 'claude' : 'owner'}) RETURNING id`;
      let emailed = null;
      if (b.email === true && ins[0]) { try { emailed = await askPhoneToEmail(q, ins[0].id, title, body, viaKey); } catch (e) { emailed = { error: 'email failed' }; } }
      if (viaKey) {
        try {
          await sendEmail({ to: founderNotifyTo(), subject: 'Claude posted a What\u2019s new update: ' + title,
            text: 'This went up on the What\u2019s new board just now and was sent to every provider.' + (emailed ? (emailed.waitingForPhone ? ' The email to providers is waiting for you to approve it on your phone.' : ' The email to providers was not sent.') : '') + '\n\n' + title + '\n\n' + body + '\n\nIf you did not ask for this, tap Switch off on the daily brief key in Feedback Inbox so nothing else can be posted.',
            html: '<p>This went up on the What\u2019s new board just now and was sent to every provider.</p><p><b>' + escHtml(title) + '</b></p><p style="white-space:pre-wrap">' + escHtml(body) + '</p><p>If you did not ask for this, tap Switch off on the daily brief key in Feedback Inbox so nothing else can be posted.</p>' });
        } catch (e) {}
      }
      let push = null;
      if (b.notify !== false) { try { push = await pushAnnouncementToProviders(title, body); } catch (e) { push = { error: 'push failed' }; } }
      res.status(200).json({ ok: true, id: ins[0] ? Number(ins[0].id) : null, push, emailed });
      return;
    }
    const rows = await q`SELECT id, title, body, extract(epoch from ts) * 1000 AS ts FROM announcements ORDER BY ts DESC LIMIT 50`;
    res.status(200).json({
      items: rows.map(r => ({ id: Number(r.id), title: r.title, body: r.body, ts: Math.round(Number(r.ts)) })),
      canPost: isOwner, you: you || null, ownerSet: !!owner
    });
  } catch (e) {
    // A failed POST must read as failed (Claude posts unattended and would otherwise report it as up).
    if (req.method === 'POST') { res.status(500).json({ error: 'Could not post just now. Please try again.' }); return; }
    res.status(200).json({ items: [], canPost: false, you: null, ownerSet: false });
  }
}
