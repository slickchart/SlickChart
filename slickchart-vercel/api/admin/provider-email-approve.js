// GET/POST /api/admin/provider-email-approve?id=<id>&k=<one-time code>
//
// The ONLY place an email to many providers can actually be sent (Ashley's rule, 2026-12-21, after a
// scheduled Claude run emailed 59 providers without her OK: "never do that again"; she chose
// "Approve each one on your phone"). See lib/blast-approval.js.
//
// The link reaches her only as a notification on her phone app. GET shows the exact email and how
// many providers it would go to, with two buttons. POST action=send sends it once; action=cancel
// throws it away. The code in the link is the whole authority: it is a 192-bit secret, stored only as
// a hash, single use, tied to that exact text, expires in 24 hours, and is never returned by any
// endpoint, emailed, or logged. Nothing in the request can choose a different email or recipients.
import { dbEnabled, sql } from '../../lib/db.js';
import { sendEmail } from '../../lib/email.js';
import { blastRecipients, emailBlast, emailAnnouncementToProviders, announcementRecipients } from '../../lib/announce-email.js';
import { loadByCode, claimForSend, finish, cancelPending } from '../../lib/blast-approval.js';

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function founderNotifyTo() {
  return String(process.env.FOUNDER_NOTIFY_EMAIL || process.env.FOUNDER_EMAILS || 'botanicalaestheticsbyashley@gmail.com').split(',')[0].trim();
}

