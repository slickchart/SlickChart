// Appointment reminders, sent on each PROVIDER's own schedule (Ashley, 2026-12-17) — invoked by
// Vercel Cron every 15 minutes (vercel.json).
//
// Before this, a client got a reminder only if she had the client app with notifications on, at two
// fixed times (api/cron-reminders: morning before, morning of). A client who booked from the link or
// was added by hand got nothing. Now every provider has a schedule (starts at 72 h and 24 h before,
// email and app, all of it hers to change: lib/appt-reminders.js) and this job sends it for:
//   1. appointments she made in the app (sc_manual_appts, minus her delete record sc_deleted_appts)
//   2. bookings from her link or the client app (client_events 'booking', as they stand NOW:
//      lib/booking-manage currentState, confirmed only)
//   3. bookings in her own Square, when she leaves "Square bookings too" on
// One appointment that shows up in two of those (a confirmed request she also added, a link booking
// that went into Square) is reminded once: they are matched on person + start time.
//
// ISOLATION (CLAUDE.md §0): one provider at a time. Her appointments, her clients (every query has
// provider_id = her), her own Square token (getConnection, never the shared one). A Square customer
// is matched to a client row only inside her own roster. Emails go only to the address on that
// appointment's client, and replies go to HER.
// Each (provider, reminder, appointment, start time) is claimed in reminder_log, so it goes once
// however many runs see it; a move gives a new start time and so a fresh reminder.
import crypto from 'crypto';
import { dbEnabled, sql, getKVValue } from '../lib/db.js';
import { readBizInfo } from '../lib/biz-info.js';
import { ensureClientTables, listPushSubs, deletePushSub, claimReminder, releaseReminder, spaceUrl, wantsPush } from '../lib/clients.js';
import { getConnection, squareFetch } from '../lib/square.js';
import { pushConfigured, sendPushToAll } from '../lib/push.js';
import { sendNativeToClient, nativePushConfigured } from '../lib/fcm.js';
import { withCronRun } from '../lib/cron-runs.js';
import { providerTz, toMins, isoDay, slotInstant, getBookingConfig } from '../lib/booking.js';
import { sendEmail, trustedOrigin, apptReminderEmailHtml, apptReminderEmailText } from '../lib/email.js';
import { REM_KEY, normConfig, isDue, lookaheadMs, whenText } from '../lib/appt-reminders.js';

const HOUR = 3600 * 1000;
const CONCURRENCY = 6;
const DEAD = ['CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_SELLER', 'DECLINED', 'NO_SHOW'];
const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[A-Za-z]{2,}$/;

function authorized(req) {
  const secret = process.env.CRON_SECRET || '';
  if (!secret) return false;
  const h = req.headers['authorization'] || '';
  if (h === 'Bearer ' + secret) return true;
  if ((req.query && req.query.key) === secret) return true;
  return false;
}
function digits(s) { let d = String(s || '').replace(/\D/g, ''); if (d.length === 11 && d[0] === '1') d = d.slice(1); return d; }
function lc(s) { return String(s || '').trim().toLowerCase(); }
function parse(raw) { if (raw == null) return null; if (typeof raw !== 'string') return raw; try { return JSON.parse(raw); } catch (e) { return null; } }
function shortHash(s) { return crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 16); }

// Her account is locked (paused, or the plan ended): her clients get nothing from us on her behalf.
// No subscription row at all (comped / early accounts) is NOT locked.
async function accountLocked(q, email) {
  try {
    const r = await q`SELECT status, paused_until FROM subscriptions WHERE email = ${lc(email)} LIMIT 1`;
    const s = r && r[0];
    if (!s) return false;
    if (s.paused_until && new Date(s.paused_until).getTime() > Date.now()) return true;
    return ['canceled', 'unpaid', 'incomplete_expired'].includes(String(s.status || ''));
  } catch (e) { return false; }
}

