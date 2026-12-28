// Public booking link — the shared logic behind slickchart.app/book/<slug>.
//
// A provider asked for something she can put on her website and her Instagram bio, so a stranger can
// book her without being a client first. Almost none of this is new machinery: the public slug, the
// branded no-login page and the request→confirm flow already existed for virtual consults and for
// clients booking from their own app. This is the part that joins them up.
//
// TWO MODES, and the provider chooses (settings → sc_booking_page.mode):
//   'request'  — they ask for a day and time inside her posted hours; it lands in Booking Requests
//                and she confirms, suggests another time, or declines. NOTHING about her real
//                schedule is public: a stranger cannot see who she has booked or how full she is.
//   'instant'  — the page shows genuinely free times and books straight in. Better for the person
//                booking, but it necessarily reveals when she is busy. That trade is hers to make,
//                so the setting says so in plain words rather than hiding it.
//
// ISOLATION (CLAUDE.md §0): everything here is keyed on a providerId resolved from the SLUG, never
// from anything a caller sends. Nothing returns a provider's client list, a client's details, or
// even whether a given email is already on file — a public form that answered that question would
// be an enumeration oracle for her client list. Free/busy is reduced to start+end times before it
// leaves this module; the appointments it was computed from never go over the wire.
import { sql, getKVValue, logSquareCreate } from './db.js';
import { getConnection, squareFetch, listBookableServices, getSquareBookingProfile, parseDepositMention, matchSquareService, resolveLocationId, resolveLocationTz, resolveLocationCurrency, zonedDayRange, zonedDateKey, zonedMinutes, zonedWallToUtc, squareIdemKey } from './square.js';
import { getGoogleConnection, googleBusyMinutes } from './google-cal.js';

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export const DEFAULT_CONFIG = {
  on: false,
  mode: 'request',
  // Bookings made from her CLIENTS' own app (2026-12-27, Ashley: "this should be something providers can
  // customize. They can accept instant bookings or need to approve"). Separate from the public link's mode,
  // and 'request' to start, so nothing changes for anyone until she picks it.
  appMode: 'request',
  slotMins: 60,         // default appointment length, when a service doesn't set its own
  bufferMins: 0,        // breathing room she keeps between appointments
  leadHours: 12,        // no same-hour surprises; she needs notice
  horizonDays: 60,      // how far ahead the page will let someone book
  services: [],         // [{name, mins, deposit}]; empty means "use her service menu"
  note: '',
  requirePhone: true,
  // Square sends its own booking confirmations, so a provider using it would get two of everything.
  // Both of these are hers to switch off rather than something we decide for her.
  emailGuest: true,     // confirmation to the person booking
  emailMe: true,        // her own copy, which carries their email and phone (a push does not)
  depositOn: false,
  depositAmount: 0,     // dollars; a service can override with its own
  depositLabel: '',
  // Her OWN Square booking page (Jaimie, 2026-10-22: she takes prepayment for every service there
  // and books several services at once). When set, the Book button in her clients' app and her
  // /book/<slug> link send people there instead of SlickChart's request form.
  squareUrl: '',
  // "Change or cancel" in the person's confirmation email (lib/booking-manage). Hers to switch off,
  // and the cut-off is hers too (CLAUDE.md §1f): inside it the page says to contact her instead.
  clientChanges: true,
  changeHours: 24,
  // Card on file when they book (Christa, 2026-12-16: "have them put their card in when they book, just
  // to have it on file ... I do charge you 50% if no showed"). Square keeps the card; we never see it.
  // cardPolicy is HER words, shown beside the "save my card" box (CLAUDE.md §1f: never ours).
  cardOnFile: false,
  cardPolicy: ''
};

// Only a Square booking address is accepted, https, on Square's own hosts. Her /book/<slug> link
// forwards to it, so an arbitrary address would turn slickchart.app into an open redirect.
export function normalizeSquareBookingUrl(u) {
  try {
    let v = String(u || '').trim();
    if (!v) return '';
    if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
    const x = new URL(v);
    if (x.protocol !== 'https:' && x.protocol !== 'http:') return '';
    x.protocol = 'https:';
    if (x.username || x.password || x.port) return '';
    const h = x.hostname.toLowerCase();
    const ok = ['squareup.com', 'square.site', 'square.online', 'squareupsandbox.com'].some(d => h === d || h.endsWith('.' + d));
    if (!ok) return '';
    return x.href.slice(0, 500);
  } catch (e) { return ''; }
}

function clampInt(v, lo, hi, dflt) {
  const n = parseInt(v, 10);
  return (isFinite(n) && n >= lo && n <= hi) ? n : dflt;
}

// The provider's booking-page settings, normalised so the public page can trust every field.
// Her Square online booking site, read from Square (2026-12-18, Ashley: turn booking on "right there" on
// Your website). Square's LocationBookingProfile carries booking_site_url and online_booking_enabled
// (APPOINTMENTS_BUSINESS_SETTINGS_READ, which our OAuth asks for). Her OWN connection only; read-only;
// only a Square-host address passes normalizeSquareBookingUrl. '' when there is none.
export async function squareBookingSite(providerId) {
  const conn = await getConnection(providerId).catch(() => null);
  if (!conn || !conn.token) return { connected: false, url: '' };
  let d = null;
  try { d = await squareFetch('/v2/bookings/location-booking-profiles?limit=20', {}, conn.token); } catch (e) { return { connected: true, url: '', error: 'square' }; }
  const list = (d && d.location_booking_profiles) || [];
  const on = list.filter(x => x && x.online_booking_enabled && x.booking_site_url);
  const url = normalizeSquareBookingUrl((on[0] || {}).booking_site_url || '');
  return { connected: true, url, locations: list.length };
}

