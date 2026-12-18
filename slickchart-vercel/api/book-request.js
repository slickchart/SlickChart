// PUBLIC (no auth): someone books through a provider's public link — slickchart.app/book/<slug>.
//
// The person booking is usually NOT a client yet, which is the whole point: this is the link a
// provider puts on her website and in her Instagram bio. So we find-or-create a client record for
// her account and log a normal `booking` event — from there it is indistinguishable from an existing
// client booking from their own app, and it lands in Booking Requests with the confirm / suggest /
// decline flow that already works.
//
// ISOLATION (CLAUDE.md §0): the provider comes from the SLUG, never from the request body. The reply
// is the same whether or not that email was already on file — a public form that said "welcome back"
// would let anyone test whether a given person is one of her clients, one address at a time. Nothing
// about her, her clients or her calendar is returned beyond what the page already showed.
import crypto from 'crypto';
import { dbEnabled, sql } from '../lib/db.js';
import { getProviderBySlug } from '../lib/consult.js';
import { ensureClientTables, upsertClient, logEvent, logEventOnce, genToken } from '../lib/clients.js';
import { getBookingConfig, getServices, getHours, openSlots, toMins, isoDay, DAY_KEYS,
         pickService, serviceMins, serviceDeposit, horizonDaysFor, pickAddOns, addOnMins, addOnsText, depositLinkFor, squareBookInstant, providerTz, slotInstant } from '../lib/booking.js';
import { getConnection } from '../lib/square.js';
import { sendEmail, trustedOrigin, bookingGuestEmailHtml, bookingGuestEmailText,
         bookingProviderEmailHtml, bookingProviderEmailText } from '../lib/email.js';
import { getKVValue } from '../lib/db.js';
import { readBizInfo } from '../lib/biz-info.js';

