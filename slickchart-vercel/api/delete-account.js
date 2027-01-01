// POST /api/delete-account  (provider session Bearer token)
// Permanently deletes the logged-in provider's account and ALL associated data. This is the
// App Store / Google Play account-deletion requirement, and the honest fulfillment of the app's
// "your data is yours — permanently delete your account" promise. It revokes the seller's Square
// tokens, cancels Stripe billing (so a deleted account is never charged again), and wipes every
// table keyed to the provider or to its clients. Deleting the account data via a blanked KV store
// (the old client-side fallback) is NOT sufficient — the account row and linked records must go.
import { sql, dbEnabled, ensureProvidersTable } from '../lib/db.js';
import { verifyToken, isSessionValid } from '../lib/auth.js';
import { disconnect } from '../lib/square.js';
import { disconnect as gbpDisconnect } from '../lib/gbp.js';

// Best-effort: cancel the provider's Stripe subscription so billing stops with the account.
async function cancelStripe(subId) {
  const key = process.env.STRIPE_SECRET_KEY || '';
  if (!key || !subId) return;
  try {
    await fetch('https://api.stripe.com/v1/subscriptions/' + encodeURIComponent(subId), {
      method: 'DELETE', headers: { Authorization: 'Bearer ' + key }
    });
  } catch (e) { /* best-effort — local record is removed below regardless */ }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }
  if (!dbEnabled()) { res.status(200).json({ ok: true, note: 'no database configured' }); return; }
  const secret = process.env.SESSION_SECRET || '';
  const h = req.headers['authorization'] || '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : '';
  const payload = secret && tok ? verifyToken(tok, secret) : null;
  const providerId = payload && payload.u;
  if (!providerId) { res.status(401).json({ error: 'Not signed in' }); return; }

  try {
    await ensureProvidersTable();
    const q = sql();

    // Reject a token whose session was signed out / revoked (sign-out, "sign out other devices",
    // password reset). Without this, a revoked token could still trigger the single most destructive
    // action — permanent account deletion — long after the provider believed that device was cut off.
    try { if (!(await isSessionValid(q, payload.sid))) { res.status(401).json({ error: 'This session has been signed out. Please log in again.' }); return; } } catch (e) { /* if the check itself errors, don't hard-block a legitimate deletion */ }

    // Resolve the account email (needed for the email-keyed tables).
    // Her CURRENT address from her own row first: the token's `e` is stale after a login-email change.
    let email = null;
    try { const r = await q`SELECT email FROM providers WHERE id = ${providerId}`; email = (r[0] && r[0].email) ? String(r[0].email).toLowerCase() : null; } catch (e) {}
    if (!email && payload && payload.e) email = String(payload.e).toLowerCase();

    // 1) Revoke the seller's Square tokens at Square and remove the stored connection.
    try { await disconnect(providerId); } catch (e) { /* best-effort */ }

    // 2) Stop Stripe billing, then the local subscription row is removed with the rest below.
    if (email) {
      try {
        const s = await q`SELECT stripe_subscription_id FROM subscriptions WHERE email = ${email}`;
        if (s[0] && s[0].stripe_subscription_id) await cancelStripe(s[0].stripe_subscription_id);
      } catch (e) {}
    }

    // 3) Wipe every table keyed to this provider (and to its clients). Each delete is isolated so a
    //    table that isn't provisioned yet can't abort the rest. Child rows that reference a client
    //    (prefs, reminder log) are deleted before the clients themselves.
    const del = async (fn) => { try { await fn(); } catch (e) { console.error('[delete-account] partial delete failed:', e && e.message || e); } };
    await del(() => q`DELETE FROM client_prefs WHERE client_id IN (SELECT id FROM clients WHERE provider_id = ${providerId})`);
    await del(() => q`DELETE FROM reminder_log WHERE client_id IN (SELECT id FROM clients WHERE provider_id = ${providerId})`);
    await del(() => q`DELETE FROM push_subscriptions WHERE provider_id = ${providerId}`);
    await del(() => q`DELETE FROM native_push_tokens WHERE provider_id = ${providerId}`);
    // Her clients' phones, keyed by the CLIENT id (owner_id), and her own devices.
    await del(() => q`DELETE FROM native_push_tokens WHERE owner_kind = 'client' AND owner_id IN (SELECT id FROM clients WHERE provider_id = ${providerId})`);
    await del(() => q`DELETE FROM native_push_tokens WHERE owner_kind = 'provider' AND owner_id = ${providerId}`);
    await del(() => q`DELETE FROM provider_push_subscriptions WHERE provider_id = ${providerId}`);
    await del(() => q`DELETE FROM client_events WHERE provider_id = ${providerId}`);
    await del(() => q`DELETE FROM clients WHERE provider_id = ${providerId}`);
    await del(() => q`DELETE FROM consult_requests WHERE provider_id = ${providerId}`);
    await del(() => q`DELETE FROM beta_events WHERE provider_id = ${providerId}`);
    await del(() => q`DELETE FROM feedback WHERE provider_id = ${providerId}`);
    await del(() => q`DELETE FROM sync_requests WHERE provider_id = ${providerId}`);
    await del(() => q`DELETE FROM auth_tokens WHERE provider_id = ${providerId}`);
    await del(() => q`DELETE FROM sessions WHERE provider_id = ${providerId}`);
    await del(() => q`DELETE FROM kv WHERE owner = ${providerId}`);
    // Everything else keyed to her: photos and guide files, the automatic earlier copies of her data,
    // course versions, the purged-client record, and her Google Calendar link. These were left behind.
    await del(() => q`DELETE FROM files WHERE owner = ${providerId}`);
    await del(() => q`DELETE FROM kv_history WHERE owner = ${providerId}`);
    await del(() => q`DELETE FROM kv_prev WHERE owner = ${providerId}`);   // earlier client-list copies (lib/kv-delta.js)
    await del(() => q`DELETE FROM course_versions WHERE owner = ${providerId}`);
    await del(() => q`DELETE FROM client_tombstones WHERE provider_id = ${providerId}`);
    await del(() => q`DELETE FROM google_accounts WHERE provider_id = ${providerId}`);
    await del(() => q`DELETE FROM google_connections WHERE provider_id = ${providerId}`);
    // Her public page, its photos and her Instagram connection (2026-12-15, lib/site.js / lib/instagram.js).
    await del(() => q`DELETE FROM provider_sites WHERE provider_id = ${providerId}`);
    await del(() => q`DELETE FROM site_photos WHERE provider_id = ${providerId}`);
    await del(() => q`DELETE FROM instagram_connections WHERE provider_id = ${providerId}`);
    // Her Google Business Profile connection (2026-12-19, lib/gbp.js): revoke at Google, then delete.
    await del(() => gbpDisconnect(providerId));
    if (email) {
      await del(() => q`DELETE FROM subscriptions WHERE email = ${email}`);
      await del(() => q`DELETE FROM login_attempts WHERE email = ${email} OR email = ${'reset:' + email}`);
    }

    // 4) Finally, the account row itself.
    await q`DELETE FROM providers WHERE id = ${providerId}`;

    res.status(200).json({ ok: true });
  } catch (e) {
    console.error('[delete-account] failed:', e && e.stack || e);
    res.status(500).json({ error: 'Something went wrong deleting your account. Please try again.' });
  }
}
