// Email a "What's new" post to every provider (2026-11-11, Ashley: "you mentioned an email announcing
// and let's make a post in the whats new board").
//
// Only reached from POST /api/announcements with email:true, which is owner-only (her session, or her
// Monitor key). Every provider gets the same text, addressed to her alone (never a shared To/CC list).
// Anyone who unsubscribed (nurture_optout, or Resend's own list) is skipped, and every email carries the
// same signed one-click unsubscribe as the nurture emails. Each address is claimed once per post
// (announcement_emails), so a retry or a double tap can never email anyone twice.
//
// Sent through Resend's batch endpoint, 100 per call, so a few hundred providers fit in one request.
import { wrap, footerText, resendUnsubscribedSet, ensureNurtureTables } from './nurture.js';
import { blockedReason, noteBlocked } from './outbound-guard.js';

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// Plain text the way she writes posts: paragraphs, and "- " lines become a list.
export function bodyToHtml(body) {
  const blocks = String(body || '').replace(/\r/g, '').split(/\n{2,}/).map(b => b.trim()).filter(Boolean);
  return blocks.map(b => {
    const lines = b.split('\n');
    if (lines.every(l => /^\s*[-•]\s+/.test(l))) {
      return '<ul style="padding-left:20px;margin:0 0 16px;">' + lines.map(l => '<li style="margin:0 0 8px;">' + esc(l.replace(/^\s*[-•]\s+/, '')) + '</li>').join('') + '</ul>';
    }
    return '<p style="margin:0 0 16px;">' + esc(b).replace(/\n/g, '<br>') + '</p>';
  }).join('');
}

export async function announcementRecipients(q) {
  await ensureNurtureTables(q);
  const rows = await q`SELECT DISTINCT lower(trim(p.email)) AS email FROM providers p
    WHERE coalesce(trim(p.email), '') <> '' AND lower(trim(p.email)) NOT IN (SELECT lower(email) FROM nurture_optout)`;
  const unsub = await resendUnsubscribedSet();
  const all = rows.map(r => r.email).filter(e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
  const ok = all.filter(e => !unsub.has(e));
  return { emails: ok, optedOut: all.length - ok.length };
}

async function sendBatch(list) {
  // Same outbound guard as lib/email.js sendEmail (Safety Board 2026-12-18).
  const _b = blockedReason((list || []).map(m => [m.subject, m.html, m.text]));
  if (_b) { await noteBlocked('email-batch', _b, (list[0] || {}).to); return { ok: false, error: 'blocked: ' + _b }; }
  const key = process.env.RESEND_API_KEY || '';
  if (!key) return { ok: false, error: 'email is not configured' };
  try {
    const r = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(list), signal: AbortSignal.timeout(20000)
    });
    if (!r.ok) return { ok: false, error: 'Resend said ' + r.status };
    return { ok: true };
  } catch (e) { return { ok: false, error: 'could not reach Resend' }; }
}

export async function emailAnnouncementToProviders(q, announcementId, title, body) {
  const out = { recipients: 0, sent: 0, already: 0, optedOut: 0, failed: 0, error: '' };
  await q`CREATE TABLE IF NOT EXISTS announcement_emails (
    announcement_id BIGINT NOT NULL, email TEXT NOT NULL, sent_at TIMESTAMPTZ DEFAULT now(),
    PRIMARY KEY (announcement_id, email))`;
  const { emails, optedOut } = await announcementRecipients(q);
  out.recipients = emails.length; out.optedOut = optedOut;
  const from = process.env.EMAIL_FROM || 'SlickChart <noreply@slickchart.app>';
  const replyTo = process.env.EMAIL_REPLY_TO || 'support@slickchart.app';
  const subject = String(title || 'What’s new in SlickChart').slice(0, 140);
  // The email's own signature says "With love, Ashley", so her sign-off line is not repeated above it.
  const inner = bodyToHtml(String(body || '').replace(/\n+\s*Ashley\s*$/, '')) + '<div style="text-align:center;margin:24px 0;"><a href="https://slickchart.app/slickchart?n=news" style="background:#26c1b0;color:#03201e;text-decoration:none;font-weight:700;padding:14px 28px;border-radius:10px;display:inline-block;font-size:15px;">Open SlickChart</a></div>';
  for (let i = 0; i < emails.length; i += 100) {
    const chunk = emails.slice(i, i + 100);
    const claimed = [];
    for (const e of chunk) {
      const c = await q`INSERT INTO announcement_emails (announcement_id, email) VALUES (${announcementId}, ${e}) ON CONFLICT DO NOTHING RETURNING email`;
      if (c.length) claimed.push(e); else out.already++;
    }
    if (!claimed.length) continue;
    const r = await sendBatch(claimed.map(e => ({ from, to: e, reply_to: replyTo, subject,
      html: wrap(inner, e), text: String(body || '') + '\n\nOpen SlickChart: https://slickchart.app/slickchart?n=news' + footerText(e) })));
    if (r.ok) out.sent += claimed.length;
    else {
      out.failed += claimed.length; out.error = r.error;
      // Let a later retry try these again.
      for (const e of claimed) { try { await q`DELETE FROM announcement_emails WHERE announcement_id = ${announcementId} AND email = ${e}`; } catch (x) {} }
    }
  }
  return out;
}