export async function getBookingConfig(providerId) {
  const cfg = Object.assign({}, DEFAULT_CONFIG);
  try {
    const raw = await getKVValue(providerId, 'sc_booking_page');
    const o = raw ? JSON.parse(raw) : null;
    if (o && typeof o === 'object') {
      cfg.on = !!o.on;
      cfg.mode = (o.mode === 'instant') ? 'instant' : 'request';
      cfg.appMode = (o.appMode === 'instant') ? 'instant' : 'request';
      cfg.slotMins = clampInt(o.slotMins, 15, 480, DEFAULT_CONFIG.slotMins);
      cfg.bufferMins = clampInt(o.bufferMins, 0, 240, DEFAULT_CONFIG.bufferMins);
      cfg.leadHours = clampInt(o.leadHours, 0, 720, DEFAULT_CONFIG.leadHours);
      cfg.horizonDays = clampInt(o.horizonDays, 1, 365, DEFAULT_CONFIG.horizonDays);
      cfg.note = String(o.note || '').slice(0, 400);
      cfg.requirePhone = o.requirePhone !== false;
      cfg.emailGuest = o.emailGuest !== false;
      cfg.emailMe = o.emailMe !== false;
      cfg.depositOn = !!o.depositOn;
      cfg.depositAmount = Math.max(0, Math.min(10000, Math.round((parseFloat(o.depositAmount) || 0) * 100) / 100));
      cfg.depositLabel = String(o.depositLabel || '').slice(0, 200);
      cfg.squareUrl = normalizeSquareBookingUrl(o.squareUrl);
      cfg.clientChanges = o.clientChanges !== false;
      cfg.changeHours = clampInt(o.changeHours, 0, 720, DEFAULT_CONFIG.changeHours);
      cfg.cardOnFile = o.cardOnFile === true;
      cfg.cardPolicy = String(o.cardPolicy || '').replace(/\s+/g, ' ').trim().slice(0, 300);
      // Services were names only to begin with. Both shapes are accepted, for ever — a provider who
      // set hers up before durations existed must not have her list silently emptied.
      if (Array.isArray(o.services)) {
        cfg.services = o.services.map(function (x) {
          const name = String((x && x.name) || x || '').trim();
          if (!name) return null;
          const out = { name: name.slice(0, 120) };
          const mins = clampInt(x && x.mins, 5, 480, 0);
          if (mins) out.mins = mins;
          // An explicit 0 means "no deposit on THIS one, whatever my usual is" and has to survive;
          // only an absent value falls back to her usual amount.
          const rawDep = (x && x.deposit != null && x.deposit !== '') ? parseFloat(x.deposit) : NaN;
          if (isFinite(rawDep)) out.deposit = Math.max(0, Math.min(10000, Math.round(rawDep * 100) / 100));
          // What the service includes, shown under it on her page (2026-12-08). Plain text, escaped there.
          const desc = String((x && x.desc) || '').trim().slice(0, 600);
          if (desc) out.desc = desc;
          // Follow-up visits (2026-12-08): after this one is booked, the page asks for n more of `svc`,
          // each minW..maxW weeks after the visit before it. All hers; clamped so a bad value is harmless.
          const fu = x && x.fu;
          if (fu && typeof fu === 'object') {
            const n = clampInt(fu.n, 1, 6, 0), a = clampInt(fu.minW, 1, 26, 0), b = clampInt(fu.maxW, 1, 26, 0);
            const svc = String(fu.svc || '').trim().slice(0, 120);
            if (n && a && b && svc) out.fu = { n, svc, minW: Math.min(a, b), maxW: Math.max(a, b) };
          }
          // Only bookable as someone's follow-up, not from the main list (2026-12-08, Naiomy: a $0 bundle follow-up).
          if (x && x.fuOnly === true) out.fuOnly = true;
          // Add-ons offered when this service is booked (2026-12-15, Christa: add-on pop-ups "and our sales
          // went up drastically"; take-home products take no time). Each: name, optional price, extra minutes
          // (0 = no extra time). All hers; clamped so a bad value is harmless. Deduped by name.
          if (Array.isArray(x && x.adds)) {
            const seen = new Set(), adds = [];
            x.adds.forEach(function (a) {
              const an = String((a && a.name) || '').trim().slice(0, 80);
              if (!an || seen.has(an.toLowerCase()) || adds.length >= 12) return;
              seen.add(an.toLowerCase());
              const mi = parseInt(a && a.mins, 10);
              const o = { name: an, mins: isFinite(mi) ? Math.max(0, Math.min(240, mi)) : 0 };
              const pr = (a.price != null && a.price !== '') ? parseFloat(a.price) : NaN;
              if (isFinite(pr) && pr >= 0) o.price = Math.min(10000, Math.round(pr * 100) / 100);
              adds.push(o);
            });
            if (adds.length) out.adds = adds;
          }
          return out;
        }).filter(Boolean).slice(0, 40);
        // A follow-up must name a service she still offers.
        const names = new Set(cfg.services.map(s => s.name));
        cfg.services.forEach(s => { if (s.fu && !names.has(s.fu.svc)) delete s.fu; });
      }
    }
  } catch (e) { /* unreadable settings must never take the page down — defaults are safe (off) */ }
  // Her linked Square's own rules win over the matching SlickChart ones, always, with no switch
  // (Ashley, 2026-12-07). Never fatal: unreadable rules leave her SlickChart settings as they are.
  try { applySquareRules(cfg, await squareBookingRules(providerId)); } catch (e) {}
  return cfg;
}

// ── HER SQUARE'S BOOKING RULES, MIRRORED (Ashley, 2026-12-07) ─────────────────────────────────────
// "my slickchart needs to be charging people a booking deposit just like I do in square" and then
// "slickchart should just always mirror deposit rules + any other rules that someone has set up in
// their square if they have any setup and have linked their square". Not a setting: when her Square
// is linked, what Square enforces on its own booking site is what SlickChart enforces too, on the
// public link AND in her clients' app:
//   deposit taken online   -> the same deposit, on the same services (fixed price, bookable online)
//   minimum notice         -> leadHours          maximum ahead     -> horizonDays
//   "I approve each one"   -> request mode (never instant)
//   clients may not cancel -> no "Change or cancel" link; cancellation window -> changeHours
// Cached per PROVIDER ID for a minute (one account's rules are never served to another, CLAUDE.md 0.1);
// read with her own connection only.
const _rulesCache = new Map();
const RULES_TTL_MS = 60000;
export async function squareBookingRules(providerId) {
  if (!providerId) return null;
  const hit = _rulesCache.get(providerId);
  if (hit && (Date.now() - hit.at) < RULES_TTL_MS) return hit.rules;
  let rules = null;
  try {
    const conn = await getConnection(providerId);
    if (conn && conn.token) {
      const prof = await getSquareBookingProfile(conn.token);
      if (prof) rules = rulesFromProfile(prof, await squareServices(providerId));
    }
  } catch (e) { rules = null; }
  if (_rulesCache.size > 500) _rulesCache.clear();
  _rulesCache.set(providerId, { at: Date.now(), rules });
  return rules;
}

