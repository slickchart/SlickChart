// Shared Square helpers. Lives OUTSIDE /api so Vercel doesn't treat it as an endpoint.
//
// ONE mode only: per-provider OAuth (multi-tenant). Each provider connects their OWN Square account and
// we store their encrypted tokens in square_connections, keyed by provider. There is NO shared/
// deployment-wide token — the SQUARE_ACCESS_TOKEN + APP_SHARED_SECRET fallback that caused the
// cross-account leak has been removed entirely, so no request can ever touch a Square account that
// isn't the caller's own, and one Square merchant maps to exactly one provider (DB-enforced).
import crypto from 'crypto';
import { sql, ensureProvidersTable, dbEnabled, ensureSquareCreateLog } from './db.js';
import { verifyToken, sessionFromReq } from './auth.js';
import { encrypt, decrypt } from './crypto.js';

// Short, non-reversible fingerprint of a Square access token, so the create audit can say WHOSE token
// made a customer — without ever storing the token itself. The founder audit matches this against the
// fingerprints of the known per-provider OAuth tokens; a create whose fingerprint matches none of them
// was made with a RAW token (e.g. the app's static Production Access Token), which is the smoking gun.
export function tokenFingerprint(token) {
  try { return crypto.createHash('sha256').update(String(token || '')).digest('hex').slice(0, 16); } catch (e) { return ''; }
}

export function squareConfig() {
  const env = (process.env.SQUARE_ENV || 'sandbox').toLowerCase();
  const base = env === 'production' ? 'https://connect.squareup.com' : 'https://connect.squareupsandbox.com';
  return {
    env, base,
    // NOTE: no shared SQUARE_ACCESS_TOKEN here on purpose. Every provider uses their OWN OAuth token
    // (square_connections); there is no deployment-wide token anymore, so no call can cross accounts.
    appId: process.env.SQUARE_APP_ID || '',
    appSecret: process.env.SQUARE_APP_SECRET || '',
    version: process.env.SQUARE_VERSION || '2026-05-20',
    locationId: process.env.SQUARE_LOCATION_ID || ''
  };
}

// The permissions SlickChart needs from each seller.
export const SQUARE_SCOPES = [
  'MERCHANT_PROFILE_READ', 'CUSTOMERS_READ', 'CUSTOMERS_WRITE',
  'ITEMS_READ', 'INVENTORY_READ',
  'APPOINTMENTS_READ', 'APPOINTMENTS_WRITE', 'APPOINTMENTS_ALL_READ', 'APPOINTMENTS_ALL_WRITE', 'APPOINTMENTS_BUSINESS_SETTINGS_READ',
  'PAYMENTS_WRITE', 'PAYMENTS_READ', 'ORDERS_WRITE', 'ORDERS_READ', 'INVOICES_WRITE', 'INVOICES_READ',
  // Added for: inventory counts, loyalty balances/points, and gift-card balance/redeem.
  'LOYALTY_READ', 'LOYALTY_WRITE', 'GIFTCARDS_READ', 'GIFTCARDS_WRITE',
  // Tap to Pay in the phone app (Square Mobile Payments SDK) takes in-person payments, which Square
  // gates on this scope. A provider connected before it was added reconnects once (mobile-auth says so).
  'PAYMENTS_WRITE_IN_PERSON'
].join('+');


// Core Square call. The caller MUST pass its own per-provider token.
// SECURITY (data isolation — top priority): this NO LONGER falls back to the deployment-wide
// SQUARE_ACCESS_TOKEN. That silent fallback was the exact mechanism behind the cross-account Square
// leak — any call reaching here with a missing/empty token would read or WRITE against the owner's
// merchant directory, mixing one account's customers into another's (and re-polluting a directory the
// owner just cleaned). sqContext always resolves the provider's own token (and even the gated
// legacy-owner path returns that token explicitly), so a falsy token here is a bug: fail loudly instead
// of quietly touching the shared merchant.
export async function squareFetch(path, { method = 'GET', body } = {}, token) {
  const cfg = squareConfig();
  const bearer = token || '';
  if (!bearer) { const err = new Error('No Square access token for this request.'); err.status = 401; err.code = 'notoken'; throw err; }
  const headers = { 'Authorization': `Bearer ${bearer}`, 'Content-Type': 'application/json' };
  if (cfg.version) headers['Square-Version'] = cfg.version;
  const resp = await fetch(cfg.base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await resp.text();
  let data; try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!resp.ok) {
    const detail = data && data.errors && data.errors[0] && data.errors[0].detail;
    const err = new Error(detail || `Square API error (${resp.status})`);
    err.status = resp.status; err.squareErrors = data.errors; throw err;
  }
  // UNIVERSAL create audit (backstop): every successful CreateCustomer passes through here, no matter which
  // endpoint or token made it — including a raw/static token that never touches the per-provider OAuth code
  // the higher-level logging watches. Record it with the token's fingerprint (never the token) so the
  // founder audit can name WHOSE token created a customer, and flag any token that isn't a known login.
  try {
    if (method === 'POST' && /^\/v2\/customers(\?|$)/.test(path) && data && data.customer && data.customer.id) {
      await ensureSquareCreateLog();
      const fp = tokenFingerprint(bearer);
      const merchantSeen = (data.customer && (data.customer.merchant_id || null)) || null;
      sql()`INSERT INTO square_create_log (provider_id, merchant_id, endpoint, existing)
        VALUES (${'fp:' + fp}, ${merchantSeen}, ${'squarefetch'}, ${false})`.catch(() => {});
    }
  } catch (e) { /* auditing is best-effort */ }
  return data;
}

