// PUBLIC (no auth): "Buy now" on a provider's website, /book/<slug> (2026-12-28).
//   POST  s=<slug> p=<product name> [pv=<her preview key>]   (a plain HTML form, so it works without JS)
//   -> 303 to her Square checkout page for that product, or 303 back to her website with ?buy=<reason>#shop
//
// POST only, never GET: a link that made a checkout would be followed by every crawler and fill her
// Square with checkouts nobody started.
//
// ISOLATION (CLAUDE.md §0): the provider comes from the SLUG only. The product must be in HER saved
// shop catalog and its price is read from there; the request cannot set a price, a provider, a token or
// a redirect. Her own Square connection only (lib/site-buy.js); without one there is no Buy now at all.
import crypto from 'crypto';
import { dbEnabled } from '../lib/db.js';
import { getProviderBySlug } from '../lib/consult.js';
import { getSiteConfig, previewOk } from '../lib/site.js';
import { findProduct, buyLink } from '../lib/site-buy.js';
import { readBizInfo } from '../lib/biz-info.js';
import { getKVValue } from '../lib/db.js';

const _hits = new Map();
function burstOk(key, limit, windowMs) {
  const now = Date.now();
  const arr = (_hits.get(key) || []).filter(t => now - t < windowMs);
  if (arr.length >= limit) { _hits.set(key, arr); return false; }
  arr.push(now); _hits.set(key, arr);
  if (_hits.size > 5000) { for (const k of _hits.keys()) { if (k !== key) _hits.delete(k); if (_hits.size <= 4000) break; } }
  return true;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }
  const b = (req.body && typeof req.body === 'object') ? req.body : {};
  const slug = String(b.s || '').toLowerCase();
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) { res.status(400).send('Not found'); return; }
  const origin = 'https://slickchart.app';
  const pv = /^[0-9]{9,11}\.[A-Za-z0-9_-]{32}$/.test(String(b.pv || '')) ? String(b.pv) : '';
  const home = origin + '/book/' + encodeURIComponent(slug) + (pv ? '?preview=' + encodeURIComponent(pv) : '');
  const back = (why) => { res.statusCode = 303; res.setHeader('Location', home + (pv ? '&' : '?') + 'buy=' + why + '#shop'); res.end(); };
  if (!dbEnabled()) { back('down'); return; }
  const ip = String(req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || '').trim() || 'ip';
  if (!burstOk('ip:' + ip, 20, 10 * 60 * 1000) || !burstOk('slug:' + slug, 300, 60 * 60 * 1000)) { back('busy'); return; }
  try {
    const prov = await getProviderBySlug(slug);
    if (!prov) { res.status(404).send('Not found'); return; }
    const cfg = await getSiteConfig(prov.id);
    // Her website must be on, or it is her opening her own preview (signed for her provider id).
    if (!cfg.on && !(pv && previewOk(prov.id, pv))) { back('off'); return; }
    if (!cfg.pay || cfg.pay.on === false) { back('off'); return; }
    const product = await findProduct(prov.id, String(b.p || '').slice(0, 120));
    if (!product) { back('gone'); return; }
    let bizName = ''; try { bizName = String((await readBizInfo(prov.id, getKVValue)).name || '').slice(0, 80); } catch (e) {}
    // Same visitor, same product, same 10 minutes: Square hands back the same checkout (idempotency).
    const seed = crypto.createHash('sha256').update(ip + '|' + Math.floor(Date.now() / 600000)).digest('hex');
    const r = await buyLink(prov.id, product, { pay: cfg.pay, back: origin + '/book/' + encodeURIComponent(slug) + '?bought=1#shop', bizName, idemSeed: seed });
    if (r.url) { res.statusCode = 303; res.setHeader('Location', r.url); res.end(); return; }
    try { console.warn('[site-buy]', r.error); } catch (e) {}
    back(r.error === 'noprice' ? 'noprice' : r.error === 'nosquare' ? 'nosquare' : 'square');
  } catch (e) {
    try { console.error('[site-buy]', e && e.message); } catch (_) {}
    back('square');
  }
}
