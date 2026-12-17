// Her Instagram posts on her public page (2026-12-15, moved to Unified Login 2026-12-16).
//
// Meta no longer offers "API setup with Instagram login" to new apps: the SlickChart Meta app
// (2273160046945436) only has "API setup with Unified login", built on Facebook Login for Business.
// Docs read 2026-12-16 (developers.facebook.com/documentation/instagram-platform/
// instagram-api-with-unified-login/get-started and /authentication):
//   login     https://www.facebook.com/dialog/oauth?client_id&config_id&redirect_uri&response_type=code
//             config 2451934228948281 asks for instagram_basic + instagram_manage_messages (Meta
//             marks both required; we only READ her posts), SUAT token, "Never" expires.
//   code      GET https://graph.facebook.com/v27.0/oauth/access_token?client_id&client_secret&code
//             "Use your Meta app ID and app secret, not your Instagram app ID and secret."
//   accounts  GET /me/assigned_instagram_accounts?fields=id,username  ("/me returns the business
//             integration system user, not the Instagram account")
//   media     GET https://graph.facebook.com/v27.0/<INSTAGRAM_ACCOUNT_ID>/media (instagram_basic)
//   "When an access token stops working, stop retrying and ask your client to connect again."
//
// ISOLATION (CLAUDE.md §0): one row per provider, keyed by the provider id the caller resolved from
// the verified session (connect/disconnect) or from the signed OAuth state (callback) or her public
// slug (reading her posts for her page). The token is encrypted at rest like Square's (lib/crypto.js)
// and never leaves the server. Nothing here can reach another provider's connection.
import { sql } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import { ensureSiteSchema } from './site.js';

const GRAPH = 'https://graph.facebook.com/v27.0';
const MEDIA_TTL_MS = 3 * 3600 * 1000;           // re-read her posts at most every 3 hours

// The app id and config id are not secrets (Meta: "The config_id isn't a secret"), so they default to
// SlickChart's own; only the app secret has to be set in Vercel.
export function igConfig() {
  return {
    appId: process.env.META_APP_ID || process.env.INSTAGRAM_APP_ID || '2273160046945436',
    appSecret: process.env.META_APP_SECRET || process.env.INSTAGRAM_APP_SECRET || '',
    configId: process.env.INSTAGRAM_CONFIG_ID || '2451934228948281',
  };
}
export function igEnabled() { const c = igConfig(); return !!(c.appId && c.appSecret && c.configId); }
// Pinned to the live origin, like Square's: Meta only accepts the exact address registered in the app.
export function igRedirectUri() { return (process.env.INSTAGRAM_REDIRECT_URI || 'https://slickchart.app/api/instagram-callback'); }

export function authorizeUrl(state) {
  const c = igConfig();
  const p = new URLSearchParams({ client_id: c.appId, config_id: c.configId, redirect_uri: igRedirectUri(), response_type: 'code', override_default_response_type: 'true', state });
  return 'https://www.facebook.com/dialog/oauth?' + p.toString();
}

async function jget(url) {
  const r = await fetch(url);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) { const e = new Error((j.error && j.error.message) || ('instagram ' + r.status)); e.status = r.status; e.code = j.error && j.error.code; throw e; }
  return j;
}