export async function resolveLocationId(token, stored) {
  if (stored) return stored;
  // Never a deployment-wide SQUARE_LOCATION_ID: there is no shared token any more, so a pinned id is
  // another seller's location for everyone but its owner (§0). Always the token's OWN locations.
  const data = await squareFetch('/v2/locations', {}, token);
  const all = data.locations || [];
  const pick = all.filter(l => l.status === 'ACTIVE')[0] || all[0];
  return pick ? pick.id : null;
}

// The currency of her Square location. Square refuses money in any currency but the location's, so
// a hard-coded 'USD' failed every charge, payment link, invoice and deposit for a seller in Canada,
// the UK, Australia, Ireland, France or Spain. Amounts here are always sent in hundredths, so a
// currency with no hundredths (JPY) falls back to 'USD': Square then refuses it, as before, rather
// than charging 100 times the price.
const _ZERO_DECIMAL = new Set(['JPY', 'KRW', 'VND', 'CLP', 'ISK', 'UGX', 'XAF', 'XOF', 'PYG', 'RWF', 'KMF', 'GNF', 'DJF', 'BIF', 'VUV', 'XPF', 'MGA']);
export async function resolveLocationCurrency(token, stored) {
  try {
    const data = await squareFetch('/v2/locations', {}, token);
    const all = data.locations || [];
    const pick = (stored && all.find(l => l.id === stored)) || all.filter(l => l.status === 'ACTIVE')[0] || all[0];
    const c = pick && typeof pick.currency === 'string' ? pick.currency.toUpperCase() : '';
    return (/^[A-Z]{3}$/.test(c) && !_ZERO_DECIMAL.has(c)) ? c : 'USD';
  } catch (e) { return 'USD'; }
}

// ── Location timezone & day windows ──────────────────────────────────────────
// A booking day is a day in HER shop's timezone, never the server's. Vercel runs in UTC, so
// `new Date('2026-10-10T00:00:00')` parsed there is 5pm the PREVIOUS day in Pacific — searching
// "Saturday" actually asked Square for Friday 5pm through Saturday 4:59pm. That silently dropped
// every Saturday evening slot and could offer a Friday evening slot labelled as Saturday.

// Square's location carries an IANA timezone. Null when we cannot tell, and callers then fall back
// to the old UTC behaviour rather than guessing at an offset.
export async function resolveLocationTz(token, stored) {
  try {
    const data = await squareFetch('/v2/locations', {}, token);
    const all = data.locations || [];
    const pick = (stored && all.find(l => l.id === stored))
      || all.filter(l => l.status === 'ACTIVE')[0] || all[0];
    const tz = pick && pick.timezone;
    return (typeof tz === 'string' && tz.includes('/')) ? tz : null;
  } catch (e) { return null; }
}

// The offset `tz` is at a given instant, in ms. Positive east of UTC.
function tzOffsetAt(instant, tz) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hour12: false, year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(instant).filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
  const asIfUTC = Date.UTC(+parts.year, +parts.month - 1, +parts.day,
    (+parts.hour) % 24, +parts.minute, +parts.second);
  return asIfUTC - instant.getTime();
}

// The UTC instant of a wall-clock time in `tz`. Solved by iteration rather than by probing a fixed
// hour: a single offset taken at noon and applied to both ends of the day is wrong on the two days
// a year the offset changes, which made a 25-hour day come out 24 hours long and started the
// following spring's day an hour before midnight. Two passes converge everywhere.
export function zonedWallToUtc(Y, M, D, h, mi, sec, tz) {
  const naive = Date.UTC(Y, M - 1, D, h, mi, sec);
  let guess = naive;
  for (let i = 0; i < 2; i++) guess = naive - tzOffsetAt(new Date(guess), tz);
  return new Date(guess);
}

