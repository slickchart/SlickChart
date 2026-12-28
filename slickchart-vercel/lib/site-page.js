// Draws a provider's public page (2026-12-15): /book/<slug> when she has switched her page on.
//
// Built to do three jobs for a provider with no web experience:
//  1. Look finished with nothing typed: name, logo, menu, hours and address come from what her app
//     already holds; every section with nothing in it is left out rather than shown empty.
//  2. Turn a visit into a booking: a Book button that never leaves the screen, and one on every service.
//  3. Be found on Google for "<what she does> in <her city>": real text in the page (not a picture or a
//     script), a title and description that name her trade and town, LocalBusiness structured data with
//     her services and hours, share previews, a canonical address, and alt text on every photo.
//
// Reviews are shown but NOT marked up as ratings: Google does not give review stars to a business's
// own reviews of itself ("self-serving reviews"), and marking them up risks a manual action.
//
// ISOLATION (CLAUDE.md §0): everything drawn here was read by the caller for ONE provider resolved
// from the slug. Provider-typed text is escaped (esc) and anything put inside a <script> goes through
// jsonForScript.
import { esc, jsonForScript, inkOn, accentText, hex } from './public-brand.js';
import { templateById, FONT_FILES } from './site-templates.js';
import { svcSlug, svcIndexable, isGoogleReviewLink } from './site-svc.js';

const DAY_LABEL = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
const DAY_SCHEMA = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
const DAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

// What she does, in the words people search with, and the schema.org type that fits it best.
// Every way a visitor can buy one product (2026-12-18, Ashley: "multiple ways to buy", like her clients'
// Shop). Shared with api/admin/site-audit.js so the real-account check counts exactly what the page shows.
// ctx: { name, bookHow, bookHref, bookExt, amzStore, phone, email } (phone/email only if she shows them).
// A product price she typed ("$48", "48.00") as cents, or 0 when it is not a plain amount. Same rule
// as the server's checkout (lib/site-buy.js), so the page never offers Buy now that would then fail.
export function priceCents(p) {
  const s = String(p == null ? '' : p).trim().replace(/^\$\s*/, '').replace(/,/g, '');
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) return 0;
  const c = Math.round(parseFloat(s) * 100);
  return c >= 100 && c <= 500000 ? c : 0;
}
export function buyWays(x, ctx) {
  const c = ctx || {}, ways = [];
  // Buy now (2026-12-28): a real checkout through HER Square, first, when she has Square connected, has
  // it switched on, and the product has a plain price. The form posts to /api/site-buy, which reads the
  // price from her saved catalog again; nothing here sets what is charged.
  if (c.pay && c.pay.slug && priceCents(x.price)) ways.push({ form: 1, slug: c.pay.slug, pv: c.pay.pv || '', p: x.name,
    t: 'Buy now' + (money(priceCents(x.price) / 100) ? ' · ' + money(priceCents(x.price) / 100) : ''),
    s: c.pay.ship ? 'Pay securely online. Have it shipped or pick it up' : 'Pay securely online, pick it up at your visit' });
  const brandOk = x.brand && !/\$\s?\d/.test(x.brand) && String(x.brand).toLowerCase() !== 'retail';
  if (x.site) ways.push({ h: x.site, t: 'Buy from ' + (c.name || 'me') + ' online', s: 'Opens my online store', ext: 1 });
  let host = ''; try { host = new URL(x.url).hostname.replace(/^www\./, ''); } catch (e) {}
  if (x.url) ways.push({ h: x.url, t: 'Shop at ' + (brandOk ? x.brand : (host || "the brand's site")), s: "Opens the brand's site", ext: 1 });
  const az = x.amazon || (/^https:\/\/(www\.)?(amazon\.com|amzn\.to)\//i.test(String(c.amzStore || '')) ? c.amzStore : '');
  if (az) ways.push({ h: az, t: x.amazon ? 'Buy on Amazon' : 'Find it in my Amazon store', s: 'Opens Amazon', ext: 1 });
  if (x.inOffice || !ways.length) {
    const msg = 'Hi! I would like to buy ' + x.name + '. Could you set one aside for me?';
    if (c.bookHref && c.bookHow !== 'call' && c.bookHow !== 'email') ways.push({ h: c.bookHref, t: 'Pick it up at your visit', s: 'Book a visit and it will be ready for you', ext: c.bookExt ? 1 : 0 });
    const tel = String(c.phone || '').replace(/[^\d+]/g, '');
    if (tel.replace(/\D/g, '').length >= 7) ways.push({ h: 'sms:' + tel + '?&body=' + encodeURIComponent(msg), t: 'Text me to set one aside', s: String(c.phone).trim() });
    const em = String(c.email || '').trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) ways.push({ h: 'mailto:' + em + '?subject=' + encodeURIComponent(x.name) + '&body=' + encodeURIComponent(msg), t: 'Email me to set one aside', s: em });
  }
  return ways;
}

export const PROFESSION_SEO = {
  esty: ['Esthetician', 'BeautySalon'], wax: ['Waxing', 'BeautySalon'], lash: ['Lash Extensions', 'BeautySalon'],
  brow: ['Brow Artist', 'BeautySalon'], pmu: ['Permanent Makeup', 'BeautySalon'], hair: ['Hair Stylist', 'HairSalon'],
  barber: ['Barber', 'HairSalon'], nail: ['Nail Tech', 'NailSalon'], massage: ['Massage Therapist', 'DaySpa'],
  headspa: ['Head Spa', 'DaySpa'], makeup: ['Makeup Artist', 'BeautySalon'], spraytan: ['Spray Tan', 'BeautySalon'],
  tattoo: ['Tattoo Artist', 'TattooParlor'], contour: ['Body Contouring', 'HealthAndBeautyBusiness'],
  corrective: ['Corrective Skin Care', 'BeautySalon'], holistic: ['Holistic Wellness', 'HealthAndBeautyBusiness'],
  coach: ['Health Coach', 'HealthAndBeautyBusiness'], nutrition: ['Nutritionist', 'HealthAndBeautyBusiness'],
  movement: ['Movement Therapist', 'HealthAndBeautyBusiness'], equine: ['Equine Cryotherapy', 'LocalBusiness']
};
export function seoTrade(profs) {
  const list = (Array.isArray(profs) ? profs : []).filter(p => PROFESSION_SEO[p]);
  const words = list.map(p => PROFESSION_SEO[p][0]);
  return { words, main: words[0] || '', type: list.length ? PROFESSION_SEO[list[0]][1] : 'HealthAndBeautyBusiness' };
}

