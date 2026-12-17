// Paying on the booking page itself: a deposit taken BEFORE the booking goes through, and/or the
// person's card saved on file in HER Square for a no-show fee.
//
// Ashley, 2026-12-16: "we should make it so that they cannot book until the deposit is paid, not
// after". Christa the same day: "have them put their card in when they book, just to have it on file".
//
// CARD DATA: the card number never reaches SlickChart. Square's Web Payments SDK draws the card box in
// the browser and hands us a one-time token; we pass that token to Square with HER OAuth token.
//   deposit + save -> CreatePayment(token), then CreateCard(source_id = payment.id)
//   deposit only   -> CreatePayment(token)
//   save only      -> CreateCard(token)
// Square, Web Payments "Save cards": "Always ask customers for permission before saving their card
// information", so the page shows a consent box and book-request refuses a save without it.
//
// ISOLATION (CLAUDE.md §0): providerId always comes from the booking link's SLUG, and every call uses
// that provider's own connection (getConnection). There is no shared token and no other account's data.
import crypto from 'crypto';
import { getConnection, squareFetch, squareConfig, resolveLocationId, resolveLocationCurrency, squareIdemKey } from './square.js';
import { findOrCreateSquareCustomer } from './booking.js';

// What the page needs to draw Square's card box: public values only (the application id is public).
// null when she cannot take a card online (no Square, or card entry not configured on this deployment).
export async function bookingPayConfig(providerId) {
  const appId = process.env.SQUARE_APP_ID || '';
  if (!providerId || !appId) return null;
  let conn = null;
  try { conn = await getConnection(providerId); } catch (e) { return null; }
  if (!conn || !conn.token) return null;
  let locationId = conn.locationId || '';
  try { if (!locationId) locationId = await resolveLocationId(conn.token, null) || ''; } catch (e) {}
  if (!locationId) return null;
  let currency = 'USD';
  try { currency = await resolveLocationCurrency(conn.token, locationId) || 'USD'; } catch (e) {}
  const env = squareConfig().env === 'production' ? 'production' : 'sandbox';
  return { appId, locationId, env, currency };
}

// Square's decline codes, in words a person booking can act on. Anything else: a plain "try again".
const DECLINE_WORDS = {
  CARD_DECLINED: 'Your card was declined. Please try another card.',
  GENERIC_DECLINE: 'Your card was declined. Please try another card.',
  INSUFFICIENT_FUNDS: 'Your card was declined. Please try another card.',
  CARD_DECLINED_VERIFICATION_REQUIRED: 'Your bank needs to check this card. Please try again or use another card.',
  CVV_FAILURE: 'The security code (CVV) does not match. Please check it and try again.',
  VERIFY_CVV_FAILURE: 'The security code (CVV) does not match. Please check it and try again.',
  ADDRESS_VERIFICATION_FAILURE: 'The ZIP code does not match this card. Please check it and try again.',
  VERIFY_AVS_FAILURE: 'The ZIP code does not match this card. Please check it and try again.',
  INVALID_EXPIRATION: 'The expiry date is not right. Please check it and try again.',
  CARD_EXPIRED: 'This card has expired. Please use another card.',
  EXPIRATION_FAILURE: 'The expiry date is not right. Please check it and try again.',
  INVALID_CARD: 'This card number is not valid. Please check it and try again.',
  INVALID_CARD_DATA: 'This card number is not valid. Please check it and try again.',
  CARD_NOT_SUPPORTED: 'This card is not accepted. Please use another card.',
  INVALID_ACCOUNT: 'This card is not accepted. Please use another card.',
  CARD_TOKEN_EXPIRED: 'That took a little too long. Please enter your card again.',
  CARD_TOKEN_USED: 'Please enter your card again.',
  SOURCE_USED: 'Please enter your card again.',
  INVALID_CARD_TOKEN: 'Please enter your card again.'
};
export function declineMessage(err) {
  const errs = (err && err.squareErrors) || [];
  for (const x of errs) { const w = x && DECLINE_WORDS[String(x.code || '').toUpperCase()]; if (w) return { msg: w, code: String(x.code) }; }
  return { msg: 'Your card could not be used. Please try again or use another card.', code: (errs[0] && errs[0].code) || '' };
}

const cardOf = c => (c && c.id) ? { id: c.id, brand: String(c.card_brand || '').slice(0, 30), last4: String(c.last_4 || '').slice(0, 4),
  exp: (c.exp_month && c.exp_year) ? (c.exp_month + '/' + c.exp_year) : '' } : null;