// The UTC instants bounding 'YYYY-MM-DD' as lived in `tz`.
export function zonedDayRange(dateStr, tz) {
  const [Y, M, D] = String(dateStr).split('-').map(Number);
  if (!tz) return { start: new Date(dateStr + 'T00:00:00Z'), end: new Date(dateStr + 'T23:59:59Z'), tz: null };
  try {
    return {
      start: zonedWallToUtc(Y, M, D, 0, 0, 0, tz),
      end: zonedWallToUtc(Y, M, D, 23, 59, 59, tz),
      tz
    };
  } catch (e) {
    return { start: new Date(dateStr + 'T00:00:00Z'), end: new Date(dateStr + 'T23:59:59Z'), tz: null };
  }
}

// The 'YYYY-MM-DD' an instant falls on in `tz` — used to drop a slot Square returned from the
// neighbouring day, so a window that is slightly wrong can never surface as a wrong-day slot.
export function zonedDateKey(instant, tz) {
  if (!tz) return new Date(instant).toISOString().slice(0, 10);
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
      .format(new Date(instant));
  } catch (e) { return new Date(instant).toISOString().slice(0, 10); }
}

// Minutes since midnight of an instant as the clock reads in `tz` (UTC when tz is unknown).
export function zonedMinutes(instant, tz) {
  const d = new Date(instant);
  if (!tz) return d.getUTCHours() * 60 + d.getUTCMinutes();
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour12: false, hour: '2-digit', minute: '2-digit' })
      .formatToParts(d).filter(x => x.type !== 'literal').map(x => [x.type, x.value]));
    return ((+p.hour) % 24) * 60 + (+p.minute);
  } catch (e) { return d.getUTCHours() * 60 + d.getUTCMinutes(); }
}

// ── OAuth ────────────────────────────────────────────────────────────────────
// The redirect_uri MUST byte-for-byte match the Redirect URL registered in the Square
// Developer Dashboard, or Square rejects the authorize call with "Invalid value for
// parameter `redirect_uri`". Deriving it from the request host makes it vary by whichever
// domain the app was opened from (slickchart.app vs slick-chart.vercel.app), which breaks
// the match. Pin it with SQUARE_REDIRECT_URI so authorize AND the token exchange always
// send the one canonical value that's registered. Falls back to the request host only when
// the env var isn't set (preserves old behavior for existing setups).
export function squareRedirectUri(req) {
  const fixed = (process.env.SQUARE_REDIRECT_URI || '').trim();
  if (fixed) return fixed;
  const host = (req && (req.headers['x-forwarded-host'] || req.headers.host)) || 'slickchart.app';
  const proto = (req && req.headers['x-forwarded-proto']) || 'https';
  return proto + '://' + host + '/api/square/callback';
}
export function authorizeUrl(state, redirectUri) {
  const cfg = squareConfig();
  const p = new URLSearchParams({ client_id: cfg.appId, scope: SQUARE_SCOPES, session: 'false', state });
  if (redirectUri) p.set('redirect_uri', redirectUri);
  // scope must not be URL-encoded '+' → set() encodes it; build manually to keep '+'
  return cfg.base + '/oauth2/authorize?client_id=' + encodeURIComponent(cfg.appId) +
    '&scope=' + SQUARE_SCOPES + '&session=false&state=' + encodeURIComponent(state) +
    (redirectUri ? '&redirect_uri=' + encodeURIComponent(redirectUri) : '');
}

async function obtainToken(payload) {
  const cfg = squareConfig();
  const resp = await fetch(cfg.base + '/oauth2/token', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: cfg.appId, client_secret: cfg.appSecret, ...payload })
  });
  const text = await resp.text(); let data; try { data = JSON.parse(text); } catch { data = {}; }
  if (!resp.ok) { const err = new Error((data.errors && data.errors[0] && data.errors[0].detail) || 'Square token exchange failed'); err.status = resp.status; throw err; }
  return data; // { access_token, refresh_token, expires_at, merchant_id }
}
export function exchangeCode(code, redirectUri) {
  const b = { code, grant_type: 'authorization_code' };
  if (redirectUri) b.redirect_uri = redirectUri;
  return obtainToken(b);
}
export function refreshToken(refresh) { return obtainToken({ refresh_token: refresh, grant_type: 'refresh_token' }); }