// Pure, so the suite can drive it with any profile shape.
export function rulesFromProfile(prof, services) {
  const st = (prof && prof.business_appointment_settings) || {};
  const pm = String(st.online_payment_mode || '').toUpperCase();
  // Square names the deposit mode DEPOSIT; anything that says FULL/PREPAY takes the whole price up front.
  const depositMode = pm === 'DEPOSIT' ? 'deposit' : (/FULL|PREPAY/.test(pm) ? 'full' : 'none');
  const r = { depositMode, depositAmount: 0, depositPercent: 0, needsAmount: false };
  if (depositMode === 'deposit') {
    const sv = (services || []).filter(x => x && x.bookableOnline && !x.variablePrice);
    const texts = [st.cancellation_policy_text].concat(sv.map(x => x.priceNote), sv.map(x => x.desc));
    const m = parseDepositMention(texts);
    if (m && m.amount) r.depositAmount = m.amount;
    else if (m && m.percent) r.depositPercent = m.percent;
    else r.needsAmount = true;
  }
  const lead = Number(st.min_booking_lead_time_seconds);
  if (isFinite(lead) && lead >= 0 && st.min_booking_lead_time_seconds != null) r.leadHours = Math.min(720, Math.ceil(lead / 3600));
  const maxLead = Number(st.max_booking_lead_time_seconds);
  if (isFinite(maxLead) && maxLead > 0) r.horizonDays = Math.max(1, Math.min(365, Math.floor(maxLead / 86400)));
  if (prof.booking_policy === 'REQUIRES_ACCEPTANCE') r.requiresAcceptance = true;
  if (prof.allow_user_cancel === false) r.allowCancel = false;
  else if (prof.allow_user_cancel === true) r.allowCancel = true;
  const win = Number(st.cancellation_window_seconds);
  if (isFinite(win) && win >= 0 && st.cancellation_window_seconds != null) r.cancelHours = Math.min(720, Math.ceil(win / 3600));
  return r;
}

export function applySquareRules(cfg, rules) {
  if (!cfg || !rules) return cfg;
  cfg.square = rules;
  if (rules.leadHours != null) cfg.leadHours = rules.leadHours;
  if (rules.horizonDays != null) cfg.horizonDays = rules.horizonDays;
  if (rules.requiresAcceptance) { cfg.mode = 'request'; cfg.appMode = 'request'; }
  if (rules.allowCancel === false) cfg.clientChanges = false;
  if (rules.cancelHours != null) cfg.changeHours = rules.cancelHours;
  return cfg;
}

// Her opening hours, in the same per-day shape the app stores.
export async function getHours(providerId) {
  try {
    const raw = await getKVValue(providerId, 'sc_availability');
    const a = raw ? JSON.parse(raw) : null;
    if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
    const out = {};
    let any = false;
    DAY_KEYS.forEach(d => {
      const v = a[d];
      if (v && typeof v === 'object') { out[d] = { open: !!v.open, start: String(v.start || '09:00'), end: String(v.end || '17:00') }; if (v.open) any = true; }
      else out[d] = { open: false, start: '09:00', end: '17:00' };
    });
    return any ? out : null;
  } catch (e) { return null; }
}

// SQUARE OWNS THE SERVICE CATALOG (Ashley's decision, 2026-10-12).
//
// She reported that the services offered on her client's "Request appointment" screen "do not match
// the service catalog". They came from `sc_service_menu`, the app's own menu, which nothing keeps in
// step with Square — so a client could request a treatment that does not exist in the catalog she
// actually books out of. Her two test requests came through as "New client", which is a name from
// that stale menu, not from her Square services.
//
// Cached per provider for a minute: the client booking screen asks for the menu once and then for
// availability per date, and a catalog walk on every one of those would be slow for no gain. The key
// is the PROVIDER ID, so one account's catalog can never be served to another (CLAUDE.md 0.1), and
// the value is only service names and durations, which her own booking page already shows publicly.
const _svcCache = new Map();
const SVC_TTL_MS = 60000;
export async function squareServices(providerId) {
  if (!providerId) return null;
  try {
    const hit = _svcCache.get(providerId);
    if (hit && (Date.now() - hit.at) < SVC_TTL_MS) return hit.list;
    let list = null;
    const conn = await getConnection(providerId);
    if (conn && conn.token) {
      const svc = await listBookableServices(conn.token);
      if (Array.isArray(svc) && svc.length) {
        list = svc.map(s => ({ name: String(s.name || '').trim(), mins: s.durationMinutes || 60, desc: String(s.description || '').trim(),
                               // Square's deposit rule reads these (serviceDeposit); never sent to a client as-is.
                               fromSquare: true, price: (typeof s.price === 'number' ? s.price : null),
                               variablePrice: !!s.variablePrice, bookableOnline: !!s.bookableOnline, priceNote: String(s.priceNote || '') }))
                  .filter(s => s.name);
      }
    }
    if (_svcCache.size > 500) _svcCache.clear();   // bounded; it is a cache, not a store
    _svcCache.set(providerId, { at: Date.now(), list });
    return list;
  } catch (e) {
    // A Square outage must never empty her booking page. Fall through to the stored menu.
    return null;
  }
}

// HER REAL CATALOG, and nothing invented. [{name, mins?, deposit?}], possibly EMPTY.
//
// Ashley, 2026-10-12: "for providers who only use the app (no square integration) it should still be
// reading that service catalog only as well." So there are exactly two sources of truth and no third:
// Square's catalog when Square is connected, and the provider's own service menu when it is not. A
// made-up list is what put "Appointment" and "New client" in front of her clients as if she offered
// them. If a provider has listed nothing, the honest answer is an empty list and the screen says so.
export async function listServices(providerId, cfg) {
  const sq = await squareServices(providerId);
  if (sq && sq.length) return sq;
  // No Square: her own menu is the catalog. cfg.services is the same menu as curated for her public
  // booking page, so it is read first only when she has actually curated one.
  if (cfg && cfg.services && cfg.services.length) return cfg.services;
  try {
    const raw = await getKVValue(providerId, 'sc_service_menu');
    const a = raw ? JSON.parse(raw) : null;
    if (Array.isArray(a)) {
      const names = a.filter(s => s && String(s.name || '').trim()).slice(0, 40).map(s => ({ name: String(s.name).trim(), desc: String(s.desc || s.description || '').trim().slice(0, 600) }));
      if (names.length) return names;
    }
  } catch (e) {}
  return [];
}