// Take the deposit and/or save the card. Returns
//   { ok:true, customerId, paymentId?, paid?, card? }  or  { ok:false, error, code }
// `key` is the booking's own fixed key (book-request's bkKey) so a double tap with the SAME token gets
// the same payment back from Square. A new token (after a decline) gets a new key.
// cardInfo: what Square's SDK said about the card ({last4, expMonth, expYear}), so a card this person
// already has on file with her (a follow-up visit, a returning client) is not saved a second time.
export async function payForBooking(providerId, { name, email, phone, token, amount, saveCard, serviceName, clientId, key, cardInfo }) {
  const tok = String(token || '').trim();
  const cents = Math.round((parseFloat(amount) || 0) * 100);
  if (!tok) return { ok: false, error: 'Please add your card.', code: 'nocard' };
  if (!(cents > 0) && !saveCard) return { ok: true };
  let conn = null;
  try { conn = await getConnection(providerId); } catch (e) {}
  if (!conn || !conn.token) return { ok: false, error: 'Card payments are not available for this booking link right now. Please contact them to book.', code: 'nosquare' };
  const th = crypto.createHash('sha256').update(tok).digest('hex').slice(0, 10);
  const base = String(key || '') + th;
  let customerId = '';
  try { customerId = await findOrCreateSquareCustomer(providerId, conn, { name, email, phone, key: 'pc' + base, src: 'book-link-pay' }); } catch (e) {}
  if (!customerId) return { ok: false, error: 'Something went wrong. Please try again.', code: 'nocustomer' };
  const out = { ok: true, customerId };
  try {
    let source = tok;
    if (cents > 0) {
      let locationId = conn.locationId || null;
      try { if (!locationId) locationId = await resolveLocationId(conn.token, null); } catch (e) {}
      let currency = 'USD'; try { currency = await resolveLocationCurrency(conn.token, locationId) || 'USD'; } catch (e) {}
      const p = await squareFetch('/v2/payments', { method: 'POST', body: {
        idempotency_key: squareIdemKey('dp' + base, 45),
        source_id: tok,
        amount_money: { amount: cents, currency },
        customer_id: customerId,
        location_id: locationId || undefined,
        autocomplete: true,
        buyer_email_address: String(email || '').trim().slice(0, 255) || undefined,
        note: ('Deposit — ' + (serviceName || 'Appointment')).slice(0, 500),
        reference_id: ('SCDEP:' + String(clientId || '').slice(0, 30)).slice(0, 40)
      } }, conn.token);
      const pay = p && p.payment;
      const st = String((pay && pay.status) || '').toUpperCase();
      if (!pay || !pay.id || (st !== 'COMPLETED' && st !== 'APPROVED')) return { ok: false, error: 'Your card was declined. Please try another card.', code: st || 'nopayment' };
      out.paymentId = pay.id;
      out.paid = cents / 100;
      out.currency = currency;
      // The card details Square reports on the payment, for her request card when no card is saved.
      const cd = pay.card_details && pay.card_details.card;
      if (cd) out.card = { brand: String(cd.card_brand || '').slice(0, 30), last4: String(cd.last_4 || '').slice(0, 4) };
      source = pay.id;   // a token is single-use: the card is saved FROM the payment
    }
    let onFile = null;
    if (saveCard && cardInfo && cardInfo.last4) {
      try {
        const l = await squareFetch('/v2/cards?customer_id=' + encodeURIComponent(customerId), {}, conn.token);
        const ci = cardInfo;
        const hit = ((l && l.cards) || []).find(c => c && c.enabled !== false && String(c.last_4) === String(ci.last4) &&
          (!ci.expMonth || +c.exp_month === +ci.expMonth) && (!ci.expYear || +c.exp_year === +ci.expYear));
        if (hit) onFile = cardOf(hit);
      } catch (e) {}
    }
    if (onFile) { out.card = onFile; out.cardSaved = true; }
    else if (saveCard) {
      try {
        const c = await squareFetch('/v2/cards', { method: 'POST', body: {
          idempotency_key: squareIdemKey('cf' + base, 45),
          source_id: source,
          card: { customer_id: customerId, cardholder_name: String(name || '').slice(0, 96) || undefined }
        } }, conn.token);
        const card = cardOf(c && c.card);
        if (card) { out.card = card; out.cardSaved = true; }
      } catch (e) {
        // The deposit went through: the booking must stand. Only a save with no deposit fails the booking.
        if (!(cents > 0)) { const d = declineMessage(e); return { ok: false, error: d.msg, code: d.code || 'nosave' }; }
        console.error('[booking-pay] card not saved after deposit:', e && e.message);
      }
    }
    return out;
  } catch (e) {
    const d = declineMessage(e);
    return { ok: false, error: d.msg, code: d.code || 'declined' };
  }
}
