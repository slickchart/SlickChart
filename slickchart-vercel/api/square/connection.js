// GET    /api/square/connection  → { connected, merchantId, env, oauth }
// DELETE /api/square/connection  → disconnects this provider's Square
import { getConnection, connectionExpiry, disconnect, providerFromReqChecked, squareConfig } from '../../lib/square.js';

export default async function handler(req, res) {
  const providerId = await providerFromReqChecked(req);
  const cfg = squareConfig();
  const oauthConfigured = !!(cfg.appId && cfg.appSecret);
  if (req.method === 'DELETE') {
    if (!providerId) { res.status(401).json({ error: 'Please log in first.' }); return; }
    try { await disconnect(providerId); res.status(200).json({ ok: true }); }
    catch (e) { console.error('[connection] failed:', e && e.stack || e); res.status(e.status || 500).json({ error: 'Something went wrong. Please try again.' }); }
    return;
  }
  // GET status
  try {
    let conn = null;
    if (providerId) conn = await getConnection(providerId);
    const hasOwn = !!(conn && conn.token);
    // Her own connection exists but expired: say so, so the app can ask her to reconnect.
    let exp = { expired: false, expiredAt: null };
    if (providerId && !hasOwn) { try { exp = await connectionExpiry(providerId); } catch (e) {} }
    // "Connected" means this account has its OWN Square OAuth connection — nothing else. There is no
    // deployment-wide/shared token anymore, so an account is never reported connected off someone else's.
    // ?rules=1: the booking rules her OWN Square enforces, which SlickChart mirrors (lib/booking.js),
    // plus what each of her services needs up front, so her Booking link screen can show her exactly
    // what is being followed. Her own connection only; nothing here reads another account.
    let rules;
    if (hasOwn && req.query && req.query.rules) {
      try {
        const bk = await import('../../lib/booking.js');
        const r = await bk.squareBookingRules(providerId);
        if (r) {
          const bcfg = await bk.getBookingConfig(providerId);
          const list = await bk.listServices(providerId, bcfg);
          rules = Object.assign({}, r, { services: (list || []).filter(x => x && x.fromSquare).slice(0, 60).map(x => ({ name: x.name, deposit: bk.serviceDeposit(x, bcfg), variablePrice: !!x.variablePrice, bookableOnline: !!x.bookableOnline })) });
        } else rules = null;
      } catch (e) { rules = null; }
    }
    res.status(200).json({
      rules,
      connected: hasOwn,
      oauth: hasOwn,
      oauthConfigured,
      env: cfg.env,
      merchantId: conn ? conn.merchantId : null,
      expired: !!exp.expired,
      expiredAt: exp.expiredAt || null
    });
  } catch (e) { console.error('[connection] failed:', e && e.stack || e); res.status(e.status || 500).json({ error: 'Something went wrong. Please try again.' }); }
}
