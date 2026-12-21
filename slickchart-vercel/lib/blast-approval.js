// An email to many providers goes out ONLY after Ashley taps Approve on her phone (her rule, 2026-12-21).
//
// What happened: on 2026-12-21 a scheduled Claude run (the weekly marketing council, in another chat)
// sent two emails to 59 paying providers at 11:28am. It used her signed-in SlickChart page in the
// browser on her Mac, and an approval it believed she had given days earlier. Her words: "why did you
// send out all those emails this morning without my permission" / "never do that again". She chose
// "Approve each one on your phone" (thread "Find why provider emails went out").
//
// So the endpoints that email providers in bulk (/api/admin/provider-email, /api/announcements with
// email) never send by themselves any more. They store the exact email here and push a one-time link
// to her PHONE APP ONLY (native_push_tokens of her founder accounts; never web push, never email, never
// returned in any response, never logged). Tapping it opens /api/admin/provider-email-approve, which
// shows the exact subject, text and number of providers, with "Send it" and "Don't send".
//
// Why the phone: anything that can sign in as her (a browser tab on her Mac, her Monitor key) could
// press a button in the app. Nothing but her own hand holds her phone's notifications. The link is a
// 192-bit secret stored only as a hash, single use, tied to that exact text, and expires in 24 hours.
import crypto from 'crypto';
import { founderAccounts, pushReport, nativePushConfigured } from './fcm.js';

export const APPROVAL_TTL_HOURS = 24;

let _ready = false;
export async function ensureBlastPending(q) {
  if (_ready) return;
  await q`CREATE TABLE IF NOT EXISTS provider_blast_pending (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    campaign TEXT,
    audience TEXT,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    cta_url TEXT,
    cta_label TEXT,
    announcement_id BIGINT,
    content_hash TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    requested_by TEXT,
    status TEXT NOT NULL DEFAULT 'waiting',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    decided_at TIMESTAMPTZ,
    result TEXT)`;
  _ready = true;
}

function sha(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }
export function contentHash(p) {
  return sha(JSON.stringify([p.kind || '', p.campaign || '', p.audience || '', p.subject || '', p.body || '', p.ctaUrl || '', p.ctaLabel || '', p.announcementId || '']));
}

// Store the email and make its one-time code. A newer request for the same campaign (or post) replaces
// a waiting older one, so only the latest text can ever be approved.
export async function createPending(q, p) {
  await ensureBlastPending(q);
  const id = crypto.randomBytes(9).toString('base64url');
  const code = crypto.randomBytes(24).toString('base64url');
  const key = p.kind === 'announce' ? 'announce:' + (p.announcementId || '') : 'blast:' + (p.campaign || '');
  await q`UPDATE provider_blast_pending SET status = 'replaced', decided_at = now()
    WHERE status = 'waiting' AND (CASE WHEN kind = 'announce' THEN 'announce:' || coalesce(announcement_id::text, '') ELSE 'blast:' || coalesce(campaign, '') END) = ${key}`;
  await q`INSERT INTO provider_blast_pending (id, kind, campaign, audience, subject, body, cta_url, cta_label, announcement_id, content_hash, code_hash, requested_by, expires_at)
    VALUES (${id}, ${p.kind}, ${p.campaign || null}, ${p.audience || null}, ${p.subject}, ${p.body}, ${p.ctaUrl || null}, ${p.ctaLabel || null},
      ${p.announcementId || null}, ${contentHash(p)}, ${sha(code)}, ${String(p.requestedBy || '').slice(0, 40)}, now() + make_interval(hours => ${APPROVAL_TTL_HOURS}))`;
  return { id, code };
}

export async function cancelPending(q, id, why) {
  try { await q`UPDATE provider_blast_pending SET status = 'cancelled', decided_at = now(), result = ${why || ''} WHERE id = ${id} AND status = 'waiting'`; } catch (e) {}
}

// Push the link to her phone app(s) only. Returns how many phones took it.
export async function pushApprovalToPhone(id, code, subject, count) {
  const out = { phones: 0, sent: 0, error: '' };
  if (!nativePushConfigured()) { out.error = 'no phone push configured'; return out; }
  const fa = await founderAccounts();
  const ids = fa.byEmail.concat(fa.bySession);
  const url = '/api/admin/provider-email-approve?id=' + encodeURIComponent(id) + '&k=' + encodeURIComponent(code);
  const payload = {
    title: 'Approve an email to ' + count + ' providers?',
    body: 'Nothing has been sent. Tap to read it: "' + String(subject).slice(0, 80) + '"',
    url, kind: 'blast-approve', itemId: id, tag: 'blast-approve:' + id
  };
  for (const pid of ids) {
    try { const r = await pushReport('provider', pid, payload); out.phones += r.devices || 0; out.sent += r.sent || 0; } catch (e) {}
  }
  if (!out.sent) out.error = out.phones ? 'no phone took the notification' : 'no phone app is linked to your account';
  return out;
}

// The waiting email this code opens, or a reason it can't be opened. Never says which part was wrong.
export async function loadByCode(q, id, code) {
  await ensureBlastPending(q);
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(String(id || '')) || !/^[A-Za-z0-9_-]{20,80}$/.test(String(code || ''))) return { error: 'This link is not valid.' };
  const r = (await q`SELECT *, (expires_at < now()) AS expired FROM provider_blast_pending WHERE id = ${id}`)[0];
  if (!r) return { error: 'This link is not valid.' };
  const a = Buffer.from(sha(code)), b = Buffer.from(String(r.code_hash));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { error: 'This link is not valid.' };
  if (r.status !== 'waiting') return { error: r.status === 'sent' ? 'This email was already sent.' : 'This email was not sent, and this link no longer works.', row: r };
  if (r.expired) return { error: 'This link expired after ' + APPROVAL_TTL_HOURS + ' hours. Nothing was sent.', row: r };
  if (contentHash({ kind: r.kind, campaign: r.campaign, audience: r.audience, subject: r.subject, body: r.body, ctaUrl: r.cta_url, ctaLabel: r.cta_label, announcementId: r.announcement_id ? Number(r.announcement_id) : '' }) !== r.content_hash) return { error: 'This email changed after it was saved. Nothing was sent.' };
  return { row: r };
}

// Claim it for sending exactly once (a double tap cannot send twice).
export async function claimForSend(q, id) {
  const r = await q`UPDATE provider_blast_pending SET status = 'sending', decided_at = now() WHERE id = ${id} AND status = 'waiting' AND expires_at > now() RETURNING id`;
  return r.length === 1;
}
export async function finish(q, id, status, result) {
  try { await q`UPDATE provider_blast_pending SET status = ${status}, result = ${String(result || '').slice(0, 500)} WHERE id = ${id}`; } catch (e) {}
}
