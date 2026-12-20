// GET /api/gbp-callback?code=...&state=... — Google sends her back here after she says yes.
// The signed state (made by /api/gbp for her verified session) says whose connection this is;
// nothing else in the request is trusted for identity.
import { verifyToken } from '../lib/auth.js';
import { exchangeCode, storeConnection, getConnection } from '../lib/gbp.js';
import { appReturnPage } from './square/callback.js';

function back(res, params, toApp) {
  const qs = new URLSearchParams(params).toString();
  if (toApp) { appReturnPage(res, 'slickchart://oauth?' + qs, params.gbp === 'connected' ? 'Google reviews connected' : 'Google was not connected'); return; }
  res.writeHead(302, { Location: 'https://slickchart.app/slickchart?' + qs });
  res.end();
}

export default async function handler(req, res) {
  const secret = process.env.SESSION_SECRET || '';
  const q = req.query || {};
  const payload = (secret && q.state) ? verifyToken(String(q.state), secret, { scope: 'gbp' }) : null;
  const toApp = !!(payload && payload.a === 1);
  if (q.error) { back(res, { gbp: 'error', reason: String(q.error).slice(0, 60) }, toApp); return; }
  if (!payload || payload.p !== 'gbp' || !payload.u) { back(res, { gbp: 'error', reason: 'invalid_state' }, false); return; }
  if (!q.code) { back(res, { gbp: 'error', reason: 'no_code' }, toApp); return; }
  try {
    const t = await exchangeCode(String(q.code));
    if (!t.locations.length) { back(res, { gbp: 'error', reason: 'no_listing' }, toApp); return; }
    await storeConnection(payload.u, t);
    back(res, { gbp: 'connected' }, toApp);
  } catch (e) {
    // A phone can open the callback twice; the second finds the code used. Connected is connected.
    try { await new Promise(r => setTimeout(r, 600)); const c = await getConnection(payload.u); if (c && c.refresh_enc) { back(res, { gbp: 'connected' }, toApp); return; } } catch (_) {}
    try { console.error('[gbp-callback]', e && e.message); } catch (_) {}
    back(res, { gbp: 'error', reason: String((e && e.message) || 'failed').slice(0, 80) }, toApp);
  }
}
