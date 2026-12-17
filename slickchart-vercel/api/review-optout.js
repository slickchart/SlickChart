// /api/review-optout?t=<signed token> — PUBLIC. A client stops one provider's Google review requests.
// GET shows a confirm button (so a mail scanner opening the link changes nothing); POST records it.
// Mail apps' one-click unsubscribe (List-Unsubscribe-Post) POSTs here directly.
//
// ISOLATION (CLAUDE.md §0): the token is signed with the server secret for ONE provider id and the
// hash of ONE email address (lib/review-requests.js optoutToken). It can only ever add that pair to
// review_optouts; it reads nothing and shows nothing about anyone.
import { dbEnabled } from '../lib/db.js';
import { readOptoutToken, saveOptout } from '../lib/review-requests.js';

const page = (title, body) => `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>
<style>body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#f7f7f5;color:#1a1a1a;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:20px}main{background:#fff;border-radius:16px;padding:28px;max-width:420px;text-align:center;box-shadow:0 2px 12px rgba(0,0,0,.06)}h1{font-size:22px;margin:0 0 10px}p{font-size:16px;line-height:1.6;color:#444}button{background:#1a1a1a;color:#fff;border:0;border-radius:10px;padding:14px 24px;font-size:16px;font-weight:600;cursor:pointer}</style></head><body><main>${body}</main></body></html>`;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  const t = String((req.query && req.query.t) || '');
  const tok = readOptoutToken(t);
  if (req.method === 'POST') {
    if (!tok || !dbEnabled()) { res.status(400).send('Invalid link'); return; }
    try { await saveOptout(tok.providerId, tok.emailHash); } catch (e) { res.status(500).send('Please try again'); return; }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).send(page('Done', '<h1>Done</h1><p>You won’t get any more review requests from this business.</p>'));
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (!tok) { res.status(400).send(page('Link not valid', '<h1>This link isn’t valid</h1><p>Reply to the email instead and the business will take care of it.</p>')); return; }
  res.status(200).send(page('Stop review requests', `<h1>Stop review requests?</h1><p>You won’t be asked for a review by this business again. Appointment emails are not affected.</p><form method="POST" action="/api/review-optout?t=${encodeURIComponent(t)}"><button type="submit">Stop review requests</button></form>`));
}