function page(res, status, title, inner) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('X-Frame-Options', 'DENY');
  res.status(status).send('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>' + esc(title) + '</title>'
    + '<style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#f4f8f7;color:#1d2b2a;margin:0;padding:24px 16px;}main{max-width:560px;margin:0 auto;}'
    + 'h1{font-size:22px;margin:0 0 12px;}.card{background:#fff;border-radius:14px;padding:18px;box-shadow:0 1px 4px rgba(0,0,0,.08);margin:14px 0;}'
    + '.subj{font-weight:700;font-size:17px;margin-bottom:10px;}.body{white-space:pre-wrap;line-height:1.5;}.muted{color:#5b6b69;font-size:14px;}'
    + 'button{font-size:17px;font-weight:700;border:0;border-radius:12px;padding:15px;width:100%;margin-top:10px;}.send{background:#26c1b0;color:#03201e;}.no{background:#e9eeed;color:#1d2b2a;}'
    + 'a{color:#127d72;}</style></head><body><main>' + inner + '<p class="muted"><a href="/slickchart">Back to SlickChart</a></p></main></body></html>');
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') { res.status(405).send('Method not allowed'); return; }
  if (!dbEnabled()) { page(res, 503, 'Not available', '<h1>Not available right now</h1>'); return; }
  const q = sql();
  const src = req.method === 'POST' ? (req.body || {}) : (req.query || {});
  const id = String(src.id || (req.query || {}).id || '');
  const code = String(src.k || (req.query || {}).k || '');
  let L;
  try { L = await loadByCode(q, id, code); } catch (e) { page(res, 500, 'Something went wrong', '<h1>Something went wrong</h1><p>Nothing was sent.</p>'); return; }
  if (L.error) { page(res, L.row ? 410 : 404, 'Nothing to approve', '<h1>Nothing to approve</h1><p>' + esc(L.error) + '</p>'); return; }
  const r = L.row;
  const isAnnounce = r.kind === 'announce';
  let count = 0;
  try { count = (isAnnounce ? await announcementRecipients(q) : await blastRecipients(q, r.audience || 'paid')).emails.length; } catch (e) { count = -1; }
  const who = isAnnounce ? 'providers' : 'paying providers';

  if (req.method === 'GET') {
    const hidden = '<input type="hidden" name="id" value="' + esc(id) + '"><input type="hidden" name="k" value="' + esc(code) + '"><input type="hidden" name="n" value="' + esc(count) + '">';
    page(res, 200, 'Approve this email?',
      '<h1>Send this email to ' + (count >= 0 ? count : '?') + ' ' + who + '?</h1>'
      + '<p class="muted">Nothing has been sent yet. It goes out only if you tap Send it. This link stops working in 24 hours.</p>'
      + '<div class="card"><div class="subj">' + esc(r.subject) + '</div><div class="body">' + esc(r.body) + '</div>'
      + (r.cta_url ? '<p class="muted">Button: ' + esc(r.cta_label || 'Open') + ' (' + esc(r.cta_url) + ')</p>' : '') + '</div>'
      + '<form method="post">' + hidden + '<input type="hidden" name="action" value="send"><button class="send" type="submit">Send it to ' + (count >= 0 ? count : '') + ' ' + who + '</button></form>'
      + '<form method="post">' + hidden + '<input type="hidden" name="action" value="cancel"><button class="no" type="submit">Don\u2019t send</button></form>');
    return;
  }

  const action = String(src.action || '');
  if (action === 'cancel') {
    await cancelPending(q, id, 'Ashley tapped Don\u2019t send');
    page(res, 200, 'Not sent', '<h1>Not sent</h1><p>This email will not go out. Nobody was emailed.</p>');
    return;
  }
  if (action !== 'send') { page(res, 400, 'Nothing done', '<h1>Nothing was done</h1>'); return; }
  // The list she saw must still be the list it goes to.
  if (count < 0 || Number(src.n) !== count) {
    page(res, 409, 'The list changed', '<h1>Not sent</h1><p>The number of providers changed to ' + esc(count) + ' since this page opened. <a href="?id=' + esc(encodeURIComponent(id)) + '&k=' + esc(encodeURIComponent(code)) + '">Open it again</a> to check.</p>');
    return;
  }
  if (!(await claimForSend(q, id))) { page(res, 409, 'Already handled', '<h1>Already handled</h1><p>This email was already sent or cancelled.</p>'); return; }
  let out;
  try {
    out = isAnnounce
      ? await emailAnnouncementToProviders(q, Number(r.announcement_id), r.subject, r.body)
      : await emailBlast(q, r.campaign, r.audience || 'paid', r.subject, r.body, r.cta_url ? { url: r.cta_url, label: r.cta_label || 'Open' } : null);
  } catch (e) { out = { sent: 0, failed: 0, error: 'send failed' }; }
  await finish(q, id, out && out.sent ? 'sent' : 'failed', JSON.stringify({ sent: out.sent || 0, already: out.already || 0, failed: out.failed || 0 }));
  try {
    await sendEmail({ to: founderNotifyTo(), subject: 'Sent to your ' + who + ' (you approved it): ' + r.subject,
      text: 'You tapped Send it on your phone. This email just went to ' + (out.sent || 0) + ' ' + who + (out.already ? ' (' + out.already + ' already had it)' : '') + (out.failed ? '. ' + out.failed + ' could not be sent: ' + out.error : '') + '.\n\n' + r.subject + '\n\n' + r.body + (r.cta_url ? '\n\n' + (r.cta_label || 'Open') + ': ' + r.cta_url : ''),
      html: '<p>You tapped Send it on your phone. This email just went to <b>' + esc(out.sent || 0) + '</b> ' + who + (out.already ? ' (' + esc(out.already) + ' already had it)' : '') + (out.failed ? '. ' + esc(out.failed) + ' could not be sent: ' + esc(out.error) : '') + '.</p><p><b>' + esc(r.subject) + '</b></p><p style="white-space:pre-wrap">' + esc(r.body) + '</p>' });
  } catch (e) {}
  page(res, out.sent ? 200 : 502, out.sent ? 'Sent' : 'Not sent',
    out.sent ? '<h1>Sent</h1><p>It went to ' + esc(out.sent) + ' ' + who + (out.already ? ' (' + esc(out.already) + ' already had it)' : '') + '. A copy is in your inbox.</p>'
             : '<h1>Not sent</h1><p>The email service did not take it' + (out.error ? ': ' + esc(out.error) : '') + '. Nobody was emailed.</p>');
}
