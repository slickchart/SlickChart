// Public (token-authed): a client opens their personal link; we return only THEIR
// data blob (summaries, aftercare, forms, photos) plus the provider's shared
// branding, looked up separately — not duplicated inside every client's own row,
// which doesn't scale as a client list grows (this used to cause outsized sync
// payloads once a provider had more than a few clients).
import { dbEnabled, getKVValue } from '../lib/db.js';
import { readBizInfo, scrubDemoBiz, isDemoBiz } from '../lib/biz-info.js';
import { scrubDemoLinks, scrubDemoCatalog } from '../lib/outbound-guard.js';
import { ensureClientTables, getClientByToken, markOpened, latestMyProducts } from '../lib/clients.js';
import { logLinkHit } from '../lib/link-hits.js';
import { getBookingConfig, listServices, serviceDeposit } from '../lib/booking.js';

export default async function handler(req, res) {
  if (!dbEnabled()) { res.status(404).json({ error: 'Not found' }); return; }
  const token = (req.query && req.query.t) || (req.body && req.body.t) || '';
  if (!token) { res.status(400).json({ error: 'Missing link token' }); return; }
  try {
    await ensureClientTables();
    const c = await getClientByToken(String(token));
    if (!c) { res.status(404).json({ error: 'This link is not valid or has been removed.' }); return; }
    markOpened(String(token)).catch(() => {});
    logLinkHit(c, 'data', req.headers && req.headers['user-agent']).catch(() => {});
    const data = Object.assign({}, c.data || {});
    // Sharing turned off: never hand the client the photo list, whatever an older write left stored.
    if (data.photosShared === false) data.progressPhotos = [];
    try {
      const raw = await getKVValue(c.provider_id, 'sc_brand_colors');
      if (raw) data.brand = JSON.parse(raw);
    } catch (e) { /* fall back to whatever (if anything) was already in data.brand */ }
    // Provider identity backfill. providerName/studio ride inside the client's own blob, written when
    // the provider last published this client's space — so a client invited before the provider filled
    // in their business info (or whose blob predates these fields) arrives with them blank, and the
    // client app then has no real name to show. Fill them from the provider's live business info here.
    // Scoped to c.provider_id, which comes from the token's own client row — never from the request.
    try {
      // A blob published while her settings still held the old demo studio carries its name, site and
      // address: drop those first so the live (scrubbed) details fill them instead (2026-12-17).
      { const was = { name: data.studio, website: data.website, address: data.studioAddress, phone: data.studioPhone, ownerName: data.providerName };
        const s = scrubDemoBiz(was);
        if ('studio' in data) data.studio = s.name; if ('website' in data) data.website = s.website;
        if ('studioAddress' in data) data.studioAddress = s.address; if ('studioPhone' in data) data.studioPhone = s.phone;
        // "Jessica" is the demo owner's first name: only dropped when it came with the demo studio.
        if (isDemoBiz(was) && /^jessica$/i.test(String(data.providerName || '').trim())) data.providerName = ''; }
      const needName = !String(data.providerName || '').trim();
      const needStudio = !String(data.studio || '').trim();
      if (needName || needStudio) {
        const biz = await readBizInfo(c.provider_id, getKVValue);
        if (biz && typeof biz === 'object') {
          if (needStudio && biz.name) data.studio = String(biz.name).trim();
          if (needName) {
            // Same derivation the provider app uses: owner name (or business name), first word only.
            const who = String(biz.ownerName || biz.name || '').trim();
            const first = who ? (who.split(',')[0].trim().split(/\s+/)[0] || '') : '';
            if (first) data.providerName = first;
          }
          if (!String(data.website || '').trim() && biz.website) data.website = String(biz.website).trim();
        }
      }
    } catch (e) { /* best-effort — the client app falls back to neutral wording, never the demo seed */ }
    try {
      const rawCat = await getKVValue(c.provider_id, 'sc_shop_catalog');
      // Never the sample products' demo links (Safety Board 2026-12-18; lib/outbound-guard.js).
      if (rawCat) data.catalog = scrubDemoCatalog(JSON.parse(rawCat));
    } catch (e) { /* no catalog published yet — client shows recommended only */ }
    try {
      const rawCfg = await getKVValue(c.provider_id, 'sc_checkin_cfg');
      // Her live config wins (so a change reaches clients without re-saving each one), but the comfort
      // parts a welcome package hid for THIS client (checkinHide, stamped in the blob) stay hidden.
      if (rawCfg) data.checkinCfg = applyCheckinHide(JSON.parse(rawCfg), data.checkinHide);
    } catch (e) { /* no saved check-in config yet, client falls back to defaults */ }
    // THE SERVICES THIS CLIENT MAY REQUEST — her real catalog and nothing invented.
    //
    // This read sc_service_menu directly, so a provider on Square was offering her clients the app's
    // own menu while booking out of a different catalog: Ashley, 2026-10-12, "the preferred services
    // do not match the service catalog". listServices() is the one resolver — Square's catalog when
    // she has Square, her own service menu when she does not, and an EMPTY list when she has listed
    // nothing, which the client app shows honestly instead of offering a made-up "Appointment".
    //
    // The provider id comes from the token's own row (getClientByToken), never from the request, so
    // a client can only ever be told about their own provider's services (CLAUDE.md 0.1, 0.3).
    try {
      const svcCfg = await getBookingConfig(c.provider_id);
      const svc = await listServices(c.provider_id, svcCfg);
      data.services = (svc || []).map(s => String((s && s.name) || '').trim()).filter(Boolean);
      // What each one needs up front, so the booking screen says so before they pick a time (the same
      // amounts her own public booking page already shows anyone). Only services that take one.
      try {
        const dep = {};
        (svc || []).forEach(s => { const n = String((s && s.name) || '').trim(); const d = n ? serviceDeposit(s, svcCfg) : 0; if (d > 0) dep[n] = d; });
        if (Object.keys(dep).length) data.serviceDeposits = dep;
      } catch (e) {}
      // Her own Square booking page, when she chose it: the client's Book button opens it there.
      if (svcCfg.squareUrl) data.squareBookingUrl = svcCfg.squareUrl;
      // She books requests from her clients' app straight in (2026-12-27). Same rule client-submit enforces.
      if (svcCfg.appMode === 'instant' && !svcCfg.squareUrl) data.bookInstant = true;
      // Card on the booking screen (2026-12-16): a deposit is paid, and/or the card saved, BEFORE the
      // request goes. Public values only (Square's app id and her location), as her booking page shows.
      if (svcCfg.cardOnFile || data.serviceDeposits) {
        try {
          const { bookingPayConfig } = await import('../lib/booking-pay.js');
          const pc = await bookingPayConfig(c.provider_id);
          if (pc) data.bookingPay = { appId: pc.appId, locationId: pc.locationId, env: pc.env, currency: pc.currency, card: !!svcCfg.cardOnFile, policy: svcCfg.cardPolicy || '' };
        } catch (e) {}
      }
    } catch (e) { /* Square or the menu unreadable — the client app shows its empty state */ }
    // The products this client said they use (their own latest list). Her comments ride in the blob
    // (data.myProducts), written by her app; this is only the client's own list, by their own token.
    try {
      const mp = await latestMyProducts(c.id, c.provider_id);
      if (mp) data.myProductsLive = mp;
    } catch (e) { /* the blob's copy (if any) still shows */ }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.status(200).json({
      ok: true,
      // Last pass: no link to a demo place, no demo Amazon tag, anywhere a client reads (2026-12-18).
      client: { id: c.id, name: c.name || '', email: c.email || '', data: scrubDemoLinks(data) }
    });
  } catch (e) { console.error('[client-data] failed:', e && e.stack || e); res.status(e.status || 500).json({ error: 'Something went wrong. Please try again.' }); }
}

// Same rule as _ciCfgForClient in slickchart.html.
function applyCheckinHide(cfg, hide) {
  if (!cfg || typeof cfg !== 'object' || !Array.isArray(hide) || !hide.length) return cfg;
  const o = Object.assign({}, cfg);
  if (hide.indexOf('warmth') >= 0) { o.blankets = []; o.heat = []; }
  if (hide.indexOf('drinks') >= 0) { o.drinks = []; o.snacksOn = false; o.drinksCustom = false; o.snacksCustom = false; }
  if (hide.indexOf('music') >= 0) { o.music = []; o.musicCustom = false; }
  if (!((o.drinks || []).length || (o.snacksOn && (o.snacks || []).length) || (o.music || []).length || (o.heat || []).filter(h => h && h.on !== false).length || (o.blankets || []).length)) o.chairComfortOn = false;
  return o;
}
