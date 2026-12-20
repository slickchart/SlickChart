// Her live Google reviews on her website (2026-12-19). Ashley: "connect people's actual google reviews
// to show on these pages ... keep a live connection", with no paid Google Places lookup.
//
// Google approved Business Profile API access for Cloud project 283933102868 (slickchart-2097d,
// case 4-8187000042100). The OAuth client MUST belong to that project: calls count against the
// client's project, and only that one has quota.
//
// Google's docs, read 2026-12-19:
//   scope     https://www.googleapis.com/auth/business.manage (reviews.list accepts only it or plus.business.manage)
//   accounts  GET https://mybusinessaccountmanagement.googleapis.com/v1/accounts
//   locations GET https://mybusinessbusinessinformation.googleapis.com/v1/{accounts/*}/locations?readMask=..  (pageSize max 100)
//   reviews   GET https://mybusiness.googleapis.com/v4/{accounts/*/locations/*}/reviews  (pageSize max 50,
//             orderBy default "updateTime desc"; response averageRating, totalReviewCount, nextPageToken;
//             "only valid if the specified location is verified")
// Business Profile API policies (developers.google.com/my-business/content/policies):
//   "It must be stored temporarily for no more than 30 calendar days" -> we keep at most 12 hours.
//   "cannot be manipulated or aggregated" -> Google's own average and count, never one we compute,
//     and the NEWEST reviews in Google's order, never only the good ones.
//   "you must not delete or alter the attribution" -> reviewer name and photo as Google gives them,
//     a "Google reviews" label and a link to the listing on Google.
//   "must not replicate the look and feel of the Business Profile user interface" -> her site's own cards.
//   No replies, no edits: this only READS.
//
// ISOLATION (CLAUDE.md §0): one row per provider, keyed by the provider the caller resolved from the
// verified session (connect, choose, disconnect), the signed OAuth state (callback) or her public slug
// (her page). She can only pick a location from the list HER token returned. The refresh token is
// encrypted at rest (lib/crypto.js) and never leaves the server.
import { sql } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import { ensureSiteSchema } from './site.js';

export const GBP_SCOPE = 'https://www.googleapis.com/auth/business.manage';
const REVIEWS_TTL_MS = 6 * 3600 * 1000;           // re-read at most every 6 hours
const REVIEWS_MAX_AGE_MS = 12 * 3600 * 1000;      // never show a copy older than this (Google allows 30 days)

export function gbpConfig() {
  return {
    // The client id is not a secret (it is in every sign-in address); only the secret is set in Vercel.
    clientId: process.env.GBP_CLIENT_ID || '283933102868-83keg2lh9bh61pap6n9ujdboob0l08tb.apps.googleusercontent.com',
    clientSecret: process.env.GBP_CLIENT_SECRET || '',
  };
}
export function gbpEnabled() { const c = gbpConfig(); return !!(c.clientId && c.clientSecret); }
// Pinned to the live origin like Square's and Instagram's: Google only accepts the registered address.
export function gbpRedirectUri() { return process.env.GBP_REDIRECT_URI || 'https://slickchart.app/api/gbp-callback'; }

export function authorizeUrl(state) {
  const p = new URLSearchParams({ client_id: gbpConfig().clientId, redirect_uri: gbpRedirectUri(), response_type: 'code',
    scope: GBP_SCOPE, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state });
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + p.toString();
}

async function gfetch(url, opts) {
  const r = await fetch(url, opts);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    const msg = (j.error && (j.error.message || j.error_description || j.error)) || j.error_description || ('google ' + r.status);
    const e = new Error(String(msg).slice(0, 200)); e.status = r.status; e.code = (j.error && j.error.status) || j.error; throw e;
  }
  return j;
}

async function tokenFromRefresh(refresh) {
  const c = gbpConfig();
  return gfetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ refresh_token: refresh, client_id: c.clientId, client_secret: c.clientSecret, grant_type: 'refresh_token' }).toString() });
}

const addrLine = a => a ? [ (a.addressLines || [])[0], a.locality, a.administrativeArea ].filter(Boolean).join(', ').slice(0, 120) : '';