// Everything to remind for ONE provider. Exported for the test (scratchpad/test-appt-reminders-cron.mjs).
export async function runProvider(provider, now, deps = {}) {
  const q = deps.q || sql();
  const out = { appts: 0, emails: 0, devices: 0, skipped: 0 };
  const cfg = normConfig(await getKVValue(provider, REM_KEY));
  if (!cfg.on || !cfg.list.length) return out;
  const prov = (await q`SELECT id, name, email FROM providers WHERE id = ${provider} LIMIT 1`)[0];
  if (!prov) return out;
  if (await accountLocked(q, prov.email)) return out;
  const ahead = lookaheadMs(cfg);
  let conn = null; try { conn = await getConnection(provider); } catch (e) {}
  const tz = (await providerTz(provider, conn)) || '';

  // Her roster, once (her rows only).
  let clients = [];
  try { clients = await q`SELECT id, token, name, email, phone FROM clients WHERE provider_id = ${provider} AND deleted_at IS NULL`; } catch (e) { return out; }
  const byId = new Map(), byEmail = new Map(), byPhone = new Map();
  for (const c of clients || []) {
    byId.set(c.id, c);
    const em = lc(c.email); if (em && !byEmail.has(em)) byEmail.set(em, c);
    const ph = digits(c.phone); if (ph.length >= 7 && !byPhone.has(ph)) byPhone.set(ph, c);
  }

  const appts = [];   // { at, created, client, email, name, treatment, key, manageUrl }
  const seen = new Set();
  const add = (a) => {
    if (!a.at || a.at < now || a.at > now + ahead) return;
    const who = (a.client && a.client.id) || lc(a.email) || '';
    if (!who) return;
    const k = who + '|' + Math.round(a.at / 60000);
    if (seen.has(k)) return;
    seen.add(k); a.key = shortHash(provider + '|' + k); appts.push(a);
  };
  const instant = (date, time) => { const d = isoDay(date), m = toMins(time); return (d && m != null) ? slotInstant(d, m, tz || null) : 0; };

  // 1. Appointments she made in the app.
  try {
    const arr = parse(await getKVValue(provider, 'sc_manual_appts'));
    const del = parse(await getKVValue(provider, 'sc_deleted_appts'));
    const gone = new Set(Array.isArray(del) ? del.map(String) : (del && typeof del === 'object' ? Object.keys(del) : []));
    for (const a of Array.isArray(arr) ? arr : []) {
      if (!a || !a.clientId || gone.has(String(a.id)) || a.cancelled || a.removed) continue;
      const c = byId.get(String(a.clientId)); if (!c) continue;
      add({ at: instant(a.date, a.time), created: Number(a._ts) || 0, client: c, email: c.email, name: c.name, treatment: a.tx || '', fallbackWhen: [a.dateLabel || a.date, a.time].filter(Boolean).join(' at ') });
    }
  } catch (e) {}

  // 2. Bookings from her link or the client app, as they stand now.
  let BM = null; try { BM = await import('../lib/booking-manage.js'); } catch (e) {}
  let bcfg = null; try { bcfg = await getBookingConfig(provider); } catch (e) {}
  try {
    const rows = await q`SELECT id, client_id, payload, created_at FROM client_events
      WHERE provider_id = ${provider} AND kind = 'booking' AND created_at > ${now - 120 * 24 * HOUR}
      ORDER BY created_at DESC LIMIT 2000`;
    const oldest = new Date(now - 60 * 24 * HOUR).toISOString().slice(0, 10);
    for (const r of rows || []) {
      const p = parse(r.payload) || {};
      if (!BM) break;
      if (!isoDay(p.date) || p.date < oldest) continue;   // long past (a move is days or weeks, not months)
      const st = await BM.currentState({ id: r.id, clientId: r.client_id, providerId: provider, payload: p, createdAt: Number(r.created_at) || 0 });
      if (!st || st.status !== 'confirmed') continue;
      // In her Square: reminded from Square below when she has that on; when she turned Square bookings
      // off (Square sends its own reminders), it is left to Square here too.
      if (st.squareBookingId && !cfg.square) continue;
      const at = instant(st.date, st.time);
      const c = byId.get(String(r.client_id)) || null;
      const email = (c && c.email) || p.email || '';
      let manageUrl = '';
      if (p.via === 'booking-link' && (!bcfg || bcfg.clientChanges !== false)) { try { manageUrl = BM.manageUrl(trustedOrigin(), provider, r.id); } catch (e) {} }
      add({ at, created: Number(r.created_at) || 0, client: c, email, name: (c && c.name) || p.name || '', treatment: st.treatment || p.treatment || '', manageUrl, fallbackWhen: [st.dateLabel, st.time].filter(Boolean).join(' at ') });
    }
  } catch (e) {}

  // 3. Her Square bookings (her own token only).
  let sqTz = {};
  if (cfg.square && conn && conn.token) {
    try {
      const startMin = new Date(now).toISOString();
      // Square answers at most 31 days per call.
      const startMax = new Date(Math.min(now + ahead, now + 31 * 24 * HOUR)).toISOString();
      const bookings = []; const got = new Set();
      let locIds = [];
      try {
        const loc = await squareFetch('/v2/locations', {}, conn.token);
        for (const l of (loc.locations || [])) { if (l && l.id) { locIds.push(l.id); if (l.timezone) sqTz[l.id] = l.timezone; } }
      } catch (e) {}
      const pull = async (qs) => { try { const d = await squareFetch('/v2/bookings?' + qs.toString(), {}, conn.token); for (const b of (d.bookings || [])) if (b && b.id && !got.has(b.id)) { got.add(b.id); bookings.push(b); } } catch (e) {} };
      for (const lid of locIds) await pull(new URLSearchParams({ location_id: lid, start_at_min: startMin, start_at_max: startMax, limit: '100' }));
      await pull(new URLSearchParams({ start_at_min: startMin, start_at_max: startMax, limit: '100' }));
      const live = bookings.filter(b => b && !DEAD.includes(b.status) && b.customer_id && b.start_at);
      const cust = {};
      for (const id of [...new Set(live.map(b => b.customer_id))]) { try { const cd = await squareFetch('/v2/customers/' + id, {}, conn.token); if (cd.customer) cust[id] = cd.customer; } catch (e) {} }
      for (const b of live) {
        const cu = cust[b.customer_id]; if (!cu) continue;
        const em = lc(cu.email_address), ph = digits(cu.phone_number);
        const c = (em && byEmail.get(em)) || (ph.length >= 7 && byPhone.get(ph)) || null;
        const nm = [cu.given_name, cu.family_name].filter(Boolean).join(' ') || (c && c.name) || '';
        add({ at: Date.parse(b.start_at) || 0, created: Date.parse(b.created_at || '') || 0, client: c, email: em || (c && c.email) || '', name: nm,
          treatment: '', tzOverride: (b.location_id && sqTz[b.location_id]) || '' });
      }
    } catch (e) {}
  }

  if (!appts.length) return out;
  let biz = {}; try { biz = await readBizInfo(provider, getKVValue); } catch (e) {}
  const bizName = String(biz.name || prov.name || 'your provider').trim();
  const address = [biz.address, biz.city, biz.state].filter(Boolean).join(', ');

  for (const a of appts) {
    const zone = a.tzOverride || tz;
    for (const r of cfg.list) {
      if (!isDue(r, a.at, zone || 'UTC', now, a.created, cfg)) continue;
      const rkey = 'apptrem:' + r.id + ':' + a.key + ':' + Math.round(a.at / 60000);
      if (!(await claimReminder('prov:' + provider, rkey))) continue;
      out.appts++;
      const when = whenText(a.at, zone) || a.fallbackWhen || '';
      let delivered = 0, failed = false;
      if (r.email && EMAIL_RE.test(String(a.email || '').trim())) {
        try {
          await (deps.sendEmail || sendEmail)({
            to: String(a.email).trim(),
            replyTo: prov.email || undefined,
            subject: 'Reminder: your appointment' + (when ? ' on ' + when : '') + ' with ' + bizName,
            html: apptReminderEmailHtml({ bizName, name: a.name, when, treatment: a.treatment, address, phone: biz.phone, note: cfg.note, manageUrl: a.manageUrl }),
            text: apptReminderEmailText({ bizName, name: a.name, when, treatment: a.treatment, address, phone: biz.phone, note: cfg.note, manageUrl: a.manageUrl })
          });
          delivered++; out.emails++;
        } catch (e) { failed = true; console.error('[cron-appt-reminders] email failed:', provider, e && e.message); }
      }
      if (r.app && a.client && a.client.id) {
        try {
          if (await wantsPush(q, a.client.id)) {
            let notif = null; try { const pr = await q`SELECT prefs FROM client_prefs WHERE client_id = ${String(a.client.id)}`; notif = pr[0] && pr[0].prefs && pr[0].prefs.notif; } catch (e) {}
            if (!(notif && notif.appointmentReminder === false)) {
              const payload = { title: 'Appointment reminder', body: (a.treatment ? a.treatment + ' with ' : 'Your appointment with ') + bizName + (when ? ', ' + when : '') + '.',
                url: a.client.token ? spaceUrl(a.client.token, 'previsit') : undefined, tag: 'apptrem:' + a.key, renotify: true, screen: 'previsit' };
              let n = 0;
              const subs = await listPushSubs(a.client.id);
              if (pushConfigured() && subs && subs.length) { try { n += await (deps.sendPushToAll || sendPushToAll)(subs, payload, deletePushSub); } catch (e) { failed = true; } }
              if (nativePushConfigured()) { try { n += await (deps.sendNativeToClient || sendNativeToClient)(a.client.id, payload); } catch (e) { failed = true; } }
              delivered += n; out.devices += n;
            }
          }
        } catch (e) { failed = true; }
      }
      // Nothing reached anyone because something failed: let the next run try again (inside the grace).
      if (!delivered && failed) { try { await releaseReminder('prov:' + provider, rkey); } catch (e) {} out.appts--; }
      if (!delivered && !failed) out.skipped++;
    }
  }
  return out;
}

