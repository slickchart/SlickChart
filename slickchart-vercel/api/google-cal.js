// GET    /api/google-cal            → { connected, configured, lastOk, needsReconnect, authUrl }
// POST   /api/google-cal            → body { appts:[...] } reconcile her appointments into Google
// DELETE /api/google-cal            → disconnect this provider
//
// Bearer session only. The provider id comes from the VERIFIED token and never from the body
// (CLAUDE.md §0.1): this row holds a token that can write to her calendar, so there is no path where
// one account's request can reach another's connection.
import { sql, dbEnabled } from '../lib/db.js';
import { verifyToken, isSessionValid, signToken } from '../lib/auth.js';
import { appOrigin } from '../lib/email.js';
import {
  ensureGoogleTable, getGoogleConnection, deleteGoogleConnection, googleConfigured,
  syncApptsToGoogle, GOOGLE_SCOPE, listGoogleAccounts, deleteGoogleAccount,
  googleEventsBetween, showEventsMode, setShowEvents, SHOW_EVENT_MODES, pushEventsOn, setPushEvents
} from '../lib/google-cal.js';

async function requireLogin(req, res, q) {
  const secret = process.env.SESSION_SECRET || '';
  const h = req.headers['authorization'] || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  const payload = secret && token ? verifyToken(token, secret) : null;
  if (!payload || !payload.u) { res.status(401).json({ error: 'Not logged in.' }); return null; }
  try {
    if (payload.sid && !(await isSessionValid(q, payload.sid))) {
      res.status(401).json({ error: 'This session has been signed out. Please log in again.' });
      return null;
    }
  } catch (e) {}
  return String(payload.u);
}

// Google only redirects to a redirect_uri REGISTERED in the Google console, and the same string
// has to come back on the token exchange. Prefer APP_ORIGIN when it is set explicitly, so there is
// exactly ONE address to register no matter which host she reached the app on (slickchart.app,
// www., a vercel preview). With APP_ORIGIN unset this is the request host, as it was before, so
// nothing changes on a deployment that has not set it.
export function redirectUri(req) {
  const env = String(process.env.APP_ORIGIN || '').trim().replace(/\/+$/, '');
  const base = /^https?:\/\/[^/\s]+$/i.test(env) ? env : appOrigin(req);
  return base + '/api/google-cal-callback';
}

