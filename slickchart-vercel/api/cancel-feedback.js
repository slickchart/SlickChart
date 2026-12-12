// /api/cancel-feedback — "What can we do better?" for someone who cancelled (Ashley, 2026-12-11).
//
//   GET  ?s=<subscription id>&k=<signed token>[&r=<reason code>]  -> a small page: the reasons with the one
//        she tapped already picked, a box for her own words, and Send. A GET never records anything,
//        because mail scanners open every link in an email.
//   POST s, k, r, words (form or JSON) -> saves her answer (lib/cancellations.js recordCancelFeedback) and
//        says thank you.
//
// No sign-in: the token is an HMAC of the subscription id (SESSION_SECRET), so a link can only add a reason
// to the one cancellation it was emailed about. It never shows any account data, not even her name, and a
// bad or missing token gets the same plain page whatever the subscription is.
import { dbEnabled, sql } from '../lib/db.js';
import { REASON_CHOICES, REASON_CODES, IMPROVE_LINE, cancelFeedbackTokenOk, recordCancelFeedback } from '../lib/cancellations.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function shell(title, inner) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title></head>
<body style="margin:0;background:#f7faf9;">
<main style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:0 auto;padding:28px 18px 40px;color:#1f2a2a;">
  <div style="text-align:center;margin-bottom:12px;"><img src="https://slickchart.app/assets/wordmark-light.png" height="22" alt="SlickChart" style="height:22px;"></div>
  ${inner}
</main></body></html>`;
}

function formPage(s, k, picked) {
  const opts = REASON_CHOICES.map(r => `<label style="display:flex;align-items:center;gap:12px;padding:12px 14px;border:1px solid #d5e6e3;border-radius:12px;margin:0 0 8px;font-size:17px;background:#fff;cursor:pointer;">
      <input type="radio" name="r" value="${esc(r.code)}"${r.code === picked ? ' checked' : ''} style="width:20px;height:20px;accent-color:#139e8f;flex:0 0 auto;"> ${esc(r.label)}</label>`).join('');
  return shell('What can we do better?', `
  <h1 style="font-size:24px;line-height:1.3;margin:10px 0 8px;text-align:center;">What can we do better?</h1>
  <p style="font-size:17px;line-height:1.6;color:#4a5757;margin:0 0 18px;text-align:center;">${esc(IMPROVE_LINE)} Thank you for taking a moment.</p>
  <form method="post" action="/api/cancel-feedback">
    <input type="hidden" name="s" value="${esc(s)}"><input type="hidden" name="k" value="${esc(k)}">
    <fieldset style="border:0;padding:0;margin:0 0 12px;"><legend style="font-size:16px;font-weight:600;margin-bottom:10px;">What made you want to cancel?</legend>${opts}</fieldset>
    <label for="words" style="display:block;font-size:16px;font-weight:600;margin:14px 0 8px;">Anything else you'd like to tell me? (optional)</label>
    <textarea id="words" name="words" rows="5" maxlength="800" placeholder="What didn't work, or what would have made you stay?" style="width:100%;box-sizing:border-box;padding:12px;border:1px solid #d5e6e3;border-radius:12px;font-size:17px;font-family:inherit;"></textarea>
    <button type="submit" style="width:100%;margin-top:14px;padding:15px;border:0;border-radius:12px;background:#26c1b0;color:#03201e;font-size:17px;font-weight:700;cursor:pointer;">Send</button>
  </form>
  <p style="font-size:15px;color:#6b7777;line-height:1.6;margin:18px 0 0;text-align:center;">You can also just reply to my email. Screenshots help a lot. You are always welcome back. Ashley</p>`);
}

const plain = (title, msg) => shell(title, `<h1 style="font-size:24px;margin:14px 0 8px;text-align:center;">${esc(title)}</h1>
  <p style="font-size:17px;line-height:1.6;color:#4a5757;text-align:center;">${esc(msg)}</p>`);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  let src = req.query || {};
  if (req.method === 'POST') {
    // Vercel parses a form post into an object; a raw string body is parsed here just in case.
    const b = req.body;
    src = b && typeof b === 'object' && !Buffer.isBuffer(b) ? b
      : (typeof b === 'string' || Buffer.isBuffer(b)) ? Object.fromEntries(new URLSearchParams(String(b))) : {};
  }
  const s = String(src.s || '').slice(0, 100);
  const k = String(src.k || '').slice(0, 64);
  const okLink = /^sub_[A-Za-z0-9]{6,80}$/.test(s) && cancelFeedbackTokenOk(s, k);
  if (!okLink) { res.status(200).send(plain('This link has expired', 'You can still tell me anything by replying to my email. Thank you!')); return; }
  const r = REASON_CODES.includes(String(src.r || '')) ? String(src.r) : '';
  if (req.method === 'GET') { res.status(200).send(formPage(s, k, r)); return; }
  if (req.method !== 'POST') { res.status(405).send(plain('Not available', 'Please use the link in your email.')); return; }
  const words = String(src.words || '').slice(0, 800);
  if (!r && !words.trim()) { res.status(200).send(formPage(s, k, '')); return; }
  if (!dbEnabled()) { res.status(200).send(plain('Thank you', 'Something went wrong saving that. Please reply to my email instead.')); return; }
  const out = await recordCancelFeedback(sql(), s, r, words);
  if (!out.ok) { res.status(200).send(plain('Thank you', 'Something went wrong saving that. Please reply to my email instead, I would love to hear it.')); return; }
  res.status(200).send(plain('Thank you so much', 'This really helps me make SlickChart better. You are always welcome back. Just sign in at slickchart.app any time. Ashley'));
}