// Every location her Google account manages: [{ name:"accounts/1/locations/2", title, addr, maps }].
export async function listLocations(accessToken) {
  const h = { Authorization: 'Bearer ' + accessToken };
  const out = [];
  const accs = await gfetch('https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20', { headers: h });
  for (const a of (accs.accounts || []).slice(0, 20)) {
    if (!a || !/^accounts\/\d+$/.test(String(a.name || ''))) continue;
    let tok = '';
    for (let page = 0; page < 3; page++) {
      const q = new URLSearchParams({ readMask: 'name,title,storefrontAddress,metadata', pageSize: '100' }); if (tok) q.set('pageToken', tok);
      const j = await gfetch('https://mybusinessbusinessinformation.googleapis.com/v1/' + a.name + '/locations?' + q.toString(), { headers: h });
      for (const l of (j.locations || [])) {
        const id = String(l.name || '').replace(/^locations\//, '');
        if (!/^\d+$/.test(id)) continue;
        const maps = /^https:\/\/(maps\.google\.com|www\.google\.com\/maps|maps\.app\.goo\.gl|g\.page)\//.test(String((l.metadata && l.metadata.mapsUri) || '')) ? l.metadata.mapsUri : '';
        out.push({ name: a.name + '/locations/' + id, title: String(l.title || '').slice(0, 120), addr: addrLine(l.storefrontAddress), maps });
      }
      tok = j.nextPageToken || ''; if (!tok) break;
    }
    if (out.length >= 200) break;
  }
  return out.slice(0, 200);
}

export async function exchangeCode(code) {
  const c = gbpConfig();
  const t = await gfetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: String(code || ''), client_id: c.clientId, client_secret: c.clientSecret, redirect_uri: gbpRedirectUri(), grant_type: 'authorization_code' }).toString() });
  if (!t.refresh_token || !t.access_token) throw new Error('no_refresh_token');
  if (!String(t.scope || '').split(' ').includes(GBP_SCOPE)) throw new Error('scope_not_granted');
  const locations = await listLocations(t.access_token);
  return { refresh: t.refresh_token, locations };
}

export async function storeConnection(providerId, t) {
  await ensureSiteSchema();
  const q = sql();
  const enc = encrypt(t.refresh);
  const one = t.locations.length === 1 ? t.locations[0] : null;
  await q`INSERT INTO gbp_connections (provider_id, refresh_enc, locations_json, location, title, maps_uri, reviews_json, reviews_at, status, updated_at)
    VALUES (${providerId}, ${enc}, ${JSON.stringify(t.locations)}, ${one ? one.name : null}, ${one ? one.title : null}, ${one ? one.maps : null}, null, null, 'ok', now())
    ON CONFLICT (provider_id) DO UPDATE SET refresh_enc = ${enc}, locations_json = ${JSON.stringify(t.locations)},
      location = ${one ? one.name : null}, title = ${one ? one.title : null}, maps_uri = ${one ? one.maps : null},
      reviews_json = null, reviews_at = null, status = 'ok', updated_at = now()`;
}

export async function getConnection(providerId) {
  await ensureSiteSchema();
  const q = sql();
  const rows = await q`SELECT refresh_enc, locations_json, location, title, maps_uri, reviews_json, reviews_at, status FROM gbp_connections WHERE provider_id = ${providerId}`;
  return rows[0] || null;
}