// The PUBLIC booking page cannot render an empty service dropdown, so this is the one place allowed
// to substitute a neutral label, and only when the provider has genuinely listed nothing anywhere.
// Everything client-facing uses listServices() and shows an honest empty state instead.
export async function getServices(providerId, cfg) {
  const list = await listServices(providerId, cfg);
  return list.length ? list : [{ name: 'Appointment' }];
}
// Follow-up visits for a service, from her own settings, matched by name (so it also applies when the
// list itself comes from her Square). null when it has none.
export function followUpsFor(cfg, name) {
  const sv = ((cfg && cfg.services) || []).find(s => s && s.name === name);
  return (sv && sv.fu) ? sv.fu : null;
}
// Add-ons she offers with a service, from her own settings, matched by name (so they also apply when the
// list itself comes from her Square). [] when it has none.
export function addOnsFor(cfg, name) {
  const sv = ((cfg && cfg.services) || []).find(s => s && s.name === name);
  return (sv && Array.isArray(sv.adds)) ? sv.adds : [];
}
// The add-ons a client picked, by name, kept only if she offers them with THIS service. A public page
// sends names; nothing it sends can add minutes, prices or items she did not set.
export function pickAddOns(cfg, serviceName, names) {
  const offered = addOnsFor(cfg, serviceName);
  const want = new Set((Array.isArray(names) ? names : []).map(n => String(n || '').trim().toLowerCase()).filter(Boolean));
  return offered.filter(a => want.has(a.name.toLowerCase()));
}
export function addOnMins(adds) { return (adds || []).reduce((t, a) => t + (parseInt(a.mins, 10) || 0), 0); }
// One line for her notes, emails and Square: "Add-ons: Dermaplane ($25, +15 min), Take-home serum ($40)".
export function addOnsText(adds) {
  if (!adds || !adds.length) return '';
  return 'Add-ons: ' + adds.map(a => {
    const bits = [];
    if (a.price > 0) bits.push('$' + (Math.round(a.price * 100) % 100 ? a.price.toFixed(2) : String(Math.round(a.price))));
    if (a.mins > 0) bits.push('+' + a.mins + ' min');
    return a.name + (bits.length ? ' (' + bits.join(', ') + ')' : '');
  }).join(', ');
}
// A service she offers only as a follow-up: left out of the page's main list. Never ALL of them.
export function followUpOnly(cfg, name) {
  const list = (cfg && cfg.services) || [];
  const sv = list.find(s => s && s.name === name);
  if (!(sv && sv.fuOnly)) return false;
  return list.some(s => s && s.fu && s.fu.svc === name);   // only while some service actually uses it
}
// How far ahead a booking of this service may be. A service other services book as their follow-up may
// sit past her usual limit: the last of n follow-ups lands up to n x maxW weeks after the first visit.
export function horizonDaysFor(cfg, name) {
  let extra = 0;
  ((cfg && cfg.services) || []).forEach(s => { if (s && s.fu && s.fu.svc === name) extra = Math.max(extra, s.fu.n * s.fu.maxW * 7); });
  return ((cfg && cfg.horizonDays) || 60) + extra;
}

// The one she picked, matched by name. Falls back to the first, so a stale name from a cached page
// can never book a service that no longer exists.
export function pickService(services, name) {
  const want = String(name || '').trim();
  return (services || []).find(s => s.name === want) || (services || [])[0] || { name: 'Appointment' };
}
// How long this service takes, and what it needs up front.
export function serviceMins(svc, cfg) { return (svc && svc.mins) || (cfg && cfg.slotMins) || 60; }
export function serviceDeposit(svc, cfg) {
  if (!cfg) return 0;
  // Her Square takes a deposit online: take the SAME one here. Square's own rule is that a deposit
  // applies to fixed-price services booked online, so a variable-price service (permanent jewelry,
  // priced per inch) and one Square will not book online (an LED drop-in) carry none here either. It
  // never exceeds the price. With no amount anywhere in her Square, her SlickChart usual is used.
  const r = cfg.square;
  if (r && r.depositMode && r.depositMode !== 'none' && svc && svc.fromSquare) {
    if (svc.variablePrice || !svc.bookableOnline) return 0;
    const price = (typeof svc.price === 'number' && svc.price > 0) ? svc.price : null;
    let d = 0;
    if (r.depositMode === 'full') d = price || 0;
    else if (r.depositAmount > 0) d = r.depositAmount;
    else if (r.depositPercent > 0 && price) d = Math.round(price * r.depositPercent) / 100;
    else if (cfg.depositAmount > 0) d = cfg.depositAmount;
    if (price != null && d > price) d = price;
    return d > 0 ? Math.round(d * 100) / 100 : 0;
  }
  if (!cfg.depositOn) return 0;
  const own = (svc && svc.deposit != null) ? svc.deposit : null;
  const d = (own != null) ? own : (cfg.depositAmount || 0);
  return d > 0 ? d : 0;
}

// ── time helpers ────────────────────────────────────────────────────────────────────────────────
// Minutes since midnight, from either "14:30" or "2:30 PM" — both shapes exist in stored data.
export function toMins(s) {
  const m = String(s || '').trim().match(/^(\d{1,2}):(\d{2})\s*([AaPp][Mm])?$/);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const mi = parseInt(m[2], 10);
  const ap = (m[3] || '').toUpperCase();
  if (ap === 'PM' && h !== 12) h += 12;
  if (ap === 'AM' && h === 12) h = 0;
  if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
  return h * 60 + mi;
}
export function fromMins(n) {
  const h = Math.floor(n / 60), mi = n % 60;
  const ap = h < 12 ? 'AM' : 'PM';
  let hh = h % 12; if (hh === 0) hh = 12;
  return hh + ':' + String(mi).padStart(2, '0') + ' ' + ap;
}
export function isoDay(dateStr) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || '')) ? String(dateStr) : '';
}
function dayKeyOf(dateISO) {
  const d = new Date(dateISO + 'T12:00:00');
  return isNaN(d) ? '' : DAY_KEYS[d.getDay()];
}

