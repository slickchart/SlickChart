// Which client links were OPENED, and by what (2026-12-31). Ashley's client Sandra said her texted
// links "still don't work"; her link was valid and her page loaded fine in tests, but nothing on the
// server could say whether her taps ever arrived. Now each open of a real client's link leaves one
// small row: whose link (client + provider, from the token's own row, never the request), what
// loaded (the page, or her data), and the kind of device as a short label. No token, no IP, no name.
// The founder's client-forms check reads it for one of her own clients. Kept 60 days.
import { sql } from './db.js';

let _ready = false;
async function ensure(q) {
  if (_ready) return;
  await q`CREATE TABLE IF NOT EXISTS client_link_hits (
    id bigserial PRIMARY KEY,
    client_id text NOT NULL,
    provider_id text NOT NULL,
    kind text NOT NULL,
    device text,
    at bigint NOT NULL
  )`;
  await q`CREATE INDEX IF NOT EXISTS client_link_hits_client ON client_link_hits (provider_id, client_id, at)`;
  _ready = true;
}

// A short label for the device, never the raw user agent.
export function deviceLabel(ua) {
  const s = String(ua || '');
  if (/facebookexternalhit|Facebot|Twitterbot|Slackbot|WhatsApp|TelegramBot|Discordbot|LinkedInBot|Googlebot|bingbot|Applebot|SkypeUriPreview|Pinterest|redditbot|Embedly|preview/i.test(s)) return 'link preview';
  if (/iPhone|iPad|iPod/.test(s) && /Twitter for iPhone|TikTok|Snapchat|BytedanceWebview/i.test(s) && !/Safari/.test(s)) return 'in-app browser';
  // iMessage's own link preview fetch looks like an old Safari on a Mac with no "Version/"
  if (/Macintosh/.test(s) && /AppleWebKit/.test(s) && !/Version\/|Chrome|Firefox|Edg/.test(s)) return 'link preview (Messages)';
  let m;
  if ((m = s.match(/(?:iPhone|CPU) OS (\d+)[_.](\d+)/))) {
    const app = /CriOS/.test(s) ? 'Chrome' : /FxiOS/.test(s) ? 'Firefox' : /GSA\//.test(s) ? 'Google app' : /FBAN|FBAV|Instagram/.test(s) ? 'Facebook/Instagram' : /Safari\//.test(s) ? 'Safari' : 'app view';
    return 'iPhone iOS ' + m[1] + '.' + m[2] + ' ' + app;
  }
  if ((m = s.match(/Android (\d+)/))) return 'Android ' + m[1] + (/wv\)/.test(s) ? ' app view' : /SamsungBrowser/.test(s) ? ' Samsung' : / Chrome\//.test(s) ? ' Chrome' : '');
  if (/Macintosh/.test(s)) return 'Mac ' + (/Chrome/.test(s) ? 'Chrome' : /Safari/.test(s) ? 'Safari' : 'browser');
  if (/Windows/.test(s)) return 'Windows';
  return s ? 'other' : 'unknown';
}

// Fire and forget: a hit must never slow or break the page it records.
export async function logLinkHit(client, kind, ua) {
  try {
    if (!client || !client.id || !client.provider_id) return;
    const q = sql();
    await ensure(q);
    await q`INSERT INTO client_link_hits (client_id, provider_id, kind, device, at)
      VALUES (${String(client.id)}, ${String(client.provider_id)}, ${String(kind).slice(0, 20)}, ${deviceLabel(ua).slice(0, 60)}, ${Date.now()})`;
    if (Math.random() < 0.02) await q`DELETE FROM client_link_hits WHERE at < ${Date.now() - 60 * 86400000}`;
  } catch (e) { /* never let a log break a client's page */ }
}

// One provider's own client(s), newest first. providerId must come from the server (verified session
// or the founder's env), never from the request.
export async function linkHitsFor(providerId, clientIds, limit = 40) {
  const q = sql();
  await ensure(q);
  const ids = (clientIds || []).map(String).filter(Boolean);
  if (!providerId || !ids.length) return [];
  return await q`SELECT client_id, kind, device, at FROM client_link_hits
    WHERE provider_id = ${String(providerId)} AND client_id = ANY(${ids}::text[]) ORDER BY at DESC LIMIT ${limit}`;
}
