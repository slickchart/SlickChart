// GET /api/site-photo?s=<slug>&id=<photoId> — PUBLIC. One photo she put on her public page.
// Scoped by her slug: the photo is looked up only among the photos of the provider that owns that
// slug, so a photo id from one provider can never be read through another provider's address.
// These are pictures she chose to publish; an id is random and changes when she adds a new one, so the
// answer can be cached for a long time.
import { dbEnabled } from '../lib/db.js';
import { getProviderBySlug } from '../lib/consult.js';
import { getPhoto } from '../lib/site.js';

export default async function handler(req, res) {
  const slug = String((req.query && req.query.s) || '').toLowerCase();
  const id = String((req.query && req.query.id) || '');
  if (!dbEnabled() || !/^[a-z0-9-]{3,40}$/.test(slug) || !/^[a-f0-9]{6,32}$/.test(id)) { res.status(404).end(); return; }
  try {
    const prov = await getProviderBySlug(slug);
    if (!prov) { res.status(404).end(); return; }
    const p = await getPhoto(prov.id, id);
    if (!p || !p.data) { res.status(404).end(); return; }
    res.setHeader('Content-Type', /^image\/(jpeg|png|webp)$/.test(p.mime || '') ? p.mime : 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=31536000, stale-while-revalidate=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).end(Buffer.from(p.data, 'base64'));
  } catch (e) { res.status(500).end(); }
}
