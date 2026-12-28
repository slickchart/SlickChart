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

export const SECTION_IDS = ['about', 'menu', 'portfolio', 'instagram', 'reviews', 'hours', 'policies', 'contact', 'faq', 'shop'];
// The order a NEW page starts in (2026-12-17 board review): prices first (the #1 reason a client picks a
// new provider), then her work, then proof, then the rest. Instagram last: it sends the visitor away.
// The shop (2026-12-17) sits after About: proof first, then what she sells, then the practical parts.
export const DEFAULT_ORDER = ['menu', 'portfolio', 'reviews', 'about', 'shop', 'policies', 'hours', 'faq', 'contact', 'instagram'];
export const SECTION_LABELS = { about: 'About me', menu: 'Service menu', portfolio: 'Portfolio', instagram: 'Instagram feed', reviews: 'Reviews', hours: 'Hours & location', policies: 'Policies', contact: 'Contact', faq: 'Questions (FAQ)', shop: 'Shop (your products)' };
export const MAX_FAQ = 8;
export const MAX_PHOTOS = 40;
export const MAX_PHOTO_CHARS = 1600000;   // a data URL; the app sends ~1600px JPEGs well under this
export const MAX_REVIEWS = 30;
export const MAX_SVC_PAGES = 60;
// A service gets its own page in Google only with HER words about it (this many characters, not
// counting [brackets]) AND at least one photo she tagged with it. Fewer, and the page still opens
// (she can share it) but says noindex: a page that only repeats the menu row is thin, and the same
// template for every provider's every service is what Google calls scaled content (board, 2026-12-17).
export { SVC_MIN_CHARS, svcSlug, svcIndexable, isGoogleReviewLink } from './site-svc.js';
import { svcIndexable, isGoogleReviewLink } from './site-svc.js';

