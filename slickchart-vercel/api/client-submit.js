// Token-authed (the client's link token): a client submits a form, a booking
// request, or a message. Logged as an event for the provider to review.
import { dbEnabled } from '../lib/db.js';
import { ensureClientTables, getClientByToken, logEvent } from '../lib/clients.js';

const KINDS = ['form', 'booking', 'message', 'checkin', 'vc_submit', 'contact', 'my_products'];

// The products a client says they use at home (Homecare tab, 2026-11-29). The client sends the WHOLE
// list each time (a snapshot, newest wins), so a stored event is only ever this small, bounded shape:
// nothing else from the request body is kept.
const MP_WHEN = ['Morning', 'Night', 'Both', 'Now and then'];
export function cleanMyProducts(p) {
  const items = (Array.isArray(p && p.items) ? p.items : []).slice(0, 40).map(x => ({
    id: String((x && x.id) || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40),
    name: String((x && x.name) || '').trim().slice(0, 120),
    when: MP_WHEN.indexOf(String((x && x.when) || '')) >= 0 ? String(x.when) : 'Both',
    note: String((x && x.note) || '').trim().slice(0, 300)
  })).filter(x => x.id && x.name);
  const at = Number(p && p.at);
  return { items, at: (isFinite(at) && at > 0) ? Math.floor(at) : Date.now() };
}

// Reject a single oversized payload before it's stored. Legitimate submissions —
// even a check-in with several downscaled (1000px) photos as data URLs — stay well
// under this; anything larger is either abuse or a bug, and shouldn't bloat the
// provider's database. (Vercel already caps the raw request body at ~4.5MB; this is
// the explicit app-level boundary in case that platform default ever changes.)
const MAX_PAYLOAD_BYTES = 4 * 1024 * 1024;

