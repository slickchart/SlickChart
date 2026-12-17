// A provider's public page (2026-12-15): the fuller landing page that her booking link opens when
// she turns it on. Her design, about, portfolio, reviews and which sections show.
//
// NOT a synced sc_* key on purpose. The app reads and writes it through /api/site, so it never rides
// Cloud.pull / the merges (CLAUDE.md §0.6-0.9) and two devices simply see the server's copy.
//
// ISOLATION (CLAUDE.md §0): every statement here is keyed by the providerId the CALLER resolved,
// either from the verified session (api/site.js) or from her public slug (the public page). Nothing
// here accepts an id from a request on its own.
import crypto from 'crypto';
import { sql } from './db.js';
import { TEMPLATES, DEFAULT_TEMPLATE } from './site-templates.js';

export const SECTION_IDS = ['about', 'menu', 'portfolio', 'instagram', 'reviews', 'hours', 'policies', 'contact', 'faq'];
// The order a NEW page starts in (2026-12-17 board review): prices first (the #1 reason a client picks a
// new provider), then her work, then proof, then the rest. Instagram last: it sends the visitor away.
export const DEFAULT_ORDER = ['menu', 'portfolio', 'reviews', 'about', 'policies', 'hours', 'faq', 'contact', 'instagram'];
export const SECTION_LABELS = { about: 'About me', menu: 'Service menu', portfolio: 'Portfolio', instagram: 'Instagram feed', reviews: 'Reviews', hours: 'Hours & location', policies: 'Policies', contact: 'Contact', faq: 'Questions (FAQ)' };
export const MAX_FAQ = 8;
export const MAX_PHOTOS = 40;
export const MAX_PHOTO_CHARS = 1600000;   // a data URL; the app sends ~1600px JPEGs well under this
export const MAX_REVIEWS = 30;

let _ready = false;
export async function ensureSiteSchema() {
  if (_ready) return;
  const q = sql();
  await q`CREATE TABLE IF NOT EXISTS provider_sites (
    provider_id text PRIMARY KEY,
    config text,
    updated_at timestamptz DEFAULT now()
  )`;
  // Its own column so the public sitemap lists published pages without reading anyone's settings.
  await q`ALTER TABLE provider_sites ADD COLUMN IF NOT EXISTS published boolean DEFAULT false`;
  // False while her page is still nearly empty: the page says noindex and the sitemap leaves it out.
  await q`ALTER TABLE provider_sites ADD COLUMN IF NOT EXISTS indexable boolean DEFAULT true`;
  await q`CREATE TABLE IF NOT EXISTS site_photos (
    provider_id text NOT NULL,
    id text NOT NULL,
    mime text,
    data text,
    w integer,
    h integer,
    caption text,
    created_at timestamptz DEFAULT now(),
    PRIMARY KEY (provider_id, id)
  )`;
  await q`CREATE TABLE IF NOT EXISTS instagram_connections (
    provider_id text PRIMARY KEY,
    ig_user_id text,
    username text,
    token_enc text,
    expires_at timestamptz,
    refreshed_at timestamptz,
    media_json text,
    media_at timestamptz,
    updated_at timestamptz DEFAULT now()
  )`;
  _ready = true;
}

const str = (v, n) => String(v == null ? '' : v).replace(/\u0000/g, '').slice(0, n).trim();
// The same rule the page uses for its robots tag (lib/site-page.js): almost no words and few photos.
export function isThin(cfg) {
  const about = String((cfg && cfg.about) || '').replace(/\[[^\]\n]{2,}\]/g, '').trim();
  return about.length < 120 && ((cfg && cfg.portfolio) || []).length < 3;
}
const photoId = v => (/^[a-z0-9]{6,32}$/i.test(String(v || '')) ? String(v) : '');

export function defaultConfig() {
  return {
    on: false, template: DEFAULT_TEMPLATE, useBrand: false,
    headline: '', about: '', policies: '', offer: '',
    sections: DEFAULT_ORDER.map(id => ({ id, on: true })),   // an empty section never shows
    coverId: '', aboutPhotoId: '', portfolio: [], reviews: [], faq: [], popular: [], pol: null,
    showPrices: true, showPhone: false, showEmail: false, showAddress: true
  };
}

