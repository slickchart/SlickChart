// Pure helpers for a provider's service pages and review link (2026-12-17). No database here, so the
// page renderer (lib/site-page.js) and the app's tests can use them without a connection.
export const SVC_MIN_CHARS = 250;

// The address part for one service: "Brow Lamination & Tint" -> "brow-lamination-and-tint".
// The app has the same function (_siteSvcSlug in slickchart.html); keep the two the same.
export function svcSlug(name) {
  return String(name || '').toLowerCase().replace(/&/g, ' and ').replace(/\+/g, ' plus ')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
}
const _nb = t => String(t || '').replace(/\[[^\]\n]{2,}\]/g, '').replace(/\s+/g, ' ').trim();
// Same rule everywhere (page robots tag, sitemap): her words + one tagged photo.
export function svcIndexable(cfg, slug, photos) {
  const t = _nb(cfg && cfg.svc && cfg.svc[slug]);
  if (t.length < SVC_MIN_CHARS) return false;
  return (photos || []).some(p => p && p.caption && svcSlug(p.caption) === slug);
}

// Asking clients for a Google review after a visit (2026-12-17). Only Google's own addresses: Google
// lets a business ask every client for a review (no reward, no asking only the happy ones), while
// other sites (Yelp) do not allow asking at all.
export function isGoogleReviewLink(u) {
  let x; try { x = new URL(String(u || '').trim()); } catch (e) { return false; }
  if (x.protocol !== 'https:') return false;
  const h = x.hostname.toLowerCase();
  return h === 'g.page' || h === 'goo.gl' || h === 'maps.app.goo.gl' || h === 'g.co' ||
    /^(www\.|search\.|maps\.|business\.)?google\.[a-z.]{2,6}$/.test(h);
}