// ── free / busy ─────────────────────────────────────────────────────────────────────────────────
// Everything already on her calendar for one day, as {start,end} minute ranges.
//
// Returns null — deliberately — when we CANNOT be sure we saw everything. The only sources are her
// SlickChart appointments (synced to the account) and, if she has connected it, Square. If the
// Square call fails we do not quietly fall back to "just the SlickChart ones": that would publish
// times she is actually booked and hand her a double booking. A caller that gets null must fall
// back to taking a request instead of showing slots.
// Her time zone: Square's location when she has Square, else the one her app saved (sc_bizinfo.tz),
// else the zone her automations were set in. Null only when nothing says, and then UTC as before.
export async function providerTz(providerId, conn) {
  try { if (conn && conn.token) { const tz = await resolveLocationTz(conn.token, conn.locationId); if (tz) return tz; } } catch (e) {}
  try { const raw = await getKVValue(providerId, 'sc_bizinfo'); const b = raw ? JSON.parse(raw) : null; if (b && typeof b.tz === 'string' && b.tz.includes('/')) return b.tz; } catch (e) {}
  try { const raw = await getKVValue(providerId, 'sc_autos'); const a = raw ? JSON.parse(raw) : []; const hit = Array.isArray(a) && a.find(x => x && typeof x.tz === 'string' && x.tz.includes('/')); if (hit) return hit.tz; } catch (e) {}
  return null;
}

// The real instant of a wall-clock time on HER calendar. The server runs in UTC, so
// `new Date(day + 'T00:00:00').setHours(...)` read "2:00 PM" as 2pm UTC: 9am in New Jersey. Her notice
// window was then measured from the wrong hour (Kristen, 2026-11-17: every time was "too soon").
// No zone known: UTC, as before.
export function slotInstant(dateISO, mins, tz) {
  const [Y, M, D] = String(dateISO).split('-').map(Number);
  const h = Math.floor(mins / 60), mi = mins % 60;
  if (tz) { try { return zonedWallToUtc(Y, M, D, h, mi, 0, tz).getTime(); } catch (e) {} }
  return Date.UTC(Y, M - 1, D, h, mi, 0);
}

// Why her link could not see her calendar, kept so the founder health sweep can say it in words
// instead of the booking page silently dropping to "request a time" for weeks. One row per provider,
// newest reason wins; it holds a reason code and a time, nothing about her clients.
export async function noteBookingBlind(providerId, reason) {
  try {
    const q = sql();
    await q`CREATE TABLE IF NOT EXISTS booking_blind (provider_id TEXT PRIMARY KEY, reason TEXT, at TIMESTAMPTZ DEFAULT now())`;
    await q`INSERT INTO booking_blind (provider_id, reason, at) VALUES (${String(providerId)}, ${String(reason || 'unknown').slice(0, 200)}, now())
      ON CONFLICT (provider_id) DO UPDATE SET reason = EXCLUDED.reason, at = now()`;
  } catch (e) { /* never block a booking page on a diagnostic */ }
}
// Square says this business does not use Square Appointments (it takes payments only).
export function squareNoAppointments(e) {
  const msg = String((e && e.message) || '');
  const codes = ((e && e.squareErrors) || []).map(x => String((x && x.detail) || '') + ' ' + String((x && x.code) || '')).join(' ');
  return /not onboarded to appointments/i.test(msg + ' ' + codes);
}
export async function busyRanges(providerId, dateISO, defaultMins, bufferMins) {
  const out = [];
  const dur = Math.max(5, parseInt(defaultMins, 10) || 60);
  // Her buffer is padded onto BOTH ends of everything already booked, so a new appointment can never
  // land flush against an existing one from either side. One number, applied symmetrically, rather
  // than a "before" and an "after" she'd have to reason about.
  const pad = Math.max(0, parseInt(bufferMins, 10) || 0);

  // 1. Appointments made in the app.
  try {
    const raw = await getKVValue(providerId, 'sc_manual_appts');
    const arr = raw ? JSON.parse(raw) : [];
    if (Array.isArray(arr)) {
      arr.forEach(a => {
        if (!a || isoDay(a.date) !== dateISO) return;
        const s = toMins(a.time);
        if (s == null) return;
        out.push({ start: s - pad, end: s + (parseInt(a.dur, 10) > 0 ? parseInt(a.dur, 10) : dur) + pad });
      });
    }
  } catch (e) { busyRanges.why = 'app appointments unreadable'; return null; }   // her own calendar is unreadable — do not guess

  // 2. Bookings that live in Square, if she uses it.
  let conn = null;
  try { conn = await getConnection(providerId); } catch (e) { busyRanges.why = 'square connection unreadable'; return null; }
  const tz = await providerTz(providerId, conn);
  if (conn && conn.token) {
    try {
      // Her day in her zone (this asked Square for the UTC day and read hours on the server's clock).
      const dr = zonedDayRange(dateISO, tz);
      const startAt = dr.start.toISOString();
      const endAt = new Date(dr.end.getTime() + 1000).toISOString();
      const qs = new URLSearchParams({ start_at_min: startAt, start_at_max: endAt, limit: '200' });
      // Every location: she is one person, so a booking at her second location makes her busy here too.
      // (Filtering to the saved location offered those times again, and a client could double-book her.)
      const d = await squareFetch('/v2/bookings?' + qs.toString(), {}, conn.token);
      (d && d.bookings || []).forEach(b => {
        const st = String(b.status || '').toUpperCase();
        if (st === 'CANCELLED_BY_CUSTOMER' || st === 'CANCELLED_BY_SELLER' || st === 'DECLINED' || st === 'NO_SHOW') return;
        const t = Date.parse(b.start_at || '');
        if (!t) return;
        if (zonedDateKey(t, tz) !== dateISO) return;
        const s = zonedMinutes(t, tz);
        let mins = 0;
        (b.appointment_segments || []).forEach(seg => { mins += parseInt(seg.duration_minutes, 10) || 0; });
        out.push({ start: s - pad, end: s + (mins > 0 ? mins : dur) + pad });
      });
    } catch (e) {
      // Square for payments only, not for bookings (Kristen, 2026-11-17: Square answers "Merchant not
      // onboarded to Appointments"). Then Square holds no appointments of hers at all, so there is
      // nothing there to clash with: her calendar is her SlickChart appointments and Google. Treating
      // it as "unreadable" hid every open time on her link and turned it into request-only.
      if (!squareNoAppointments(e)) {
        busyRanges.why = 'square bookings: ' + String((e && e.message) || e).slice(0, 140);
        return null;   // she has Square but we could not read it — never publish a half-informed slot list
      }
    }
  }

  // 3. Her own life, from Google Calendar, if she connected it. This is the half of "calendar sync"
  // providers actually buy: a dentist appointment in Google has to stop a client booking that slot.
  //
  // Same rule as the two sources above, and for the same reason: if she HAS a connection and we
  // cannot read it, return null rather than publishing a slot list that does not know about her
  // morning. A double-booking costs her a client; "request a time instead" costs a few seconds.
  // An absent connection is not a failure and simply contributes nothing.
  try {
    const gconn = await getGoogleConnection(providerId);
    if (gconn) {
      const gbusy = await googleBusyMinutes(providerId, dateISO, null, tz);
      gbusy.forEach(b => { out.push({ start: b.start - pad, end: b.end + pad }); });
    }
  } catch (e) { busyRanges.why = 'google calendar: ' + String((e && e.message) || e).slice(0, 140); return null; }

  // 4. Times already given away INSTANTLY by her booking link that her app has not filed into her
  // appointments yet. Without this the slot stayed open and a second person was told "Booked" too.
  try {
    const q = sql();
    const rows = await q`SELECT payload FROM client_events WHERE provider_id = ${providerId} AND kind = 'booking'
      AND payload->>'date' = ${dateISO} AND payload->>'autoConfirmed' = 'true'`;
    (rows || []).forEach(r => {
      const p = r.payload || {};
      const st = toMins(p.time);
      if (st == null) return;
      out.push({ start: st - pad, end: st + (parseInt(p.dur, 10) > 0 ? parseInt(p.dur, 10) : dur) + pad });
    });
  } catch (e) { /* no event table yet: nothing booked through the link */ }

  return out;
}

