// Her full page for /book/<slug> (2026-12-15). Called by api/book-page.js when the link is opened
// without ?book=1. Returns { html, preview } when her page is on (or she is previewing it with her
// signed key), otherwise null and the booking form shows as before.
//
// ISOLATION (CLAUDE.md §0): every read is for the ONE provider book-page resolved from the slug.
import { getKVValue } from './db.js';
import { getSiteConfig, listPhotos, previewOk } from './site.js';
import { renderSite } from './site-page.js';
import { recentPosts } from './instagram.js';
import { squareServices, getHours, providerTz, openDayKeys } from './booking.js';
import { appOrigin } from './email.js';

// Her own menu with prices, for her page: Square's catalog when connected, else the menu in her app.
async function siteMenu(providerId, cfg) {
  try {
    const sq = await squareServices(providerId);
    if (sq && sq.length) return sq.map(x => ({ name: x.name, price: x.variablePrice ? '' : x.price, mins: x.mins, desc: x.desc }));
  } catch (e) {}
  try {
    const raw = await getKVValue(providerId, 'sc_service_menu');
    const a = raw ? JSON.parse(raw) : null;
    if (Array.isArray(a) && a.length) {
      const durs = {};
      (cfg && Array.isArray(cfg.services) ? cfg.services : []).forEach(s => { if (s && s.name && s.mins) durs[String(s.name).toLowerCase().trim()] = s.mins; });
      return a.filter(s => s && String(s.name || '').trim() && !s.hidden && s.kind !== 'product').slice(0, 60).map(s => ({
        name: String(s.name).trim(), price: s.price, desc: String(s.desc || s.description || '').trim(),
        mins: parseInt(s.mins || s.duration, 10) || durs[String(s.name).toLowerCase().trim()] || 0 }));
    }
  } catch (e) {}
  return [];
}

export async function sitePageFor(req, prov, brand, bookCfg, slug, previewParam) {
  const site = await getSiteConfig(prov.id);
  const preview = !!(!site.on && previewParam && previewOk(prov.id, previewParam));
  if (!site.on && !preview) return null;
  return { html: await sitePage(req, prov, brand, bookCfg, site, slug, preview), preview };
}

async function sitePage(req, prov, brand, bookCfg, site, slug, preview) {
  const origin = process.env.VERCEL_ENV === 'production' ? 'https://slickchart.app' : appOrigin(req);
  let biz = {}, profs = [];
  try { const raw = await getKVValue(prov.id, 'sc_bizinfo'); biz = raw ? (JSON.parse(raw) || {}) : {}; } catch (e) { biz = {}; }
  try { const raw = await getKVValue(prov.id, 'sc_professions'); profs = raw ? (JSON.parse(raw) || []) : []; } catch (e) { profs = []; }
  const [photos, menu, hours, tz, ig] = await Promise.all([
    listPhotos(prov.id).catch(() => []),
    siteMenu(prov.id, bookCfg),
    getHours(prov.id).catch(() => null),
    providerTz(prov.id, null).catch(() => ''),
    (site.sections || []).some(s => s.id === 'instagram' && s.on) ? recentPosts(prov.id).catch(() => null) : Promise.resolve(null)
  ]);
  // Booking is offered only when her booking link actually takes bookings (or forwards to Square).
  const canBook = bookCfg.on && (bookCfg.squareUrl || (hours && openDayKeys(hours).length));
  return renderSite({ slug, origin, brand, biz, cfg: site, photos, menu, hours, tz, profs,
    bookHref: canBook ? '/book/' + encodeURIComponent(slug) + '?book=1' : '', ig, preview });
}
