// GET  /api/signup-source  -> { ask: true|false }   should the app ask "How did you find SlickChart?"
// POST /api/signup-source  { answer: '<key>', other?: '<her words>' }  -> { ok }
//
// Ashley, 2026-12-05: she asked where her sign-ups come from, and for 21 of 22 nothing had been
// saved (the homepage's source was being dropped by Stripe, see lib/referral.js parseClientRef). She
// chose to ask them: one question with tap answers, once, in the app. The answer goes on the
// provider's OWN signup_sources row, found by the email of the account the verified session belongs
// to; nothing in the request names an account. Asked of accounts made in the last ASK_DAYS days that
// have not answered (or skipped). Founder accounts are never asked.
import { sql, dbEnabled, ensureProvidersTable } from '../lib/db.js';
import { verifyToken, isSessionValid } from '../lib/auth.js';
import { ensureReferralTables, SIGNUP_ANSWERS } from '../lib/referral.js';

const ASK_DAYS = 60;

async function requireLogin(req, res, q) {
  const secret = process.env.SESSION_SECRET || '';
  const h = req.headers['authorization'] || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  const payload = secret ? verifyToken(token, secret) : null;
  if (!payload || !payload.u) { res.status(401).json({ error: 'Not logged in.' }); return null; }
  try {
    if (!(await isSessionValid(q, payload.sid))) { res.status(401).json({ error: 'This session has been signed out.' }); return null; }
  } catch (e) {}
  return payload.u;
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }
  if (!dbEnabled()) { res.status(200).json({ ask: false }); return; }
  try {
    await ensureProvidersTable();
    const q = sql();
    const owner = await requireLogin(req, res, q);
    if (!owner) return;
    const me = await q`SELECT email, created_at FROM providers WHERE id = ${owner} LIMIT 1`;
    if (!me.length || !me[0].email) { res.status(200).json({ ask: false }); return; }
    const email = String(me[0].email).trim().toLowerCase();
    const founders = String(process.env.FOUNDER_EMAILS || process.env.OWNER_EMAIL || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
    await ensureReferralTables(q);

    if (req.method === 'GET') {
      if (founders.includes(email)) { res.status(200).json({ ask: false }); return; }
      const made = me[0].created_at ? new Date(me[0].created_at).getTime() : 0;
      if (!made || Date.now() - made > ASK_DAYS * 864e5) { res.status(200).json({ ask: false }); return; }
      const r = await q`SELECT asked FROM signup_sources WHERE email = ${email} LIMIT 1`;
      res.status(200).json({ ask: !(r.length && r[0].asked) });
      return;
    }

    const b = req.body || {};
    const answer = String(b.answer || '');
    if (!Object.prototype.hasOwnProperty.call(SIGNUP_ANSWERS, answer)) { res.status(400).json({ error: 'Unknown answer.' }); return; }
    const other = answer === 'other' ? String(b.other || '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) : '';
    // First answer wins: a second device (or a double tap) never overwrites it.
    await q`INSERT INTO signup_sources (email, asked, asked_other, asked_at)
            VALUES (${email}, ${answer}, ${other || null}, now())
            ON CONFLICT (email) DO UPDATE SET asked = EXCLUDED.asked, asked_other = EXCLUDED.asked_other, asked_at = EXCLUDED.asked_at
            WHERE signup_sources.asked IS NULL`;
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error('[signup-source]', e && e.message || e);
    res.status(200).json({ ask: false, ok: false });
  }
}