export default async function handler(req, res) {
  if (!dbEnabled()) { res.status(200).json({ ok: false, reason: 'nodb' }); return; }
  const q = sql();
  const providerId = await requireLogin(req, res, q);
  if (!providerId) return;
  try {
    await ensureGoogleTable();

    // GET ?events=1&from=<ISO>&to=<ISO>: her own Google events in that window, to show on her
    // SlickChart schedule. Only ever the CALLER's calendars (providerId is from the verified token).
    // At most 70 days per ask, so one request cannot become a whole-history read.
    if (req.method === 'GET' && String((req.query && req.query.events) || '') === '1') {
      const from = Date.parse(String((req.query && req.query.from) || ''));
      const to = Date.parse(String((req.query && req.query.to) || ''));
      if (!from || !to || to <= from || (to - from) > 70 * 86400000) {
        res.status(400).json({ error: 'from and to must be dates at most 70 days apart' }); return;
      }
      const accounts = await listGoogleAccounts(providerId);
      const mode = showEventsMode(accounts);
      if (!accounts.length || mode === 'off') {
        res.status(200).json({ ok: true, connected: accounts.length > 0, showEvents: mode, events: [] }); return;
      }
      const r = await googleEventsBetween(providerId, from, to);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ ok: true, connected: true, showEvents: mode, events: r.events,
        accounts: r.accounts, failed: r.failed, reconnect: r.reconnect });
      return;
    }

    if (req.method === 'GET') {
      const accounts = await listGoogleAccounts(providerId);
      const conn = accounts[0] || null;
      let authUrl = '';
      if (googleConfigured()) {
        // The state is a SHORT-LIVED SIGNED TOKEN carrying the provider id, not the id itself —
        // otherwise anyone could hand the callback a state naming another account and have that
        // account's calendar connected to their Google login.
        // Her pre-connect privacy choice rides INSIDE the signed state, so the callback cannot be
        // handed a different one by a crafted URL. The `private` query param is safe to read here
        // because this endpoint is already behind requireLogin and only ever acts on that caller.
        const wantPrivate = String((req.query && req.query.private) || '') === '1';
        // ?app=1: started from the installed app's in-app browser; the callback sends the phone back to
        // the app. Inside the signed state, like the privacy choice.
        const fromApp = String((req.query && req.query.app) || '') === '1';
        const st = signToken(Object.assign({ u: providerId, k: 'gcal', p: wantPrivate ? 1 : 0 }, fromApp ? { a: 1 } : {}), process.env.SESSION_SECRET || '', 600);
        const p = new URLSearchParams({
          client_id: process.env.GOOGLE_CLIENT_ID || '',
          redirect_uri: redirectUri(req),
          response_type: 'code',
          scope: GOOGLE_SCOPE,
          access_type: 'offline',
          include_granted_scopes: 'true',
          // `consent` because without it a re-connect returns no refresh token. `select_account`
          // because without THAT, Google silently reuses whichever account is already signed in —
          // so "Connect another calendar" would hand back the one she already has and look broken.
          prompt: 'consent select_account',
          state: st
        });
        authUrl = 'https://accounts.google.com/o/oauth2/v2/auth?' + p.toString();
      }
      res.status(200).json({
        ok: true, configured: googleConfigured(), connected: !!conn,
        lastOk: (conn && Number(conn.last_ok)) || 0,
        needsReconnect: !!(conn && conn.last_error),
        lastError: (conn && conn.last_error) || '',
        privateTitles: !!(conn && conn.private_titles),
        // Which of her Google events show on her SlickChart schedule: 'match' | 'all' | 'off'.
        showEvents: showEventsMode(accounts),
        // Whether her SlickChart appointments are written into Google (default on).
        pushEvents: pushEventsOn(accounts),
        authUrl,
        // WHICH calendars are connected. An ADDED field, never a changed one: every key above still
        // means what it meant, so a build that has not relaunched reads this response exactly as
        // before and shows its single "Connected" card (CLAUDE.md §1a).
        // `label` is the calendar's own title, which for a main calendar is the account's email.
        // It can be empty for a connection made before this shipped, and the app says "Google
        // Calendar" for those rather than printing a blank.
        accounts: accounts.map(a => ({
          id: String(a.id),
          label: String(a.label || ''),
          lastOk: Number(a.last_ok) || 0,
          needsReconnect: !!a.last_error,
          lastError: String(a.last_error || ''),
          privateTitles: !!a.private_titles
        })),
        // The exact string that must be registered in the Google console. Surfaced so the
        // self-check can print it rather than anyone having to guess which host to use.
        redirectUri: redirectUri(req)
      });
      return;
    }

    // Turn the client-name redaction on or off. Separate from the appointment push so it can be
    // changed before a connection exists and before any name has ever been sent.
    if (req.method === 'PATCH' && req.body && typeof req.body.pushEvents === 'boolean') {
      await setPushEvents(providerId, req.body.pushEvents);
      res.status(200).json({ ok: true, pushEvents: req.body.pushEvents });
      return;
    }

    if (req.method === 'PATCH' && req.body && typeof req.body.showEvents === 'string') {
      const mode = String(req.body.showEvents);
      if (!SHOW_EVENT_MODES.includes(mode)) { res.status(400).json({ error: 'showEvents must be match, all or off' }); return; }
      await setShowEvents(providerId, mode);
      res.status(200).json({ ok: true, showEvents: mode });
      return;
    }

    if (req.method === 'PATCH') {
      const want = !!(req.body && req.body.privateTitles);
      const q = sql();
      await q`UPDATE google_connections SET private_titles=${want}, updated_at=${Date.now()}
        WHERE provider_id=${providerId}`;
      // "Keep client names out of Google" is a decision about her clients, not about one calendar,
      // so it applies to every account she has connected. Anything else would put names into the
      // second calendar while she believed she had turned them off.
      await q`UPDATE google_accounts SET private_titles=${want}, updated_at=${Date.now()}
        WHERE provider_id=${providerId}`;
      res.status(200).json({ ok: true, privateTitles: want });
      return;
    }

    if (req.method === 'POST') {
      const appts = (req.body && req.body.appts) || [];
      if (!Array.isArray(appts)) { res.status(400).json({ error: 'appts must be a list' }); return; }
      const conn = await getGoogleConnection(providerId);
      if (!conn) { res.status(200).json({ ok: false, reason: 'notconnected' }); return; }
      // syncApptsToGoogle now reconciles into every connected account and reports which ones need
      // reconnecting, rather than throwing on the first failure and skipping the rest.
      // She turned "send my appointments to Google" off: reconcile against an EMPTY list, which takes
      // out only the events SlickChart itself wrote (the event map holds nothing else) and writes
      // nothing new. Decided here, not on the device, so a build that has not relaunched cannot
      // keep writing after she said stop. Turning it back on puts them back on the next push.
      const pushOn = pushEventsOn(await listGoogleAccounts(providerId));
      try {
        const r = await syncApptsToGoogle(providerId, pushOn ? appts.slice(0, 500) : []);
        res.status(200).json({ ok: true, pushEvents: pushOn, ...r });
      } catch (e) {
        if (e && e.code === 'reconnect') { res.status(200).json({ ok: false, reason: 'reconnect' }); return; }
        throw e;
      }
      return;
    }

    if (req.method === 'DELETE') {
      // ?id=<account> removes ONE calendar; without it, everything — which is what the old single
      // "Disconnect" button has always meant, so a build that has not relaunched keeps its
      // behaviour exactly. deleteGoogleAccount matches on provider_id too, so an id belonging to
      // another account matches no row (§0.1).
      const one = String((req.query && req.query.id) || '').trim();
      if (one) {
        await deleteGoogleAccount(providerId, one);
        const left = await listGoogleAccounts(providerId);
        res.status(200).json({ ok: true, connected: left.length > 0, accounts: left.length });
        return;
      }
      await deleteGoogleConnection(providerId);
      res.status(200).json({ ok: true, connected: false, accounts: 0 });
      return;
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    console.error('[google-cal] failed:', e && e.stack || e);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
}