// The times someone can actually pick for one day. [] means nothing free; null means we could not
// tell (see busyRanges) and the caller should take a request instead.
// ── Her SQUARE rules win, when she has Square ───────────────────────────────────────────────────
// Ashley, 2026-10-12: "it also follows my square booking rules such as how for every treatment it
// auto-blocks one hour after, which means that on tues, thurs, saturday i only book facials at 10,
// 12, 2, and 4."
//
// The grid in openSlots below cannot produce that, and never could. It steps by the service length
// and pads only around appointments that ALREADY exist, so an empty Tuesday offers 10, 11, 12, 1, 2.
// The hour she blocks after every treatment is a SQUARE setting. So are per-service buffers, team
// member availability, and her booking notice window (the 24-hour rule that explained her "missing"
// slot on 2026-10-11). None of it is mirrored here, and mirroring it would mean asking her to
// configure the same rules twice and then keeping two copies in step forever.
//
// So: when Square is connected and the service matches one of her Square services, ASK SQUARE.
// /v2/bookings/availability/search is the same call the provider app's own Book in Square sheet
// uses, and it applies every one of those rules plus everything already booked. Returns null for
// anything it cannot answer — no Square, no matching service, an API failure — and the caller falls
// back to the computed grid, which is still the right answer for a provider with no Square at all.
export async function squareOpenSlots(providerId, dateISO, serviceName) {
  const day = isoDay(dateISO);
  if (!day) return null;
  let conn = null;
  try { conn = await getConnection(providerId); } catch (e) { return null; }
  if (!conn || !conn.token) return null;
  try {
    const services = await listBookableServices(conn.token);
    const svc = matchSquareService(services, serviceName);
    // No name match means we cannot be sure WHICH service's rules to apply, and guessing would book
    // the wrong duration. Fall back rather than answer confidently and wrongly.
    if (!svc || !svc.variationId) return null;

    const locationId = await resolveLocationId(conn.token, conn.locationId);
    if (!locationId) return null;
    const tz = await resolveLocationTz(conn.token, locationId);
    const { start: dayStart, end: dayEnd } = zonedDayRange(day, tz);
    const now = new Date();
    const startAt = (dayStart > now ? dayStart : now);
    if (startAt >= dayEnd) return [];                       // the day is already over where she is

    const body = { query: { filter: {
      start_at_range: { start_at: startAt.toISOString(), end_at: dayEnd.toISOString() },
      location_id: locationId,
      segment_filters: [{ service_variation_id: svc.variationId }]
    } } };
    const d = await squareFetch('/v2/bookings/availability/search', { method: 'POST', body }, conn.token);

    // Square answers in UTC instants. Render each one as a wall-clock time in HER timezone, in the
    // same "10:00 AM" shape fromMins() produces, so a caller cannot tell which engine answered.
    const fmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz || 'UTC' });
    const seen = {};
    const out = [];
    (d && d.availabilities || [])
      .map(a => a && a.start_at)
      .filter(Boolean)
      // Belt and braces, same as the provider endpoint: a slot that is not on the requested day in
      // her timezone never shows, whatever the window did.
      .filter(iso => zonedDateKey(iso, tz) === day)
      .sort()
      .forEach(iso => {
        const label = fmt.format(new Date(iso)).replace(/\u202f/g, ' ');
        if (seen[label]) return;
        seen[label] = 1;
        out.push(label);
      });
    return out;
  } catch (e) {
    return null;                                            // fall back to the computed grid
  }
}

