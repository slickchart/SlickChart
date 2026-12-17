// GET /sites-sitemap.xml — PUBLIC. The provider pages that are switched on (and their service pages
// that qualify), so Google finds them.
// Lists only the public address of a published page (her slug) and when it last changed. It reads no
// one's settings or data; provider_sites.published exists so this never has to.
import { dbEnabled } from '../lib/db.js';
import { publishedSlugs } from '../lib/site.js';

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  let rows = [];
  try { if (dbEnabled()) rows = await publishedSlugs(); } catch (e) { rows = []; }
  const x = s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
  // Her page, then each of her service pages that has her own words and a photo (lib/site.js svcIndexable).
  const body = rows.filter(r => /^[a-z0-9-]{3,40}$/.test(r.slug || '')).map(r => {
    const lm = r.at ? `<lastmod>${new Date(r.at).toISOString().slice(0, 10)}</lastmod>` : '';
    return `<url><loc>https://slickchart.app/book/${x(r.slug)}</loc>${lm}</url>` +
      (r.svc || []).map(k => `<url><loc>https://slickchart.app/book/${x(r.slug)}/${x(k)}</loc>${lm}</url>`).join('');
  }).join('');
  res.status(200).end(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`);
}