// Whatever the app sends, only these fields, these types, these lengths survive.
export function cleanConfig(c) {
  const d = defaultConfig();
  c = (c && typeof c === 'object') ? c : {};
  const out = {
    on: !!c.on,
    template: TEMPLATES.some(t => t.id === c.template) ? c.template : d.template,
    useBrand: !!c.useBrand,
    headline: str(c.headline, 140),
    about: str(c.about, 2500),
    policies: str(c.policies, 2500),
    offer: str(c.offer, 160),
    coverId: photoId(c.coverId),
    aboutPhotoId: photoId(c.aboutPhotoId),
    showPrices: c.showPrices !== false,
    showPhone: !!c.showPhone,
    showEmail: !!c.showEmail,
    showAddress: c.showAddress !== false
  };
  // Sections: her order, each once, any she does not know about yet added at the end (switched off
  // for a section added after she set hers up, so nothing appears on her page she did not choose).
  const seen = new Set(), secs = [];
  (Array.isArray(c.sections) ? c.sections : []).forEach(s => {
    const id = s && s.id;
    if (SECTION_IDS.includes(id) && !seen.has(id)) { seen.add(id); secs.push({ id, on: !!s.on }); }
  });
  const fresh = !secs.length;
  DEFAULT_ORDER.forEach(id => { if (!seen.has(id)) secs.push({ id, on: fresh ? d.sections.find(x => x.id === id).on : false }); });
  out.sections = secs;
  const pf = [];
  (Array.isArray(c.portfolio) ? c.portfolio : []).forEach(id => { id = photoId(id); if (id && !pf.includes(id)) pf.push(id); });
  out.portfolio = pf.slice(0, MAX_PHOTOS);
  out.reviews = (Array.isArray(c.reviews) ? c.reviews : []).map(r => {
    if (!r || typeof r !== 'object') return null;
    const text = str(r.text, 700); if (!text) return null;
    const stars = Math.max(0, Math.min(5, parseInt(r.stars, 10) || 0));
    return { id: /^[a-z0-9_-]{4,40}$/i.test(String(r.id || '')) ? String(r.id) : ('r' + crypto.randomBytes(5).toString('hex')), name: str(r.name, 60), svc: str(r.svc, 60), text, stars };
  }).filter(Boolean).slice(0, MAX_REVIEWS);
  out.faq = (Array.isArray(c.faq) ? c.faq : []).map(f => {
    if (!f || typeof f !== 'object') return null;
    const q = str(f.q, 160), a = str(f.a, 900);
    return q && a ? { q, a } : null;
  }).filter(Boolean).slice(0, MAX_FAQ);
  const pop = [];
  (Array.isArray(c.popular) ? c.popular : []).forEach(n => { n = str(n, 120); if (n && !pop.includes(n)) pop.push(n); });
  out.popular = pop.slice(0, 3);
  // Her policy choices (the builder's numbers), kept so the builder reopens with what she picked.
  const pol = c.pol && typeof c.pol === 'object' ? c.pol : null;
  out.pol = pol ? {
    notice: Math.max(0, Math.min(168, parseInt(pol.notice, 10) || 0)),
    fee: str(pol.fee, 30), deposit: str(pol.deposit, 30),
    late: Math.max(0, Math.min(60, parseInt(pol.late, 10) || 0)),
    patch: !!pol.patch, minors: !!pol.minors, sick: !!pol.sick
  } : null;
  return out;
}

export async function getSiteConfig(providerId) {
  if (!providerId) return defaultConfig();
  await ensureSiteSchema();
  const q = sql();
  const rows = await q`SELECT config FROM provider_sites WHERE provider_id = ${providerId}`;
  if (!rows[0] || !rows[0].config) return defaultConfig();
  try { return cleanConfig(JSON.parse(rows[0].config)); } catch (e) { return defaultConfig(); }
}

