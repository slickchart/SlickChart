// Asking clients for a Google review after their visit (2026-12-17). Ashley asked for the board's
// "saved for later" item: "build in those 2 saved for later items".
//
// What Google allows (support.google.com/contributionpolicy/answer/7400114, read 2026-12-17): a
// business may ask for reviews that reflect a genuine experience, but may not offer anything for one,
// may not "selectively solicit positive reviews from customers" (asking only the happy ones), and may
// not ask for specific content. So:
//   • EVERY client whose visit ended is asked the same way. There is no "were you happy?" step in front
//     of the link, and nothing here looks at ratings, notes or anything else about the visit.
//   • The words never offer anything; lib/site.js cleanRR drops a line of hers that does (RR_BANNED).
//   • Only Google's own review link is ever sent (isGoogleReviewLink). Yelp does not allow asking.
//
// Her settings live in her page settings (provider_sites.config.rr, saved through /api/site), not in a
// synced key: on/off, her Google link, how long after the visit, how often one client may be asked
// again, email and/or the client app, and her own line. Every number is hers (CLAUDE.md §1f); the
// starting values are in lib/site.js RR_DEFAULTS. Switching it on never reaches past visits: only a
// visit that ENDS after she switched it on (rr.onAt, stamped by the server) is asked.
//
// ISOLATION (CLAUDE.md §0): one provider at a time, exactly like api/cron-appt-reminders.js. Her
// appointments, her clients (provider_id = her), her own Square token. An email goes only to the
// address on that appointment's client, replies go to HER, and the opt-out link is signed for her
// provider id and that one address (a hash of it, never the address itself, is in the link).
import crypto from 'crypto';
import { sql, getKVValue } from './db.js';
import { readBizInfo } from './biz-info.js';
import { getSiteConfig, isGoogleReviewLink, RR_BANNED } from './site.js';
import { claimReminder, releaseReminder, logEvent, listPushSubs, deletePushSub, spaceUrl, wantsPush, getClientToken } from './clients.js';
import { getConnection, squareFetch } from './square.js';
import { pushConfigured, sendPushToAll } from './push.js';
import { sendNativeToClient, nativePushConfigured } from './fcm.js';
import { providerTz, toMins, isoDay, slotInstant, getBookingConfig } from './booking.js';
import { sendEmail, trustedOrigin } from './email.js';

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
// A run that was late (or a cron that skipped) still asks, up to this long after the moment. Past it,
// the visit is left alone rather than asked days later.
export const LOOKBACK_MS = 48 * HOUR;
const DEAD = ['CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_SELLER', 'DECLINED', 'NO_SHOW'];
const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[A-Za-z]{2,}$/;
export const DEFAULT_MSG = 'Thank you for coming in! If you have a minute, I would love to hear how your visit went. Your review helps other people find me.';

const lc = s => String(s || '').trim().toLowerCase();
const digits = s => { let d = String(s || '').replace(/\D/g, ''); if (d.length === 11 && d[0] === '1') d = d.slice(1); return d; };
const parse = raw => { if (raw == null) return null; if (typeof raw !== 'string') return raw; try { return JSON.parse(raw); } catch (e) { return null; } };
const h16 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 16);
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ── opt-out ──
let _ready = false;
export async function ensureReviewTables(q) {
  if (_ready) return;
  q = q || sql();
  await q`CREATE TABLE IF NOT EXISTS review_optouts (
    provider_id text NOT NULL,
    email_hash text NOT NULL,
    created_at timestamptz DEFAULT now(),
    PRIMARY KEY (provider_id, email_hash)
  )`;
  _ready = true;
}
export function emailHash(email) { return crypto.createHash('sha256').update('rr|' + lc(email)).digest('hex').slice(0, 40); }
function _sig(p, h) { const s = process.env.SESSION_SECRET || ''; return s ? crypto.createHmac('sha256', s).update('rr-optout|' + p + '|' + h).digest('base64url').slice(0, 32) : ''; }
export function optoutToken(providerId, email) {
  const h = emailHash(email), sig = _sig(providerId, h);
  return sig ? Buffer.from(String(providerId)).toString('base64url') + '.' + h + '.' + sig : '';
}
export function readOptoutToken(t) {
  const m = /^([A-Za-z0-9_-]{1,120})\.([a-f0-9]{40})\.([A-Za-z0-9_-]{32})$/.exec(String(t || ''));
  if (!m) return null;
  let p = ''; try { p = Buffer.from(m[1], 'base64url').toString('utf8'); } catch (e) { return null; }
  const want = _sig(p, m[2]);
  if (!want) return null;
  const a = Buffer.from(m[3]), b = Buffer.from(want);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return { providerId: p, emailHash: m[2] };
}
export async function saveOptout(providerId, hash, q) {
  q = q || sql(); await ensureReviewTables(q);
  await q`INSERT INTO review_optouts (provider_id, email_hash) VALUES (${providerId}, ${hash}) ON CONFLICT DO NOTHING`;
}

