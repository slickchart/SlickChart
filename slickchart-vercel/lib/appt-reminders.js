// Appointment reminders: the provider's own schedule (Ashley, 2026-12-17).
//
// Her words: "make the settings for that custom. start with a reminder 72 hours before and 24 hours
// before. make all sorts of custom options for when they want those to go out. also have in app
// reminders be auto and customizable". Until now a client got a reminder only if she had installed
// the client app and turned notifications on, at two fixed times (morning before, morning of).
//
// The schedule lives in the provider's synced key `sc_appt_reminders` (one settings object, plain
// overwrite like sc_checkin_cfg). Each reminder is either
//   { kind:'before', n, unit:'minutes'|'hours'|'days'|'weeks' }   e.g. 72 hours before
//   { kind:'dayAt',  days, at:'HH:MM' }                          e.g. the day before at 6:00 PM,
//                                                                 or the morning of (days 0) at 8:00 AM
// and goes by email, by the client app (push), or both. api/cron-appt-reminders.js sends them;
// the provider app (slickchart.html, _APPT_REM_*) draws the same schedule with the same rules.
// No number in here is hers to keep: these are only the starting values and the outer limits.

export const REM_KEY = 'sc_appt_reminders';
export const UNIT_MIN = { minutes: 1, hours: 60, days: 1440, weeks: 10080 };
export const MAX_LEAD_MIN = 4 * 10080;          // four weeks: the furthest ahead a reminder can go
export const MIN_LEAD_MIN = 15;                 // the cron runs every 15 minutes
export const MAX_REMINDERS = 8;
export const GRACE_MS = 2 * 3600 * 1000;        // a run that was late still sends, up to 2 hours late

export function defaultConfig() {
  return {
    on: true,
    list: [
      { id: 'r72h', kind: 'before', n: 72, unit: 'hours', email: true, app: true },
      { id: 'r24h', kind: 'before', n: 24, unit: 'hours', email: true, app: true }
    ],
    skipLate: true,     // a reminder whose time had already passed when they booked is skipped
    square: true,       // also remind for bookings that live in her Square
    note: ''            // her own line, added to every reminder (e.g. "Please come with a clean face")
  };
}

function clampInt(v, lo, hi, dflt) { const n = parseInt(v, 10); return isNaN(n) ? dflt : Math.max(lo, Math.min(hi, n)); }
function validAt(s) { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); if (!m) return ''; const h = +m[1], mi = +m[2]; return (h <= 23 && mi <= 59) ? String(h).padStart(2, '0') + ':' + m[2] : ''; }

// One reminder, cleaned. null when it cannot be read (it is then dropped, never guessed).
export function normReminder(r, i) {
  if (!r || typeof r !== 'object') return null;
  const id = /^[A-Za-z0-9_-]{1,40}$/.test(String(r.id || '')) ? String(r.id) : ('r' + i);
  const email = r.email !== false, app = r.app !== false;
  if (r.kind === 'dayAt') {
    const at = validAt(r.at); if (!at) return null;
    return { id, kind: 'dayAt', days: clampInt(r.days, 0, 28, 1), at, email, app };
  }
  const unit = UNIT_MIN[r.unit] ? r.unit : 'hours';
  let n = clampInt(r.n, 1, 9999, 24);
  if (n * UNIT_MIN[unit] > MAX_LEAD_MIN) n = Math.floor(MAX_LEAD_MIN / UNIT_MIN[unit]);
  if (n * UNIT_MIN[unit] < MIN_LEAD_MIN) n = Math.ceil(MIN_LEAD_MIN / UNIT_MIN[unit]);
  return { id, kind: 'before', n, unit, email, app };
}

