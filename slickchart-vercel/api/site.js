// /api/site — her public page settings (2026-12-15). Provider-authed.
//   GET                      -> { cfg, photos:[{id,w,h,caption}], slug, previewKey, instagram:{connected,username,available}, menu:{from,items:[{name,mins}]} }
//   PUT    { cfg }           -> { cfg }               save settings (cleaned in lib/site.js)
//   POST   { photo, w, h, caption } -> { id }        add one photo (a resized JPEG data URL)
//   POST   { rrTest: true }  -> { ok }                send her a test Google review request (to her own email)
//   DELETE ?id=<photoId>     -> { ok }                remove one of HER photos
//
// ISOLATION (CLAUDE.md §0.1): the provider is resolved from the verified, still-valid session only
// (providerFromReqChecked). Every read and write below is keyed by that id; a photo id from the
// request only ever matches within her own rows.
import { dbEnabled, getKVValue } from '../lib/db.js';
import { providerFromReqChecked } from '../lib/square.js';
import { getSlugForProvider } from '../lib/consult.js';
import { getSiteConfig, saveSiteConfig, listPhotos, addPhoto, deletePhoto, previewKey } from '../lib/site.js';
import { connectionStatus } from '../lib/instagram.js';
import { connectionStatus as gbpStatus } from '../lib/gbp.js';
import { TEMPLATES } from '../lib/site-templates.js';
import { SECTION_LABELS } from '../lib/site.js';
import { siteMenu, bookPath } from '../lib/site-render.js';
import { getBookingConfig, getHours, squareBookingSite } from '../lib/booking.js';
import { readBizInfo } from '../lib/biz-info.js';
import { payStatus } from '../lib/site-buy.js';

export const config = { api: { bodyParser: { sizeLimit: '3mb' } } };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!dbEnabled()) { res.status(200).json({ ok: false, error: 'Not available right now.' }); return; }
  const provider = await providerFromReqChecked(req);
  if (!provider) { res.status(401).json({ error: 'Please sign in again.' }); return; }
  try {
    // Her Square booking site, so "Turn on online booking" on Your website can use it in one tap. Her own
    // connection only (provider from the verified session); nothing is saved here, the app saves it.
    if (req.method === 'GET' && String((req.query || {}).squareBooking || '') === '1') {
      const r = await squareBookingSite(provider).catch(() => ({ connected: false, url: '' }));
      res.status(200).json({ ok: true, connected: !!r.connected, url: r.url || '' });
      return;
    }
    if (req.method === 'GET') {
      const [cfg, photos, slug, ig, menu, gbp] = await Promise.all([getSiteConfig(provider), listPhotos(provider), getSlugForProvider(provider), connectionStatus(provider).catch(() => ({ connected: false, available: false })),
        siteMenu(provider, null, true).catch(() => null), gbpStatus(provider).catch(() => ({ connected: false, available: false }))]);
      // The services her page actually shows (Square's catalog when connected, else her app's menu), so the
      // editor lists the same ones and never the app's starter menu (Ashley 2026-12-18). null = could not read.
      const svcMenu = Array.isArray(menu) ? { from: menu.from || '', items: menu.slice(0, 60).map(m => ({ name: m.name, mins: m.mins || 0 })) } : null;
      // How a visitor books from her website (the same answer the page uses), so the editor can say so
      // at the top when there is no way at all (Ashley 2026-12-18: her page had no Book button).
      let book = null;
      try { const [bc, hrs, biz] = await Promise.all([getBookingConfig(provider), getHours(provider).catch(() => null), readBizInfo(provider, getKVValue).catch(() => ({}))]); book = { how: bookPath(slug || 'x', bc, hrs, cfg, biz).how, bookingOn: !!bc.on, squareUrl: !!bc.squareUrl,
        // Deposits when clients book from her website (2026-12-28): her own settings, read here for the editor's card.
        deposit: { on: !!(bc.depositOn || (bc.square && bc.square.depositMode && bc.square.depositMode !== 'none')), amount: +bc.depositAmount || 0, fromSquare: !!(bc.square && bc.square.depositMode && bc.square.depositMode !== 'none'), card: !!bc.cardOnFile } }; } catch (e) { book = null; }
      // Can her products be bought on her website (her own Square, priced products)? For the editor's prompt.
      const pay = await payStatus(provider).catch(() => null);
      res.status(200).json({ ok: true, pay, cfg, photos, slug, previewKey: previewKey(provider, 6 * 3600), instagram: ig, google: gbp, templates: TEMPLATES, sectionLabels: SECTION_LABELS, menu: svcMenu, book });
      return;
    }
    if (req.method === 'PUT') {
      const cfg = await saveSiteConfig(provider, req.body && req.body.cfg);
      res.status(200).json({ ok: true, cfg });
      return;
    }
    if (req.method === 'POST') {
      const b = req.body || {};
      // Her review-request test: the email as clients get it, sent to HER account address only.
      if (b.rrTest) {
        const { sendTest } = await import('../lib/review-requests.js');
        const r = await sendTest(provider);
        if (r.error) { res.status(400).json({ error: r.error }); return; }
        res.status(200).json({ ok: true });
        return;
      }
      const r = await addPhoto(provider, b.photo, b.w, b.h, b.caption);
      if (r.error) { res.status(400).json({ error: r.error }); return; }
      res.status(200).json({ ok: true, id: r.id });
      return;
    }
    if (req.method === 'DELETE') {
      const id = String((req.query && req.query.id) || '');
      await deletePhoto(provider, id);
      // Take it off the page too, so a removed photo never leaves a broken square behind.
      const cfg = await getSiteConfig(provider);
      await saveSiteConfig(provider, cfg);
      res.status(200).json({ ok: true });
      return;
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    try { console.error('[site]', e && e.stack || e); } catch (_) {}
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
}