// ── the words ──
export function messageText(rr) {
  const m = String((rr && rr.msg) || '').trim();
  return m && !RR_BANNED.test(m) ? m : DEFAULT_MSG;
}
export function reviewEmailHtml({ bizName, name, msg, link, optoutUrl, logo }) {
  const first = (String(name || '').trim().split(/\s+/)[0]) || 'there';
  return `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;padding:8px;color:#1a1a1a;">
    <div style="padding:18px 6px 6px;">
      ${logo ? `<img src="${esc(logo)}" alt="${esc(bizName)}" style="max-height:56px;max-width:180px;margin-bottom:14px;">` : `<div style="font-size:13px;color:#6b6b6b;letter-spacing:.06em;text-transform:uppercase;margin-bottom:10px;">${esc(bizName)}</div>`}
      <p style="font-size:16px;line-height:1.7;color:#2a2a2a;margin:0 0 14px;">Hi ${esc(first)},</p>
      <p style="font-size:16px;line-height:1.7;color:#2a2a2a;margin:0 0 22px;white-space:pre-wrap;">${esc(msg)}</p>
      <div style="margin-bottom:24px;"><a href="${esc(link)}" style="background:#1a1a1a;color:#ffffff;text-decoration:none;font-weight:700;padding:14px 26px;border-radius:10px;display:inline-block;font-size:16px;">Leave a Google review</a></div>
      <p style="font-size:14px;line-height:1.7;color:#6b6b6b;margin:0 0 18px;">Thank you,<br>${esc(bizName)}</p>
      <p style="font-size:12px;line-height:1.6;color:#8a8a8a;margin:0;border-top:1px solid #eee;padding-top:12px;">Reply to this email to reach ${esc(bizName)} directly.${optoutUrl ? ` <a href="${esc(optoutUrl)}" style="color:#8a8a8a;">Don't want review requests? Stop them</a>.` : ''}</p>
    </div>
  </div>`;
}
export function reviewEmailText({ bizName, name, msg, link, optoutUrl }) {
  const first = (String(name || '').trim().split(/\s+/)[0]) || 'there';
  return ['Hi ' + first + ',', '', msg, '', 'Leave a Google review: ' + link, '', 'Thank you,', bizName, '',
    'Reply to this email to reach ' + bizName + ' directly.' + (optoutUrl ? ' Stop review requests: ' + optoutUrl : '')].join('\n');
}

// Is this visit due to be asked now? end = when it ended. Pure (exported for the test).
export function isDueNow(endMs, rr, now) {
  if (!endMs || !rr || !rr.on) return false;
  const due = endMs + (Number(rr.delayH) || 3) * HOUR;
  if (due > now || due <= now - LOOKBACK_MS) return false;
  return endMs >= (Number(rr.onAt) || 0);       // never a visit that ended before she switched it on
}

async function accountLocked(q, email) {
  try {
    const r = await q`SELECT status, paused_until FROM subscriptions WHERE email = ${lc(email)} LIMIT 1`;
    const s = r && r[0];
    if (!s) return false;
    if (s.paused_until && new Date(s.paused_until).getTime() > Date.now()) return true;
    return ['canceled', 'unpaid', 'incomplete_expired'].includes(String(s.status || ''));
  } catch (e) { return false; }
}

// Everything to ask for ONE provider. deps lets the test stub the database, Square, email and push.
export async function runProvider(provider, now, deps = {}) {
  const q = deps.q || sql();
  const out = { asked: 0, emails: 0, messages: 0, devices: 0, skipped: 0 };
  const site = deps.site || await getSiteConfig(provider);
  const rr = site && site.rr;
  if (!rr || !rr.on || !isGoogleReviewLink(rr.link)) return out;
  const prov = (await q`SELECT id, name, email FROM providers WHERE id = ${provider} LIMIT 1`)[0];
  if (!prov) return out;
  if (await accountLocked(q, prov.email)) return out;
  await ensureReviewTables(q);
  const kv = deps.getKVValue || getKVValue;
  let conn = null; try { conn = deps.conn !== undefined ? deps.conn : await getConnection(provider); } catch (e) {}
  const tz = (deps.tz !== undefined ? deps.tz : await providerTz(provider, conn)) || '';
  const delay = (Number(rr.delayH) || 3) * HOUR;
  const earliestStart = now - delay - LOOKBACK_MS - 12 * HOUR;   // a visit can last up to 12 hours

  let clients = [];
  try { clients = await q`SELECT id, token, name, email, phone FROM clients WHERE provider_id = ${provider} AND deleted_at IS NULL`; } catch (e) { return out; }
  const byId = new Map(), byEmail = new Map(), byPhone = new Map();
  for (const c of clients || []) {
    byId.set(String(c.id), c);
    const em = lc(c.email); if (em && !byEmail.has(em)) byEmail.set(em, c);
    const ph = digits(c.phone); if (ph.length >= 7 && !byPhone.has(ph)) byPhone.set(ph, c);
  }
  let bcfg = null; try { bcfg = deps.bookCfg || await getBookingConfig(provider); } catch (e) {}
  const minsOf = tx => { const n = lc(tx); const s = n && (bcfg && Array.isArray(bcfg.services) ? bcfg.services : []).find(x => x && lc(x.name) === n); return (s && parseInt(s.mins, 10)) || 60; };
  // Visits that did not happen (no-show, cancelled, moved) as she recorded them: never asked.
  const att = parse(await kv(provider, 'sc_attendance').catch(() => null)) || {};
  const didNotHappen = (cid, start) => cid && Array.isArray(att[cid]) && att[cid].some(e => e && !e.removed && ['no_show', 'cancel', 'reschedule'].includes(e.k) && Math.abs((Number(e.appt) || 0) - start) < 90 * 60000);

  const visits = []; const seen = new Set();
  const add = v => {
    if (!v.start) return;
    const end = v.start + v.mins * 60000;
    if (!isDueNow(end, rr, now)) return;
    const who = (v.client && String(v.client.id)) || lc(v.email) || '';
    if (!who) return;
    if (v.client && didNotHappen(String(v.client.id), v.start)) return;
    const k = who + '|' + Math.round(v.start / 60000);
    if (seen.has(k)) return;
    seen.add(k); v.who = who; v.key = h16(provider + '|' + k); visits.push(v);
  };
  const instant = (date, time) => { const d = isoDay(date), m = toMins(time); return (d && m != null) ? slotInstant(d, m, tz || null) : 0; };

  // 1. Appointments she made in the app.
  try {
    const arr = parse(await kv(provider, 'sc_manual_appts'));
    const del = parse(await kv(provider, 'sc_deleted_appts'));
    const gone = new Set(Array.isArray(del) ? del.map(String) : (del && typeof del === 'object' ? Object.keys(del) : []));
    for (const a of Array.isArray(arr) ? arr : []) {
      if (!a || !a.clientId || gone.has(String(a.id)) || a.cancelled || a.removed) continue;
      const c = byId.get(String(a.clientId)); if (!c) continue;
      const start = instant(a.date, a.time); if (!start || start < earliestStart) continue;
      add({ start, mins: minsOf(a.tx), client: c, email: c.email, name: c.name, treatment: a.tx || '' });
    }
  } catch (e) {}

  // 2. Bookings from her link or the client app, confirmed as they stand now.
  try {
    const BM = deps.BM || await import('./booking-manage.js');
    const rows = await q`SELECT id, client_id, payload, created_at FROM client_events
      WHERE provider_id = ${provider} AND kind = 'booking' AND created_at > ${now - 180 * DAY}
      ORDER BY created_at DESC LIMIT 2000`;
    const oldest = new Date(earliestStart - DAY).toISOString().slice(0, 10);
    for (const r of rows || []) {
      const p = parse(r.payload) || {};
      if (!isoDay(p.date) || p.date < oldest) continue;
      const st = await BM.currentState({ id: r.id, clientId: r.client_id, providerId: provider, payload: p, createdAt: Number(r.created_at) || 0 });
      if (!st || st.status !== 'confirmed') continue;
      if (st.squareBookingId && conn && conn.token) continue;      // counted from Square below
      const c = byId.get(String(r.client_id)) || null;
      add({ start: instant(st.date, st.time), mins: minsOf(st.treatment || p.treatment), client: c, email: (c && c.email) || p.email || '', name: (c && c.name) || p.name || '', treatment: st.treatment || p.treatment || '' });
    }
  } catch (e) {}

  // 3. Her Square bookings (her own token only) that were kept.
  if (conn && conn.token) {
    try {
      const sf = deps.squareFetch || squareFetch;
      const startMin = new Date(earliestStart).toISOString(), startMax = new Date(now).toISOString();
      const bookings = [], got = new Set(), locIds = [];
      try { const loc = await sf('/v2/locations', {}, conn.token); for (const l of (loc.locations || [])) if (l && l.id) locIds.push(l.id); } catch (e) {}
      const pull = async qs => { try { const d = await sf('/v2/bookings?' + qs.toString(), {}, conn.token); for (const b of (d.bookings || [])) if (b && b.id && !got.has(b.id)) { got.add(b.id); bookings.push(b); } } catch (e) {} };
      for (const lid of locIds) await pull(new URLSearchParams({ location_id: lid, start_at_min: startMin, start_at_max: startMax, limit: '100' }));
      await pull(new URLSearchParams({ start_at_min: startMin, start_at_max: startMax, limit: '100' }));
      const kept = bookings.filter(b => b && b.status === 'ACCEPTED' && !DEAD.includes(b.status) && b.customer_id && b.start_at);
      const cust = {};
      for (const id of [...new Set(kept.map(b => b.customer_id))]) { try { const cd = await sf('/v2/customers/' + id, {}, conn.token); if (cd.customer) cust[id] = cd.customer; } catch (e) {} }
      for (const b of kept) {
        const cu = cust[b.customer_id]; if (!cu) continue;
        const em = lc(cu.email_address), ph = digits(cu.phone_number);
        const c = (em && byEmail.get(em)) || (ph.length >= 7 && byPhone.get(ph)) || null;
        const mins = (b.appointment_segments || []).reduce((n, s) => n + (parseInt(s && s.duration_minutes, 10) || 0), 0) || 60;
        add({ start: Date.parse(b.start_at) || 0, mins, client: c, email: em || (c && c.email) || '', name: [cu.given_name, cu.family_name].filter(Boolean).join(' ') || (c && c.name) || '', treatment: '' });
      }
    } catch (e) {}
  }
  if (!visits.length) return out;

  let biz = {}; try { biz = await readBizInfo(provider, kv); } catch (e) {}
  let brand = {}; try { brand = parse(await kv(provider, 'sc_brand_colors')) || {}; } catch (e) {}
  const bizName = String(biz.name || prov.name || 'your provider').trim();
  const logo = /^https:\/\//.test(String(brand.logoUrl || '')) ? brand.logoUrl : '';
  const msg = messageText(rr);
  const repeatMs = (Number(rr.repeatDays) || 0) * DAY;

  for (const v of visits) {
    const pk = h16(provider + '|' + v.who);
    // Asked before? Once ever (repeatDays 0), or not again within her chosen number of days.
    try {
      const last = await q`SELECT max(sent_at) AS t FROM reminder_log WHERE client_id = ${'prov:' + provider} AND rkey LIKE ${'revreq:' + pk + ':%'}`;
      const t = Number(last && last[0] && last[0].t) || 0;
      if (t && (!repeatMs || now - t < repeatMs)) { out.skipped++; continue; }
    } catch (e) { continue; }
    const email = EMAIL_RE.test(String(v.email || '').trim()) ? String(v.email).trim() : '';
    let optedOut = false;
    if (email) { try { const r = await q`SELECT 1 FROM review_optouts WHERE provider_id = ${provider} AND email_hash = ${emailHash(email)} LIMIT 1`; optedOut = !!(r && r.length); } catch (e) {} }
    if (optedOut) { out.skipped++; continue; }
    const rkey = 'revreq:' + pk + ':' + v.key;
    if (!(await (deps.claimReminder || claimReminder)('prov:' + provider, rkey))) continue;
    let delivered = 0, failed = false;
    if (rr.email && email) {
      const tok = optoutToken(provider, email);
      const optoutUrl = tok ? trustedOrigin() + '/api/review-optout?t=' + tok : '';
      try {
        await (deps.sendEmail || sendEmail)({
          to: email, replyTo: prov.email || undefined,
          subject: 'How was your visit with ' + bizName + '?',
          html: reviewEmailHtml({ bizName, name: v.name, msg, link: rr.link, optoutUrl, logo }),
          text: reviewEmailText({ bizName, name: v.name, msg, link: rr.link, optoutUrl }),
          headers: optoutUrl ? { 'List-Unsubscribe': '<' + optoutUrl + '>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : undefined
        });
        delivered++; out.emails++;
      } catch (e) { failed = true; console.error('[review-requests] email failed:', provider, e && e.message); }
    }
    if (rr.app && v.client && v.client.id) {
      const cid = String(v.client.id);
      try {
        // In their message thread with her, so it is there whether or not notifications are on.
        await (deps.logEvent || logEvent)(provider, cid, 'provider_message', { text: msg + '\n\n' + rr.link, photos: [], auto: true, review: true });
        delivered++; out.messages++;
        if (await wantsPush(q, cid)) {
          const url = spaceUrl(v.client.token || await getClientToken(cid).catch(() => ''), 'messages');
          const payload = { title: 'How was your visit?', body: bizName + ' would love your review.', url, tag: rkey, screen: 'messages' };
          if (pushConfigured()) { try { const subs = await listPushSubs(cid); if (subs && subs.length) out.devices += await (deps.sendPushToAll || sendPushToAll)(subs, payload, deletePushSub); } catch (e) {} }
          if (nativePushConfigured()) { try { out.devices += await (deps.sendNativeToClient || sendNativeToClient)(cid, payload); } catch (e) {} }
        }
      } catch (e) { failed = true; }
    }
    if (!delivered) { try { await (deps.releaseReminder || releaseReminder)('prov:' + provider, rkey); } catch (e) {} if (!failed) out.skipped++; continue; }
    out.asked++;
  }
  return out;
}

// Her own test: the email exactly as a client gets it, to HER account address (never anyone else).
export async function sendTest(provider, q) {
  q = q || sql();
  const site = await getSiteConfig(provider);
  const rr = site && site.rr;
  if (!rr || !isGoogleReviewLink(rr.link)) return { error: 'Add your Google review link first.' };
  const prov = (await q`SELECT id, name, email FROM providers WHERE id = ${provider} LIMIT 1`)[0];
  if (!prov || !EMAIL_RE.test(String(prov.email || ''))) return { error: 'Your account has no email address.' };
  let biz = {}; try { biz = await readBizInfo(provider, getKVValue); } catch (e) {}
  const bizName = String(biz.name || prov.name || 'your provider').trim();
  const msg = messageText(rr);
  const name = String(biz.ownerName || '').trim() || 'there';
  await sendEmail({ to: prov.email, subject: '[Test] How was your visit with ' + bizName + '?',
    html: reviewEmailHtml({ bizName, name, msg, link: rr.link, optoutUrl: '' }), text: reviewEmailText({ bizName, name, msg, link: rr.link, optoutUrl: '' }) });
  return { ok: true, to: prov.email };
}
