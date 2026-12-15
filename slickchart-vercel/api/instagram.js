// /api/instagram — connect her Instagram to her public page (2026-12-15). Provider-authed.
//   GET     -> { connected, username, available }
//   POST    -> { url }   the Instagram sign-in address, with a signed 10-minute state naming HER
//   DELETE  -> { ok }    disconnect (her token is deleted)
// Identity comes from the verified session only (CLAUDE.md §0.1); the callback trusts the SIGNED
// state, exactly as Square's does.
import { dbEnabled } from '../lib/db.js';
import { providerFromReqChecked } from '../lib/square.js';
import { signToken } from '../lib/auth.js';
import { igEnabled, authorizeUrl, connectionStatus, disconnect } from '../lib/instagram.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!dbEnabled()) { res.status(200).json({ connected: false, available: false }); return; }
  const provider = await providerFromReqChecked(req);
  if (!provider) { res.status(401).json({ error: 'Please sign in again.' }); return; }
  try {
    if (req.method === 'GET') { res.status(200).json(await connectionStatus(provider)); return; }
    if (req.method === 'POST') {
      if (!igEnabled()) { res.status(503).json({ error: 'Instagram connect is not switched on yet.' }); return; }
      const secret = process.env.SESSION_SECRET || '';
      const fromApp = String((req.query && req.query.app) || '') === '1';
      const state = signToken(Object.assign({ u: provider, p: 'ig', k: 'ig' }, fromApp ? { a: 1 } : {}), secret, 600);
      res.status(200).json({ url: authorizeUrl(state) });
      return;
    }
    if (req.method === 'DELETE') { await disconnect(provider); res.status(200).json({ ok: true }); return; }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    try { console.error('[instagram]', e && e.stack || e); } catch (_) {}
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
}