// Revoke a seller's tokens at Square so a disconnect fully severs access (not just locally).
// The Revoke endpoint uses the "Client {app_secret}" auth scheme (not Bearer). Revoking by
// access_token (without revoke_only_access_token) invalidates the merchant's access AND refresh
// tokens. Square requires this on disconnect — deleting our row alone leaves live tokens behind.
export async function revokeToken({ accessToken, merchantId }) {
  const cfg = squareConfig();
  if (!cfg.appId || !cfg.appSecret) return { skipped: true };
  if (!accessToken && !merchantId) return { skipped: true };
  const body = { client_id: cfg.appId };
  if (accessToken) body.access_token = accessToken; else body.merchant_id = merchantId;
  const resp = await fetch(cfg.base + '/oauth2/revoke', {
    method: 'POST',
    headers: { 'Authorization': 'Client ' + cfg.appSecret, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!resp.ok) { const t = await resp.text().catch(() => ''); const e = new Error('Square revoke failed (' + resp.status + ') ' + t); e.status = resp.status; throw e; }
  return resp.json().catch(() => ({}));
}

// Persist a provider's connection (tokens encrypted at rest).
export async function storeConnection(providerId, resp) {
  const q = sql();
  await ensureProvidersTable();
  // Make sure we KNOW the merchant before storing. If Square's token response didn't include a
  // merchant_id, the clash guard below (gated on `if (mid)`) and the unique index (WHERE merchant_id IS
  // NOT NULL) would both be silently skipped — a hole a second account could slip through with a null
  // merchant. Resolve it from the token itself so isolation is always enforced. (Best-effort: a Square
  // hiccup here shouldn't block a legit connect; the hourly sweep still catches any duplicate that forms.)
  if (resp && !resp.merchant_id && resp.access_token) {
    try { const m = await squareFetch('/v2/merchants', {}, resp.access_token); const mm = (m && m.merchant && m.merchant[0]) || null; if (mm && mm.id) resp.merchant_id = mm.id; } catch (e) {}
  }
  // DATA ISOLATION (top priority): a Square merchant directory must belong to exactly ONE SlickChart
  // provider. If this merchant is already connected to a DIFFERENT provider, letting a second account
  // connect it would give both the SAME customer list — each other's clients would sync in. That is the
  // cross-account leak. Refuse the connect so one merchant can never feed two accounts. (A lookup hiccup
  // must not block a legitimate connect, so only a confirmed clash throws.)
  const mid = resp && resp.merchant_id;
  if (mid) {
    let clashProvider = null;
    try {
      const clash = await q`SELECT provider_id FROM square_connections WHERE merchant_id=${mid} AND provider_id <> ${providerId} LIMIT 1`;
      clashProvider = clash && clash[0] && clash[0].provider_id;
    } catch (e) { /* lookup failed — don't block a legit connect on a transient DB error */ }
    if (clashProvider) {
      console.error('[square] BLOCKED cross-account connect: merchant ' + mid + ' already linked to provider ' + clashProvider + ', refused for ' + providerId);
      const e = new Error('This Square account is already connected to another SlickChart account. Disconnect it there first, or contact support.');
      e.status = 409; e.code = 'merchant_taken';
      throw e;
    }
  }
  let locationId = null;
  try { locationId = await resolveLocationId(resp.access_token, null); } catch (e) {}
  // The DB is the FINAL word: a UNIQUE index on merchant_id (lib/db.js) makes it physically impossible
  // for two providers to hold the same Square merchant, even if the guard above ever fails open (DB
  // hiccup) or two connects race. If the INSERT trips that unique index, surface it as the same clean
  // "already connected to another account" refusal rather than a raw 500.
  try {
    await q`INSERT INTO square_connections (provider_id, access_token, refresh_token, expires_at, merchant_id, location_id, connected_at, updated_at)
      VALUES (${providerId}, ${encrypt(resp.access_token)}, ${encrypt(resp.refresh_token)}, ${resp.expires_at || null}, ${resp.merchant_id || null}, ${locationId}, now(), now())
      ON CONFLICT (provider_id) DO UPDATE SET access_token=EXCLUDED.access_token, refresh_token=EXCLUDED.refresh_token,
        expires_at=EXCLUDED.expires_at, merchant_id=EXCLUDED.merchant_id, location_id=COALESCE(EXCLUDED.location_id, square_connections.location_id),
        connected_at=COALESCE(square_connections.connected_at, now()), updated_at=now()`;
  } catch (e) {
    const msg = String((e && (e.code || e.message)) || '').toLowerCase();
    if (msg.includes('23505') || msg.includes('square_connections_merchant_uniq') || msg.includes('unique')) {
      console.error('[square] BLOCKED cross-account connect at DB constraint: merchant ' + mid + ' for provider ' + providerId);
      const err = new Error('This Square account is already connected to another SlickChart account. Disconnect it there first, or contact support.');
      err.status = 409; err.code = 'merchant_taken';
      throw err;
    }
    throw e;
  }
  return { locationId, merchantId: resp.merchant_id || null };
}
export async function disconnect(providerId) {
  const q = sql();
  // Revoke at Square FIRST so the tokens are truly dead, not just removed from our DB (Square
  // requires this on disconnect; it's also what the "never keeps access" trust promise implies).
  // Best-effort: if the row is already gone, the token's invalid, or Square errors, we still
  // delete the local row so the provider is never stuck showing "connected" on our side.
  try {
    const rows = await q`SELECT access_token, merchant_id FROM square_connections WHERE provider_id = ${providerId}`;
    if (rows[0]) {
      const accessToken = decrypt(rows[0].access_token);
      if (accessToken || rows[0].merchant_id) {
        try { await revokeToken({ accessToken, merchantId: rows[0].merchant_id }); }
        catch (e) { console.error('[square] revoke on disconnect failed (deleting local row anyway):', e && e.message || e); }
      }
    }
  } catch (e) { /* proceed to delete regardless */ }
  await q`DELETE FROM square_connections WHERE provider_id = ${providerId}`;
}

// Is THIS provider's own Square connection past its expiry (refresh failed, so only a reconnect fixes
// it)? getConnection() returns null for that, which the app used to read as "never connected", so a
// provider went two months not knowing (tif…, expired 2026-08-29). Scoped to the caller's own row.
export async function connectionExpiry(providerId) {
  if (!dbEnabled() || !providerId) return { expired: false };
  await ensureProvidersTable();
  const rows = await sql()`SELECT expires_at FROM square_connections WHERE provider_id = ${providerId}`;
  const at = rows.length && rows[0].expires_at ? new Date(rows[0].expires_at).getTime() : 0;
  return { expired: !!at && at <= Date.now(), expiredAt: at && at <= Date.now() ? new Date(at).toISOString() : null };
}

// Read a provider's connection; refresh the token if it expires within 7 days.
export async function getConnection(providerId) {
  if (!dbEnabled() || !providerId) return null;
  await ensureProvidersTable();
  const q = sql();
  const rows = await q`SELECT * FROM square_connections WHERE provider_id = ${providerId}`;
  if (!rows.length) return null;
  const row = rows[0];
  let access = decrypt(row.access_token);
  const refresh = decrypt(row.refresh_token);
  const soon = row.expires_at && (new Date(row.expires_at).getTime() - Date.now() < 7 * 864e5);
  if (soon && refresh) {
    try {
      const r = await refreshToken(refresh);
      await q`UPDATE square_connections SET access_token=${encrypt(r.access_token)},
        refresh_token=${encrypt(r.refresh_token || refresh)}, expires_at=${r.expires_at || null}, updated_at=now()
        WHERE provider_id=${providerId}`;
      try { await q`UPDATE square_connections SET refresh_error=NULL, refresh_failed_at=NULL WHERE provider_id=${providerId}`; } catch (e2) {}
      access = r.access_token;
      // The expiry check below reads row.expires_at. Without this, a connection refreshed back to life
      // on this very call was still treated as expired and returned nothing until the NEXT call.
      row.expires_at = r.expires_at || null;
    } catch (e) {
      try { await q`UPDATE square_connections SET refresh_error=${String((e && e.message) || e).slice(0, 200)}, refresh_failed_at=now() WHERE provider_id=${providerId}`; } catch (e2) {}
      // Keep the existing token — it may still be valid for a few more days. But say so loudly: a
      // refresh that quietly fails is how a connection dies on its own. Everything downstream then
      // degrades silently (appointments stop syncing, pre-visit check-ins stop auto-sending), and the
      // only visible symptom is a schedule that looks fine but is weeks out of date.
      console.error('[square] token refresh FAILED for provider ' + providerId + ' (expires ' + row.expires_at + '):', (e && e.message) || e);
    }
  }
  // Already past its expiry: the token cannot work, and handing it back makes every caller fail with
  // an ambiguous 401 instead of a clear "not connected". Say it plainly and return nothing.
  if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
    console.error('[square] connection for provider ' + providerId + ' EXPIRED at ' + row.expires_at + ' and could not be refreshed — they must reconnect Square');
    return null;
  }
  // A connection saved while Square did not answer has no location, and stayed that way: purchases,
  // deposit links and anything else that needs it quietly did nothing. Find hers and keep it.
  let locationId = row.location_id || null;
  if (!locationId) {
    try {
      locationId = await resolveLocationId(access, null);
      if (locationId) { try { await q`UPDATE square_connections SET location_id=${locationId} WHERE provider_id=${providerId} AND location_id IS NULL`; } catch (e) {} }
    } catch (e) { locationId = null; }
  }
  return { token: access, locationId, merchantId: row.merchant_id || null };
}

// Keep every Square connection alive (2026-10-29). getConnection only refreshes when something asks
// for the connection, so a provider who used no Square feature for a few weeks came back to an expired
// one (the first live health sweep found two, expired since Aug 29 and Oct 14), and with it her
// appointment sync and auto check-ins had quietly stopped. Called hourly by cron-checkins. Each
// connection is refreshed under its OWN provider id, exactly as if she had opened the app.
export async function refreshExpiringConnections(limit = 25) {
  const out = { due: 0, refreshed: 0, failed: 0 };
  if (!dbEnabled()) return out;
  await ensureProvidersTable();
  const q = sql();
  const rows = await q`SELECT provider_id FROM square_connections
    WHERE expires_at IS NOT NULL AND expires_at < now() + interval '7 days'
      AND (refresh_failed_at IS NULL OR refresh_failed_at < now() - interval '6 hours')
    ORDER BY expires_at LIMIT ${limit}`;
  out.due = rows.length;
  for (const r of rows) {
    try { const c = await getConnection(r.provider_id); if (c && c.token) out.refreshed++; else out.failed++; }
    catch (e) { out.failed++; }
  }
  return out;
}

// ── AUTONOMOUS ISOLATION ENFORCEMENT ─────────────────────────────────────────────────────────────
// A Square merchant belongs to exactly ONE SlickChart provider. If a SECOND account is connected to the
// same merchant, every one of its Square writes (customer creates from its own bookings/imports) lands in
// the FIRST provider's customer directory — the cross-account leak. storeConnection blocks NEW duplicates,
// but a duplicate that formed earlier keeps injecting until it's removed. This sweep removes them for good:
// for every FOUNDER's merchant, it revokes at Square + deletes any OTHER account connected to it, then
// (best-effort) installs the DB-level uniqueness lock. It only ever touches a founder's own merchant and
// only removes accounts that are NOT the founder, so it can never sever a legitimate provider's own Square.
// Runs autonomously from the hourly cron and on demand from the founder's isolation tool — no leak can
// persist longer than one cron tick, and none can re-form while the founder stays connected.
export async function enforceFounderMerchantIsolation() {
  const out = { ran: true, merchants: [], severed: [], dbLock: false, errors: [] };
  if (!dbEnabled()) { out.ran = false; return out; }
  const founders = String(process.env.FOUNDER_EMAILS || process.env.OWNER_EMAIL || '')
    .toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  if (!founders.length) { out.ran = false; return out; }
  const q = sql();
  try {
    // Founder provider ids → their merchant ids (only rows that actually have a merchant connected).
    const fRows = await q`
      SELECT sc.provider_id, sc.merchant_id
      FROM square_connections sc
      JOIN providers p ON p.id = sc.provider_id
      WHERE lower(p.email) = ANY(${founders}::text[]) AND sc.merchant_id IS NOT NULL`;
    for (const f of (fRows || [])) {
      const mid = f.merchant_id, ownerPid = String(f.provider_id);
      out.merchants.push(mid);
      let foreign = [];
      try { foreign = await q`SELECT provider_id, access_token FROM square_connections WHERE merchant_id = ${mid} AND provider_id <> ${ownerPid}`; }
      catch (e) { out.errors.push('lookup ' + mid + ': ' + (e && e.message)); continue; }
      for (const r of (foreign || [])) {
        const pid = String(r.provider_id);
        // Revoke at Square so the token is truly dead, then delete the row.
        let revoked = false;
        try { const at = decrypt(r.access_token); if (at) { await revokeToken({ accessToken: at }); revoked = true; } } catch (e) {}
        try { await q`DELETE FROM square_connections WHERE provider_id = ${pid} AND merchant_id = ${mid}`; out.severed.push({ providerId: pid, merchantId: mid, revoked }); }
        catch (e) { out.errors.push('delete ' + pid + ': ' + (e && e.message)); }
      }
    }
    // Now that duplicates on founder merchants are cleared, install/verify the DB-level lock. (If other
    // non-founder merchants still have duplicates elsewhere this global index may not create yet, but the
    // app-level clash guard in storeConnection still refuses new duplicates in the meantime.)
    try { await q`CREATE UNIQUE INDEX IF NOT EXISTS square_connections_merchant_uniq ON square_connections (merchant_id) WHERE merchant_id IS NOT NULL`; } catch (e) { out.errors.push('index: ' + (e && e.message)); }
    try { const idx = await q`SELECT 1 FROM pg_indexes WHERE indexname = 'square_connections_merchant_uniq'`; out.dbLock = !!(idx && idx.length); } catch (e) {}
  } catch (e) { out.errors.push('enforce: ' + (e && e.message)); }
  return out;
}

// Identify the requesting provider from their SlickChart session (Bearer token).
// The bookable service variations on an account, exactly as the booking sheet needs them.
//
// ONE implementation, used by /api/square/booking-options AND by lib/booking.js when it asks Square
// what is free. A second copy of a catalog walk drifts, and the copy clients depend on would be the
// one nobody notices has gone wrong — which is the same mistake that let a CI step fall a build
// script behind earlier the same day.
export async function listBookableServices(token) {
  const objects = [];
  let cursor = '', guard = 0;
  do {
    const qs = new URLSearchParams({ types: 'ITEM' });
    if (cursor) qs.set('cursor', cursor);
    const data = await squareFetch('/v2/catalog/list?' + qs.toString(), {}, token);
    (data.objects || []).forEach(o => objects.push(o));
    cursor = data.cursor || '';
    guard++;
  } while (cursor && guard < 25);

  const services = [];
  objects
    .filter(o => o.type === 'ITEM' && !o.is_deleted && o.item_data && o.item_data.product_type === 'APPOINTMENTS_SERVICE')
    .forEach(o => {
      const itemName = o.item_data.name || 'Service';
      (o.item_data.variations || []).filter(v => !v.is_deleted).forEach(v => {
        const vd = v.item_variation_data || {};
        const durMs = vd.service_duration || 0; // Square stores duration in milliseconds
        const p = vd.price_money && typeof vd.price_money.amount === 'number' ? vd.price_money.amount / 100 : null;
        const label = vd.name && vd.name.toLowerCase() !== 'regular' ? itemName + ' \u2014 ' + vd.name : itemName;
        services.push({
          variationId: v.id,
          variationVersion: (v.version != null ? v.version : null),
          name: label,
          durationMinutes: durMs ? Math.round(durMs / 60000) : 60,
          price: p,
          teamMemberIds: Array.isArray(vd.team_member_ids) ? vd.team_member_ids : [],
          // Square's own deposit rules need these (lib/booking.js squareBookingRules): Square takes a
          // deposit only on a FIXED-price service that can be booked online.
          variablePrice: vd.pricing_type === 'VARIABLE_PRICING' || p == null,
          bookableOnline: vd.available_for_booking === true,
          priceNote: String(vd.price_description || '').trim().slice(0, 200),
          // What she wrote about it in Square, so her booking page can say what it is (Kristen,
          // 2026-11-17: "descriptions ... so people can read what they're getting"). Plain text only.
          description: String(o.item_data.description_plaintext || '').replace(/\s+/g, ' ').trim().slice(0, 600)
        });
      });
    });
  services.sort((a, b) => a.name.localeCompare(b.name));
  return services;
}

// Match a free-text service name against her Square services. A client picks a NAME from the list
// her app published; her Square may call the same thing "Signature Facial \u2014 60 min". Exact first,
// then either side containing the other, then nothing — never a wrong guess, because booking the
// wrong service books the wrong duration.
// Square idempotency keys are capped at 45 characters here. Cutting a longer key to 45 used to make
// DIFFERENT bookings share a key: a booking-link request id is "ev_idem_<provider>_<client>_<hash>",
// so its first 45 characters are the same for every request that client ever makes, and the second
// one confirmed came back from Square as the first (or "key reused"). A short key is kept exactly as
// it was, so a retry of something already sent still matches; a long one is hashed, never cut.
export function squareIdemKey(raw, max = 45) {
  const safe = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safe) return '';
  if (safe.length <= max) return safe;
  return 'h' + crypto.createHash('sha256').update(safe).digest('hex').slice(0, max - 1);
}