export async function exchangeCode(code) {
  const c = igConfig();
  code = String(code || '').replace(/#_$/, '');
  const tok = await jget(GRAPH + '/oauth/access_token?' + new URLSearchParams({ client_id: c.appId, client_secret: c.appSecret, redirect_uri: igRedirectUri(), code }));
  if (!tok.access_token) throw new Error('exchange_failed');
  const acc = await jget(GRAPH + '/me/assigned_instagram_accounts?' + new URLSearchParams({ fields: 'id,username', access_token: tok.access_token }));
  const first = (Array.isArray(acc.data) && acc.data[0]) || null;
  if (!first || !first.id) throw new Error('no_instagram_account');
  const expiresIn = parseInt(tok.expires_in, 10) || 0;   // 0 = never (system-user token)
  return { token: tok.access_token, expiresIn, igUserId: String(first.id), username: String(first.username || '') };
}

export async function storeConnection(providerId, t) {
  await ensureSiteSchema();
  const q = sql();
  const exp = t.expiresIn > 0 ? new Date(Date.now() + t.expiresIn * 1000).toISOString() : null;
  const enc = encrypt(t.token);
  await q`INSERT INTO instagram_connections (provider_id, ig_user_id, username, token_enc, expires_at, refreshed_at, media_json, media_at, updated_at)
    VALUES (${providerId}, ${t.igUserId}, ${t.username}, ${enc}, ${exp}, now(), null, null, now())
    ON CONFLICT (provider_id) DO UPDATE SET ig_user_id = ${t.igUserId}, username = ${t.username}, token_enc = ${enc}, expires_at = ${exp},
      refreshed_at = now(), media_json = null, media_at = null, updated_at = now()`;
}

export async function getConnection(providerId) {
  await ensureSiteSchema();
  const q = sql();
  const rows = await q`SELECT ig_user_id, username, token_enc, expires_at, refreshed_at, media_json, media_at FROM instagram_connections WHERE provider_id = ${providerId}`;
  return rows[0] || null;
}

export async function disconnect(providerId) {
  await ensureSiteSchema();
  const q = sql();
  await q`DELETE FROM instagram_connections WHERE provider_id = ${providerId}`;
}

// What the app shows her: connected or not, and as whom. Never the token.
export async function connectionStatus(providerId) {
  const c = await getConnection(providerId);
  if (!c) return { connected: false, available: igEnabled() };
  const expired = c.expires_at && new Date(c.expires_at).getTime() < Date.now();
  return { connected: !expired, expired: !!expired, username: c.username || '', available: igEnabled() };
}

function cleanMedia(list) {
  return (Array.isArray(list) ? list : []).map(m => {
    const img = m.media_type === 'VIDEO' ? (m.thumbnail_url || '') : (m.media_url || m.thumbnail_url || '');
    if (!/^https:\/\//.test(img)) return null;
    const link = /^https:\/\/(www\.)?instagram\.com\//.test(String(m.permalink || '')) ? m.permalink : '';
    return { img, link, video: m.media_type === 'VIDEO', alt: String(m.caption || '').slice(0, 140) };
  }).filter(Boolean).slice(0, 12);
}

// Her latest posts for her page. Cached for a few hours in her own row; an Instagram outage shows the
// last good set rather than an empty section. Returns { username, posts } or null.
export async function recentPosts(providerId) {
  const c = await getConnection(providerId);
  if (!c || !c.token_enc) return null;
  let posts = null;
  try { posts = c.media_json ? JSON.parse(c.media_json) : null; } catch (e) { posts = null; }
  const fresh = c.media_at && (Date.now() - new Date(c.media_at).getTime()) < MEDIA_TTL_MS;
  if (fresh && posts) return { username: c.username || '', posts };
  let token = decrypt(c.token_enc);
  if (!token) return posts ? { username: c.username || '', posts } : null;
  if (!c.ig_user_id) return posts ? { username: c.username || '', posts } : null;
  const q = sql();
  try {
    const j = await jget(GRAPH + '/' + encodeURIComponent(c.ig_user_id) + '/media?' + new URLSearchParams({ fields: 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp', limit: '12', access_token: token }));
    posts = cleanMedia(j.data);
    await q`UPDATE instagram_connections SET media_json = ${JSON.stringify(posts)}, media_at = now() WHERE provider_id = ${providerId}`;
  } catch (e) {
    // Keep the last good posts; a broken connection shows nothing new rather than an error on her page.
    // A dead token (190) is marked expired so the app asks her to connect again, and we stop retrying.
    if (e && e.code === 190) { try { await q`UPDATE instagram_connections SET expires_at = now() WHERE provider_id = ${providerId}`; } catch (_) {} }
  }
  return posts ? { username: c.username || '', posts } : null;
}