const _hits = new Map();
function burstOk(key, limit, windowMs) {
  const now = Date.now();
  const arr = (_hits.get(key) || []).filter(t => now - t < windowMs);
  if (arr.length >= limit) { _hits.set(key, arr); return false; }
  arr.push(now);
  _hits.set(key, arr);
  if (_hits.size > 5000) { for (const k of _hits.keys()) { if (k !== key) _hits.delete(k); if (_hits.size <= 4000) break; } }
  return true;
}
function norm(s) { return String(s || '').trim().toLowerCase(); }
function money(n) { const v = Math.round((+n || 0) * 100) / 100; return (v % 1) ? v.toFixed(2) : String(v); }
function initialsOf(n) {
  const p = String(n || '').trim().split(/\s+/).filter(Boolean);
  return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toUpperCase();
}

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }
  if (!dbEnabled()) { res.status(200).json({ ok: false }); return; }
  const b = req.body || {};
  const slug = norm(b.slug);
  const name = String(b.name || '').trim().slice(0, 120);
  const email = String(b.email || '').trim().slice(0, 160);
  const phone = String(b.phone || '').trim().slice(0, 40);
  const service = String(b.service || '').trim().slice(0, 120);
  const date = isoDay(b.date);
  const time = String(b.time || '').trim().slice(0, 20);
  const note = String(b.note || '').trim().slice(0, 1000);
  // Square's one-time card token from the page (never a card number), and their yes to saving it.
  const cardToken = String(b.cardToken || '').trim().slice(0, 600);
  const cardConsent = b.cardConsent === true;
  const ci = (b.cardInfo && typeof b.cardInfo === 'object') ? b.cardInfo : {};
  const cardInfo = { last4: String(ci.last4 || '').replace(/\D/g, '').slice(0, 4), expMonth: parseInt(ci.expMonth, 10) || 0, expYear: parseInt(ci.expYear, 10) || 0 };

  if (!slug) { res.status(400).json({ error: 'Missing link.' }); return; }
  if (!name) { res.status(400).json({ error: 'Please add your name.' }); return; }
  if (!email || !/.+@.+\..+/.test(email)) { res.status(400).json({ error: 'Please add a valid email.' }); return; }
  if (!date || toMins(time) == null) { res.status(400).json({ error: 'Please pick a day and a time.' }); return; }

  const ip = String(req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || '').trim() || 'ip';
  if (!burstOk('bk:' + ip, 6, 60000) || !burstOk('bkslug:' + slug, 30, 60000)) {
    res.status(429).json({ error: 'Too many requests — please try again in a minute.' });
    return;
  }

  try {
    const prov = await getProviderBySlug(slug);
    if (!prov) { res.status(404).json({ error: 'This booking link is not active.' }); return; }
    const cfg = await getBookingConfig(prov.id);
    if (!cfg.on) { res.status(404).json({ error: 'This booking link is not active.' }); return; }

    // The time has to be one she actually offers — a request is not a free-text field into her diary.
    const hours = await getHours(prov.id);
    if (!hours) { res.status(409).json({ error: 'This provider has not set their hours yet.' }); return; }
    const services = await getServices(prov.id, cfg);
    const svc = pickService(services, service);
    // Add-ons the client picked (2026-12-15). Names only from the page; she sets what each costs and takes.
    const adds = pickAddOns(cfg, svc.name, Array.isArray(b.adds) ? b.adds.slice(0, 12) : []);
    const extraMins = addOnMins(adds);
    const addsLine = addOnsText(adds);
    const mins = serviceMins(svc, cfg) + extraMins;
    const within = (function () {
      const d = new Date(date + 'T12:00:00');
      if (isNaN(d)) return false;
      const h = hours[DAY_KEYS[d.getDay()]];
      if (!h || !h.open) return false;
      const t = toMins(time), o = toMins(h.start), c = toMins(h.end);
      // The whole appointment has to finish inside her hours, not merely start inside them.
      return t != null && o != null && c != null && t >= o && (t + mins) <= c;
    })();
    if (!within) { res.status(409).json({ error: 'That time is outside their hours. Please pick another.' }); return; }

    // Not in the past, not beyond how far ahead she takes bookings.
    // Measured on HER clock: the server runs in UTC, and reading "2:00 PM" as 2pm UTC turned down
    // times that were well inside her notice window (Kristen, New Jersey, 2026-11-17).
    let tz = null; try { tz = await providerTz(prov.id, await getConnection(prov.id)); } catch (e) {}
    const atMs = slotInstant(date, toMins(time), tz);
    if (atMs < Date.now()) { res.status(409).json({ error: 'That time has already passed. Please pick another.' }); return; }
    if (atMs < Date.now() + cfg.leadHours * 3600000) {
      const lh = cfg.leadHours;
      const need = (lh >= 24 && lh % 24 === 0) ? (lh / 24) + (lh === 24 ? ' day' : ' days') : lh + (lh === 1 ? ' hour' : ' hours');
      res.status(409).json({ error: 'That is too soon. Appointments need ' + need + ' of notice. Please pick a later time.', code: 'lead' });
      return;
    }
    if (atMs > Date.now() + horizonDaysFor(cfg, svc.name) * 86400000) { res.status(409).json({ error: 'That is further ahead than they take bookings.' }); return; }

    // Instant mode promises the slot is genuinely free, so re-check it at submit time rather than
    // trusting what the page showed a few minutes ago. If we cannot be certain (see busyRanges),
    // take it as a request instead of risking a double booking.
    let confirmed = false;
    if (cfg.mode === 'instant') {
      const slots = await openSlots(prov.id, date, cfg, hours, svc.name, extraMins);
      if (slots === null) confirmed = false;
      else if (slots.indexOf(time) < 0) { res.status(409).json({ error: 'Sorry — that time was just taken. Please pick another.', code: 'taken' }); return; }
      else confirmed = true;
    }

    const treatment = svc.name;

    await ensureClientTables();
    const q = sql();
    // Find-or-create, scoped to THIS provider. Matching keeps a returning person on their own chart
    // instead of creating a duplicate every time they book. Email is compared trimmed on BOTH sides
    // (a stored "pat@ex.com " never matched), and a client she has on file by phone only is found by
    // phone + first name — a family sharing one phone books as separate people, by name.
    const digits = s => String(s || '').replace(/\D/g, '');
    const ph = digits(phone).slice(-10);
    const first = norm(name).split(/\s+/)[0] || '';
    let clientId = '';
    try {
      const rows = await q`SELECT id FROM clients WHERE provider_id = ${prov.id} AND deleted_at IS NULL
        AND lower(trim(coalesce(email,''))) = ${norm(email)}
        ORDER BY (opened_at IS NOT NULL) DESC, updated_at DESC NULLS LAST LIMIT 1`;
      if (rows[0] && rows[0].id) clientId = rows[0].id;
      if (!clientId && ph.length >= 7 && first) {
        const r2 = await q`SELECT id FROM clients WHERE provider_id = ${prov.id} AND deleted_at IS NULL
          AND right(regexp_replace(coalesce(phone,''),'[^0-9]','','g'),10) = ${ph}
          AND split_part(lower(trim(coalesce(name,''))),' ',1) = ${first}
          ORDER BY (opened_at IS NOT NULL) DESC, updated_at DESC NULLS LAST LIMIT 1`;
        if (r2[0] && r2[0].id) clientId = r2[0].id;
      }
    } catch (e) {}
    if (clientId) {
      // An existing client: a PUBLIC form never rewrites her chart (name, notes, profile). Anyone
      // who knows a client's email could otherwise rename them and blank their app. Only fill a
      // phone the record does not have yet.
      if (phone) { try { await q`UPDATE clients SET phone = ${phone} WHERE id = ${clientId} AND provider_id = ${prov.id} AND coalesce(phone,'') = ''`; } catch (e) {} }
    } else {
      // A deterministic id, so a double-submit (or two tabs) collapses onto ONE row through
      // upsertClient's ON CONFLICT path instead of minting a random copy each time.
      const newRec = id => ({ id, name, email, phone,
        data: { profile: { email, phone }, initials: initialsOf(name), source: 'booking-link' } });
      clientId = 'c_bk_' + crypto.createHash('sha256').update(prov.id + '|' + norm(email)).digest('hex').slice(0, 16);
      const r = await upsertClient(prov.id, newRec(clientId));
      // She deleted the earlier booking-link record for this email: start a fresh one, never revive it.
      if (r && r.deleted) { clientId = 'c_' + genToken().slice(0, 10); await upsertClient(prov.id, newRec(clientId)); }
    }

    let lbl = date;
    try { lbl = new Date(date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }); } catch (e) {}
    // A fixed key for this person + slot, so a retry, a double tap or a second tab records ONE request
    // and sends one set of emails.
    const bkKey = 'bk' + crypto.createHash('sha256').update([prov.id, norm(email), date, time, treatment].concat(adds.length ? [addsLine] : []).join('|')).digest('hex').slice(0, 24);
    // Booked instantly: put it in HER Square now, so the slot is taken there too and it reaches the
    // Google Calendar Square feeds. Keyed on this person + slot, so a retry or double tap gets the same
    // Square booking back rather than a second one. If Square will not take it, the booking still
    // stands here and her app finishes it from her side (squareBookingId tells it whether to).
    // PAID BEFORE IT IS BOOKED (Ashley, 2026-12-16: "they cannot book until the deposit is paid, not
    // after"), and the card saved on file when she asks for that. Nothing below runs until Square says
    // yes: a declined card books nothing. Only when she cannot take a card on the page (no Square, or
    // card entry not set up) does it fall back to the pay link after booking, as before.
    let depositAmount = serviceDeposit(svc, cfg);
    let pay = null;          // what Square did: { paymentId, paid, customerId, card }
    let payNeeded = false;
    if (depositAmount > 0 || cfg.cardOnFile) {
      // Loaded here, so a fault in the payment code can never take every booking down with it.
      let BP = null; try { BP = await import('../lib/booking-pay.js'); } catch (e) { console.error('[book-request] booking-pay:', e && e.message); }
      let pc = null; try { pc = BP && await BP.bookingPayConfig(prov.id); } catch (e) {}
      if (pc) {
        payNeeded = true;
        // A retry of a booking that already went through: never charge twice. The stored event says what was paid.
        let prior = null;
        try {
          // The id logEventOnce gives this booking (lib/clients _logEventRow).
          const eid = 'ev_idem_' + (String(prov.id) + '_' + String(clientId)).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) + '_' + bkKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
          const rows = eid ? await q`SELECT payload FROM client_events WHERE id = ${eid} AND provider_id = ${prov.id} LIMIT 1` : [];
          if (rows[0]) prior = rows[0].payload || {};
        } catch (e) {}
        if (prior) {
          pay = { paymentId: prior.depositPaymentId || '', paid: prior.depositPaid || 0, customerId: prior.squareCustomerId || '', card: prior.card || null, cardSaved: !!(prior.card && prior.card.saved), again: true };
        } else {
          if (!cardToken) { res.status(402).json({ error: depositAmount > 0 ? 'Please add your card to pay the deposit.' : 'Please add your card.', code: 'needcard' }); return; }
          if (cfg.cardOnFile && !cardConsent) { res.status(400).json({ error: 'Please tick the box to let them keep your card on file.', code: 'consent' }); return; }
          // A public card form is what card testers look for: a few tries per person, and a cap per link.
          if (!burstOk('bkpay:' + ip, 5, 600000) || !burstOk('bkpayslug:' + slug, 30, 3600000)) {
            res.status(429).json({ error: 'Too many card tries. Please wait a few minutes and try again, or contact them to book.', code: 'cardlimit' }); return;
          }
          const r = await BP.payForBooking(prov.id, { name, email, phone, token: cardToken, amount: depositAmount, saveCard: !!cfg.cardOnFile,
            serviceName: treatment, clientId, key: bkKey, cardInfo });
          if (!r || !r.ok) { res.status(402).json({ error: (r && r.error) || 'Your card could not be used. Please try again.', code: (r && r.code) || 'declined' }); return; }
          pay = r;
        }
      }
    }

    let squareBookingId = '';
    if (confirmed) {
      try {
        const sq = await squareBookInstant(prov.id, { date, time, serviceName: treatment, name, email, phone, key: bkKey, extraMins, sellerNote: addsLine, customerId: (pay && pay.customerId) || '' });
        if (sq && sq.ok && sq.id) squareBookingId = sq.id;
        else if (sq && sq.why && sq.why !== 'no square') console.error('[book-request] not added to Square:', sq.why);
      } catch (e) { console.error('[book-request] Square booking failed:', e && e.message); }
    }
    const logged = await logEventOnce(prov.id, clientId, 'booking', {
      treatment, date, dateLabel: lbl, time, dur: mins,
      // The add-ons ride in the note too, so every build of her app (and the request card) shows them.
      note: addsLine ? (addsLine + (note ? '\n' + note : '')) : note,
      addOns: adds.length ? adds : undefined,
      via: 'booking-link', autoConfirmed: confirmed,
      depositAmount: depositAmount || undefined,
      squareBookingId: squareBookingId || undefined,
      // Paid on the page (lib/booking-pay): her app shows "Deposit paid" and can refund it if she declines.
      depositPaid: (pay && pay.paid) || undefined,
      depositPaymentId: (pay && pay.paymentId) || undefined,
      squareCustomerId: (pay && pay.customerId) || undefined,
      card: (pay && pay.card) ? { brand: pay.card.brand || '', last4: pay.card.last4 || '', saved: !!pay.cardSaved || undefined } : undefined
    }, bkKey);
    const firstTime = !!(logged && logged.inserted);

    const when = lbl + ' at ' + time;
    // What the emails and her phone alert say it is for: the service plus any add-ons.
    const forLabel = adds.length ? (treatment + ' + ' + adds.map(a => a.name).join(', ')) : treatment;

    // A deposit, if she asks for one and has Square to take it. Never fatal: a link we could not mint
    // must not cost her the appointment — she can chase it herself.
    let depositUrl = '';
    if (depositAmount > 0 && !payNeeded) {
      try { depositUrl = await depositLinkFor(prov.id, { amount: depositAmount, serviceName: treatment, email, clientId, idem: logged && logged.id }); }
      catch (e) { depositUrl = ''; }
    }
    const paidAmt = pay && pay.paid;
    const depositLabel = paidAmt
      ? ('Your $' + money(paidAmt) + ' deposit is paid.')
      : (depositUrl ? (cfg.depositLabel || ('A $' + depositAmount + ' deposit holds this appointment.')) : '');
    const cardLine = (pay && pay.cardSaved && pay.card && pay.card.last4)
      ? ('Your card ending ' + pay.card.last4 + ' is saved on file.' + (cfg.cardPolicy ? (' ' + cfg.cardPolicy) : ''))
      : '';

    // Emails. Both are optional — a provider on Square already gets confirmations from Square and
    // would otherwise receive two of everything (Ashley's note). Neither failure affects the booking:
    // it is already recorded, and an email that did not send must not turn a successful booking into
    // an error on the person's screen.
    let biz = {};
    try { biz = await readBizInfo(prov.id, getKVValue); } catch (e) {}
    const bizName = String(biz.name || prov.name || 'Your appointment').trim();
    const addr = [biz.address, biz.city, biz.state].filter(Boolean).join(', ');
    // Their own "Change or cancel" link for this one booking (lib/booking-manage). Only when she lets
    // people change bookings themselves; otherwise the email says to reply, as before.
    let manageUrl = '';
    if (cfg.clientChanges !== false && logged && logged.id) {
      try { const { manageUrl: mu } = await import('../lib/booking-manage.js'); manageUrl = mu(trustedOrigin(), prov.id, logged.id); } catch (e) { manageUrl = ''; }
    }
    if (firstTime && cfg.emailGuest !== false) {
      try {
        await sendEmail({
          to: email,
          replyTo: prov.email || undefined,   // answering reaches HER, not our support inbox
          subject: (confirmed ? 'Booked: ' : 'Request sent: ') + when + ' — ' + bizName,
          html: bookingGuestEmailHtml({ bizName, name, when, treatment: forLabel, confirmed, note: cfg.note, depositUrl, depositLabel, address: addr, phone: biz.phone, manageUrl, paidLine: [paidAmt ? depositLabel : '', cardLine].filter(Boolean).join(' ') }),
          text: bookingGuestEmailText({ bizName, name, when, treatment: forLabel, confirmed, note: cfg.note, depositUrl, depositLabel, address: addr, phone: biz.phone, manageUrl, paidLine: [paidAmt ? depositLabel : '', cardLine].filter(Boolean).join(' ') })
        });
      } catch (e) { console.error('[book-request] guest email failed:', e && e.message); }
    }
    if (firstTime && cfg.emailMe !== false && prov.email) {
      try {
        await sendEmail({
          to: prov.email,
          replyTo: email,                      // so she can just hit reply to reach them
          subject: (confirmed ? 'Booked: ' : 'Booking request: ') + name + ' — ' + when,
          html: bookingProviderEmailHtml({ name, email, phone, when, treatment: forLabel, confirmed, note: addsLine ? (addsLine + (note ? '\n' + note : '')) : note, link: trustedOrigin() + '/slickchart' }),
          text: bookingProviderEmailText({ name, email, phone, when, treatment: forLabel, confirmed, note: addsLine ? (addsLine + (note ? '\n' + note : '')) : note, link: trustedOrigin() + '/slickchart' })
        });
      } catch (e) { console.error('[book-request] provider email failed:', e && e.message); }
    }

    // Her phone too, like a booking a client makes from their own app (client-submit). A booking from
    // her public link only ever reached her EMAIL, and email is easy to miss (Kristen, 2026-11-17:
    // "texts notifications for bookings? Just afraid to miss them in my email"). Her own signed-in
    // devices only (sendNativeToProvider, by HER provider id from the slug). Never affects the booking.
    if (firstTime) {
      try {
        const { alertProvider } = await import('../lib/booking-alerts.js');
        const id = String((logged && logged.id) || '');
        // Phone app AND web push, her own switch in Notification preferences, once per booking.
        await alertProvider(prov.id, {
          event: confirmed ? 'new' : 'request', who: name,
          detail: [forLabel, when].filter(Boolean).join(', '),
          url: '/slickchart?n=booking&c=' + encodeURIComponent(String(clientId)) + '&i=' + encodeURIComponent(id),
          tag: 'client-' + clientId, kind: 'booking', clientId: String(clientId), itemId: id,
          key: id ? ('link:' + id) : ''
        });
      } catch (e) { console.error('[book-request] push failed:', e && e.message); }
    }

    res.status(200).json({ ok: true, confirmed, when, treatment, depositUrl, depositLabel, depositPaid: paidAmt || 0, cardLine });
  } catch (e) {
    console.error('[book-request] failed:', e && e.stack || e);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
}
