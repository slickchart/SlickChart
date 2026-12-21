// POST /api/admin/provider-email   Authorization: Monitor <key>  (or a founder session)
// A one-off email to Ashley's PAYING providers (2026-12-05, Ashley: "set up an email blast to all
// current paying providers for this", a G2 review request). Owner-only, from the verified token's email
// or her revocable Monitor key (§0.5), never a request field.
//
//   { audience:'paid', dryRun:true }  -> { wouldEmail, optedOut, sample:[masked] }   sends nothing
//   { audience:'paid', campaign, subject, body, ctaUrl, ctaLabel, expect }
//        -> SENDS NOTHING. Since 2026-12-21 this only saves the email and pushes a one-time "Approve"
//           link to Ashley's PHONE (lib/blast-approval.js). It goes out only when she taps "Send it"
//           there, on a page showing the exact text and count (/api/admin/provider-email-approve).
//           Her rule after a scheduled Claude run emailed 59 providers without her OK: "never do that
//           again". No caller, key or login can skip the phone step. `expect` must still equal the
//           current recipient count, so what she is shown is the list as it is now.
//
// Every email is addressed to one provider alone (never a shared To/CC), carries the one-click
// unsubscribe, and skips anyone who unsubscribed. No other provider's address is ever in an email.
import { dbEnabled, sql } from '../../lib/db.js';
import { verifyToken, isSessionValid } from '../../lib/auth.js';
import { monitorKeyOk } from '../feedback.js';
import { maskEmail } from '../../lib/app-launch-log.js';
import { blastRecipients, safeCta } from '../../lib/announce-email.js';
import { createPending, cancelPending, pushApprovalToPhone } from '../../lib/blast-approval.js';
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

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }
  if (!dbEnabled()) { res.status(503).json({ error: 'No database.' }); return; }
  const q = sql();
  const owner = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
  let ok = false;
  try { ok = (await monitorKeyOk(req, q, owner)) || (await founderSession(req, q)); } catch (e) { ok = false; }
  if (!ok) { res.status(403).json({ error: 'Owner-only.' }); return; }
  const b = req.body || {};
  const audience = String(b.audience || '');
  if (audience !== 'paid') { res.status(400).json({ error: 'audience must be "paid".' }); return; }
  try {
    if (b.dryRun === true) {
      const r = await blastRecipients(q, audience);
      res.status(200).json({ ok: true, dryRun: true, wouldEmail: r.emails.length, optedOut: r.optedOut, sample: r.emails.map(maskEmail) });
      return;
    }
    const campaign = String(b.campaign || '').trim().slice(0, 80);
    const subject = String(b.subject || '').trim().slice(0, 140);
    const body = String(b.body || '').slice(0, 4000).trim();
    if (!/^[a-z0-9-]{3,80}$/.test(campaign)) { res.status(400).json({ error: 'campaign must be a short lowercase-and-dashes name.' }); return; }
    if (!subject || !body) { res.status(400).json({ error: 'Add a subject and a body.' }); return; }
    let cta = null;
    if (b.ctaUrl) { cta = safeCta(b.ctaUrl, b.ctaLabel); if (!cta) { res.status(400).json({ error: 'The button link must be an https address.' }); return; } }
    const now = await blastRecipients(q, audience);
    if (Number(b.expect) !== now.emails.length) {
      res.status(409).json({ error: 'The list changed: it is ' + now.emails.length + ' now, not ' + b.expect + '. Run the dry run again.', wouldEmail: now.emails.length });
      return;
    }
    // Never send from here. Save it and ask her phone.
    const viaKey = String(req.headers['authorization'] || '').startsWith('Monitor ');
    const p = await createPending(q, { kind: 'blast', campaign, audience, subject, body, ctaUrl: cta ? cta.url : '', ctaLabel: cta ? cta.label : '', requestedBy: viaKey ? 'monitor-key' : 'founder-session' });
    const ph = await pushApprovalToPhone(p.id, p.code, subject, now.emails.length);
    if (!ph.sent) {
      await cancelPending(q, p.id, ph.error);
      res.status(409).json({ ok: false, sent: 0, waitingForPhone: false, error: 'Nothing was sent. The approval could not reach Ashley\'s phone (' + ph.error + ').' });
      return;
    }
    res.status(202).json({ ok: true, sent: 0, waitingForPhone: true, recipients: now.emails.length,
      message: 'Nothing was sent. Ashley got a notification on her phone to read this email and tap Send it or Don\'t send. It goes out only if she taps Send it.' });
  } catch (e) {
    res.status(500).json({ error: 'Could not send just now.' });
  }
}