// ─── One-off email to a provider audience (2026-12-05) ──────────────────────────────────────────────
// Ashley: "set up an email blast to all current paying providers for this" (asking them for a G2
// review). Same sending path, unsubscribe and once-per-address claim as the What's new email, but it
// posts nothing on the board, pushes nothing, and can be aimed at PAYING providers only. Reached only
// from api/admin/provider-email.js (owner-only).

// 'paid' = an active Stripe subscription right now (same test as /api/admin/signups). Her own founder
// accounts are left out, and so is anyone who unsubscribed.
export async function blastRecipients(q, audience) {
  await ensureNurtureTables(q);
  const founders = String(process.env.FOUNDER_EMAILS || process.env.OWNER_EMAIL || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  let rows;
  if (audience === 'paid') {
    rows = await q`SELECT DISTINCT lower(trim(s.email)) AS email FROM subscriptions s
      WHERE s.status = 'active' AND coalesce(trim(s.email), '') <> ''
        AND lower(trim(s.email)) NOT IN (SELECT lower(email) FROM nurture_optout)`;
  } else {
    return { emails: [], optedOut: 0, error: 'unknown audience' };
  }
  const unsub = await resendUnsubscribedSet();
  const all = rows.map(r => r.email).filter(e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && !founders.includes(e));
  const ok = all.filter(e => !unsub.has(e));
  return { emails: ok, optedOut: all.length - ok.length };
}

// Only an https link, and only text for the button: the link goes in an href, so nothing else is let in.
export function safeCta(url, label) {
  const u = String(url || '').trim();
  if (!/^https:\/\/[^\s"'<>]+$/.test(u)) return null;
  return { url: u, label: String(label || 'Open').slice(0, 40).trim() || 'Open' };
}

export async function emailBlast(q, campaign, audience, subject, body, cta) {
  const out = { recipients: 0, sent: 0, already: 0, optedOut: 0, failed: 0, error: '' };
  await q`CREATE TABLE IF NOT EXISTS provider_blast_emails (
    campaign TEXT NOT NULL, email TEXT NOT NULL, sent_at TIMESTAMPTZ DEFAULT now(),
    PRIMARY KEY (campaign, email))`;
  const r0 = await blastRecipients(q, audience);
  if (r0.error) { out.error = r0.error; return out; }
  const emails = r0.emails;
  out.recipients = emails.length; out.optedOut = r0.optedOut;
  const from = process.env.EMAIL_FROM || 'SlickChart <noreply@slickchart.app>';
  const replyTo = process.env.EMAIL_REPLY_TO || 'support@slickchart.app';
  const subj = String(subject || '').slice(0, 140);
  const text0 = String(body || '').replace(/\n+\s*Ashley\s*$/, '');
  const btn = cta ? '<div style="text-align:center;margin:24px 0;"><a href="' + esc(cta.url) + '" style="background:#26c1b0;color:#03201e;text-decoration:none;font-weight:700;padding:14px 28px;border-radius:10px;display:inline-block;font-size:15px;">' + esc(cta.label) + '</a></div>' : '';
  const inner = bodyToHtml(text0) + btn;
  for (let i = 0; i < emails.length; i += 100) {
    const chunk = emails.slice(i, i + 100);
    const claimed = [];
    for (const e of chunk) {
      const c = await q`INSERT INTO provider_blast_emails (campaign, email) VALUES (${campaign}, ${e}) ON CONFLICT DO NOTHING RETURNING email`;
      if (c.length) claimed.push(e); else out.already++;
    }
    if (!claimed.length) continue;
    const r = await sendBatch(claimed.map(e => ({ from, to: e, reply_to: replyTo, subject: subj,
      html: wrap(inner, e), text: String(body || '') + (cta ? '\n\n' + cta.label + ': ' + cta.url : '') + footerText(e) })));
    if (r.ok) out.sent += claimed.length;
    else {
      out.failed += claimed.length; out.error = r.error;
      for (const e of claimed) { try { await q`DELETE FROM provider_blast_emails WHERE campaign = ${campaign} AND email = ${e}`; } catch (x) {} }
    }
  }
  return out;
}