export function pretty12(t) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); if (!m) return '';
  let h = +m[1]; const mi = +m[2]; const ap = h < 12 ? 'am' : 'pm'; h = h % 12 || 12;
  return h + (mi ? ':' + String(mi).padStart(2, '0') : '') + ap;
}
export function money(p) {
  if (p == null || p === '') return '';
  if (typeof p === 'number') return isFinite(p) && p > 0 ? '$' + (Math.round(p * 100) % 100 ? p.toFixed(2) : String(Math.round(p))) : '';
  const s = String(p).trim(); if (!s) return '';
  if (/^\d+(\.\d+)?$/.test(s)) return money(parseFloat(s));
  return s.slice(0, 24);
}
function igHandle(v) {
  let s = String(v || '').trim(); if (!s) return '';
  s = s.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').split(/[/?#\s]/)[0];
  return /^[A-Za-z0-9._]{1,30}$/.test(s) ? s : '';
}
// WCAG 2.x contrast (2026-12-17 board review: the old brightness test let Mint's teal links through at
// 2.6:1). Every colour the page puts text in is checked against the real backgrounds it sits on.
function _rgb(h) { const x = String(h || '').replace('#', ''); const v = [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16)); return v.every(isFinite) ? v : [0, 0, 0]; }
function _relLum(h) { const c = _rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
export function contrast(a, b) { const x = _relLum(a), y = _relLum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
function _hx(c) { return '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join(''); }
// Walk a colour toward black (light page) or white (dark page) until it reads at `min` on every bg.
export function readableOn(color, bgs, dark, min) {
  let c = _rgb(color);
  for (let i = 0; i < 40; i++) {
    if (bgs.every(b => contrast(_hx(c), b) >= (min || 4.5))) break;
    c = dark ? c.map(v => v + (255 - v) * 0.08) : c.map(v => v * 0.93);
  }
  return _hx(c);
}
// A button: her colour with whichever of white / near-black reads better on it; if neither reaches
// 4.5:1, the colour itself is deepened (or lifted) until one does.
export function buttonColors(accent) {
  let a = _rgb(accent);
  for (let i = 0; i < 40; i++) {
    const h = _hx(a), w = contrast(h, '#ffffff'), k = contrast(h, '#181410');
    if (Math.max(w, k) >= 4.5) return { bg: h, ink: w >= k ? '#ffffff' : '#181410' };
    a = _relLum(h) > 0.18 ? a.map(v => v + (255 - v) * 0.08) : a.map(v => v * 0.93);
  }
  return { bg: _hx(a), ink: '#ffffff' };
}
function rgba(h, al) { const c = _rgb(h); return `rgba(${c[0]},${c[1]},${c[2]},${al})`; }
// A bracketed placeholder ("[Add a line about ...]") never reaches her public page.
function noBrackets(t) { return String(t || '').replace(/\[[^\]\n]{2,}\]/g, '').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim(); }

function paras(t) { return String(t || '').split(/\n{2,}/).map(p => p.trim()).filter(Boolean).map(p => '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>').join(''); }
function fontFace(name) {
  const f = FONT_FILES[name]; if (!f) return '';
  return `@font-face{font-family:'${name}';font-style:normal;font-weight:300 800;font-display:swap;src:url(/assets/fonts/${f}) format('woff2');}`;
}
function cssFont(name) { return `'${name}',${/Mono/.test(name) ? 'ui-monospace,monospace' : /Garamond|Fraunces|Newsreader/.test(name) ? 'Georgia,serif' : '-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif'}`; }

// o: { slug, origin, brand, biz, cfg, photos, menu, hours, bookHref, profs, ig, preview, tz }
export function renderSite(o) {
  const t = templateById(o.cfg.template);
  const cfg = o.cfg, brand = o.brand || {}, biz = o.biz || {};
  const rawAccent = (cfg.useBrand || t.brand) ? hex(brand.accent, t.accent) : t.accent;
  const btn = buttonColors(rawAccent);
  const accent = btn.bg, btnInk = btn.ink;
  const accentTx = readableOn(rawAccent, [t.bg, t.surface], t.dark, 4.5);
  const muted = readableOn(t.muted, [t.bg, t.surface], t.dark, 4.5);
  const about = noBrackets(cfg.about);
  const name = String(brand.name || biz.name || '').trim() || 'Book an appointment';
  const trade = seoTrade(o.profs);
  // Her own title (2026-12-26, a licensed cosmetologist did not want her page to say "Esthetician": the
  // state board cares which license a page claims). When she sets one it replaces the profession word
  // everywhere the page names her trade: under her name, "Licensed ...", photo alt text, search words.
  const ownTitle = String(cfg.title || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (ownTitle) { trade.main = ownTitle; trade.words = [ownTitle].concat(trade.words.slice(1).filter(w => w !== ownTitle)); }
  const city = String(biz.city || '').trim(), state = String(biz.state || '').trim();
  const place = [city, state].filter(Boolean).join(', ');
  const tradeLine = trade.words.slice(0, 3).join(' · ');
  const where = trade.main && place ? `${trade.main} in ${place}` : (trade.main || place);
  // One service's own page (/book/<slug>/<service>, 2026-12-17) shares everything below with her main
  // page: same look, same Book buttons, same footer. Only the middle and the search details differ.
  const svcItem = o.svcItem || null, svcKey = svcItem ? (o.svcKey || svcSlug(svcItem.name)) : '';
  const mainPath = '/book/' + encodeURIComponent(o.slug);
  const mainUrl = o.origin + mainPath;
  const pageUrl = svcItem ? mainUrl + '/' + svcKey : mainUrl;
  const toMain = svcItem ? mainPath : '';          // in-page links (#menu) point back to her main page
  const svcWords = k => noBrackets((cfg.svc || {})[k]);
  const photoUrl = id => '/api/site-photo?s=' + encodeURIComponent(o.slug) + '&id=' + encodeURIComponent(id);
  const absPhoto = id => o.origin + photoUrl(id);
  const photoById = {}; (o.photos || []).forEach(p => { photoById[p.id] = p; });
  // Alt text: what the photo shows (the service she tagged), her name; the town only on the first
  // untagged one, so the same keyword is not repeated on every picture (board, SEO seat).
  let _cityUsed = false;
  const altFor = (p, i) => {
    if (p && p.caption) return `${p.caption} by ${name}`;
    const withCity = !_cityUsed && place; if (withCity) _cityUsed = true;
    return `${trade.main ? trade.main + ' work' : 'Work'} by ${name}${withCity ? ' in ' + place : ''}${i != null ? ', photo ' + (i + 1) : ''}`;
  };
  const menuNames = {}; (o.menu || []).forEach(m => { if (m && m.name) menuNames[String(m.name).toLowerCase().trim()] = String(m.name); });
  const book = o.bookHref || '';
  // bookExt: her Square page, a phone call or an email (lib/site-render.js bookPath): no ?svc= there.
  const bookExt = !!o.bookExt;
  const bookFor = n => !book ? '' : (bookExt || !n ? book : book + '&svc=' + encodeURIComponent(n));
  const bookTgt = '';   // booking opens in the same tab (it is the page's whole point; a new tab loses people)
  const bookWord = o.bookHow === 'call' ? 'Call to book' : o.bookHow === 'email' ? 'Email to book' : 'Book now';
  const bookBtn = (label, cls) => book ? `<a class="btn ${cls || ''}" href="${esc(book)}"${bookTgt}>${esc(label === 'Book now' ? bookWord : (label || bookWord))}</a>` : '';
  const ig = igHandle(biz.instagram) || (o.ig && o.ig.username) || '';

  const on = id => (cfg.sections || []).some(s => s.id === id && s.on);
  // H1 = her name WITH what she does and where, so the trade and town are in a heading even when she
  // has no menu yet (board, SEO seat). The lead line is her own headline, or her tagline.
  const headline = cfg.headline || brand.tagline || (tradeLine && tradeLine !== trade.main ? tradeLine : '');
  const phoneRaw = cfg.showPhone ? String(biz.phone || '').trim() : '';
  const tel = phoneRaw ? phoneRaw.replace(/[^\d+]/g, '') : '';
  const reviewsAll = (cfg.reviews || []);

  // ── hero ──
  const cover = cfg.coverId && photoById[cfg.coverId] ? photoUrl(cfg.coverId) : '';
  const hasMenuSec = on('menu') && (o.menu || []).some(m => m && m.name);
  let heroKind = t.hero;
  if ((heroKind === 'cover' || heroKind === 'split') && !cover) heroKind = 'centered';
  const logo = brand.logo ? `<img class="logo" src="${esc(brand.logo)}" alt="${esc(name)} logo" height="110">` : '';
  // A count, never an average: these are reviews she chose to show, so a star average would read as
  // a full rating (board: SEO and provider seats). Only once there are enough to help (5+).
  // Her live Google rating (lib/gbp.js): Google's OWN average and count, shown as Google gives them,
  // never one we compute (Business Profile API policy: "cannot be manipulated or aggregated").
  const gr = o.gr && on('reviews') ? o.gr : null;
  const gHas = !!(gr && gr.count > 0 && typeof gr.rating === 'number');
  const chip = gHas ? `<a class="chip" href="#reviews">★ ${esc(gr.rating.toFixed(1))} · ${esc(String(gr.count))} Google review${gr.count === 1 ? '' : 's'}</a>`
    : reviewsAll.length >= 5 && on('reviews') ? `<a class="chip" href="#reviews">${reviewsAll.length} client reviews</a>` : '';
  const heroWords = `
      ${heroKind === 'centered' && logo ? `<div class="hlogo">${logo}</div>` : ''}
      <h1>${esc(name)}${where ? `<span class="h1s">${esc(where)}</span>` : ''}</h1>
      ${headline ? `<p class="lead">${esc(headline)}</p>` : ''}
      <div class="hbtns" id="hbtns">${bookBtn('Book now', 'big')}${tel ? `<a class="btn ghost big onlym" href="tel:${esc(tel)}">Call</a>` : ''}${hasMenuSec ? `<a class="btn ghost big${tel ? ' onlyd' : ''}" href="#menu">See services &amp; prices</a>` : ''}</div>
      ${chip}`;
  let hero;
  if (heroKind === 'cover') hero = `<header class="hero cover"><img class="cimg" src="${esc(cover)}" alt="${esc(altFor(photoById[cfg.coverId]))}" fetchpriority="high"><div class="shade"></div><div class="hin">${heroWords}</div></header>`;
  else if (heroKind === 'split') hero = `<header class="hero split"><div class="hin">${heroWords}</div><div class="himg"><img src="${esc(cover)}" alt="${esc(altFor(photoById[cfg.coverId]))}" fetchpriority="high"></div></header>`;
  else hero = `<header class="hero ${heroKind}${cover ? '' : ' soft'}"><div class="hin">${heroWords}</div></header>`;
  const offer = String(cfg.offer || '').trim();
  if (offer) hero += `<div class="offer"><strong>New clients</strong><span>${esc(offer)}</span>${book ? `<a href="${esc(book)}"${bookTgt}>Book your first visit</a>` : ''}</div>`;

  // ── sections ──
  const secs = {};
  if (about) {
    const ap = cfg.aboutPhotoId && photoById[cfg.aboutPhotoId] ? `<img class="aboutimg" src="${esc(photoUrl(cfg.aboutPhotoId))}" alt="${esc(biz.ownerName ? biz.ownerName + ', ' + (trade.main || 'owner') : name)}" loading="lazy">` : '';
    secs.about = `<section id="about" class="sec about${ap ? ' hasimg' : ''}">${ap}<div><h2>About${biz.ownerName ? ' ' + esc(String(biz.ownerName).split(/\s+/)[0]) : ''}</h2>${paras(about)}${biz.license ? `<p class="small">${/^licensed\b/i.test(trade.main) ? esc(trade.main) : 'Licensed ' + esc(trade.main || 'professional')}${place ? ' · ' + esc(place) : ''}</p>` : ''}</div></section>`;
  }
  let menu = (o.menu || []).filter(m => m && m.name);
  // Her "most popular" (up to 3) lead the menu with a tag: best-sellers first.
  const popSet = new Set((cfg.popular || []).map(n => String(n).toLowerCase().trim()));
  const isPop = m => popSet.has(String(m.name).toLowerCase().trim());
  if (popSet.size) menu = menu.filter(isPop).concat(menu.filter(m => !isPop(m)));
  const taggedSlugs = new Set((o.photos || []).filter(p => p && p.caption).map(p => svcSlug(p.caption)));
  const hasPage = m => { const k = svcSlug(m.name); return !!k && (svcWords(k).length > 0 || taggedSlugs.has(k)); };
  const svcName = m => hasPage(m) ? `<a class="sl" href="${esc(mainPath + '/' + svcSlug(m.name))}">${esc(m.name)}</a>` : esc(m.name);
  if (menu.length) {
    const rows = menu.map(m => {
      const price = cfg.showPrices ? money(m.price) : '';
      const dur = m.mins ? m.mins + ' min' : '';
      const meta = [dur].filter(Boolean).join(' · ');
      const bk = book ? `<a class="mini" href="${esc(bookFor(m.name))}"${bookTgt} aria-label="Book ${esc(m.name)}">Book</a>` : '';
      const tag = isPop(m) ? '<span class="tag">Popular</span>' : '';
      return t.menu === 'cards'
        ? `<div class="mcard"><div class="mtop"><h3>${svcName(m)}${tag}</h3>${price ? `<span class="price">${esc(price)}</span>` : ''}</div>${m.desc ? `<p>${esc(String(m.desc).slice(0, 300))}</p>` : ''}<div class="mfoot"><span class="small">${esc(meta)}</span>${bk}</div></div>`
        : `<div class="mrow"><div class="mline"><h3>${svcName(m)}${tag}</h3><span class="dots"></span>${price ? `<span class="price">${esc(price)}</span>` : ''}</div>${m.desc ? `<p>${esc(String(m.desc).slice(0, 300))}</p>` : ''}<div class="mfoot"><span class="small">${esc(meta)}</span>${bk}</div></div>`;
    }).join('');
    // The heading names her real top services and her town once (never the whole list: stuffing).
    const top2 = menu.slice(0, 2).map(m => String(m.name).trim()).filter(n => n.length <= 40);
    const kw = top2.length ? top2.join(' & ') + (city ? ' in ' + city : '') : '';
    secs.menu = `<section id="menu" class="sec"><h2>Services &amp; prices</h2>${kw ? `<p class="h2s">${esc(kw)}</p>` : ''}<div class="menu ${t.menu}">${rows}</div></section>`;
  }
  const pf = (cfg.portfolio || []).map(id => photoById[id]).filter(Boolean);
  if (pf.length) {
    secs.portfolio = `<section id="portfolio" class="sec"><h2>Portfolio</h2><div class="grid">${pf.map((p, i) => `<button type="button" class="ph" data-full="${esc(photoUrl(p.id))}"${book && p.caption && menuNames[String(p.caption).toLowerCase().trim()] ? ` data-book="${esc(bookFor(menuNames[String(p.caption).toLowerCase().trim()]))}" data-svc="${esc(menuNames[String(p.caption).toLowerCase().trim()])}"` : ''} aria-label="Open photo ${i + 1}${p.caption ? ': ' + esc(p.caption) : ''}"><img src="${esc(photoUrl(p.id))}" alt="${esc(altFor(p, i))}" loading="lazy"${p.w && p.h ? ` width="${p.w}" height="${p.h}"` : ''}></button>`).join('')}</div></section>`;
  }
  if (o.ig && o.ig.posts && o.ig.posts.length) {
    secs.instagram = `<section id="instagram" class="sec"><h2>On Instagram</h2><div class="grid ig rail">${o.ig.posts.map((p, i) => `<a class="ph" href="${esc(p.link || ('https://www.instagram.com/' + ig + '/'))}" target="_blank" rel="noopener"><img src="${esc(p.img)}" alt="${esc(p.alt || ('Instagram post ' + (i + 1) + ' from ' + name))}" loading="lazy" referrerpolicy="no-referrer">${p.video ? '<span class="play">▶</span>' : ''}</a>`).join('')}</div>${ig ? `<p class="center"><a class="btn ghost" href="https://www.instagram.com/${esc(ig)}/" target="_blank" rel="noopener">Follow @${esc(ig)}</a></p>` : ''}</section>`;
  } else if (ig) {
    secs.instagram = `<section id="instagram" class="sec center"><h2>Follow along</h2><p>See my latest work on Instagram.</p><p><a class="btn ghost" href="https://www.instagram.com/${esc(ig)}/" target="_blank" rel="noopener">@${esc(ig)} on Instagram</a></p></section>`;
  }
  const reviews = reviewsAll.slice().reverse();   // the one she added last first
  // Her Google review link (Google addresses only): visitors who have been to her can add one.
  const gReview = isGoogleReviewLink(cfg.rr && cfg.rr.link) ? String(cfg.rr.link) : '';
  const gBtn = gReview ? `<p class="center gr"><a class="btn ghost" href="${esc(gReview)}" target="_blank" rel="noopener">Leave a review on Google</a></p>` : '';
  const revCard = r => `<figure class="rev">${r.stars ? `<div class="stars" role="img" aria-label="${r.stars} out of 5 stars"><span aria-hidden="true">${'★'.repeat(r.stars)}${'<span class="off">★</span>'.repeat(5 - r.stars)}</span></div>` : ''}<blockquote>${esc(r.text)}</blockquote>${r.name || r.svc ? `<figcaption>${esc([r.name, r.svc ? r.svc + ' client' : ''].filter(Boolean).join(' · '))}</figcaption>` : ''}</figure>`;
  // Google's reviews first (newest first, in Google's order, good and bad alike: the policy says no
  // manipulating, and the FTC's review rule says a page must not hide the bad ones), with the reviewer's
  // name and photo as Google gives them and a link to all of them on Google. Her own added ones follow.
  const gStars = n => `<div class="stars" role="img" aria-label="${n} out of 5 stars"><span aria-hidden="true">${'★'.repeat(n)}${'<span class="off">★</span>'.repeat(5 - n)}</span></div>`;
  const gList = gr && Array.isArray(gr.reviews) ? gr.reviews.slice(0, 6) : [];
  const gCard = r => `<figure class="rev grev">${gStars(r.stars)}<blockquote>${esc(r.text.length > 420 ? r.text.slice(0, 400).replace(/\s+\S*$/, '') + '…' : r.text)}</blockquote><figcaption>${r.photo ? `<img src="${esc(r.photo)}" alt="" width="28" height="28" loading="lazy" referrerpolicy="no-referrer">` : ''}<span>${esc(r.name)}<small> · Google review${r.when ? ' · ' + esc(r.when.slice(0, 7)) : ''}</small></span></figcaption></figure>`;
  const gAll = gr && /^https:\/\//.test(gr.maps || '') ? `<a class="btn ghost" href="${esc(gr.maps)}" target="_blank" rel="noopener">See all ${gHas ? esc(String(gr.count)) + ' ' : ''}reviews on Google</a>` : '';
  const gHead = gHas ? `<p class="center gsum"><span class="stars" aria-hidden="true">★</span> <b>${esc(gr.rating.toFixed(1))}</b> out of 5 from ${esc(String(gr.count))} Google review${gr.count === 1 ? '' : 's'}</p>` : '';
  const gBtns = (gAll || gReview) ? `<p class="center gr">${gAll}${gReview ? `<a class="btn ghost" href="${esc(gReview)}" target="_blank" rel="noopener">Leave a review on Google</a>` : ''}</p>` : '';
  if (gHas || gList.length || reviews.length) {
    secs.reviews = `<section id="reviews" class="sec"><h2>${gHas || gList.length ? 'Reviews' : 'Client reviews'}</h2>${gHead}<div class="revs">${gList.map(gCard).join('')}${reviews.map(revCard).join('')}</div>${gBtns || gBtn}</section>`;
  } else if (gReview) secs.reviews = `<section id="reviews" class="sec center"><h2>Reviews</h2><p>Been in to see me? I would love to hear how it went.</p>${gBtn}</section>`;
  // ── shop (2026-12-17): the products she recommends, from her app's product list ──
  const shop = (o.shop || []).filter(x => x && x.name);
  // Every product can be bought (Ashley 2026-12-18: "they should be fully coordinated with all functions
  // of the shop where they have multiple ways to buy"). The same ways as her clients' Shop: her online
  // store, the brand's site, Amazon (her link, else her Amazon storefront), and "pick it up at your
  // visit" by booking or by a text/email she chose to show. A card opens all of them.
  const shopEmail = cfg.showEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(biz.email || '').trim()) ? String(biz.email).trim() : '';
  const amzStore = o.amzStore || '';
  if (shop.length) {
    let amz = false, ext = false;
    const tpls = [];
    const cards = shop.map((x, i) => {
      const ways = buyWays(x, { name, bookHow: o.bookHow, bookHref: book, bookExt, amzStore, phone: phoneRaw, email: shopEmail, pay: o.pay || null });
      if (x.site || x.url || x.amazon || amzStore) ext = true;
      if (x.amazon || amzStore) amz = true;
      const pr = /^\d+(\.\d+)?$/.test(String(x.price)) ? money(parseFloat(x.price)) : (/^\$/.test(x.price) ? x.price : '');
      const sub = x.brand && !/\$\s?\d/.test(x.brand) && x.brand.toLowerCase() !== 'retail' ? x.brand : '';
      const pic = x.image ? `<img src="${esc(x.image)}" alt="${esc((sub ? sub + ' ' : '') + x.name)}" loading="lazy" referrerpolicy="no-referrer">` : `<span class="pic" aria-hidden="true">${esc(x.icon || '🛍️')}</span>`;
      let act;
      if (!ways.length) act = `<span class="small">Ask about it at your visit</span>`;
      else {
        tpls.push(`<template id="bw${i}">${ways.map(w => w.form ? `<form class="wayf" method="post" action="/api/site-buy"><input type="hidden" name="s" value="${esc(w.slug)}"><input type="hidden" name="p" value="${esc(w.p)}">${w.pv ? `<input type="hidden" name="pv" value="${esc(w.pv)}">` : ''}<button type="submit" class="way buynow"><span><b>${esc(w.t)}</b><small>${esc(w.s)}</small></span><span aria-hidden="true">›</span></button></form>` : `<a class="way" href="${esc(w.h)}"${w.ext && /^https:/.test(w.h) ? ` target="_blank" rel="${/amazon\.|amzn\./i.test(w.h) || w.h === x.site || w.h === x.url ? 'sponsored noopener' : 'noopener'}"` : ''}><span><b>${esc(w.t)}</b>${w.s ? `<small>${esc(w.s)}</small>` : ''}</span><span aria-hidden="true">›</span></a>`).join('')}</template>`);
        act = `<button type="button" class="mini${ways[0].form ? ' bn' : ''}" data-buy="${i}" data-name="${esc(x.name)}" data-price="${esc(pr)}">${ways[0].form ? 'Buy now' : ways.length > 1 ? 'Ways to buy' : 'Buy'}<span class="sr"> ${esc(x.name)}</span></button>`;
      }
      return `<div class="prod"${ways.length ? ` data-card="${i}"` : ''}><div class="pimg">${pic}</div><div class="pin">${sub ? `<div class="small">${esc(sub)}</div>` : ''}<h3>${esc(x.name)}</h3>${pr ? `<div class="price">${esc(pr)}</div>` : ''}<div class="pact">${act}</div></div></div>`;
    }).join('');
    // Disclosures sit next to the links (FTC endorsement guides; Amazon's Associates agreement asks
    // for this exact sentence wherever its links appear). Affiliate links are rel="sponsored" (Google).
    const disc = (ext ? 'Products I use and recommend. Some links may earn me a small commission, at no extra cost to you.' : 'Products I use and recommend. Tap one to buy it.') + (amz ? ' As an Amazon Associate I earn from qualifying purchases.' : '');
    const note = o.buyNote === 'bought' ? `<p class="bnote ok" role="status">Thank you! Your order went through. ${esc(name)} will have it ready for you.</p>`
      : o.buyNote ? `<p class="bnote" role="status">${o.buyNote === 'busy' ? 'Lots of orders right now. Please try again in a few minutes.' : 'Online checkout is not available for that one right now. Please ask about it at your visit.'}</p>` : '';
    secs.shop = `<section id="shop" class="sec"><h2>Shop</h2><p class="h2s">${esc(disc)}</p>${note}<div class="shop rail">${cards}</div>${tpls.join('')}</section>`;
  }
  const hours = o.hours || null;
  const openDays = hours ? DAY_ORDER.filter(d => hours[d] && hours[d].open) : [];
  const addr = [biz.address, [biz.city, [biz.state, biz.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')].map(x => String(x || '').trim()).filter(Boolean).join(', ');
  const showAddr = cfg.showAddress && addr;
  if (openDays.length || showAddr) {
    const hrs = openDays.length ? `<table class="hours">${DAY_ORDER.map(d => `<tr><th scope="row">${DAY_LABEL[d]}</th><td>${hours[d] && hours[d].open ? esc(pretty12(hours[d].start) + ' – ' + pretty12(hours[d].end)) : 'Closed'}</td></tr>`).join('')}</table>${o.tz ? `<p class="small">Times are ${esc(o.tz.replace(/_/g, ' '))}.</p>` : ''}` : '';
    const map = showAddr ? `<div class="addr"><p>${esc(addr)}</p><a class="btn ghost" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name + ' ' + addr)}" target="_blank" rel="noopener">Get directions</a></div>` : '';
    secs.hours = `<section id="hours" class="sec"><h2>${openDays.length ? 'Hours' : ''}${openDays.length && showAddr ? ' &amp; ' : ''}${showAddr ? 'Location' : ''}</h2><div class="hgrid">${hrs}${map}</div></section>`;
  }
  if ((cfg.faq || []).length) secs.faq = `<section id="faq" class="sec"><h2>Questions</h2><div class="faq">${cfg.faq.map(f => `<details><summary>${esc(f.q)}</summary>${paras(f.a)}</details>`).join('')}</div></section>`;
  if (cfg.policies) secs.policies = `<section id="policies" class="sec"><h2>Policies</h2><div class="pol">${paras(cfg.policies)}</div></section>`;
  const phone = phoneRaw;
  const email = cfg.showEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(biz.email || '').trim()) ? String(biz.email).trim() : '';
  const site = /^https?:\/\//.test(brand.site || '') ? brand.site : '';
  if (phone || email || ig || site) {
    secs.contact = `<section id="contact" class="sec center"><h2>Get in touch</h2><div class="contact">${phone ? `<a class="btn ghost" href="tel:${esc(phone.replace(/[^\d+]/g, ''))}">Call ${esc(phone)}</a>` : ''}${email ? `<a class="btn ghost" href="mailto:${esc(email)}">Email me</a>` : ''}${ig ? `<a class="btn ghost" href="https://www.instagram.com/${esc(ig)}/" target="_blank" rel="noopener">Instagram</a>` : ''}</div>${bookBtn('Book your visit', 'big')}</section>`;   // no "Website" button: this page IS her website (Ashley 2026-12-18)
  }
  let body = (cfg.sections || []).filter(s => s.on && secs[s.id]).map(s => secs[s.id]).join('');
  const NAV = { about: 'About', menu: 'Services', portfolio: 'Work', reviews: 'Reviews', shop: 'Shop', faq: 'FAQ', contact: 'Contact' };
  const navLinks = (cfg.sections || []).filter(s => s.on && secs[s.id] && NAV[s.id] && (!svcItem || s.id !== 'shop'))
    .map(s => `<a href="${toMain}#${s.id}">${NAV[s.id]}</a>`).join('');
  // A page with almost nothing on it is kept out of Google until she adds an About or a few photos
  // (board, SEO seat: near-empty template pages on one domain look like scaled content). Same rule as
  // the sitemap (lib/site.js isThin).
  const thin = about.length < 120 && pf.length < 3;

  // ── SEO ──
  // Title: the suffix is dropped when her name already says both what and where; cut at a word.
  const nm = name.toLowerCase();
  const sayAll = trade.main && city && nm.includes(trade.main.toLowerCase()) && nm.includes(city.toLowerCase());
  let title = name + (where && !sayAll ? ' | ' + where : '');
  if (title.length > 70) title = title.slice(0, 70).replace(/\s+\S*$/, '');
  const descSrc = about || '';
  let desc = descSrc ? descSrc.replace(/\s+/g, ' ').trim() : '';
  if (!desc) desc = `${name}${where ? ', ' + where : ''}.${menu.length ? ' ' + menu.slice(0, 4).map(m => m.name).join(', ') + '.' : ''}${book && o.bookHow !== 'call' && o.bookHow !== 'email' ? ' Book online.' : ''}`;
  if (desc.length > 158) desc = desc.slice(0, 155).replace(/\s+\S*$/, '') + '…';
  let ogImg = cover ? absPhoto(cfg.coverId) : (pf[0] ? absPhoto(pf[0].id) : (/^https:\/\//.test(brand.logo || '') ? brand.logo : ''));
  const ld = {
    '@context': 'https://schema.org', '@type': trade.type, '@id': pageUrl + '#business', name, url: pageUrl,
    description: desc
  };
  if (ogImg) ld.image = ogImg;
  if (/^https:\/\//.test(brand.logo || '')) ld.logo = brand.logo;
  if (phone) ld.telephone = phone;
  if (email) ld.email = email;
  if (showAddr) ld.address = { '@type': 'PostalAddress', streetAddress: String(biz.address || '').trim() || undefined, addressLocality: city || undefined, addressRegion: state || undefined, postalCode: String(biz.zip || '').trim() || undefined, addressCountry: 'US' };
  else if (city) ld.address = { '@type': 'PostalAddress', addressLocality: city, addressRegion: state || undefined, addressCountry: 'US' };
  if (openDays.length) ld.openingHoursSpecification = openDays.map(d => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: DAY_SCHEMA[d], opens: String(hours[d].start || '').slice(0, 5), closes: String(hours[d].end || '').slice(0, 5) }));
  const same = []; if (ig) same.push('https://www.instagram.com/' + ig + '/'); if (site) same.push(site);
  if (same.length) ld.sameAs = same;
  if (menu.length) ld.hasOfferCatalog = { '@type': 'OfferCatalog', name: 'Services', itemListElement: menu.slice(0, 40).map(m => {
    const off = { '@type': 'Offer', itemOffered: { '@type': 'Service', name: m.name } };
    if (m.desc) off.itemOffered.description = String(m.desc).slice(0, 300);
    const n = typeof m.price === 'number' ? m.price : (/^\$?\d+(\.\d+)?$/.test(String(m.price || '').trim()) ? parseFloat(String(m.price).replace('$', '')) : NaN);
    if (cfg.showPrices && isFinite(n) && n > 0) { off.price = String(n); off.priceCurrency = 'USD'; }
    return off;
  }) };
  const nums = menu.map(m => typeof m.price === 'number' ? m.price : (/^\$?\d+(\.\d+)?$/.test(String(m.price || '').trim()) ? parseFloat(String(m.price).replace('$', '')) : NaN)).filter(n => isFinite(n) && n > 0);
  if (cfg.showPrices && nums.length) { const lo = Math.round(Math.min(...nums)), hi = Math.round(Math.max(...nums)); ld.priceRange = lo === hi ? '$' + lo : '$' + lo + '-$' + hi; }
  if (book && (!bookExt || /^https:/.test(book))) ld.potentialAction = { '@type': 'ReserveAction', target: bookExt ? book : o.origin + book };
  let ldOut = ld, robotsIndex = !(o.preview || thin);
  // ── one service's page ──
  if (svcItem) {
    const m = svcItem, k = svcKey, words = svcWords(k);
    const price = cfg.showPrices ? money(m.price) : '';
    const meta = [price, m.mins ? m.mins + ' min' : ''].filter(Boolean).join(' · ');
    const bookSvc = bookFor(m.name);
    const tagged = (o.photos || []).filter(p => p && p.caption && svcSlug(p.caption) === k);
    const order = new Map((cfg.portfolio || []).map((id, i) => [id, i]));
    tagged.sort((a, b) => (order.has(a.id) ? order.get(a.id) : 999) - (order.has(b.id) ? order.get(b.id) : 999));
    const rv = reviewsAll.filter(r => r.svc && svcSlug(r.svc) === k).slice().reverse();
    const sHero = `<header class="hero centered${tagged[0] ? '' : ' soft'}"><div class="hin">
      <nav class="crumb" aria-label="Breadcrumb"><a href="${esc(mainPath)}">${esc(name)}</a> <span aria-hidden="true">›</span> <span>${esc(m.name)}</span></nav>
      <h1>${esc(m.name)}${place ? `<span class="h1s">${esc((trade.main ? trade.main + ' · ' : '') + place)}</span>` : ''}</h1>
      ${meta ? `<p class="lead">${esc(meta)}</p>` : ''}
      <div class="hbtns" id="hbtns">${bookSvc ? `<a class="btn big" href="${esc(bookSvc)}"${bookTgt}>${o.bookHow === 'call' || o.bookHow === 'email' ? esc(bookWord) : 'Book ' + esc(m.name.length > 28 ? 'now' : m.name)}</a>` : ''}${tel ? `<a class="btn ghost big onlym" href="tel:${esc(tel)}">Call</a>` : ''}<a class="btn ghost big${tel ? ' onlyd' : ''}" href="${esc(mainPath)}#menu">All services</a></div></div></header>`;
    let mid = '';
    if (m.desc || words) mid += `<section id="details" class="sec"><h2>About ${esc(m.name)}</h2>${m.desc && !words.includes(String(m.desc).trim().slice(0, 60)) ? paras(String(m.desc).slice(0, 600)) : ''}${paras(words)}</section>`;
    if (tagged.length) mid += `<section id="portfolio" class="sec"><h2>${esc(m.name)} photos</h2><div class="grid">${tagged.slice(0, 18).map((p, i) => `<button type="button" class="ph" data-full="${esc(photoUrl(p.id))}"${bookSvc ? ` data-book="${esc(bookSvc)}" data-svc="${esc(m.name)}"` : ''} aria-label="Open photo ${i + 1}"><img src="${esc(photoUrl(p.id))}" alt="${esc(`${m.name} by ${name}${i === 0 && place ? ' in ' + place : ''}${i ? ', photo ' + (i + 1) : ''}`)}" loading="lazy"${p.w && p.h ? ` width="${p.w}" height="${p.h}"` : ''}></button>`).join('')}</div></section>`;
    if (rv.length) mid += `<section id="reviews" class="sec"><h2>What ${esc(m.name)} clients say</h2><div class="revs">${rv.map(revCard).join('')}</div>${gBtn}</section>`;
    const others = menu.filter(x => x !== m && svcSlug(x.name) !== k).slice(0, 8);
    if (others.length) mid += `<section id="more" class="sec"><h2>More services</h2><ul class="olist">${others.map(x => `<li><a href="${esc(hasPage(x) ? mainPath + '/' + svcSlug(x.name) : mainPath + '#menu')}">${esc(x.name)}</a>${cfg.showPrices && money(x.price) ? `<span class="price">${esc(money(x.price))}</span>` : ''}</li>`).join('')}</ul></section>`;
    if (secs.policies && on('policies')) mid += secs.policies;
    if (secs.hours && on('hours')) mid += secs.hours;
    if (secs.contact && on('contact')) mid += secs.contact;
    hero = sHero; body = mid;
    title = m.name + (place ? ' in ' + place : '') + ' | ' + name;
    if (title.length > 70) { title = m.name + ' | ' + name; if (title.length > 70) title = title.slice(0, 70).replace(/\s+\S*$/, ''); }
    let d2 = (words || String(m.desc || '')).replace(/\s+/g, ' ').trim();
    if (!d2) d2 = `${m.name} with ${name}${place ? ' in ' + place : ''}.${price ? ' ' + price + '.' : ''}${book && o.bookHow !== 'call' && o.bookHow !== 'email' ? ' Book online.' : ''}`;
    desc = d2.length > 158 ? d2.slice(0, 155).replace(/\s+\S*$/, '') + '…' : d2;
    if (tagged[0]) ogImg = absPhoto(tagged[0].id);
    robotsIndex = robotsIndex && svcIndexable(cfg, k, o.photos || []);
    const svcLd = { '@context': 'https://schema.org', '@graph': [
      { '@type': 'Service', '@id': pageUrl + '#service', name: m.name, url: pageUrl, serviceType: m.name,
        description: desc, provider: { '@type': trade.type, '@id': mainUrl + '#business', name, url: mainUrl, address: ld.address, telephone: ld.telephone },
        areaServed: city ? { '@type': 'City', name: place } : undefined, image: tagged[0] ? absPhoto(tagged[0].id) : undefined },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name, item: mainUrl },
        { '@type': 'ListItem', position: 2, name: m.name, item: pageUrl }] }
    ] };
    const n = typeof m.price === 'number' ? m.price : (/^\$?\d+(\.\d+)?$/.test(String(m.price || '').trim()) ? parseFloat(String(m.price).replace('$', '')) : NaN);
    if (cfg.showPrices && isFinite(n) && n > 0) svcLd['@graph'][0].offers = { '@type': 'Offer', price: String(n), priceCurrency: 'USD', url: pageUrl };
    if (book && (!bookExt || /^https:/.test(book))) svcLd['@graph'][0].potentialAction = { '@type': 'ReserveAction', target: bookExt ? bookSvc : o.origin + bookSvc };
    ldOut = svcLd;
  }
  const ldJson = jsonForScript(JSON.parse(JSON.stringify(ldOut)));

  const fonts = [...new Set([t.head, t.body])].map(fontFace).join('');
  const r = t.radius;
  const css = `${fonts}
*{box-sizing:border-box;margin:0;padding:0}
:root{--bg:${t.bg};--surf:${t.surface};--ink:${t.ink};--mut:${muted};--line:${t.line};--acc:${accent};--acc-ink:${btnInk};--acc-tx:${accentTx};--r:${r}px;--hf:${cssFont(t.head)};--bf:${cssFont(t.body)}}
html{scroll-behavior:smooth;scroll-padding-top:70px}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}.ph img{transition:none!important}}
body{background:var(--bg);color:var(--ink);font-family:var(--bf);font-size:17px;line-height:1.65;-webkit-font-smoothing:antialiased}
a{color:var(--acc-tx)}
img{max-width:100%;height:auto;display:block}
h1,h2,h3{font-family:var(--hf);font-weight:500;line-height:1.15;${t.caps ? 'text-transform:uppercase;letter-spacing:.06em;' : ''}}
h1{font-size:clamp(38px,7vw,64px);overflow-wrap:anywhere}
.h1s{display:block;font-family:var(--bf);font-size:clamp(15px,2vw,18px);font-weight:500;letter-spacing:.08em;text-transform:uppercase;color:var(--mut);margin-top:14px;line-height:1.4}
.hero.cover .h1s{color:#fff;opacity:.92}
:focus-visible{outline:2px solid var(--acc-tx);outline-offset:3px}
.skip{position:absolute;left:-999px;top:8px;z-index:60;background:var(--surf);color:var(--ink);padding:10px 14px;border-radius:6px}.skip:focus{left:8px}
h2{font-size:clamp(28px,4.5vw,40px);margin-bottom:22px}
.h2s{font-size:15px;color:var(--mut);margin:-14px 0 20px}
.chip{display:inline-block;margin-top:16px;font-size:14px;font-weight:600;color:inherit;text-decoration:none;border-bottom:1px solid currentColor;opacity:.9}
.tag{display:inline-block;vertical-align:middle;margin-left:8px;font-family:var(--bf);font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--acc-ink);background:var(--acc);padding:3px 8px;border-radius:999px}
.offer{max-width:1040px;margin:0 auto 6px;padding:14px 22px;display:flex;flex-wrap:wrap;gap:6px 12px;align-items:baseline;justify-content:center;text-align:center;font-size:16px}
.offer strong{color:var(--acc-tx);text-transform:uppercase;letter-spacing:.08em;font-size:13px}
.offer a{color:var(--acc-tx);font-weight:600}
.faq details{border-bottom:1px solid var(--line);padding:14px 0}
.faq summary{cursor:pointer;font-weight:600;font-size:17px;list-style-position:outside}
.faq details p{margin:10px 0 0;color:var(--mut)}

h3{font-size:20px;${t.caps ? 'font-size:16px;' : ''}}
p{margin-bottom:12px}
.small{font-size:14px;color:var(--mut)}
.center{text-align:center}
.btn{display:inline-block;background:var(--acc);color:var(--acc-ink);text-decoration:none;font-weight:600;font-size:16px;padding:13px 24px;border-radius:${Math.min(r, 999) >= 14 ? 999 : r}px;border:1.5px solid var(--acc);font-family:var(--bf);cursor:pointer;text-align:center}
.btn.big{padding:16px 30px;font-size:17px}
.btn.ghost{background:transparent;color:var(--ink);border-color:${t.dark ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.25)'}}
.top{position:sticky;top:0;z-index:20;background:var(--bg);border-bottom:1px solid var(--line);display:flex;align-items:center;gap:14px;padding:10px 20px}
.top .nm{font-family:var(--hf);font-size:19px;font-weight:600;color:var(--ink);text-decoration:none;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:10px}
.top .nm img{height:34px;width:auto;max-width:90px;object-fit:contain}
.top nav{display:none;gap:20px}
.top nav a{color:var(--ink);text-decoration:none;font-size:15px}
.top .btn{padding:9px 18px;font-size:15px}
@media(min-width:820px){.top nav{display:flex}}
.btn.onlyd{display:none}@media(min-width:820px){.btn.onlym{display:none}.btn.onlyd{display:inline-block}}
.hero{padding:64px 22px;text-align:center}
.hero .hin{max-width:760px;margin:0 auto}
.hero .lead{font-size:clamp(19px,2.6vw,24px);margin-top:16px;color:var(--ink)}
.hero .sub{color:var(--mut);margin-top:4px}
.hero .hbtns{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:28px}
.hlogo{display:flex;justify-content:center;margin-bottom:20px}.hlogo img{max-height:110px;max-width:220px;object-fit:contain}
.hero.minimal{text-align:left}.hero.minimal .hin{max-width:1040px}.hero.minimal .hbtns{justify-content:flex-start}
.hero.minimal h1{font-size:clamp(44px,9vw,92px)}
.hero.cover{position:relative;min-height:min(62vh,680px);display:flex;align-items:flex-end;justify-content:center;color:#fff;padding:90px 22px 48px;overflow:hidden}
@media(min-width:820px){.hero.cover{min-height:min(78vh,680px);padding-bottom:60px}}
.hero.cover .cimg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.hero.cover .shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.25),rgba(0,0,0,.7))}
.hero.cover h1,.hero.cover .lead{text-shadow:0 1px 12px rgba(0,0,0,.35)}
.hero.soft{background:radial-gradient(120% 90% at 50% 0%,${rgba(accent, t.dark ? .22 : .14)},transparent 70%)}
.hero.cover .hin{position:relative}.hero.cover .lead,.hero.cover .sub{color:#fff}
.hero.cover .btn.ghost{color:#fff;border-color:rgba(255,255,255,.7)}
.hero.split{display:grid;gap:30px;align-items:center;max-width:1120px;margin:0 auto;text-align:left}
.hero.split .hbtns{justify-content:flex-start}
.hero.split .himg img{width:100%;aspect-ratio:4/5;max-height:42vh;object-fit:cover;border-radius:var(--r)}
@media(min-width:820px){.hero.split .himg img{max-height:none}}
@media(min-width:820px){.hero.split{grid-template-columns:1.1fr 1fr;padding:70px 32px}}
.sec{max-width:1040px;margin:0 auto;padding:56px 22px;border-top:1px solid var(--line)}
.about{display:grid;gap:28px;align-items:start}
@media(min-width:760px){.about.hasimg{grid-template-columns:320px 1fr}}
.aboutimg{width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:var(--r)}
.menu.list .mrow{padding:16px 0;border-bottom:1px solid var(--line)}
.mline{display:flex;align-items:baseline;gap:10px}
.mline .dots{flex:1;border-bottom:1px dotted var(--mut);opacity:.5;transform:translateY(-5px)}
.price{font-weight:600;white-space:nowrap}
.mrow p,.mcard p{color:var(--mut);font-size:15px;margin:6px 0 0}
.mfoot{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:6px}
.mini{font-size:15px;font-weight:600;text-decoration:none;color:var(--acc-tx);border:1.5px solid var(--acc-tx);padding:10px 20px;border-radius:999px;min-height:44px;display:inline-flex;align-items:center}
.menu.cards{display:grid;gap:16px}
@media(min-width:700px){.menu.cards{grid-template-columns:1fr 1fr}}
.mcard{background:var(--surf);border:1px solid var(--line);border-radius:var(--r);padding:20px;display:flex;flex-direction:column}
.mcard .mtop{display:flex;justify-content:space-between;gap:12px;align-items:baseline}
.mcard .mfoot{margin-top:auto;padding-top:12px}
.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}
@media(min-width:700px){.grid{grid-template-columns:repeat(3,1fr);gap:12px}}
.ph{display:block;position:relative;border:0;padding:0;background:var(--surf);cursor:pointer;overflow:hidden;border-radius:${Math.min(r, 12)}px}
.ph:focus-visible{outline-offset:-4px}
.ph img{width:100%;aspect-ratio:1;object-fit:cover;transition:transform .3s}
.ph:hover img{transform:scale(1.03)}
.play{position:absolute;top:8px;right:10px;color:#fff;text-shadow:0 1px 4px rgba(0,0,0,.6)}
.revs{display:grid;gap:16px}
@media(min-width:760px){.revs{grid-template-columns:repeat(2,1fr)}}
.rev{background:var(--surf);border:1px solid var(--line);border-radius:var(--r);padding:22px}
.rev blockquote{font-size:17px;margin:8px 0 10px}
.rev figcaption{color:var(--mut);font-size:15px}
.grev figcaption{display:flex;align-items:center;gap:9px}.grev figcaption img{border-radius:50%;flex:0 0 28px}.grev small{font-size:13px}
.gsum{font-size:17px;margin:-6px 0 18px}.gr .btn{margin:4px}
.stars{color:var(--acc-tx);letter-spacing:2px}.stars .off{opacity:.25}
.hgrid{display:grid;gap:28px}
@media(min-width:760px){.hgrid{grid-template-columns:1fr 1fr}}
.hours{border-collapse:collapse;width:100%;max-width:420px}
.hours th{text-align:left;font-weight:500;padding:7px 0}.hours td{text-align:right;color:var(--mut)}
.hours tr{border-bottom:1px solid var(--line)}
.addr p{font-size:18px}
.pol{color:var(--mut)}
.contact{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-bottom:22px}
footer{text-align:center;padding:40px 20px 110px;color:var(--mut);font-size:14px;border-top:1px solid var(--line)}
footer a{color:var(--mut)}
.bar{position:fixed;left:0;right:0;bottom:0;z-index:30;padding:10px 16px calc(10px + env(safe-area-inset-bottom));background:var(--bg);border-top:1px solid var(--line);display:flex;gap:10px;transition:transform .2s}
.bar.off{transform:translateY(110%)}
.bar .btn{flex:2;min-height:48px}.bar .btn.ghost{flex:1}
.top .tb{display:none}
@media(min-width:820px){.bar{display:none}footer{padding-bottom:40px}.top .tb{display:inline-block}}
@media(prefers-reduced-motion:reduce){.bar{transition:none}}
.lb{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.9);display:none;align-items:center;justify-content:center;padding:20px}
.lb img{max-height:90vh;max-width:100%;object-fit:contain}
.lb .x{position:absolute;top:10px;right:12px;background:none;border:0;color:#fff;font-size:34px;cursor:pointer;width:48px;height:48px}
.lb .lbk{position:absolute;bottom:calc(20px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);display:none;white-space:nowrap}
.lb figure{display:flex;align-items:center;justify-content:center;max-width:100%}
.pv{background:#1f2937;color:#fff;text-align:center;font-size:14px;padding:8px}
.sl{color:inherit;text-decoration:none;border-bottom:1px solid ${rgba(t.dark ? '#ffffff' : '#000000', .3)}}.sl:hover{border-bottom-color:currentColor}
.gr{margin-top:22px}
.crumb{font-size:14px;color:var(--mut);margin-bottom:14px}.crumb a{color:var(--mut)}
.olist{list-style:none;columns:1}.olist li{display:flex;justify-content:space-between;gap:12px;padding:12px 0;border-bottom:1px solid var(--line)}.olist a{color:var(--ink);font-weight:500}
@media(min-width:760px){.olist{columns:2;column-gap:40px}.olist li{break-inside:avoid}}
.shop{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
@media(min-width:760px){.shop{grid-template-columns:repeat(4,1fr);gap:16px}}
.prod{background:var(--surf);border:1px solid var(--line);border-radius:var(--r);overflow:hidden;display:flex;flex-direction:column}
.pimg{aspect-ratio:1;background:#fff;display:flex;align-items:center;justify-content:center}
.pimg img{width:100%;height:100%;object-fit:contain}
.pimg .pic{font-size:44px}
.pin{padding:12px 14px 14px;display:flex;flex-direction:column;flex:1}
.pin h3{font-size:16px;margin:2px 0 4px;text-transform:none;letter-spacing:0}
.pin .price{font-size:15px}
.pact{margin-top:auto;padding-top:10px}.pact .mini{width:100%;justify-content:center}
.prod[data-card]{cursor:pointer}.pact button.mini{font:inherit;border:0;cursor:pointer}.pact .mini.bn{background:var(--acc);color:var(--acc-ink)}
.buy{position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.45);display:none;align-items:flex-end;justify-content:center;padding:0}
.buy .bin{background:var(--surf);color:var(--ink);width:100%;max-width:460px;border-radius:var(--r) var(--r) 0 0;padding:20px 18px 22px;position:relative;max-height:85vh;overflow:auto}
.buy h3{font-family:var(--hf);font-size:20px;margin:0 36px 2px 0}.buy .bpr{font-weight:600;color:var(--ink);margin-bottom:12px}
.buy .x{position:absolute;top:10px;right:10px;width:36px;height:36px;border:0;background:none;font-size:26px;color:var(--mut);cursor:pointer}
.way{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px 14px;border:1px solid var(--line);border-radius:var(--r);margin-top:8px;text-decoration:none;color:var(--ink);min-height:48px}
.wayf{margin:0}.wayf .way{width:100%;background:none;font:inherit;text-align:left;cursor:pointer}.way.buynow{background:var(--acc);color:var(--acc-ink);border-color:var(--acc)}.way.buynow small{color:inherit;opacity:.85}.bnote{padding:12px 14px;border-radius:var(--r);border:1px solid var(--line);margin:0 0 14px}.bnote.ok{border-color:var(--acc)}
.way b{display:block;font-weight:600}.way small{display:block;color:var(--mut);font-size:13px;margin-top:2px}.way:first-child{border-color:var(--acc)}
@media(min-width:700px){.buy{align-items:center}.buy .bin{border-radius:var(--r)}}
.rail{position:relative;display:flex;grid-template-columns:none;overflow-x:auto;overscroll-behavior-x:contain;scroll-snap-type:x mandatory;gap:10px;padding:2px 2px 10px;-webkit-overflow-scrolling:touch;scrollbar-width:thin}
.rail>*{scroll-snap-align:start}
.shop.rail>.prod{flex:0 0 42%;min-width:0}
.ig.rail>.ph{flex:0 0 38%}
@media(min-width:700px){.shop.rail>.prod{flex-basis:21%}.ig.rail>.ph{flex-basis:19%}}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}`;

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${!robotsIndex ? '<meta name="robots" content="noindex">' : '<meta name="robots" content="index, follow, max-image-preview:large">'}
<link rel="canonical" href="${esc(pageUrl)}">
<meta name="theme-color" content="${esc(t.bg)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(pageUrl)}">
${ogImg ? `<meta property="og:image" content="${esc(ogImg)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${esc(ogImg)}">` : '<meta name="twitter:card" content="summary">'}
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
${FONT_FILES[t.head] ? `<link rel="preload" href="/assets/fonts/${FONT_FILES[t.head]}" as="font" type="font/woff2" crossorigin>` : ''}
<script type="application/ld+json">${ldJson}</script>
<style>${css}</style></head><body>
${o.preview ? `<div class="pv">Preview: only you can see this until you turn your website on.</div>` : ''}
<a class="skip" href="#main">Skip to content</a>
<div class="top"><a class="nm" href="${svcItem ? esc(mainPath) : '#'}">${brand.logo && heroKind !== 'centered' ? `<img src="${esc(brand.logo)}" alt="" height="34">` : ''}<span>${esc(name)}</span></a><nav aria-label="Sections">${navLinks}</nav>${bookBtn('Book', 'tb')}</div>
<main id="main">${hero}${body}</main>
<footer><p><strong>${esc(name)}</strong>${where ? ' · ' + esc(where) : ''}</p>${showAddr ? `<p>${esc(addr)}</p>` : ''}<p>© ${new Date().getFullYear()} ${esc(name)} · <a href="https://slickchart.app/?utm_source=provider_site&amp;utm_medium=footer" rel="noopener">Made with SlickChart</a></p></footer>
${book ? `<div class="bar" id="bar">${svcItem ? `<a class="btn big" href="${esc(bookFor(svcItem.name))}"${bookTgt}>${esc(bookWord)}</a>` : bookBtn('Book now', 'big')}${tel ? `<a class="btn ghost big" href="tel:${esc(tel)}">Call</a>` : ''}</div>` : ''}
<div class="buy" id="buy" role="dialog" aria-modal="true" aria-labelledby="buyt" hidden><div class="bin"><button type="button" class="x" aria-label="Close">×</button><h3 id="buyt"></h3><div class="small bpr"></div><div class="bways"></div></div></div>
<div class="lb" id="lb" role="dialog" aria-modal="true" aria-label="Photo" hidden><button type="button" class="x" aria-label="Close">×</button><figure><img alt=""></figure><a class="btn lbk" href="#">Book this</a></div>
<script>(function(){var lb=document.getElementById('lb'),im=lb.querySelector('img'),bk=lb.querySelector('.lbk'),x=lb.querySelector('.x'),last=null;
function close(){lb.style.display='none';lb.hidden=true;im.src='';document.body.style.overflow='';if(last)last.focus();}
document.querySelectorAll('.ph[data-full]').forEach(function(b){b.addEventListener('click',function(){last=b;im.src=b.getAttribute('data-full');im.alt=(b.querySelector('img')||{}).alt||'';
var h=b.getAttribute('data-book');if(h){bk.href=h;bk.textContent='Book '+(b.getAttribute('data-svc')||'this');bk.style.display='inline-block';}else bk.style.display='none';
lb.hidden=false;lb.style.display='flex';document.body.style.overflow='hidden';x.focus();});});
lb.addEventListener('click',function(e){if(e.target===lb||e.target===x||e.target.tagName==='FIGURE')close();});
document.addEventListener('keydown',function(e){if(lb.hidden)return;if(e.key==='Escape')close();if(e.key==='Tab'){var f=[x,bk].filter(function(n){return n.style.display!=='none';});var i=f.indexOf(document.activeElement);e.preventDefault();f[(i+1)%f.length].focus();}});
var by=document.getElementById('buy'),bl=null;function bclose(){by.hidden=true;by.style.display='none';document.body.style.overflow='';if(bl)bl.focus();}
function bopen(i,src){var t=document.getElementById('bw'+i),b=document.querySelector('[data-buy="'+i+'"]');if(!t||!b)return;bl=src||b;by.querySelector('#buyt').textContent=b.getAttribute('data-name');by.querySelector('.bpr').textContent=b.getAttribute('data-price')||'';var w=by.querySelector('.bways');w.innerHTML='';w.appendChild(t.content.cloneNode(true));by.hidden=false;by.style.display='flex';document.body.style.overflow='hidden';by.querySelector('.x').focus();}
document.querySelectorAll('.prod[data-card]').forEach(function(c){c.addEventListener('click',function(e){if(e.target.closest('a'))return;bopen(c.getAttribute('data-card'),c.querySelector('[data-buy]'));});});
by.addEventListener('click',function(e){if(e.target===by||e.target.classList.contains('x'))bclose();else if(e.target.closest('a.way'))setTimeout(bclose,50);});
document.addEventListener('keydown',function(e){if(!by.hidden&&e.key==='Escape')bclose();});
var bar=document.getElementById('bar'),hb=document.getElementById('hbtns');
if(bar&&hb&&window.IntersectionObserver){bar.classList.add('off');new IntersectionObserver(function(en){bar.classList.toggle('off',en[0].isIntersecting);}).observe(hb);}})();</script>
</body></html>`;
  return html;
}
