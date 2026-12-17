// Scheduled reminder sender — invoked by Vercel Cron (see vercel.json). Walks every
// client's synced prefs and sends web-push reminders that are due right now:
//   • day-before appointment reminder (toggle: appointmentReminder, client-local morning)
//   • morning-of appointment reminder (toggle: appointmentDay, client-local morning)
//   • daily homecare nudge            (toggle: homecareReminder, client-local morning)
// "Morning" = 7–11am local. This works whether the cron runs hourly (fires once, deduped)
// or once a day (schedule that daily run inside the morning window — see vercel.json).
//
// Reminders are driven by data the CLIENT computed and synced (its resolved timezone and
// its parsed next-appointment timestamp), so the server never has to guess-parse a display
// string. Each reminder-instance is claimed atomically (reminder_log) so it fires once even
// though the cron runs every hour across the send window. Everything is best-effort and
// gated on the client's own notification toggles + quiet hours.
import { dbEnabled, sql } from '../lib/db.js';
import {
  ensureClientTables, listAllClientPrefs, listPushSubs, deletePushSub, claimReminder, releaseReminder,
  logEvent, clearHealStartById, spaceUrl, getClientToken
} from '../lib/clients.js';
import { pushConfigured, sendPushToAll } from '../lib/push.js';
import { sendNativeToClient, nativePushConfigured } from '../lib/fcm.js';
import { enforceFounderMerchantIsolation } from '../lib/square.js';
import { withCronRun } from '../lib/cron-runs.js';
import { reconcileDeletedClients } from '../lib/clients.js';

const HOUR = 3600 * 1000;
const APPT_LEGACY = false;   // see the RETIRED note in the handler
// How often Vercel Cron invokes this (vercel.json). Client-set routine reminders need finer than
// hourly to honour a time like 7:30, and this is the window a slot is considered "due" in. Keep the
// two in step: a schedule change without changing this either double-sends or drops reminders.
const RUN_EVERY_MIN = 15;

// Local wall-clock hour + calendar date for a moment, in a given IANA timezone.
function localParts(tz, ms) {
  try {
    const f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false
    });
    const p = f.formatToParts(new Date(ms)).reduce((o, x) => { o[x.type] = x.value; return o; }, {});
    return { date: p.year + '-' + p.month + '-' + p.day, hour: parseInt(p.hour, 10) % 24, min: parseInt(p.minute, 10) };
  } catch (e) {
    return { date: '', hour: -1, min: 0 };
  }
}

// True if `min`-of-day falls inside the client's configured quiet hours (handles overnight wrap).
function inQuiet(notif, hour, min) {
  if (!notif || !notif.quietStart || !notif.quietEnd) return false;
  const cur = hour * 60 + min;
  const [sh, sm] = String(notif.quietStart).split(':').map(Number);
  const [eh, em] = String(notif.quietEnd).split(':').map(Number);
  const start = sh * 60 + sm, end = eh * 60 + em;
  return start < end ? (cur >= start && cur < end) : (cur >= start || cur < end);
}

function authorized(req) {
  const secret = process.env.CRON_SECRET || '';
  // Fail CLOSED: without a configured secret this endpoint would be publicly invokable and each
  // call scans the prefs table + queries push subs, so refuse rather than allow. Set CRON_SECRET
  // (Vercel Cron auto-sends it as a Bearer token) to enable the job.
  if (!secret) return false;
  const h = req.headers['authorization'] || '';
  if (h === 'Bearer ' + secret) return true;                 // Vercel Cron sends this when CRON_SECRET is set
  if ((req.query && req.query.key) === secret) return true;   // manual test trigger
  return false;
}

// "Facial · 10:00 AM", or just "Facial" / "Your appointment" with no stray space before the full stop.
function _apptLine(a) { const t = String((a && a.treatment) || '').trim() || 'Your appointment'; const l = String((a && a.label) || '').trim(); return l ? t + ' \u00b7 ' + l : t; }

