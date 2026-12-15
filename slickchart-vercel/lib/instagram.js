// Her Instagram posts on her public page (2026-12-15).
//
// Instagram API with Instagram Login (the Basic Display API it replaced was shut down Dec 2024).
// Works with Instagram professional accounts (Business or Creator). Docs read 2026-12-15:
//   authorize  https://www.instagram.com/oauth/authorize  scope=instagram_business_basic
//              "the redirect ends in #_ ... strip it before exchanging"
//   code       POST https://api.instagram.com/oauth/access_token -> {data:[{access_token,user_id}]}
//   long-lived GET https://graph.instagram.com/access_token?grant_type=ig_exchange_token (about 60 days)
//   refresh    GET https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token
//              "the token is at least 24 hours old ... has not expired"
//   media      GET https://graph.instagram.com/<v>/me/media   media_url is optional, fall back to
//              thumbnail_url / permalink.
//
// ISOLATION (CLAUDE.md §0): one row per provider, keyed by the provider id the caller resolved from
// the verified session (connect/disconnect) or from the signed OAuth state (callback) or her public
// slug (reading her posts for her page). The token is encrypted at rest like Square's (lib/crypto.js)
// and never leaves the server. Nothing here can reach another provider's connection.
import { sql } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import { ensureSiteSchema } from './site.js';

const GRAPH = 'https://graph.instagram.com/v21.0';
const MEDIA_TTL_MS = 3 * 3600 * 1000;           // re-read her posts at most every 3 hours
const REFRESH_WITHIN_MS = 15 * 24 * 3600 * 1000; // refresh the token when fewer than 15 days are left

export function igConfig() {
  return { appId: process.env.INSTAGRAM_APP_ID || '', appSecret: process.env.INSTAGRAM_APP_SECRET || '' };
}
export function igEnabled() { const c = igConfig(); return !!(c.appId && c.appSecret); }
// Pinned to the live origin, like Square's: Meta only accepts the exact address registered in the app.
export function igRedirectUri() { return (process.env.INSTAGRAM_REDIRECT_URI || 'https://slickchart.app/api/instagram-callback'); }

export function authorizeUrl(state) {
  const c = igConfig();
  const p = new URLSearchParams({ client_id: c.appId, redirect_uri: igRedirectUri(), response_type: 'code', scope: 'instagram_business_basic', state, enable_fb_login: 'false' });
  return 'https://www.instagram.com/oauth/authorize?' + p.toString();
}

async function jget(url) {
  const r = await fetch(url);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error || j.error_message) { const e = new Error((j.error && j.error.message) || j.error_message || ('instagram ' + r.status)); e.status = r.status; throw e; }
  return j;
}

export async function exchangeCode(code) {
  const c = igConfig();
  code = String(code || '').replace(/#_$/, '');
  const body = new URLSearchParams({ client_id: c.appId, client_secret: c.appSecret, grant_type: 'authorization_code', redirect_uri: igRedirectUri(), code });
  const r = await fetch('https://api.instagram.com/oauth/access_token', { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  const j = await r.json().catch(() => ({}));
  const row = (j && Array.isArray(j.data) && j.data[0]) || j;   // the docs show {data:[...]}; older answers were flat
  if (!r.ok || !row || !row.access_token) throw new Error((j && (j.error_message || (j.error && j.error.message))) || 'exchange_failed');
  const short = row.access_token;
  const ll = await jget('https://graph.instagram.com/access_token?' + new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: c.appSecret, access_token: short }));
  const me = await jget(GRAPH + '/me?' + new URLSearchParams({ fields: 'user_id,username', access_token: ll.access_token }));
  return { token: ll.access_token, expiresIn: parseInt(ll.expires_in, 10) || 5184000, igUserId: String(me.user_id || row.user_id || ''), username: String(me.username || '') };
}

export async function storeConnection(providerId, t) {
  await ensureSiteSchema();
  const q = sql();
  const exp = new Date(Date.now() + t.expiresIn * 1000).toISOString();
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
  const q = sql();
  try {
    const left = c.expires_at ? new Date(c.expires_at).getTime() - Date.now() : 0;
    const age = c.refreshed_at ? Date.now() - new Date(c.refreshed_at).getTime() : Infinity;
    if (left > 0 && left < REFRESH_WITHIN_MS && age > 24 * 3600 * 1000) {
      const r = await jget('https://graph.instagram.com/refresh_access_token?' + new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: token }));
      if (r.access_token) {
        token = r.access_token;
        const exp = new Date(Date.now() + (parseInt(r.expires_in, 10) || 5184000) * 1000).toISOString();
        await q`UPDATE instagram_connections SET token_enc = ${encrypt(token)}, expires_at = ${exp}, refreshed_at = now() WHERE provider_id = ${providerId}`;
      }
    }
    const j = await jget(GRAPH + '/me/media?' + new URLSearchParams({ fields: 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp', limit: '12', access_token: token }));
    posts = cleanMedia(j.data);
    await q`UPDATE instagram_connections SET media_json = ${JSON.stringify(posts)}, media_at = now() WHERE provider_id = ${providerId}`;
  } catch (e) {
    // Keep the last good posts; a broken connection shows nothing new rather than an error on her page.
  }
  return posts ? { username: c.username || '', posts } : null;
}