// An INSTANT booking from her link goes into HER Square the moment it is made (2026-11-11).
// It used to land only on her SlickChart calendar: the person was told "Booked", but the slot stayed
// open in Square (so Square could sell it again) and never reached the Google Calendar that Square
// feeds, until she happened to notice. Doing it here, on the server, means it does not wait for her
// to open the app.
//
// The token is HER OWN connection, looked up by the provider id that her booking link resolved to on
// the server (CLAUDE.md 0.2). Nothing in the request body picks the account. Never throws: anything
// it cannot do comes back as { ok:false, why }, and the app then finishes the job from her side
// (_instantBookingsOut), with the same idempotency key, so Square still only ever holds one booking.
// Her existing Square customer by email, then phone, so a regular never gets a second customer; else a
// new one. Her OWN connection only (conn comes from getConnection(providerId)). Keyed on `key` so a
// retry finds the same customer rather than minting a second.
export async function findOrCreateSquareCustomer(providerId, conn, { name, email, phone, key, src }) {
  const tok = conn && conn.token;
  if (!tok) return '';
  let customerId = '';
  const em = String(email || '').trim();
  if (em) {
    try {
      const f = await squareFetch('/v2/customers/search', { method: 'POST', body: { limit: 1, query: { filter: { email_address: { exact: em } } } } }, tok);
      if (f.customers && f.customers[0]) customerId = f.customers[0].id;
    } catch (e) {}
  }
  const digits = String(phone || '').replace(/\D/g, '');
  if (!customerId && digits.length >= 7) {
    try {
      const e164 = String(phone).trim().startsWith('+') ? ('+' + digits) : ('+1' + digits.slice(-10));
      const f = await squareFetch('/v2/customers/search', { method: 'POST', body: { limit: 1, query: { filter: { phone_number: { exact: e164 } } } } }, tok);
      if (f.customers && f.customers[0]) customerId = f.customers[0].id;
    } catch (e) {}
  }
  if (!customerId) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    const k = squareIdemKey(key, 43);
    const created = await squareFetch('/v2/customers', { method: 'POST', body: {
      idempotency_key: k ? (k + '-c') : undefined,
      given_name: parts[0] || 'Client',
      family_name: parts.length > 1 ? parts.slice(1).join(' ') : undefined,
      email_address: em || undefined
    } }, tok);
    customerId = (created.customer && created.customer.id) || '';
    try { await logSquareCreate(providerId, conn.merchantId, src || 'book-link', false); } catch (e) {}
  }
  return customerId;
}

export async function squareBookInstant(providerId, { date, time, serviceName, name, email, phone, key, extraMins, sellerNote, customerId: knownCustomerId }) {
  const day = isoDay(date);
  if (!providerId || !day || !time) return { ok: false, why: 'no time' };
  let conn = null;
  try { conn = await getConnection(providerId); } catch (e) { return { ok: false, why: 'no square' }; }
  if (!conn || !conn.token) return { ok: false, why: 'no square' };
  const tok = conn.token;
  const k = squareIdemKey(key, 45);
  try {
    const services = await listBookableServices(tok);
    const svc = matchSquareService(services, serviceName);
    if (!svc || !svc.variationId) return { ok: false, why: 'no matching Square service' };
    const locationId = await resolveLocationId(tok, conn.locationId);
    if (!locationId) return { ok: false, why: 'no Square location' };
    const tz = await resolveLocationTz(tok, locationId);
    const { start: dayStart, end: dayEnd } = zonedDayRange(day, tz);
    const now = new Date();
    const from = dayStart > now ? dayStart : now;
    if (from >= dayEnd) return { ok: false, why: 'day is over' };

    // Ask Square for THIS slot, the same search her booking page used. Its answer carries the team
    // member and duration Square itself would use, so the booking matches her own Square rules.
    const d = await squareFetch('/v2/bookings/availability/search', { method: 'POST', body: { query: { filter: {
      start_at_range: { start_at: from.toISOString(), end_at: dayEnd.toISOString() },
      location_id: locationId,
      segment_filters: [{ service_variation_id: svc.variationId }]
    } } } }, tok);
    const fmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz || 'UTC' });
    const want = String(time).replace(/ /g, ' ').trim().toUpperCase();
    const slot = (d && d.availabilities || []).find(a => a && a.start_at && zonedDateKey(a.start_at, tz) === day &&
      fmt.format(new Date(a.start_at)).replace(/ /g, ' ').trim().toUpperCase() === want);
    if (!slot) return { ok: false, why: 'that time is not open in Square' };
    const seg0 = (Array.isArray(slot.appointment_segments) && slot.appointment_segments[0]) || {};
    const teamMemberId = seg0.team_member_id || (svc.teamMemberIds && svc.teamMemberIds[0]) || '';
    if (!teamMemberId) return { ok: false, why: 'no bookable team member in Square' };

    let customerId = String(knownCustomerId || '');
    if (!customerId) customerId = await findOrCreateSquareCustomer(providerId, conn, { name, email, phone, key, src: 'book-link' });
    if (!customerId) return { ok: false, why: 'could not find or create the Square customer' };

    const segment = {
      team_member_id: teamMemberId,
      service_variation_id: svc.variationId,
      // Square: AppointmentSegment.duration_minutes "The time span in minutes of an appointment segment"
      // (writable). Add-on minutes lengthen the visit in her Square too.
      duration_minutes: Math.max(parseInt(seg0.duration_minutes, 10) || svc.durationMinutes || 60, 1) + Math.max(0, Math.min(480, parseInt(extraMins, 10) || 0))
    };
    const ver = seg0.service_variation_version != null ? seg0.service_variation_version : svc.variationVersion;
    if (ver != null) segment.service_variation_version = ver;
    const r = await squareFetch('/v2/bookings', { method: 'POST', body: {
      idempotency_key: k || ('sc-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10)),
      booking: Object.assign({ location_id: locationId, customer_id: customerId, start_at: slot.start_at, appointment_segments: [segment] },
        // Square: Booking.seller_note, "should not be visible to customers". What add-ons they picked.
        sellerNote ? { seller_note: String(sellerNote).slice(0, 4000) } : {})
    } }, tok);
    const b = (r && r.booking) || {};
    if (!b.id) return { ok: false, why: 'Square did not return a booking' };
    return { ok: true, id: b.id, startAt: b.start_at || slot.start_at };
  } catch (e) {
    if (squareNoAppointments(e)) return { ok: false, why: 'no square' };   // payments-only Square: her app files it
    return { ok: false, why: String((e && e.message) || 'Square would not take it').slice(0, 160) };
  }
}