export function matchSquareService(services, name) {
  const want = String(name || '').trim().toLowerCase();
  if (!want) return null;
  const nm = x => String((x && x.name) || '').trim().toLowerCase();
  return (services || []).find(x => nm(x) === want)
      || (services || []).find(x => nm(x) && nm(x).indexOf(want) >= 0)
      || (services || []).find(x => nm(x) && want.indexOf(nm(x)) >= 0)
      || null;
}

export function providerFromReq(req) {
  const secret = process.env.SESSION_SECRET || '';
  const h = req.headers['authorization'] || '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : '';
  const payload = secret && tok ? verifyToken(tok, secret) : null;
  return payload && payload.u ? payload.u : null;
}

// One call for data endpoints: returns { token, locationId, providerId } for the caller, or writes an
// error and returns null. There is EXACTLY ONE token source: the authenticated provider's OWN Square
// OAuth connection. There is NO shared/deployment-wide fallback of any kind — the shared
// SQUARE_ACCESS_TOKEN + APP_SHARED_SECRET path that caused the cross-account leak has been removed
// entirely, so no request can ever operate on a Square account that isn't the caller's own.
// providerFromReq, plus sign-out/revocation honoured. Use this one for anything that acts.
export async function providerFromReqChecked(req) {
  try { const p = await sessionFromReq(req, sql()); return p ? p.u : null; } catch (e) { return null; }
}
export async function sqContext(req, res) {
  const providerId = await providerFromReqChecked(req);
  if (!providerId) {
    res.status(401).json({ error: 'Please sign in to use Square.', code: 'nosquare' });
    return null;
  }
  try {
    const conn = await getConnection(providerId);
    if (conn && conn.token) {
      try { const q = sql(); q`UPDATE square_connections SET last_used_at=now() WHERE provider_id=${providerId} AND (last_used_at IS NULL OR last_used_at < now() - interval '1 hour')`.catch(() => {}); } catch (e) {}
      return { token: conn.token, locationId: conn.locationId, providerId, merchantId: conn.merchantId || null };
    }
  } catch (e) { /* fall through to nosquare */ }
  // This account has no Square connected. Never fall back to any shared token — the provider must connect
  // their OWN Square, so one account can never touch another's Square directory.
  // Words that fit every screen this reaches (refunds, gift cards, checkout, catalog), not only the client sync.
  res.status(401).json({ error: 'Square isn\u2019t connected. Connect your Square account in Settings, then try again.', code: 'nosquare' });
  return null;
}