// Her saved settings, or the starting ones when she has never saved any. A saved empty list stays
// empty (she removed them all): only a MISSING list means "use the starting ones".
export function normConfig(raw) {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = null; } }
  const d = defaultConfig();
  if (!v || typeof v !== 'object') return d;
  const seen = new Set();
  const list = Array.isArray(v.list)
    ? v.list.map(normReminder).filter(r => r && !seen.has(r.id) && seen.add(r.id)).slice(0, MAX_REMINDERS)
    : d.list;
  return {
    on: v.on !== false,
    list,
    skipLate: v.skipLate !== false,
    square: v.square !== false,
    note: String(v.note || '').slice(0, 500)
  };
}

// Wall clock of an instant in a zone: { y, mo, d, h, mi }.
function wall(ms, tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  const p = f.formatToParts(new Date(ms)).reduce((o, x) => { o[x.type] = x.value; return o; }, {});
  return { y: +p.year, mo: +p.month, d: +p.day, h: (+p.hour) % 24, mi: +p.minute };
}
// The instant of a wall-clock time in a zone (two passes settle a DST edge).
export function zonedToUtc(y, mo, d, h, mi, tz) {
  let t = Date.UTC(y, mo - 1, d, h, mi);
  for (let k = 0; k < 2; k++) { const w = wall(t, tz); const got = Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi); t += Date.UTC(y, mo - 1, d, h, mi) - got; }
  return t;
}

// When this reminder goes out for an appointment at `apptMs`, on HER clock (tz). 0 = never.
export function sendAtFor(r, apptMs, tz) {
  if (!r || !apptMs) return 0;
  if (r.kind === 'dayAt') {
    const w = wall(apptMs, tz || 'UTC');
    const day = new Date(Date.UTC(w.y, w.mo - 1, w.d - (r.days || 0)));
    const [h, mi] = r.at.split(':').map(Number);
    const t = zonedToUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), h, mi, tz || 'UTC');
    return t < apptMs ? t : 0;       // "the morning of at 8" for a 7am visit never sends
  }
  return apptMs - r.n * UNIT_MIN[r.unit] * 60000;
}

// Is this reminder due on this run? Sent once (the caller claims it), never after the visit, never
// later than GRACE after its time, and (skipLate) never when they booked after its time had passed.
export function isDue(r, apptMs, tz, now, createdMs, cfg) {
  const at = sendAtFor(r, apptMs, tz);
  if (!at) return false;
  if (now < at || now - at > GRACE_MS) return false;
  if (apptMs - now < 10 * 60000) return false;
  if (cfg && cfg.skipLate !== false && createdMs && createdMs > at) return false;
  return true;
}

// How far ahead the cron has to look for this provider.
export function lookaheadMs(cfg) {
  let m = 0;
  for (const r of (cfg && cfg.list) || []) {
    const lead = r.kind === 'dayAt' ? (r.days + 1) * 1440 : r.n * UNIT_MIN[r.unit];
    if (lead > m) m = lead;
  }
  return Math.min(m, MAX_LEAD_MIN + 1440) * 60000 + GRACE_MS;
}

// "72 hours before", "1 day before", "The day before at 6:00 PM", "The morning of at 8:00 AM".
export function describe(r) {
  if (!r) return '';
  if (r.kind === 'dayAt') {
    const [h, mi] = r.at.split(':').map(Number);
    const t = ((h % 12) || 12) + ':' + String(mi).padStart(2, '0') + (h < 12 ? ' AM' : ' PM');
    if (r.days === 0) return 'The day of the visit at ' + t;
    if (r.days === 1) return 'The day before at ' + t;
    return r.days + ' days before at ' + t;
  }
  const u = r.n === 1 ? r.unit.replace(/s$/, '') : r.unit;
  return r.n + ' ' + u + ' before';
}

// "Thursday, December 18 at 2:30 PM" on her clock ('' when the zone is unknown: no time beats a wrong one).
export function whenText(ms, tz) {
  if (!tz || !ms) return '';
  try {
    const d = new Date(ms);
    return d.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' })
      + ' at ' + d.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
  } catch (e) { return ''; }
}
