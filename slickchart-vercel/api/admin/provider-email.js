// POST /api/admin/provider-email   Authorization: Monitor <key>  (or a founder session)
// A one-off email to Ashley's PAYING providers (2026-12-05, Ashley: "set up an email blast to all
// current paying providers for this", a G2 review request). Owner-only, from the verified token's email
// or her revocable Monitor key (§0.5), never a request field.
//
//   { audience:'paid', dryRun:true }  -> { wouldEmail, optedOut, sample:[masked] }   sends nothing
//   { audience:'paid', campaign, subject, body, ctaUrl, ctaLabel, expect }
//        -> sends. `expect` must equal the current recipient count (from the dry run), so a send can
//           never reach a list bigger or different from the one she was shown. Each address is claimed
//           once per `campaign`, so a retry or double tap never emails anyone twice. Ashley gets a copy
//           of what went out and to how many, the moment it is sent.
//
// Every email is addressed to one provider alone (never a shared To/CC), carries the one-click
// unsubscribe, and skips anyone who unsubscribed. No other provider's address is ever in an email.
import { dbEnabled, sql } from '../../lib/db.js';
import { verifyToken, isSessionValid } from '../../lib/auth.js';
import { monitorKeyOk } from '../feedback.js';
import { maskEmail } from '../../lib/app-launch-log.js';
import { sendEmail } from '../../lib/email.js';
import { blastRecipients, emailBlast, safeCta } from '../../lib/announce-email.js';

function escHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function founderNotifyTo() {
  return String(process.env.FOUNDER_NOTIFY_EMAIL || process.env.FOUNDER_EMAILS || 'botanicalaestheticsbyashley@gmail.com').split(',')[0].trim();
}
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
    const out = await emailBlast(q, campaign, audience, subject, body, cta);
    try {
      await sendEmail({ to: founderNotifyTo(), subject: 'Sent to your paying providers: ' + subject,
        text: 'This email just went to ' + out.sent + ' paying providers' + (out.already ? ' (' + out.already + ' already had it)' : '') + (out.failed ? '. ' + out.failed + ' could not be sent: ' + out.error : '') + '.\n\n' + subject + '\n\n' + body + (cta ? '\n\n' + cta.label + ': ' + cta.url : ''),
        html: '<p>This email just went to <b>' + out.sent + '</b> paying providers' + (out.already ? ' (' + out.already + ' already had it)' : '') + (out.failed ? '. ' + out.failed + ' could not be sent: ' + escHtml(out.error) : '') + '.</p><p><b>' + escHtml(subject) + '</b></p><p style="white-space:pre-wrap">' + escHtml(body) + '</p>' + (cta ? '<p>' + escHtml(cta.label) + ': ' + escHtml(cta.url) + '</p>' : '') });
    } catch (e) {}
    res.status(out.failed && !out.sent ? 502 : 200).json({ ok: !out.failed, ...out });
  } catch (e) {
    res.status(500).json({ error: 'Could not send just now.' });
  }
}
