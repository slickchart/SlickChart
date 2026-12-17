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

const DAY_LABEL = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
const DAY_SCHEMA = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
const DAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

// What she does, in the words people search with, and the schema.org type that fits it best.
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
  const city = String(biz.city || '').trim(), state = String(biz.state || '').trim();
  const place = [city, state].filter(Boolean).join(', ');
  const tradeLine = trade.words.slice(0, 3).join(' · ');
  const where = trade.main && place ? `${trade.main} in ${place}` : (trade.main || place);
  const pageUrl = o.origin + '/book/' + encodeURIComponent(o.slug);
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
  const bookBtn = (label, cls, extra) => book ? `<a class="btn ${cls || ''}" href="${esc(book)}${extra || ''}">${esc(label || 'Book now')}</a>` : '';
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
  const chip = reviewsAll.length >= 5 && on('reviews') ? `<a class="chip" href="#reviews">${reviewsAll.length} client reviews</a>` : '';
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
  if (offer) hero += `<div class="offer"><strong>New clients</strong><span>${esc(offer)}</span>${book ? `<a href="${esc(book)}">Book your first visit</a>` : ''}</div>`;

  // ── sections ──
  const secs = {};
  if (about) {
    const ap = cfg.aboutPhotoId && photoById[cfg.aboutPhotoId] ? `<img class="aboutimg" src="${esc(photoUrl(cfg.aboutPhotoId))}" alt="${esc(biz.ownerName ? biz.ownerName + ', ' + (trade.main || 'owner') : name)}" loading="lazy">` : '';
    secs.about = `<section id="about" class="sec about${ap ? ' hasimg' : ''}">${ap}<div><h2>About${biz.ownerName ? ' ' + esc(String(biz.ownerName).split(/\s+/)[0]) : ''}</h2>${paras(about)}${biz.license ? `<p class="small">Licensed ${esc(trade.main || 'professional')}${place ? ' · ' + esc(place) : ''}</p>` : ''}</div></section>`;
  }
  let menu = (o.menu || []).filter(m => m && m.name);
  // Her "most popular" (up to 3) lead the menu with a tag: best-sellers first.
  const popSet = new Set((cfg.popular || []).map(n => String(n).toLowerCase().trim()));
  const isPop = m => popSet.has(String(m.name).toLowerCase().trim());
  if (popSet.size) menu = menu.filter(isPop).concat(menu.filter(m => !isPop(m)));
  if (menu.length) {
    const rows = menu.map(m => {
      const price = cfg.showPrices ? money(m.price) : '';
      const dur = m.mins ? m.mins + ' min' : '';
      const meta = [dur].filter(Boolean).join(' · ');
      const bk = book ? `<a class="mini" href="${esc(book)}&amp;svc=${encodeURIComponent(m.name)}" aria-label="Book ${esc(m.name)}">Book</a>` : '';
      const tag = isPop(m) ? '<span class="tag">Popular</span>' : '';
      return t.menu === 'cards'
        ? `<div class="mcard"><div class="mtop"><h3>${esc(m.name)}${tag}</h3>${price ? `<span class="price">${esc(price)}</span>` : ''}</div>${m.desc ? `<p>${esc(String(m.desc).slice(0, 300))}</p>` : ''}<div class="mfoot"><span class="small">${esc(meta)}</span>${bk}</div></div>`
        : `<div class="mrow"><div class="mline"><h3>${esc(m.name)}${tag}</h3><span class="dots"></span>${price ? `<span class="price">${esc(price)}</span>` : ''}</div>${m.desc ? `<p>${esc(String(m.desc).slice(0, 300))}</p>` : ''}<div class="mfoot"><span class="small">${esc(meta)}</span>${bk}</div></div>`;
    }).join('');
    // The heading names her real top services and her town once (never the whole list: stuffing).
    const top2 = menu.slice(0, 2).map(m => String(m.name).trim()).filter(n => n.length <= 40);
    const kw = top2.length ? top2.join(' & ') + (city ? ' in ' + city : '') : '';
    secs.menu = `<section id="menu" class="sec"><h2>Services &amp; prices</h2>${kw ? `<p class="h2s">${esc(kw)}</p>` : ''}<div class="menu ${t.menu}">${rows}</div></section>`;
  }
  const pf = (cfg.portfolio || []).map(id => photoById[id]).filter(Boolean);
  if (pf.length) {
    secs.portfolio = `<section id="portfolio" class="sec"><h2>Portfolio</h2><div class="grid">${pf.map((p, i) => `<button type="button" class="ph" data-full="${esc(photoUrl(p.id))}"${book && p.caption && menuNames[String(p.caption).toLowerCase().trim()] ? ` data-book="${esc(book)}&amp;svc=${encodeURIComponent(menuNames[String(p.caption).toLowerCase().trim()])}" data-svc="${esc(menuNames[String(p.caption).toLowerCase().trim()])}"` : ''} aria-label="Open photo ${i + 1}${p.caption ? ': ' + esc(p.caption) : ''}"><img src="${esc(photoUrl(p.id))}" alt="${esc(altFor(p, i))}" loading="lazy"${p.w && p.h ? ` width="${p.w}" height="${p.h}"` : ''}></button>`).join('')}</div></section>`;
  }
  if (o.ig && o.ig.posts && o.ig.posts.length) {
    secs.instagram = `<section id="instagram" class="sec"><h2>On Instagram</h2><div class="grid ig">${o.ig.posts.map((p, i) => `<a class="ph" href="${esc(p.link || ('https://www.instagram.com/' + ig + '/'))}" target="_blank" rel="noopener"><img src="${esc(p.img)}" alt="${esc(p.alt || ('Instagram post ' + (i + 1) + ' from ' + name))}" loading="lazy" referrerpolicy="no-referrer">${p.video ? '<span class="play">▶</span>' : ''}</a>`).join('')}</div>${ig ? `<p class="center"><a class="btn ghost" href="https://www.instagram.com/${esc(ig)}/" target="_blank" rel="noopener">Follow @${esc(ig)}</a></p>` : ''}</section>`;
  } else if (ig) {
    secs.instagram = `<section id="instagram" class="sec center"><h2>Follow along</h2><p>See my latest work on Instagram.</p><p><a class="btn ghost" href="https://www.instagram.com/${esc(ig)}/" target="_blank" rel="noopener">@${esc(ig)} on Instagram</a></p></section>`;
  }
  const reviews = reviewsAll.slice().reverse();   // the one she added last first
  if (reviews.length) {
    secs.reviews = `<section id="reviews" class="sec"><h2>Client reviews</h2><div class="revs">${reviews.map(r => `<figure class="rev">${r.stars ? `<div class="stars" role="img" aria-label="${r.stars} out of 5 stars"><span aria-hidden="true">${'★'.repeat(r.stars)}${'<span class="off">★</span>'.repeat(5 - r.stars)}</span></div>` : ''}<blockquote>${esc(r.text)}</blockquote>${r.name || r.svc ? `<figcaption>${esc([r.name, r.svc ? r.svc + ' client' : ''].filter(Boolean).join(' · '))}</figcaption>` : ''}</figure>`).join('')}</div></section>`;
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
    secs.contact = `<section id="contact" class="sec center"><h2>Get in touch</h2><div class="contact">${phone ? `<a class="btn ghost" href="tel:${esc(phone.replace(/[^\d+]/g, ''))}">Call ${esc(phone)}</a>` : ''}${email ? `<a class="btn ghost" href="mailto:${esc(email)}">Email me</a>` : ''}${ig ? `<a class="btn ghost" href="https://www.instagram.com/${esc(ig)}/" target="_blank" rel="noopener">Instagram</a>` : ''}${site ? `<a class="btn ghost" href="${esc(site)}" target="_blank" rel="noopener">Website</a>` : ''}</div>${bookBtn('Book your visit', 'big')}</section>`;
  }
  const body = (cfg.sections || []).filter(s => s.on && secs[s.id]).map(s => secs[s.id]).join('');
  const navLinks = (cfg.sections || []).filter(s => s.on && secs[s.id] && ['about', 'menu', 'portfolio', 'reviews', 'faq', 'contact'].includes(s.id))
    .map(s => `<a href="#${s.id}">${{ about: 'About', menu: 'Services', portfolio: 'Work', reviews: 'Reviews', faq: 'FAQ', contact: 'Contact' }[s.id]}</a>`).join('');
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
  if (!desc) desc = `${name}${where ? ', ' + where : ''}.${menu.length ? ' ' + menu.slice(0, 4).map(m => m.name).join(', ') + '.' : ''}${book ? ' Book online.' : ''}`;
  if (desc.length > 158) desc = desc.slice(0, 155).replace(/\s+\S*$/, '') + '…';
  const ogImg = cover ? absPhoto(cfg.coverId) : (pf[0] ? absPhoto(pf[0].id) : (/^https:\/\//.test(brand.logo || '') ? brand.logo : ''));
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
  if (book) ld.potentialAction = { '@type': 'ReserveAction', target: o.origin + book };
  const ldJson = jsonForScript(JSON.parse(JSON.stringify(ld)));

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
.pv{background:#1f2937;color:#fff;text-align:center;font-size:14px;padding:8px}`;

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${o.preview || thin ? '<meta name="robots" content="noindex">' : '<meta name="robots" content="index, follow, max-image-preview:large">'}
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
${o.preview ? `<div class="pv">Preview: only you can see this until you turn your page on.</div>` : ''}
<a class="skip" href="#main">Skip to content</a>
<div class="top"><a class="nm" href="#">${brand.logo && heroKind !== 'centered' ? `<img src="${esc(brand.logo)}" alt="" height="34">` : ''}<span>${esc(name)}</span></a><nav aria-label="Sections">${navLinks}</nav>${bookBtn('Book', 'tb')}</div>
<main id="main">${hero}${body}</main>
<footer><p><strong>${esc(name)}</strong>${where ? ' · ' + esc(where) : ''}</p>${showAddr ? `<p>${esc(addr)}</p>` : ''}<p>© ${new Date().getFullYear()} ${esc(name)} · <a href="https://slickchart.app/?utm_source=provider_site&amp;utm_medium=footer" rel="noopener">Made with SlickChart</a></p></footer>
${book ? `<div class="bar" id="bar">${bookBtn('Book now', 'big')}${tel ? `<a class="btn ghost big" href="tel:${esc(tel)}">Call</a>` : ''}</div>` : ''}
<div class="lb" id="lb" role="dialog" aria-modal="true" aria-label="Photo" hidden><button type="button" class="x" aria-label="Close">×</button><figure><img alt=""></figure><a class="btn lbk" href="#">Book this</a></div>
<script>(function(){var lb=document.getElementById('lb'),im=lb.querySelector('img'),bk=lb.querySelector('.lbk'),x=lb.querySelector('.x'),last=null;
function close(){lb.style.display='none';lb.hidden=true;im.src='';document.body.style.overflow='';if(last)last.focus();}
document.querySelectorAll('.ph[data-full]').forEach(function(b){b.addEventListener('click',function(){last=b;im.src=b.getAttribute('data-full');im.alt=(b.querySelector('img')||{}).alt||'';
var h=b.getAttribute('data-book');if(h){bk.href=h;bk.textContent='Book '+(b.getAttribute('data-svc')||'this');bk.style.display='inline-block';}else bk.style.display='none';
lb.hidden=false;lb.style.display='flex';document.body.style.overflow='hidden';x.focus();});});
lb.addEventListener('click',function(e){if(e.target===lb||e.target===x||e.target.tagName==='FIGURE')close();});
document.addEventListener('keydown',function(e){if(lb.hidden)return;if(e.key==='Escape')close();if(e.key==='Tab'){var f=[x,bk].filter(function(n){return n.style.display!=='none';});var i=f.indexOf(document.activeElement);e.preventDefault();f[(i+1)%f.length].focus();}});
var bar=document.getElementById('bar'),hb=document.getElementById('hbtns');
if(bar&&hb&&window.IntersectionObserver){bar.classList.add('off');new IntersectionObserver(function(en){bar.classList.toggle('off',en[0].isIntersecting);}).observe(hb);}})();</script>
</body></html>`;
  return html;
}