const parseList = s => { try { const v = JSON.parse(s || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };

// She picks which of HER listings shows. Only a name from her own list is accepted.
export async function chooseLocation(providerId, name) {
  const c = await getConnection(providerId);
  if (!c) return false;
  const loc = parseList(c.locations_json).find(l => l && l.name === String(name || ''));
  if (!loc) return false;
  const q = sql();
  await q`UPDATE gbp_connections SET location = ${loc.name}, title = ${loc.title}, maps_uri = ${loc.maps || null}, reviews_json = null, reviews_at = null, updated_at = now() WHERE provider_id = ${providerId}`;
  return true;
}

export async function disconnect(providerId) {
  const c = await getConnection(providerId).catch(() => null);
  // Tell Google too, so the permission is gone from her Google account, not only from us.
  if (c && c.refresh_enc) { try { const r = decrypt(c.refresh_enc); if (r) await fetch('https://oauth2.googleapis.com/revoke?' + new URLSearchParams({ token: r }), { method: 'POST' }); } catch (e) {} }
  const q = sql();
  await q`DELETE FROM gbp_connections WHERE provider_id = ${providerId}`;
}

// What the app shows her. Never the token.
export async function connectionStatus(providerId) {
  const c = await getConnection(providerId);
  if (!c) return { connected: false, available: gbpEnabled() };
  const locations = parseList(c.locations_json).map(l => ({ name: l.name, title: l.title, addr: l.addr }));
  let rating = null, count = null;
  try { const r = JSON.parse(c.reviews_json || 'null'); if (r) { rating = r.rating; count = r.count; } } catch (e) {}
  return { connected: c.status !== 'expired', expired: c.status === 'expired', available: gbpEnabled(), location: c.location || '', title: c.title || '', locations, rating, count };
}

const STARS = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
function cleanReviews(list) {
  return (Array.isArray(list) ? list : []).map(r => {
    const stars = STARS[r && r.starRating] || 0;
    // Google appends a machine translation after "(Translated by Google)"; show her client's own words.
    let text = String((r && r.comment) || '').split(/\n*\(Translated by Google\)/)[0].replace(/^\(Original\)\s*/, '').trim();
    if (!stars || !text) return null;
    const rv = r.reviewer || {};
    const photo = /^https:\/\/[a-z0-9.-]*googleusercontent\.com\//.test(String(rv.profilePhotoUrl || '')) ? rv.profilePhotoUrl : '';
    return { stars, text: text.slice(0, 1200), name: rv.isAnonymous ? 'A Google user' : String(rv.displayName || 'A Google user').slice(0, 80), photo, when: String(r.createTime || '').slice(0, 10) };
  }).filter(Boolean);
}

// Her Google rating and newest reviews for her page: { title, maps, rating, count, reviews:[...] } or null.
export async function googleReviews(providerId) {
  const c = await getConnection(providerId).catch(() => null);
  if (!c || !c.location || !c.refresh_enc) return null;
  let cached = null;
  try { cached = c.reviews_json ? JSON.parse(c.reviews_json) : null; } catch (e) { cached = null; }
  const age = c.reviews_at ? Date.now() - new Date(c.reviews_at).getTime() : Infinity;
  const wrap = r => r ? Object.assign({ title: c.title || '', maps: c.maps_uri || '' }, r) : null;
  if (cached && age < REVIEWS_TTL_MS) return wrap(cached);
  const keep = cached && age < REVIEWS_MAX_AGE_MS ? wrap(cached) : null;
  if (c.status === 'expired' || !gbpEnabled()) return keep;
  const q = sql();
  try {
    const refresh = decrypt(c.refresh_enc);
    if (!refresh) return keep;
    const t = await tokenFromRefresh(refresh);
    const j = await gfetch('https://mybusiness.googleapis.com/v4/' + c.location + '/reviews?pageSize=50', { headers: { Authorization: 'Bearer ' + t.access_token } });
    const fresh = { rating: typeof j.averageRating === 'number' ? Math.round(j.averageRating * 10) / 10 : null,
      count: parseInt(j.totalReviewCount, 10) || 0, reviews: cleanReviews(j.reviews).slice(0, 12) };
    await q`UPDATE gbp_connections SET reviews_json = ${JSON.stringify(fresh)}, reviews_at = now(), status = 'ok' WHERE provider_id = ${providerId}`;
    return wrap(fresh);
  } catch (e) {
    // A revoked or expired permission: stop retrying and ask her to connect again (the app shows it).
    if (e && (e.code === 'invalid_grant' || e.status === 401 || e.status === 403)) {
      try { await q`UPDATE gbp_connections SET status = 'expired', reviews_json = null, reviews_at = null WHERE provider_id = ${providerId}`; } catch (_) {}
      return null;
    }
    try { console.error('[gbp] reviews', e && e.message); } catch (_) {}
    return keep;
  }
}