async function handler(req, res) {
  if (!authorized(req)) { res.status(401).json({ error: 'Unauthorized' }); return; }
  if (!dbEnabled()) { res.status(200).json({ ok: false, reason: 'db disabled' }); return; }
  // Once an hour: make every account's clients rows agree with its delete record (lib/clients.js,
  // 2026-10-30). Runs here because this job is known to run every 15 minutes; each account is
  // scoped to its own rows. Never holds up the reminders: bounded and wrapped.
  let deleteSync = null;
  if (new Date().getUTCMinutes() < 15) {
    deleteSync = { accounts: 0, removed: 0, restored: 0 };
    try {
      // Every account whose delete record changed in the last 3 hours, plus a different 1/24th of the
      // rest each hour, so all of them are checked daily. This was the first 500 accounts every hour,
      // which at 600 providers would never have reached the last hundred (2026-11-18 capacity review).
      const owners = await sql()`SELECT DISTINCT owner FROM kv WHERE k IN ('sc_deleted_clients', 'sc_undeleted_clients')
        AND (updated_at > now() - interval '3 hours' OR mod(abs(hashtext(owner)::bigint), 24) = extract(hour from now())::int) LIMIT 1000`;
      for (const o of owners) {
        try { const r = await reconcileDeletedClients(o.owner); deleteSync.accounts++; deleteSync.removed += r.removed; deleteSync.restored += r.restored; }
        catch (e) { console.error('[cron-reminders] delete sync failed for an account:', e && e.message); }
      }
    } catch (e) { console.error('[cron-reminders] delete sync failed:', e && e.message); }
  }
  // DATA ISOLATION (top priority): every hour, forcibly remove any foreign account connected to a
  // founder's Square merchant and (re)install the one-merchant-one-provider DB lock. This self-heals the
  // cross-account leak continuously — a duplicate connection can't survive longer than one tick — and runs
  // regardless of push config. Best-effort: never let it break the reminder run.
  // Once an hour, not on every run. This job went from hourly to every 15 minutes for the routine
  // reminders, and the isolation sweep talks to Square — running it 4x as often buys nothing and
  // spends real API budget.
  if (new Date().getUTCMinutes() < RUN_EVERY_MIN) try { const iso = await enforceFounderMerchantIsolation(); if (iso && iso.severed && iso.severed.length) console.log('[cron] severed foreign Square connections:', JSON.stringify(iso.severed)); } catch (e) { console.error('[cron] isolation sweep failed:', e && e.message); }
  if (!pushConfigured()) { res.status(200).json({ ok: false, reason: 'push not configured' }); return; }

  const now = Date.now();
  const summary = { checked: 0, apptBefore: 0, apptDay: 0, homecare: 0, aftercare: 0, devices: 0 };
  try {
    await ensureClientTables();
    const rows = await listAllClientPrefs();
    for (const row of rows) {
      // One client's failure (a DB hiccup on a claim) must not stop everyone after them: a homecare
      // slot is a 15-minute window, so an abort here lost it for the rest of the list.
      try {
      const prefs = row.prefs || {};
      const notif = prefs.notif || {};
      const rem = prefs.reminders || {};
      // Notifications off: no pushes — but the aftercare guidance still lands in their message thread.
      const pushOff = notif.enabled === false;
      if (!rem.tz) continue;                          // no timezone synced yet → can't place local time
      summary.checked++;

      const nowL = localParts(rem.tz, now);
      if (nowL.hour < 0) continue;
      const quiet = inQuiet(notif, nowL.hour, nowL.min);

      // Homecare reminders the client SET THEMSELVES, at the hour they picked (their local time).
      // Two slots, morning and evening, each independently on/off. These deliberately ignore quiet
      // hours: the default quiet window is 21:00-08:00, so an 8pm or 7am routine reminder — exactly
      // the times a skincare routine happens — would otherwise be silently swallowed by a setting the
      // client never associated with it. A time you explicitly asked for is not an interruption.
      // This job runs every 15 minutes (see vercel.json), so a slot fires on the first run at or after
      // its chosen minute. A time on the quarter hour lands exactly; anything else lands within the
      // same 15-minute window rather than being missed entirely.
      // The routine as the server holds it (see listAllClientPrefs); the client's flag only as a
      // fallback for a row that somehow lacks the count.
      const hasRoutine = row.hc_count != null ? Number(row.hc_count) > 0 : !!rem.hasHomecare;
      const hcSlots = [];
      if (notif.homecareReminder !== false && hasRoutine) {
        const nowMin = nowL.hour * 60 + nowL.min;
        for (const slot of ['AM', 'PM']) {
          const cfg = notif['homecare' + slot];
          if (!cfg || !cfg.on) continue;
          const h = parseInt(cfg.hour, 10);
          const m = parseInt(cfg.min, 10) || 0;
          if (!Number.isFinite(h) || h < 0 || h > 23 || m < 0 || m > 59) continue;
          const delta = nowMin - (h * 60 + m);
          if (delta < 0 || delta >= RUN_EVERY_MIN) continue;
          hcSlots.push({
            rkey: 'homecare' + slot + ':' + nowL.date,
            title: slot === 'AM' ? 'Morning routine' : 'Evening routine',
            body: slot === 'AM' ? 'Time for your morning routine ✨' : 'Time for your evening routine ✨',
            screen: 'homecare'
          });
        }
      }
      if (quiet && !hcSlots.length) continue;

      // Day-based reminders fire during the client's local morning window. This works the
      // same whether the cron runs hourly (fires once, at the first morning hit — deduped)
      // or once a day (the single daily run should be scheduled for this window; see
      // vercel.json). It avoids tying the appointment reminder to an exact hours-away
      // window, which a once-daily cron would almost always miss.
      const MORNING_LO = 7, MORNING_HI = 11;
      const inMorning = !quiet && nowL.hour >= MORNING_LO && nowL.hour <= MORNING_HI;
      let due = [];
      for (const s of hcSlots) due.push(s);

      // Reminders for EVERY upcoming appointment across the client's providers. Newer clients sync an
      // `appts` array (one per provider); older ones sync a single scalar apptAt — fall back to that so
      // existing installs keep working. Each appointment gets its own rkey (including its time) so two
      // providers' same-day appointments don't collapse into one reminder.
      const apptList = (Array.isArray(rem.appts) && rem.appts.length)
        ? rem.appts.filter(a => a && a.at).map(a => ({ at: Number(a.at) || 0, label: a.label || '', treatment: a.treatment || '' }))
        : (rem.apptAt ? [{ at: Number(rem.apptAt) || 0, label: rem.apptLabel || '', treatment: rem.treatment || '' }] : []);
      // RETIRED 2026-12-17: appointment reminders now go on each provider's OWN schedule, by email and
      // app, from api/cron-appt-reminders.js (lib/appt-reminders.js). Sending these fixed ones too would
      // give a client two of every reminder. Kept (off) only so the shape of the old path stays readable.
      if (APPT_LEGACY && apptList.length) {
        // Tomorrow's local calendar date by incrementing the day component (DST-safe — a fixed
        // +24h of milliseconds can skip a calendar day across a spring-forward boundary).
        const _dp = String(nowL.date || '').split('-').map(Number);
        const tomorrow = (_dp.length === 3 && _dp.every(n => !isNaN(n)))
          ? new Date(Date.UTC(_dp[0], _dp[1] - 1, _dp[2] + 1)).toISOString().slice(0, 10)
          : '';
        for (const a of apptList) {
          if (!a.at) continue;
          const apptL = localParts(rem.tz, a.at);
          // Day-before reminder: appointment is on tomorrow's local calendar day.
          if (notif.appointmentReminder !== false && inMorning && apptL.date && apptL.date === tomorrow) {
            due.push({
              rkey: 'apptbefore:' + apptL.date + ':' + a.at,
              title: 'Appointment tomorrow',
              body: _apptLine(a) + '. See you then!',
              screen: 'previsit'   // tap opens the pre-visit check-in / intake
            });
            // (Pre-visit check-in auto-send now lives in the dedicated, provider-driven cron-checkins.js,
            // which reads the provider's Square appointments directly — more reliable than this
            // client-synced path. Kept here only as the day-before appointment reminder.)
          }
          // Morning-of reminder: appointment is today (client-local). Allow a few hours' grace on the
          // "hasn't passed" check so an early appointment (at or before the 7am window start) still
          // gets its morning-of reminder at the first morning run, while ones that passed hours ago don't.
          if (notif.appointmentDay !== false && inMorning && apptL.date === nowL.date && a.at > now - 3 * HOUR) {
            due.push({
              rkey: 'apptday:' + apptL.date + ':' + a.at,
              title: 'Appointment today',
              body: _apptLine(a) + '. Looking forward to seeing you!',
              screen: 'previsit'   // tap opens the pre-visit check-in / intake
            });
          }
        }
      }
      // Fallback for clients who have never set their own times: the original single morning nudge.
      // Anyone who has configured a slot gets only what they asked for, so turning both off is a real
      // "stop reminding me" rather than silently reverting to the old behaviour.
      const hcConfigured = !!((notif.homecareAM && notif.homecareAM.on) || (notif.homecarePM && notif.homecarePM.on)
        || (notif.homecareAM && notif.homecareAM.set) || (notif.homecarePM && notif.homecarePM.set));
      if (notif.homecareReminder !== false && hasRoutine && inMorning && !hcConfigured) {
        due.push({
          rkey: 'homecare:' + nowL.date,
          title: 'Homecare reminder',
          body: 'A little reminder to keep up with your routine today ✨',
          screen: 'homecare'   // tap opens their homecare routine
        });
      }

      // Tattoo aftercare drip — timed healing messages measured from the session-completion
      // timestamp the provider set (clients.heal_started_at). Each stage fires once, in the
      // client's local morning, only within its own window (so a late start can't backfire an
      // earlier stage and a stale timestamp can't re-trigger).
      const healStart = Number(row.heal_started_at) || 0;
      if (healStart) {
        const DAY = 24 * HOUR;
        const elapsed = now - healStart;
        if (elapsed >= 45 * DAY) {
          try { await clearHealStartById(row.client_id); } catch (e) {}   // series complete — retire it
        } else if (row.provider_id && notif.aftercareReminder !== false && inMorning) {
          const STAGES = [
            { key: 'd1', lo: 1 * DAY, hi: 3 * DAY,
              title: 'Time to unwrap 🩹',
              body: 'Day 1: gently remove your bandage, wash with lukewarm water & fragrance-free soap, pat dry, then a thin layer of aftercare.',
              msg: 'Day 1 — you can take your bandage off now 🩹 Wash gently with lukewarm water and a fragrance-free soap, pat dry with a clean paper towel, then apply a thin layer of aftercare. Don’t re-bandage unless I gave you second-skin. Your full aftercare guide is in the app.' },
            { key: 'd3', lo: 3 * DAY, hi: 30 * DAY,
              title: 'The peeling phase 🌀',
              body: 'Around day 3: flaking and itching are normal — don’t pick or scratch. Keep it lightly moisturized.',
              msg: 'Day 3 check-in — you’re heading into the peeling & itching phase 🌀 Flaking like a sunburn is normal, and a little ink coming off in the wash is fine. Don’t pick or scratch, just tap or moisturize. Message me if it turns hot, swollen, or oozy.' },
            { key: 'm1', lo: 30 * DAY, hi: 45 * DAY,
              title: 'Send me a healed photo 📸',
              body: 'It’s been about a month — I’d love to see how your tattoo healed! Open the app to send a photo.',
              msg: 'It’s been about a month — I’d love to see how your tattoo healed! Send me a photo when you get a chance 📸 And if you spotted any soft spots, let’s book a touch-up.' },
          ];
          for (const st of STAGES) {
            if (elapsed >= st.lo && elapsed < st.hi) {
              due.push({ rkey: 'heal-' + st.key + ':' + healStart, title: st.title, body: st.body, healMsg: st.msg, isHeal: true, screen: 'messages' });
            }
          }
        }
      }

      if (pushOff) due = due.filter(r => r.isHeal);
      if (!due.length) continue;
      // Aftercare is written to the client's thread whether or not they have a device to push to; it
      // used to be skipped entirely for a client without push, despite "lands in the real thread".
      for (const r of due) {
        if (!r.isHeal || !row.provider_id) continue;
        let freshH = false;
        try { freshH = await claimReminder(row.client_id, r.rkey); } catch (e) {}
        if (!freshH) { r._skip = true; continue; }
        r._claimed = true;
        try { await logEvent(row.provider_id, row.client_id, 'provider_message', { text: r.healMsg, photos: [], auto: true }); } catch (e) {}
      }
      if (pushOff) continue;
      const subs = await listPushSubs(row.client_id);
      // A reminder reaches the client on EITHER channel — browser web-push and/or their native
      // app. A native-only install has no web-push subscription, so don't skip on empty `subs`
      // alone; check for a native token too before deciding there's no one to notify.
      let hasNative = false;
      if (nativePushConfigured()) {
        try { const q = sql(); const nt = await q`SELECT 1 FROM native_push_tokens WHERE owner_kind='client' AND owner_id=${row.client_id} LIMIT 1`; hasNative = !!(nt && nt.length); } catch (e) {}
      }
      if (!subs.length && !hasNative) continue;

      for (const r of due) {
        if (r._skip) continue;
        // Claim first so overlapping cron runs can't double-send; only then push. Aftercare was claimed
        // (and written to the thread) above.
        if (!r._claimed) { const fresh = await claimReminder(row.client_id, r.rkey); if (!fresh) continue; }
        // Deep-link the tap to the relevant screen (check-in/intake for appointment reminders, the
        // homecare routine, the message thread for aftercare) instead of always dropping on Home.
        const scr = r.screen || '';
        // Always this client's own space. A tokenless link left the app with nothing to identify them
        // by, and when browser storage couldn't supply a remembered token it fell back to the SAMPLE.
        const dlUrl = spaceUrl(await getClientToken(row.client_id), scr);
        const sent = await sendPushToAll(subs, { title: r.title, body: r.body, url: dlUrl, tag: r.rkey, renotify: true, screen: scr }, deletePushSub);
        let nativeSent = 0;
        if (hasNative) { try { nativeSent = await sendNativeToClient(row.client_id, { title: r.title, body: r.body, url: dlUrl, tag: r.rkey, screen: scr }); } catch (e) {} }
        // If NOTHING reached the client (transient push failure), release the claim so the next hourly run
        // retries. Skip for aftercare — its guidance is also written to the in-app thread above, so it isn't
        // lost, and re-running would duplicate that thread message.
        if (!r.isHeal && (sent + nativeSent) === 0) { try { await releaseReminder(row.client_id, r.rkey); } catch (e) {} }
        summary.devices += sent + nativeSent;
        if (r.rkey.startsWith('apptbefore')) summary.apptBefore++;
        else if (r.rkey.startsWith('apptday')) summary.apptDay++;
        else if (r.isHeal) summary.aftercare++;
        else summary.homecare++;
      }
      } catch (e) { console.error('[cron-reminders] client failed:', row && row.client_id, e && e.message); }
    }
    res.status(200).json({ ok: true, ...summary, deleteSync });
  } catch (e) {
    console.error('[cron-reminders] failed:', e && e.stack || e);
    console.error('[cron-reminders] failed:', e && e.message); res.status(500).json({ error: 'cron failed' });
  }
}

// Every run is recorded (lib/cron-runs.js) so the daily health sweep can tell a job that stopped.
export default withCronRun('cron-reminders', handler);