// Best-effort in-memory burst limiter, keyed by link token — same approach as
// /api/ai. Stops a single client (or a script using a leaked link) from flooding
// their provider's event feed / database with rapid-fire submissions. It's per
// function instance (not global) and fails open, which is the right trade-off for
// this low-severity, token-scoped endpoint.
const SUBMIT_BURST_LIMIT = Math.max(parseInt(process.env.SUBMIT_BURST_LIMIT, 10) || 20, 1);
const _hits = new Map();
function burstOk(key, limit, windowMs) {
  const now = Date.now();
  const arr = (_hits.get(key) || []).filter(t => now - t < windowMs);
  if (arr.length >= limit) { _hits.set(key, arr); return false; }
  arr.push(now);
  _hits.set(key, arr);
  if (_hits.size > 5000) { // keep the map from growing without bound
    for (const k of _hits.keys()) { if (k !== key) _hits.delete(k); if (_hits.size <= 4000) break; }
  }
  return true;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }
  if (!dbEnabled()) { res.status(200).json({ ok: false }); return; }
  const body = req.body || {};
  const token = String(body.t || '');
  const kind = String(body.kind || '');
  const payload = body.payload || {};
  if (!token || KINDS.indexOf(kind) < 0) { res.status(400).json({ error: 'Bad request' }); return; }

  // Size guard: reject an oversized payload rather than persisting it.
  try {
    if (Buffer.byteLength(JSON.stringify(payload)) > MAX_PAYLOAD_BYTES) {
      res.status(413).json({ error: 'That submission is too large. Please try fewer/smaller photos.' });
      return;
    }
  } catch (e) { res.status(400).json({ error: 'Bad request' }); return; }

  // Rate guard: throttle rapid-fire submissions from one link token.
  if (!burstOk(token, SUBMIT_BURST_LIMIT, 60000)) {
    res.status(429).json({ error: 'Too many submissions in a row — give it a moment and try again.' });
    return;
  }

  try {
    await ensureClientTables();
    const c = await getClientByToken(token);
    if (!c) { res.status(404).json({ error: 'Invalid link' }); return; }
    // Pull the client's idempotency key out of the payload (kept out of the stored blob) so a
    // retried submission that already committed doesn't create a second event.
    const idem = payload && payload._idem;
    if (payload && payload._idem) { delete payload._idem; }
    // Square's one-time card token and their yes to saving it ride in the payload but are NEVER stored.
    const cardToken = String((payload && payload.cardToken) || '').trim().slice(0, 600);
    const cardConsent = !!(payload && payload.cardConsent === true);
    const ci = (payload && payload.cardInfo && typeof payload.cardInfo === 'object') ? payload.cardInfo : {};
    const cardInfo = { last4: String(ci.last4 || '').replace(/\D/g, '').slice(0, 4), expMonth: parseInt(ci.expMonth, 10) || 0, expYear: parseInt(ci.expYear, 10) || 0 };
    if (payload && typeof payload === 'object') { delete payload.cardToken; delete payload.cardConsent; delete payload.cardInfo; }
    // The recommended-treatment fields on a booking are short lists of text: keep them that way.
    if (kind === 'booking' && payload && typeof payload === 'object') {
      if (payload.also !== undefined) payload.also = Array.isArray(payload.also) ? payload.also.slice(0, 5).map(x => String(x || '').slice(0, 120)).filter(Boolean) : undefined;
      if (payload.addOns !== undefined) payload.addOns = Array.isArray(payload.addOns) ? payload.addOns.slice(0, 24).map(a => ({ name: String((a && a.name) || '').slice(0, 80), svc: String((a && a.svc) || '').slice(0, 120), price: (a && isFinite(+a.price) && a.price !== null && a.price !== '') ? Math.max(0, Math.min(10000, +a.price)) : undefined })).filter(a => a.name) : undefined;
      if (payload.rec !== undefined) payload.rec = (payload.rec && typeof payload.rec === 'object') ? { id: String(payload.rec.id || '').slice(0, 40), name: String(payload.rec.name || '').slice(0, 80), plan: String(payload.rec.plan || '').slice(0, 80) } : undefined;
    }
    let stored = kind === 'my_products' ? cleanMyProducts(payload) : payload;
    // A booking from the client's own app takes the same deposit her Square takes online (Ashley,
    // 2026-12-07: "any appointment booked ... is charging the $50 booking deposit"). The provider and
    // the catalog come from the TOKEN's row, never from the request (CLAUDE.md 0.1, 0.3). Never fatal.
    let dep = null, depositUrl = '', depositAmount = 0, depositLabel = '', paidNow = false, cardLine = '';
    // INSTANT from the client's own app, when she chose it (cfg.appMode, 2026-12-27). The same engine as her
    // booking link: the time is re-checked against what is genuinely free at submit time, BEFORE any card
    // is charged, so a taken time charges nothing. If her calendar cannot be read for certain, it stays a
    // request instead of risking a double booking. Provider from the token's row only (CLAUDE.md 0.1).
    let inst = null;   // { svc, mins, extraMins, addsLine } when this booking is to be confirmed now
    if (kind === 'booking' && c.provider_id && payload && typeof payload === 'object') {
      try {
        const B = await import('../lib/booking.js');
        const bcfg = await B.getBookingConfig(c.provider_id);
        if (bcfg.appMode === 'instant' && !bcfg.squareUrl) {
          const date = B.isoDay(payload.date), time = String(payload.time || '').trim();
          const hours = await B.getHours(c.provider_id);
          const services = hours && date ? await B.getServices(c.provider_id, bcfg) : null;
          const svc = (services || []).find(x => x && x.name === String(payload.treatment || '').trim());
          if (svc && time) {
            const addNames = (Array.isArray(payload.addOns) ? payload.addOns : []).filter(a => a && (!a.svc || a.svc === svc.name)).map(a => a.name);
            const adds = B.pickAddOns(bcfg, svc.name, addNames.slice(0, 12));
            let extraMins = B.addOnMins(adds);
            const seen = new Set([svc.name]);
            (Array.isArray(payload.also) ? payload.also : []).slice(0, 5).forEach(n => {
              const o = (services || []).find(x => x && x.name === n);
              if (o && !seen.has(o.name)) { seen.add(o.name); extraMins += B.serviceMins(o, bcfg);
                const ao = B.pickAddOns(bcfg, o.name, (Array.isArray(payload.addOns) ? payload.addOns : []).filter(a => a && a.svc === o.name).map(a => a.name).slice(0, 12)); extraMins += B.addOnMins(ao); adds.push(...ao); }
            });
            const slots = await B.openSlots(c.provider_id, date, bcfg, hours, svc.name, extraMins);
            if (Array.isArray(slots)) {
              if (slots.indexOf(time) < 0) { res.status(409).json({ error: 'Sorry, that time was just taken. Please pick another.', code: 'taken' }); return; }
              inst = { svc, date, time, mins: B.serviceMins(svc, bcfg) + extraMins, extraMins, addsLine: B.addOnsText(adds) };
            }
          }
        }
      } catch (e) { inst = null; }
    }
    if (kind === 'booking' && c.provider_id) {
      try {
        const { depositForService, depositLinkFor } = await import('../lib/booking.js');
        dep = await depositForService(c.provider_id, payload && payload.treatment);
        // A recommended treatment can be several services in one visit (2026-12-27). Each one that takes a
        // deposit in HER catalog adds its own; a name she does not offer adds nothing (depositForService
        // only finds her own services), so the page cannot invent or lower an amount.
        if (payload && Array.isArray(payload.also) && dep) {
          const seen = new Set([String(payload.treatment || '').trim()]);
          for (const n of payload.also.slice(0, 5)) {
            const nm = String(n || '').trim().slice(0, 120);
            if (!nm || seen.has(nm)) continue; seen.add(nm);
            try { const d2 = await depositForService(c.provider_id, nm); if (d2 && d2.amount > 0) { dep.amount = Math.round(((dep.amount || 0) + d2.amount) * 100) / 100; if (!dep.cfg) dep.cfg = d2.cfg; } } catch (e) {}
          }
        }
        // PAID BEFORE IT IS SENT (Ashley, 2026-12-16: "they cannot book until the deposit is paid, not
        // after"), and the card saved when she asks for that, exactly like her booking link. Only when
        // her Square can take a card here; otherwise the pay link after, as before.
        const cardOnFile = !!(dep && dep.cfg && dep.cfg.cardOnFile);
        let pay = null;
        if ((dep && dep.amount > 0) || cardOnFile) {
          let BP = null; try { BP = await import('../lib/booking-pay.js'); } catch (e) {}
          let pc = null; try { pc = BP && await BP.bookingPayConfig(c.provider_id); } catch (e) {}
          if (pc) {
            const key = 'cs' + String(c.id).replace(/[^A-Za-z0-9]/g, '').slice(-12) + String(idem || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 20);
            // Already went through (a retry): never charge twice; the stored event says what was paid.
            let prior = null;
            if (idem) {
              try {
                const { sql } = await import('../lib/db.js');
                const eid = 'ev_idem_' + (String(c.provider_id) + '_' + String(c.id)).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) + '_' + String(idem).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
                const rows = await sql()`SELECT payload FROM client_events WHERE id = ${eid} AND provider_id = ${c.provider_id} LIMIT 1`;
                if (rows && rows[0]) prior = rows[0].payload || {};
              } catch (e) {}
            }
            if (prior) pay = { paid: prior.depositPaid || 0, paymentId: prior.depositPaymentId || '', customerId: prior.squareCustomerId || '', card: prior.card || null, cardSaved: !!(prior.card && prior.card.saved) };
            else {
              if (!cardToken) { res.status(402).json({ error: (dep && dep.amount > 0) ? 'Please add your card to pay the deposit.' : 'Please add your card.', code: 'needcard' }); return; }
              if (cardOnFile && !cardConsent) { res.status(402).json({ error: 'Please tick the box to save your card on file.', code: 'consent' }); return; }
              if (!burstOk('pay:' + token, 5, 600000)) { res.status(429).json({ error: 'Too many card tries. Please wait a few minutes and try again.', code: 'cardlimit' }); return; }
              const r = await BP.payForBooking(c.provider_id, { name: c.name || '', email: c.email || '', phone: c.phone || '', token: cardToken,
                amount: (dep && dep.amount) || 0, saveCard: cardOnFile, serviceName: String((payload && payload.treatment) || '').slice(0, 120), clientId: c.id, key, cardInfo });
              if (!r || !r.ok) { res.status(402).json({ error: (r && r.error) || 'Your card could not be used. Please try again.', code: (r && r.code) || 'declined' }); return; }
              pay = r;
            }
            stored = Object.assign({}, payload, {
              depositAmount: (dep && dep.amount) || undefined,
              depositPaid: pay.paid || undefined, depositPaymentId: pay.paymentId || undefined,
              squareCustomerId: pay.customerId || undefined,
              card: pay.card ? { brand: pay.card.brand || '', last4: pay.card.last4 || '', saved: !!pay.cardSaved || undefined } : undefined
            });
            if (pay.paid) { depositAmount = pay.paid; depositLabel = 'Your $' + (Math.round(pay.paid * 100) % 100 ? pay.paid.toFixed(2) : String(pay.paid)) + ' deposit is paid.'; paidNow = true; }
            if (pay.cardSaved && pay.card && pay.card.last4) cardLine = 'Your card ending ' + pay.card.last4 + ' is saved on file.' + (dep.cfg.cardPolicy ? (' ' + dep.cfg.cardPolicy) : '');
          }
        }
        if (!pay && dep && dep.amount > 0) {
          depositAmount = dep.amount;
          // Keyed on the client's own idempotency key, so a retried submit gets the SAME link back.
          try {
            depositUrl = await depositLinkFor(c.provider_id, { amount: dep.amount, serviceName: String((payload && payload.treatment) || '').slice(0, 120), email: c.email || '', clientId: c.id, idem: idem ? ('cs' + String(c.id).slice(-12) + String(idem)) : '' });
          } catch (e) { depositUrl = ''; }
          if (String(depositUrl).slice(0, 8) !== 'https://') depositUrl = '';
          depositLabel = (dep.cfg && dep.cfg.depositLabel) || ('A $' + dep.amount + ' deposit holds this appointment and goes toward your treatment.');
          // Her copy of the request says a deposit was asked for, and carries the link to resend.
          stored = Object.assign({}, payload, { depositAmount: dep.amount, depositUrl: depositUrl || undefined });
        }
      } catch (e) { dep = null; }
    }
    if (inst) {
      let sqId = '';
      try {
        const B = await import('../lib/booking.js');
        const key = 'ca' + String(c.id).replace(/[^A-Za-z0-9]/g, '').slice(-12) + String(idem || inst.date + inst.time).replace(/[^A-Za-z0-9]/g, '').slice(0, 24);
        const sq = await B.squareBookInstant(c.provider_id, { date: inst.date, time: inst.time, serviceName: inst.svc.name, name: c.name || '', email: c.email || '', phone: c.phone || '', key,
          extraMins: inst.extraMins, sellerNote: [inst.addsLine, (payload && Array.isArray(payload.also) && payload.also.length) ? ('Also: ' + payload.also.join(', ')) : ''].filter(Boolean).join('\n'),
          customerId: (stored && stored.squareCustomerId) || '' });
        if (sq && sq.ok && sq.id) sqId = sq.id;
        else if (sq && sq.why && sq.why !== 'no square') console.error('[client-submit] not added to Square:', sq.why);
      } catch (e) { console.error('[client-submit] Square booking failed:', e && e.message); }
      stored = Object.assign({}, stored, { autoConfirmed: true, via: 'client-app', dur: inst.mins, squareBookingId: sqId || undefined });
    }
    const id = await logEvent(c.provider_id, c.id, kind, stored, idem);
    // Best-effort: tell the provider's devices that a client did something worth a look.
    // Never let a push failure affect the client's submit result.
    try {
      if (kind === 'booking' && c.provider_id) {
        // A booking request from the client's own app goes through the shared booking alert
        // (lib/booking-alerts): her "Booking requests" switch, phone app AND web push, and it says
        // what and when instead of only "requested a booking".
        const who = (c.name && String(c.name).trim()) || 'A client';
        const p = payload || {};
        const whenTxt = [String(p.dateLabel || p.date || '').slice(0, 60), String(p.time || '').slice(0, 20)].filter(Boolean).join(' at ');
        const { alertProvider } = await import('../lib/booking-alerts.js');
        await alertProvider(c.provider_id, {
          event: inst ? 'new' : 'request', who,
          detail: [String(p.treatment || '').slice(0, 80), whenTxt].filter(Boolean).join(', '),
          url: '/slickchart?n=booking&c=' + encodeURIComponent(String(c.id)) + '&i=' + encodeURIComponent(String(id)),
          tag: 'client-' + c.id, kind: 'booking', clientId: String(c.id), itemId: String(id),
          key: 'app:' + String(id)
        });
      } else if (c.provider_id) {
        // Messages (and product requests), check-ins, forms, photo consults and contact changes: the
        // shared alert (lib/booking-alerts) so it reaches web push as well as the phone app, honours
        // her switches in Notification preferences, and buzzes once for a retried submission.
        const { alertProvider, clientActivityAlert } = await import('../lib/booking-alerts.js');
        const a = clientActivityAlert(kind, payload, c.id);
        if (a) {
          const who = (c.name && String(c.name).trim()) || 'A client';
          const deepUrl = '/slickchart?n=' + encodeURIComponent(kind) + '&c=' + encodeURIComponent(String(c.id)) + '&i=' + encodeURIComponent(String(id));
          await alertProvider(c.provider_id, {
            event: a.event, titleAs: a.titleAs, who, detail: a.detail,
            url: deepUrl, tag: 'client-' + c.id, kind, clientId: String(c.id), itemId: String(id),
            key: a.key || (id ? ('ev:' + String(id)) : '')
          });
        }
      }
    } catch (e) {
      // Still never fails the client's submit, but no longer vanishes.
      console.error('[client-submit] push failed for kind=' + kind + ':', (e && e.stack) || e);
    }
    const out = { ok: true, id };
    if (inst) out.confirmed = true;
    if (depositAmount > 0) { out.depositAmount = depositAmount; out.depositUrl = depositUrl; out.depositLabel = depositLabel; }
    if (paidNow) out.depositPaid = depositAmount;
    if (cardLine) out.cardLine = cardLine;
    res.status(200).json(out);
  } catch (e) { console.error('[client-submit] failed:', e && e.stack || e); res.status(e.status || 500).json({ error: 'Something went wrong. Please try again.' }); }
}
