// /api/gbp — connect her Google Business Profile so her real Google reviews show on her website
// (2026-12-19, lib/gbp.js). Provider-authed.
//   GET              -> { connected, available, location, title, locations:[{name,title,addr}], rating, count }
//   POST             -> { url }   the Google sign-in address, with a signed 10-minute state naming HER
//   POST {location}  -> { ok }    which of HER listings shows (must be in the list her own token returned)
//   DELETE           -> { ok }    disconnect (permission revoked at Google, row deleted)
// Identity comes from the verified session only (CLAUDE.md §0.1); the callback trusts the SIGNED state.
import { dbEnabled } from '../lib/db.js';
import { providerFromReqChecked } from '../lib/square.js';
import { signToken } from '../lib/auth.js';
import { gbpEnabled, authorizeUrl, connectionStatus, chooseLocation, disconnect } from '../lib/gbp.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!dbEnabled()) { res.status(200).json({ connected: false, available: false }); return; }
  const provider = await providerFromReqChecked(req);
  if (!provider) { res.status(401).json({ error: 'Please sign in again.' }); return; }
  try {
    if (req.method === 'GET') { res.status(200).json(await connectionStatus(provider)); return; }
    if (req.method === 'POST') {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      if (body.location) {
        const ok = await chooseLocation(provider, String(body.location).slice(0, 200));
        if (!ok) { res.status(400).json({ error: 'That listing is not on your Google account.' }); return; }
        res.status(200).json({ ok: true }); return;
      }
      if (!gbpEnabled()) { res.status(503).json({ error: 'Google reviews are not switched on yet.' }); return; }
      const secret = process.env.SESSION_SECRET || '';
      const fromApp = String((req.query && req.query.app) || '') === '1';
      const state = signToken(Object.assign({ u: provider, p: 'gbp', k: 'gbp' }, fromApp ? { a: 1 } : {}), secret, 600);
      res.status(200).json({ url: authorizeUrl(state) });
      return;
    }
    if (req.method === 'DELETE') { await disconnect(provider); res.status(200).json({ ok: true }); return; }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    try { console.error('[gbp]', e && e.stack || e); } catch (_) {}
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
}