// Starting values only (CLAUDE.md §1f): every one of them is hers to change in the app.
export const RR_DEFAULTS = { on: false, link: '', delayH: 3, repeatDays: 0, email: true, app: true, msg: '', onAt: 0 };
export const RR_DELAYS = [1, 2, 3, 6, 12, 24, 48, 72];
export const RR_REPEATS = [0, 90, 180, 365];
// Words that would turn a request into an offer for a review (Google: no incentives, no steering).
export const RR_BANNED = /(\bdiscount|\bcoupon|% ?off\b|\$\s?\d+\s?off\b|\bgiveaway|\braffle|enter to win|\bgift card|\breward|in exchange|\b5[- ]?stars?\b|\bfive[- ]?stars?\b)/i;
export function cleanRR(r) {
  r = (r && typeof r === 'object') ? r : {};
  const d = RR_DEFAULTS;
  const link = isGoogleReviewLink(r.link) ? String(r.link).trim().slice(0, 400) : '';
  const delayH = Math.max(1, Math.min(168, parseInt(r.delayH, 10) || d.delayH));
  const rp = parseInt(r.repeatDays, 10);
  const repeatDays = isNaN(rp) ? d.repeatDays : Math.max(0, Math.min(730, rp));
  let msg = String(r.msg == null ? '' : r.msg).replace(/\u0000/g, '').slice(0, 400).trim();
  if (RR_BANNED.test(msg)) msg = '';
  return { on: !!r.on && !!link, link, delayH, repeatDays, email: r.email !== false, app: r.app !== false, msg, onAt: Math.max(0, Number(r.onAt) || 0) };
}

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
  // Her service pages that qualify for Google (JSON array of slugs), for the sitemap; and whether she
  // asks clients for reviews, so the cron finds who to look at without reading anyone's settings.
  await q`ALTER TABLE provider_sites ADD COLUMN IF NOT EXISTS svc_pages text`;
  await q`ALTER TABLE provider_sites ADD COLUMN IF NOT EXISTS rr_on boolean DEFAULT false`;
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
  // Her Google Business Profile, for her live Google reviews (lib/gbp.js, 2026-12-19).
  await q`CREATE TABLE IF NOT EXISTS gbp_connections (
    provider_id text PRIMARY KEY,
    refresh_enc text,
    email text,
    locations_json text,
    location text,
    title text,
    maps_uri text,
    reviews_json text,
    reviews_at timestamptz,
    status text,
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

// "Buy now" on her website (2026-12-28, Ashley: "make sure that clients can purchase from their site").
// on: show Buy now (needs her own Square). ship: also let clients have it shipped. fee: her shipping
// charge in dollars ('' = free). Starting values she can change on Your website > Shop.
export const PAY_DEFAULTS = { on: true, ship: false, fee: '' };
export function cleanPay(p) {
  p = (p && typeof p === 'object') ? p : {};
  const f = String(p.fee == null ? '' : p.fee).replace(/[^0-9.]/g, '');
  const n = parseFloat(f);
  return { on: p.on !== false, ship: !!p.ship, fee: (isFinite(n) && n > 0 && n <= 500) ? String(Math.round(n * 100) / 100) : '' };
}
export function defaultConfig() {
  return {
    on: false, template: DEFAULT_TEMPLATE, useBrand: false,
    headline: '', title: '', about: '', policies: '', offer: '',
    sections: DEFAULT_ORDER.map(id => ({ id, on: true })),   // an empty section never shows
    coverId: '', aboutPhotoId: '', portfolio: [], reviews: [], faq: [], popular: [], pol: null, svc: {}, rr: { ...RR_DEFAULTS },
    showPrices: true, showPhone: false, showEmail: false, showAddress: true,
    // Paying for a product on her website (2026-12-28): her choices, never ours (CLAUDE.md §1f).
    pay: { ...PAY_DEFAULTS }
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
    title: str(c.title, 40),   // her own title on the page, e.g. Cosmetologist (2026-12-26)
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
  // Her own words for each service's page, keyed by the service's address part.
  const sv = {};
  if (c.svc && typeof c.svc === 'object' && !Array.isArray(c.svc)) {
    Object.keys(c.svc).slice(0, MAX_SVC_PAGES * 2).forEach(k => {
      if (Object.keys(sv).length >= MAX_SVC_PAGES) return;
      if (!/^[a-z0-9-]{1,60}$/.test(k)) return;
      const t = str(c.svc[k], 2500); if (t) sv[k] = t;
    });
  }
  out.svc = sv;
  out.rr = cleanRR(c.rr);
  out.pay = cleanPay(c.pay);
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
  // When she turned review requests on is the SERVER's to stamp: only visits that end after that are
  // asked, so switching it on never sends to everyone she has ever seen.
  let prevRR = null, prevPay = null;
  try { const pr = await q`SELECT config FROM provider_sites WHERE provider_id = ${providerId}`; const pc = pr[0] && pr[0].config ? (JSON.parse(pr[0].config) || {}) : null; prevRR = pc ? cleanRR(pc.rr) : null; prevPay = pc && pc.pay ? cleanPay(pc.pay) : null; } catch (e) { prevRR = null; }
  // A build from before "Buy now" sends no pay settings: keep hers rather than resetting them.
  if (!(cfg && typeof cfg === 'object' && cfg.pay) && prevPay) clean.pay = prevPay;
  clean.rr.onAt = clean.rr.on ? ((prevRR && prevRR.on && prevRR.onAt) ? prevRR.onAt : Date.now()) : 0;
  const photos = await listPhotos(providerId);
  const svcPages = Object.keys(clean.svc).filter(k => svcIndexable(clean, k, photos));
  const v = JSON.stringify(clean);
  const idx = !isThin(clean);
  const sp = JSON.stringify(svcPages);
  await q`INSERT INTO provider_sites (provider_id, config, published, indexable, svc_pages, rr_on, updated_at) VALUES (${providerId}, ${v}, ${clean.on}, ${idx}, ${sp}, ${clean.rr.on}, now())
    ON CONFLICT (provider_id) DO UPDATE SET config = ${v}, published = ${clean.on}, indexable = ${idx}, svc_pages = ${sp}, rr_on = ${clean.rr.on}, updated_at = now()`;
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
  const rows = await q`SELECT p.consult_slug AS slug, s.updated_at, s.svc_pages FROM provider_sites s JOIN providers p ON p.id = s.provider_id
    WHERE s.published = true AND COALESCE(s.indexable, true) AND p.consult_slug IS NOT NULL ORDER BY s.updated_at DESC LIMIT 5000`;
  return rows.map(r => {
    let svc = []; try { svc = JSON.parse(r.svc_pages || '[]'); } catch (e) { svc = []; }
    return { slug: r.slug, at: r.updated_at, svc: (Array.isArray(svc) ? svc : []).filter(k => /^[a-z0-9-]{1,60}$/.test(String(k))).slice(0, MAX_SVC_PAGES) };
  });
}
