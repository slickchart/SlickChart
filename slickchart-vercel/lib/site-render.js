// Her full page for /book/<slug> (2026-12-15). Called by api/book-page.js when the link is opened
// without ?book=1. Returns { html, preview } when her page is on (or she is previewing it with her
// signed key), otherwise null and the booking form shows as before.
//
// ISOLATION (CLAUDE.md §0): every read is for the ONE provider book-page resolved from the slug.
import { getKVValue } from './db.js';
import { readBizInfo } from './biz-info.js';
import { scrubDemoCatalog } from './outbound-guard.js';
import { getSiteConfig, listPhotos, previewOk, svcSlug } from './site.js';
import { renderSite } from './site-page.js';
import { recentPosts } from './instagram.js';
import { squareServices, getHours, providerTz, openDayKeys } from './booking.js';
import { appOrigin } from './email.js';

// Her own menu with prices, for her page: Square's catalog when connected, else the menu in her app.
export async function siteMenu(providerId, cfg, withSource) {
  try {
    const sq = await squareServices(providerId);
    // Only what clients can book online. Services she keeps in Square just for invoicing ("Remaining
    // balance ...") are not bookable online and never go on her page (Ashley 2026-12-18). If Square
    // marks none as bookable online, show them all rather than an empty menu.
    const bk = (sq || []).filter(x => x && x.bookableOnline);
    const use = bk.length ? bk : sq;
    if (use && use.length) { const m = use.map(x => ({ name: x.name, price: x.variablePrice ? '' : x.price, mins: x.mins, desc: x.desc })); if (withSource) m.from = 'square'; return m; }
  } catch (e) {}
  try {
    const raw = await getKVValue(providerId, 'sc_service_menu');
    const a = raw ? JSON.parse(raw) : null;
    if (Array.isArray(a) && a.length) {
      const durs = {};
      (cfg && Array.isArray(cfg.services) ? cfg.services : []).forEach(s => { if (s && s.name && s.mins) durs[String(s.name).toLowerCase().trim()] = s.mins; });
      const out = a.filter(s => s && String(s.name || '').trim() && !s.hidden && s.kind !== 'product').slice(0, 60).map(s => ({
        name: String(s.name).trim(), price: s.price, desc: String(s.desc || s.description || '').trim(),
        mins: parseInt(s.mins || s.duration, 10) || durs[String(s.name).toLowerCase().trim()] || 0 }));
      if (withSource) { const m = out; m.from = 'app'; return m; }
      return out;
    }
  } catch (e) {}
  return [];
}

// Her products for the Shop section: the catalog her app publishes for her clients (sc_shop_catalog,
// built by _buildShopCatalog: only products she has switched on, and only http(s) pictures). Her
// client discount codes are NOT shown here: those are for her clients, not the whole internet.
export function shopItems(raw) {
  let a; try { a = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { a = null; }
  if (!Array.isArray(a)) return [];
  a = scrubDemoCatalog(a);   // never the sample products' demo links (2026-12-18)
  const https = u => (/^https:\/\//i.test(String(u || '')) && String(u).length <= 2000) ? String(u) : '';
  const out = [], seen = new Set();
  for (const p of a) {
    if (!p || typeof p !== 'object') continue;
    const name = String(p.name || '').trim().slice(0, 120); if (!name) continue;
    const k = name.toLowerCase(); if (seen.has(k)) continue;
    const site = https(p.site), url = https(p.url), amazon = https(p.amazon);
    const inOffice = !!p.inOffice;
    if (!site && !url && !amazon && !inOffice) continue;     // no way to get it: leave it off
    seen.add(k);
    out.push({ name, brand: String(p.brand || '').trim().slice(0, 80), price: String(p.price == null ? '' : p.price).trim().slice(0, 20),
      image: https(p.image), icon: String(p.icon || '').slice(0, 8), site, url, amazon, inOffice });
    if (out.length >= 48) break;
  }
  return out;
}

export async function sitePageFor(req, prov, brand, bookCfg, slug, previewParam, svc) {
  const site = await getSiteConfig(prov.id);
  const preview = !!(!site.on && previewParam && previewOk(prov.id, previewParam));
  if (!site.on && !preview) return null;
  const html = await sitePage(req, prov, brand, bookCfg, site, slug, preview, svc || '');
  if (html == null) return { missing: true, preview };
  return { html, preview };
}

async function sitePage(req, prov, brand, bookCfg, site, slug, preview, svc) {
  const origin = process.env.VERCEL_ENV === 'production' ? 'https://slickchart.app' : appOrigin(req);
  let biz = {}, profs = [];
  try { biz = await readBizInfo(prov.id, getKVValue); } catch (e) { biz = {}; }
  try { const raw = await getKVValue(prov.id, 'sc_professions'); profs = raw ? (JSON.parse(raw) || []) : []; } catch (e) { profs = []; }
  const wantShop = !svc && (site.sections || []).some(s => s.id === 'shop' && s.on);
  const [photos, menu, hours, tz, ig, shopRaw] = await Promise.all([
    listPhotos(prov.id).catch(() => []),
    siteMenu(prov.id, bookCfg),
    getHours(prov.id).catch(() => null),
    providerTz(prov.id, null).catch(() => ''),
    !svc && (site.sections || []).some(s => s.id === 'instagram' && s.on) ? recentPosts(prov.id).catch(() => null) : Promise.resolve(null),
    wantShop ? getKVValue(prov.id, 'sc_shop_catalog').catch(() => null) : Promise.resolve(null)
  ]);
  // One service's page: it must be on HER menu right now, matched by its address part.
  let svcItem = null;
  if (svc) { svcItem = (menu || []).find(m => m && m.name && svcSlug(m.name) === svc) || null; if (!svcItem) return null; }
  // Booking is offered only when her booking link actually takes bookings (or forwards to Square).
  const canBook = bookCfg.on && (bookCfg.squareUrl || (hours && openDayKeys(hours).length));
  return renderSite({ slug, origin, brand, biz, cfg: site, photos, menu, hours, tz, profs,
    bookHref: canBook ? '/book/' + encodeURIComponent(slug) + '?book=1' : '', ig, preview,
    shop: wantShop ? shopItems(shopRaw) : [], svcItem, svcKey: svc || '' });
}
