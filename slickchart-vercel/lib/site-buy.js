// "Buy now" on a provider's website (2026-12-28).
//
// Ashley: "for providers who only use slickchart does the "buy" option actually work? ... make sure
// that clients can purchase from their site. if they need to set up a square account for payments it
// needs to be very clear to prompt them to do that". Until now a product with no store link only
// offered "pick it up at your visit" or "text me", so nothing could actually be bought.
//
// The payment rail is the provider's OWN Square, the same as deposits (lib/booking.js depositLinkFor):
// a Square-hosted checkout page (Checkout API, CreatePaymentLink with quick_pay). Square's docs:
// "By default, the checkout page doesn't include address fields"; ask_for_shipping_address true "also
// results in having SHIPMENT as the order fulfillment type", and the order stays DRAFT until the buyer
// pays, so an abandoned checkout does not show up as a sale in her Square.
//
// ISOLATION (CLAUDE.md §0.2): the provider comes from the page's SLUG; her token from getConnection
// for that provider only. No shared token, ever. The product and its PRICE come from HER saved shop
// catalog on the server, never from the request: a visitor can only name a product, not price it.
import crypto from 'crypto';
import { getKVValue } from './db.js';
import { getConnection, squareFetch, resolveLocationId, resolveLocationCurrency } from './square.js';
import { shopItems } from './site-render.js';
import { priceCents } from './site-page.js';

// Same price rule as the page (lib/site-page.js), so Buy now never shows for a price we would refuse.
export { priceCents };

// Can her website take payment at all? Only with her own Square connected.
export async function squareReady(providerId) {
  try { const c = await getConnection(providerId); return !!(c && c.token); } catch (e) { return false; }
}

// The product a visitor asked to buy, from HER catalog, matched by exact name (case aside).
export async function findProduct(providerId, name) {
  const want = String(name || '').trim().toLowerCase();
  if (!providerId || !want) return null;
  let raw = null; try { raw = await getKVValue(providerId, 'sc_shop_catalog'); } catch (e) { raw = null; }
  return shopItems(raw).find(x => x.name.toLowerCase() === want) || null;
}

// Counts for the editor: how many of her products can be bought online, how many have no usable price.
export async function payStatus(providerId) {
  const square = await squareReady(providerId);
  let raw = null; try { raw = await getKVValue(providerId, 'sc_shop_catalog'); } catch (e) { raw = null; }
  const items = shopItems(raw);
  const priced = items.filter(x => priceCents(x.price)).length;
  return { square, products: items.length, priced, unpriced: items.length - priced,
    unpricedNames: items.filter(x => !priceCents(x.price)).slice(0, 5).map(x => x.name) };
}

// Make the Square checkout page for one product. Returns { url } or { error }.
//   pay: her cleaned pay settings (lib/site.js cleanPay). back: her website address for after paying.
//   idemSeed: the same visitor buying the same thing within a few minutes gets the SAME link back.
export async function buyLink(providerId, product, { pay, back, bizName, idemSeed } = {}) {
  const cents = priceCents(product && product.price);
  if (!product || !cents) return { error: 'noprice' };
  let conn = null; try { conn = await getConnection(providerId); } catch (e) { conn = null; }
  if (!conn || !conn.token) return { error: 'nosquare' };
  let locId = conn.locationId || null; if (!locId) { try { locId = await resolveLocationId(conn.token, null); } catch (e) {} }
  let currency = 'USD'; try { currency = await resolveLocationCurrency(conn.token, locId); } catch (e) {}
  const idem = 'sc-shop-' + crypto.createHash('sha256').update([providerId, product.name, cents, pay && pay.ship ? 1 : 0, idemSeed || crypto.randomBytes(8).toString('hex')].join('|')).digest('hex').slice(0, 40);
  const opts = {};
  if (back && /^https:\/\/[^\s"'<>]+$/.test(back) && back.length <= 1000) opts.redirect_url = back;
  if (pay && pay.ship) {
    opts.ask_for_shipping_address = true;
    const fee = priceCents(pay.fee);
    if (fee) opts.shipping_fee = { name: 'Shipping', charge: { amount: fee, currency } };
  }
  const body = {
    idempotency_key: idem,
    quick_pay: { name: String(product.name).slice(0, 255), price_money: { amount: cents, currency }, location_id: locId || undefined },
    payment_note: ('SCSHOP: ' + product.name + (pay && pay.ship ? ' (ship or pick up)' : ' (pick up at visit)')).slice(0, 500),
    description: ('Website shop' + (bizName ? ' — ' + bizName : '')).slice(0, 255)
  };
  if (Object.keys(opts).length) body.checkout_options = opts;
  try {
    const d = await squareFetch('/v2/online-checkout/payment-links', { method: 'POST', body }, conn.token);
    const url = d && d.payment_link && d.payment_link.url;
    return /^https:\/\//.test(String(url || '')) ? { url } : { error: 'square' };
  } catch (e) { return { error: 'square' }; }
}
