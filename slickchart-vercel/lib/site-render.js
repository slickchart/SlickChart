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
export { buyWays } from './site-page.js';
import { recentPosts } from './instagram.js';
import { googleReviews } from './gbp.js';
import { getConnection } from './square.js';
async function squareReady(pid) { try { const c = await getConnection(pid); return !!(c && c.token); } catch (e) { return false; } }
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
  // Her store links are often saved without the https:// (the app keeps her shop as "www.her-site.com/s/shop",
  // and her clients' Shop adds it when opening). A bare web address gets https://; anything else is dropped.
  const https = u => { let v = String(u || '').trim(); if (/^http:\/\//i.test(v)) v = 'https://' + v.slice(7);
    else if (!/^https:\/\//i.test(v) && /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/[^\s]*)?$/i.test(v)) v = 'https://' + v;
    return (/^https:\/\/[^\s"'<>]+$/i.test(v) && v.length <= 2000) ? v : ''; };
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

// The way a visitor books from her website, best first:
//   form    her SlickChart booking link is on (it forwards to her Square page when she set one)
//   square  her own Square booking page, saved in Booking link, even while the link itself is off
//   call / text / email  her phone or email, ONLY when she chose to show it on the page
//   none    no way in: the editor says so at the top until it is fixed
export function bookPath(slug, bookCfg, hours, site, biz) {
  const internal = '/book/' + encodeURIComponent(slug) + '?book=1';
  if (bookCfg && bookCfg.on && (bookCfg.squareUrl || (hours && openDayKeys(hours).length))) return { how: 'form', href: internal, ext: false };
  if (bookCfg && bookCfg.squareUrl) return { how: 'square', href: bookCfg.squareUrl, ext: true };
  const tel = site && site.showPhone ? String((biz && biz.phone) || '').replace(/[^\d+]/g, '') : '';
  if (tel.replace(/\D/g, '').length >= 7) return { how: 'call', href: 'tel:' + tel, ext: true };
  const em = site && site.showEmail ? String((biz && biz.email) || '').trim() : '';
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return { how: 'email', href: 'mailto:' + em + '?subject=' + encodeURIComponent('Booking request'), ext: true };
  return { how: 'none', href: '', ext: false };
}

export async function sitePageFor(req, prov, brand, bookCfg, slug, previewParam, svc) {
  const site = await getSiteConfig(prov.id);
  const preview = !!(!site.on && previewParam && previewOk(prov.id, previewParam));
  if (!site.on && !preview) return null;
  const html = await sitePage(req, prov, brand, bookCfg, site, slug, preview, svc || '', preview ? String(previewParam) : '');
  if (html == null) return { missing: true, preview };
  return { html, preview };
}

async function sitePage(req, prov, brand, bookCfg, site, slug, preview, svc, pvKey) {
  const origin = process.env.VERCEL_ENV === 'production' ? 'https://slickchart.app' : appOrigin(req);
  let biz = {}, profs = [];
  try { biz = await readBizInfo(prov.id, getKVValue); } catch (e) { biz = {}; }
  try { const raw = await getKVValue(prov.id, 'sc_professions'); profs = raw ? (JSON.parse(raw) || []) : []; } catch (e) { profs = []; }
  const wantShop = !svc && (site.sections || []).some(s => s.id === 'shop' && s.on);
  const [photos, menu, hours, tz, ig, shopRaw, gr, sqOk] = await Promise.all([
    listPhotos(prov.id).catch(() => []),
    siteMenu(prov.id, bookCfg),
    getHours(prov.id).catch(() => null),
    providerTz(prov.id, null).catch(() => ''),
    !svc && (site.sections || []).some(s => s.id === 'instagram' && s.on) ? recentPosts(prov.id).catch(() => null) : Promise.resolve(null),
    wantShop ? getKVValue(prov.id, 'sc_shop_catalog').catch(() => null) : Promise.resolve(null),
    // Her live Google reviews (lib/gbp.js), on the home page only, when her Reviews section is on.
    !svc && (site.sections || []).some(s => s.id === 'reviews' && s.on) ? googleReviews(prov.id).catch(() => null) : Promise.resolve(null),
    // Buy now needs HER own Square (lib/site-buy.js); no Square = no Buy now, never anyone else's.
    wantShop && site.pay && site.pay.on !== false ? squareReady(prov.id).catch(() => false) : Promise.resolve(false)
  ]);
  // One service's page: it must be on HER menu right now, matched by its address part.
  let svcItem = null;
  if (svc) { svcItem = (menu || []).find(m => m && m.name && svcSlug(m.name) === svc) || null; if (!svcItem) return null; }
  // How a visitor books (2026-12-18, Ashley: "generating bookings and revenue" is the main job of this
  // page, and hers had NO Book button at all because her booking link was off). bookPath() is the one
  // answer, shared with the editor (api/site.js) so the app can warn her when there is no way in.
  const bp = bookPath(slug, bookCfg, hours, site, biz);
  let amzStore = '';
  if (wantShop) { try { const a = JSON.parse(await getKVValue(prov.id, 'sc_amazon_assoc') || 'null'); amzStore = a && /^https:\/\/(www\.)?(amazon\.com|amzn\.to)\//i.test(String(a.store || '')) ? String(a.store) : ''; } catch (e) { amzStore = ''; } }
  return renderSite({ slug, origin, brand, biz, cfg: site, photos, menu, hours, tz, profs,
    bookHref: bp.href, bookExt: bp.ext, bookHow: bp.how, ig, gr, preview,
    shop: wantShop ? shopItems(shopRaw) : [], amzStore, svcItem, svcKey: svc || '',
    pay: sqOk ? { slug, pv: pvKey || '', ship: !!(site.pay && site.pay.ship) } : null,
    buyNote: (() => { const q = (req && req.query) || {}; if (String(q.bought || '') === '1') return 'bought'; const w = String(q.buy || ''); return /^(busy|off|gone|noprice|nosquare|square|down)$/.test(w) ? w : ''; })() });
}