export async function saveSiteConfig(providerId, cfg) {
  if (!providerId) throw new Error('no provider');
  await ensureSiteSchema();
  const clean = cleanConfig(cfg);
  // Only photos that are hers survive in the config: an id she does not own is dropped, so a crafted
  // save can never put another provider's picture on her page.
  const own = new Set((await listPhotos(providerId)).map(p => p.id));
  clean.portfolio = clean.portfolio.filter(id => own.has(id));
  if (clean.coverId && !own.has(clean.coverId)) clean.coverId = '';
  if (clean.aboutPhotoId && !own.has(clean.aboutPhotoId)) clean.aboutPhotoId = '';
  const q = sql();
  const v = JSON.stringify(clean);
  const idx = !isThin(clean);
  await q`INSERT INTO provider_sites (provider_id, config, published, indexable, updated_at) VALUES (${providerId}, ${v}, ${clean.on}, ${idx}, now())
    ON CONFLICT (provider_id) DO UPDATE SET config = ${v}, published = ${clean.on}, indexable = ${idx}, updated_at = now()`;
  return clean;
}

export async function listPhotos(providerId) {
  await ensureSiteSchema();
  const q = sql();
  const rows = await q`SELECT id, w, h, caption, created_at FROM site_photos WHERE provider_id = ${providerId} ORDER BY created_at`;
  return rows.map(r => ({ id: r.id, w: r.w || 0, h: r.h || 0, caption: r.caption || '' }));
}

// dataUrl: data:image/jpeg|png|webp;base64,...  Returns {id} or {error}.
export async function addPhoto(providerId, dataUrl, w, h, caption) {
  await ensureSiteSchema();
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return { error: 'That photo could not be read. Try a JPG or PNG.' };
  if (dataUrl.length > MAX_PHOTO_CHARS) return { error: 'That photo is too large.' };
  const q = sql();
  const n = await q`SELECT count(*)::int AS n FROM site_photos WHERE provider_id = ${providerId}`;
  if ((n[0] && n[0].n) >= MAX_PHOTOS) return { error: 'You can keep up to ' + MAX_PHOTOS + ' photos. Remove one to add another.' };
  const id = crypto.randomBytes(9).toString('hex');
  await q`INSERT INTO site_photos (provider_id, id, mime, data, w, h, caption)
    VALUES (${providerId}, ${id}, ${m[1]}, ${m[2]}, ${Math.max(0, parseInt(w, 10) || 0)}, ${Math.max(0, parseInt(h, 10) || 0)}, ${str(caption, 140)})`;
  return { id };
}

export async function deletePhoto(providerId, id) {
  await ensureSiteSchema();
  const q = sql();
  await q`DELETE FROM site_photos WHERE provider_id = ${providerId} AND id = ${String(id || '')}`;
}

export async function getPhoto(providerId, id) {
  await ensureSiteSchema();
  const q = sql();
  const rows = await q`SELECT mime, data FROM site_photos WHERE provider_id = ${providerId} AND id = ${String(id || '')}`;
  return rows[0] || null;
}

// A short-lived signed key that lets HER open her page before she switches it on. Signed with the
// server secret and bound to her provider id, so it previews her page and no one else's.
export function previewKey(providerId, ttlSec) {
  const s = process.env.SESSION_SECRET || '';
  if (!s || !providerId) return '';
  const exp = Math.floor(Date.now() / 1000) + (ttlSec || 3600);
  const sig = crypto.createHmac('sha256', s).update('site-preview|' + providerId + '|' + exp).digest('base64url').slice(0, 32);
  return exp + '.' + sig;
}
export function previewOk(providerId, key) {
  const s = process.env.SESSION_SECRET || '';
  const m = /^(\d{9,11})\.([A-Za-z0-9_-]{32})$/.exec(String(key || ''));
  if (!s || !providerId || !m) return false;
  if (parseInt(m[1], 10) < Math.floor(Date.now() / 1000)) return false;
  const want = crypto.createHmac('sha256', s).update('site-preview|' + providerId + '|' + m[1]).digest('base64url').slice(0, 32);
  const a = Buffer.from(m[2]), b = Buffer.from(want);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Published pages for the public sitemap: slug and last change only, never anyone's settings.
export async function publishedSlugs() {
  await ensureSiteSchema();
  const q = sql();
  const rows = await q`SELECT p.consult_slug AS slug, s.updated_at FROM provider_sites s JOIN providers p ON p.id = s.provider_id
    WHERE s.published = true AND COALESCE(s.indexable, true) AND p.consult_slug IS NOT NULL ORDER BY s.updated_at DESC LIMIT 5000`;
  return rows.map(r => ({ slug: r.slug, at: r.updated_at }));
}