// extraMins: the add-ons the client picked make the visit longer, so it has to fit that much more.
export async function openSlots(providerId, dateISO, cfg, hours, serviceName, extraMins) {
  const extra = Math.max(0, Math.min(480, parseInt(extraMins, 10) || 0));
  const day = isoDay(dateISO);
  if (!day) return [];
  const hrs = hours || await getHours(providerId);
  if (!hrs) return [];
  const dk = dayKeyOf(day);
  const h = dk && hrs[dk];
  if (!h || !h.open) return [];
  const open = toMins(h.start), close = toMins(h.end);
  if (open == null || close == null || close <= open) return [];

  // Square's answer wins when it can give one: it is the only place her real booking rules live.
  const sq = await squareOpenSlots(providerId, day, serviceName);
  if (sq) {
    // Square knows her Square bookings and rules, but not her Google Calendar, the appointments she
    // keeps in SlickChart, or a time her link already gave away. Take those out too.
    try {
      const busy = await busyRanges(providerId, day, cfg.slotMins, cfg.bufferMins);
      if (busy === null && extra) return null;   // longer than Square's own length and we cannot see her day: ask instead
      const svc0 = serviceName ? pickService(await getServices(providerId, cfg), serviceName) : null;
      const len = (svc0 ? serviceMins(svc0, cfg) : cfg.slotMins) + extra;
      const m12a = lbl => { const x = /^(\d{1,2}):(\d{2})\s*([AP]M)$/i.exec(String(lbl).trim()); if (!x) return null; let h = (+x[1]) % 12; if (/p/i.test(x[3])) h += 12; return h * 60 + (+x[2]); };
      // With add-ons the whole visit still has to finish inside her hours.
      const sqFit = extra ? sq.filter(lbl => { const t = m12a(lbl); return t == null || (t + len) <= close; }) : sq;
      if (!busy || !busy.length) return sqFit;
      const m12 = lbl => { const x = /^(\d{1,2}):(\d{2})\s*([AP]M)$/i.exec(String(lbl).trim()); if (!x) return null; let h = (+x[1]) % 12; if (/p/i.test(x[3])) h += 12; return h * 60 + (+x[2]); };
      return sqFit.filter(lbl => { const t = m12(lbl); if (t == null) return true; return !busy.some(b => t < b.end && (t + len) > b.start); });
    } catch (e) { return extra ? null : sq; }
  }

  // How long THIS service takes. A 20-minute brow tidy and a 2-hour facial should not offer the same
  // grid, and a long one must not be offered in a gap it cannot finish inside.
  const svc = serviceName ? pickService(await getServices(providerId, cfg), serviceName) : null;
  const step = svc ? serviceMins(svc, cfg) : cfg.slotMins;
  const len = step + extra;   // the grid stays the service's own; the visit is as long as it really is

  busyRanges.why = '';
  const busy = await busyRanges(providerId, day, cfg.slotMins, cfg.bufferMins);
  if (busy === null) { await noteBookingBlind(providerId, busyRanges.why || 'calendar unreadable'); return null; }

  // Not in the past, and not inside her notice window, measured on HER clock.
  let tz = null; try { tz = await providerTz(providerId, await getConnection(providerId)); } catch (e) {}
  const earliest = Date.now() + cfg.leadHours * 3600000;
  const out = [];
  for (let t = open; t + len <= close; t += step) {
    if (slotInstant(day, t, tz) < earliest) continue;
    const clash = busy.some(b => t < b.end && (t + len) > b.start);
    if (!clash) out.push(fromMins(t));
    if (out.length >= 40) break;
  }
  return out;
}

// Which days are worth offering at all — used to grey out her closed days on the page.
export function openDayKeys(hours) {
  if (!hours) return [];
  return DAY_KEYS.filter(d => hours[d] && hours[d].open);
}
export { DAY_KEYS };

// ── Deposits ────────────────────────────────────────────────────────────────────────────────────
// A deposit needs somewhere for the money to actually land, and the only payment rail a provider has
// here is her own Square. So deposits are offered ONLY when Square is connected — the settings
// screen says that rather than letting her switch on something that cannot take a payment.
//
// The link is minted per booking and carries a note tying it to that person and that appointment, so
// she can see in Square what each payment was for. Failure is never fatal: the booking still stands
// and she can chase the deposit herself, which is far better than losing the appointment because a
// payment link could not be created.
export async function depositLinkFor(providerId, { amount, serviceName, email, clientId, idem }) {
  const cents = Math.round((parseFloat(amount) || 0) * 100);
  if (!cents || cents <= 0) return '';
  let conn = null;
  try { conn = await getConnection(providerId); } catch (e) { return ''; }
  if (!conn || !conn.token) return '';
  try {
    // Square needs a location for a quick-pay link; a connection saved without one used to make every
    // deposit link fail quietly.
    let locId = conn.locationId || null; if (!locId) { try { locId = await resolveLocationId(conn.token, null); } catch (e) {} }
    let currency = 'USD'; try { currency = await resolveLocationCurrency(conn.token, locId); } catch (e) {}
    const body = {
      // A retried booking (same event) gets the SAME link back from Square, not a second one.
      idempotency_key: idem ? ('sc-dep-' + String(idem).replace(/[^A-Za-z0-9_-]/g, '').slice(-40)) : ('sc-dep-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10)),
      quick_pay: {
        name: ('Deposit — ' + (serviceName || 'Appointment')).slice(0, 255),
        price_money: { amount: cents, currency },
        location_id: locId || undefined
      },
      payment_note: ('SCDEP:' + String(clientId || '').slice(0, 40)).slice(0, 500)
    };
    if (email) body.pre_populated_data = { buyer_email: String(email).slice(0, 160) };
    const d = await squareFetch('/v2/online-checkout/payment-links', { method: 'POST', body }, conn.token);
    return (d && d.payment_link && d.payment_link.url) || '';
  } catch (e) { return ''; }
}
// Can she offer deposits at all? The settings screen asks this so it can explain, not just refuse.
export async function depositsPossible(providerId) {
  try { const c = await getConnection(providerId); return !!(c && c.token); } catch (e) { return false; }
}

// The deposit for a service a client picked BY NAME, from her live catalog. Exact match only: a name
// that is not in her catalog any more is charged nothing rather than whatever the first service costs.
export async function depositForService(providerId, serviceName) {
  const want = String(serviceName || '').trim();
  if (!providerId || !want) return { amount: 0, cfg: null };
  const cfg = await getBookingConfig(providerId);
  const list = await listServices(providerId, cfg);
  const svc = (list || []).find(x => x && x.name === want);
  return { amount: svc ? serviceDeposit(svc, cfg) : 0, cfg, svc: svc || null };
}