// ── Her Square booking RULES (Ashley, 2026-12-07) ──────────────────────────────────────────────────
// "slickchart should just always mirror deposit rules + any other rules that someone has set up in
// their square." The business booking profile is where Square keeps them: whether a deposit is taken
// online (online_payment_mode), how much notice and how far ahead, whether she approves each booking,
// and her cancellation window. Read with HER token only; the caller scopes it to her own connection.
// Returns null when it cannot be read, so callers fall back to her SlickChart settings, never to a
// guess.
export async function getSquareBookingProfile(token) {
  if (!token) return null;
  const d = await squareFetch('/v2/bookings/business-booking-profile', {}, token);
  const p = d && d.business_booking_profile;
  return (p && typeof p === 'object') ? p : null;
}

// Square does not hand its deposit AMOUNT to apps (the profile says only that a deposit is taken). The
// amount is what she tells her clients in Square: her cancellation policy and each service's price
// note ("$50 booking deposit goes toward cost of treatment"). The most-mentioned figure wins; a
// percentage ("25% deposit") is returned as {percent}. Only a number written right before the word
// "deposit" counts, so "$95 remaining balance" can never be read as one.
export function parseDepositMention(texts) {
  const amounts = new Map(), pcts = new Map();
  (Array.isArray(texts) ? texts : []).forEach(t => {
    const s = String(t || '');
    const reA = /\$\s?(\d{1,5}(?:\.\d{1,2})?)\s*(?:usd\s*)?(?:non[- ]?refundable\s+)?(?:booking\s+|appointment\s+)?deposit/gi;
    const reP = /(\d{1,3})\s?%\s*(?:non[- ]?refundable\s+)?(?:booking\s+|appointment\s+)?deposit/gi;
    let m;
    while ((m = reA.exec(s))) { const v = Math.round(parseFloat(m[1]) * 100) / 100; if (v > 0 && v <= 10000) amounts.set(v, (amounts.get(v) || 0) + 1); }
    while ((m = reP.exec(s))) { const v = parseInt(m[1], 10); if (v > 0 && v <= 100) pcts.set(v, (pcts.get(v) || 0) + 1); }
  });
  const top = mp => { let best = null, n = 0; mp.forEach((c, v) => { if (c > n || (c === n && v > best)) { best = v; n = c; } }); return { v: best, n }; };
  const a = top(amounts), pc = top(pcts);
  if (a.v != null && a.n >= pc.n) return { amount: a.v };
  if (pc.v != null) return { percent: pc.v };
  return null;
}
