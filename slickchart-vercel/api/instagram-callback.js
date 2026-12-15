// GET /api/instagram-callback?code=...&state=... — Instagram sends her back here after she says yes.
// The signed state (made by /api/instagram for her verified session) says whose connection this is;
// nothing else in the request is trusted for identity.
import { verifyToken } from '../lib/auth.js';
import { exchangeCode, storeConnection, getConnection } from '../lib/instagram.js';
import { appReturnPage } from './square/callback.js';

function back(res, params, toApp) {
  const qs = new URLSearchParams(params).toString();
  if (toApp) { appReturnPage(res, 'slickchart://oauth?' + qs, params.ig === 'connected' ? 'Instagram connected' : 'Instagram was not connected'); return; }
  res.writeHead(302, { Location: 'https://slickchart.app/slickchart?' + qs });
  res.end();
}

export default async function handler(req, res) {
  const secret = process.env.SESSION_SECRET || '';
  const q = req.query || {};
  const payload = (secret && q.state) ? verifyToken(String(q.state), secret, { scope: 'ig' }) : null;
  const toApp = !!(payload && payload.a === 1);
  if (q.error) { back(res, { ig: 'error', reason: String(q.error_reason || q.error).slice(0, 60) }, toApp); return; }
  if (!payload || payload.p !== 'ig' || !payload.u) { back(res, { ig: 'error', reason: 'invalid_state' }, false); return; }
  if (!q.code) { back(res, { ig: 'error', reason: 'no_code' }, toApp); return; }
  try {
    const t = await exchangeCode(String(q.code));
    await storeConnection(payload.u, t);
    back(res, { ig: 'connected' }, toApp);
  } catch (e) {
    // A phone can open the callback twice; the second finds the code used. Connected is connected.
    try { await new Promise(r => setTimeout(r, 600)); const c = await getConnection(payload.u); if (c && c.token_enc) { back(res, { ig: 'connected' }, toApp); return; } } catch (_) {}
    back(res, { ig: 'error', reason: String((e && e.message) || 'failed').slice(0, 80) }, toApp);
  }
}