async function handler(req, res) {
  if (!authorized(req)) { res.status(401).json({ error: 'Unauthorized' }); return; }
  if (!dbEnabled()) { res.status(200).json({ ok: false, reason: 'db disabled' }); return; }
  const now = Date.now();
  const summary = { providers: 0, appts: 0, emails: 0, devices: 0, skipped: 0, failedProviders: 0 };
  try {
    await ensureClientTables();
    const q = sql();
    // Who might have something to remind: anyone with app appointments, link/app bookings lately, or Square.
    // (Ids only: no provider's data is read here; each is read on its own below.)
    const rows = await q`SELECT owner AS p FROM kv WHERE k = 'sc_manual_appts'
      UNION SELECT provider_id AS p FROM square_connections
      UNION SELECT DISTINCT provider_id AS p FROM client_events WHERE kind = 'booking' AND created_at > ${now - 120 * 24 * HOUR}`;
    const list = (rows || []).map(r => r.p).filter(Boolean);
    let next = 0;
    const worker = async () => {
      while (next < list.length) {
        const p = list[next++];
        try {
          const o = await runProvider(p, now);
          if (o.appts || o.skipped) summary.providers++;
          summary.appts += o.appts; summary.emails += o.emails; summary.devices += o.devices; summary.skipped += o.skipped;
        } catch (e) { summary.failedProviders++; console.error('[cron-appt-reminders] provider failed:', p, e && e.message); }
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, list.length) }, worker));
    res.status(200).json({ ok: true, ...summary });
  } catch (e) {
    console.error('[cron-appt-reminders] failed:', e && e.stack || e);
    res.status(500).json({ error: 'cron failed' });
  }
}

export default withCronRun('cron-appt-reminders', handler);
