// One-tap "what can we do better?" after a cancel (Ashley, 2026-12-11): the links in the cancel
// confirmation and the win-back email, the page they open, saving the answer (our table + Stripe), the
// daily cancel list picking it up, and the win-back going only to cancels from the cut-off on.
//   node --import ./scratchpad/stub-neon-loader.mjs scratchpad/test-cancel-reason-links.mjs
process.env.STRIPE_SECRET_KEY = 'sk_test_x'; process.env.RESEND_API_KEY = 're_x';
process.env.SESSION_SECRET = 'test-secret-123'; process.env.DATABASE_URL = 'postgres://stub';
const L = await import('../slickchart-vercel/lib/cancellations.js');
const N = await import('../slickchart-vercel/lib/nurture.js');
const EP = (await import('../slickchart-vercel/api/cancel-feedback.js')).default;
const res = []; const check = (n, v, d) => res.push([n, !!v, d]);
const now = Math.floor(Date.now() / 1000), D = 86400;

// ── Links in the confirmation email ──
const m = L.confirmationEmail({ name: 'Jo Smith', state: 'scheduled', endsSec: now + 5 * D, trial: true, subId: 'sub_ABC12345' });
const urls = (m.text.match(/https:\/\/slickchart\.app\/api\/cancel-feedback\?[^\s]+/g) || []);
check('the email has one link per reason (8)', urls.length === 8, urls.length);
check('every link is signed for this subscription', urls.every(u => { const p = new URL(u).searchParams; return p.get('s') === 'sub_ABC12345' && L.cancelFeedbackTokenOk('sub_ABC12345', p.get('k')); }));
check('the friendly line is in it', m.text.includes('We are always looking to improve the experience, and I would love to know what we can do better.') && m.html.includes('always looking to improve'), m.text);
check('it still thanks them, asks for screenshots, says reasons are fixed and welcome back',
  m.text.includes('self-taught esthetician') && /Screenshots/.test(m.text) && /fixing it right away/.test(m.text) && /always welcome back/.test(m.text));
check('no em dash, and the HTML has the links as buttons', !/—/.test(m.text + m.html) && (m.html.match(/api\/cancel-feedback\?s=sub_ABC12345&amp;k=/g) || []).length === 8);
check('a token for one subscription does not open another', !L.cancelFeedbackTokenOk('sub_OTHER999', new URL(urls[0]).searchParams.get('k')));
check('a missing or short token is refused', !L.cancelFeedbackTokenOk('sub_ABC12345', '') && !L.cancelFeedbackTokenOk('sub_ABC12345', 'abc'));
const noSubject = L.confirmationEmail({ name: '', state: 'ended', endsSec: 0, trial: false });
check('without a subscription id it falls back to "reply and tell me"', !/cancel-feedback/.test(noSubject.text) && /reply and tell me what made you want to cancel/.test(noSubject.text), noSubject.text);

// ── The page ──
let stripe = [];
let stripeSub = { id: 'sub_ABC12345', status: 'trialing', cancel_at_period_end: true, customer: { email: 'Jo@x.com' }, cancellation_details: { reason: 'cancellation_requested', comment: 'earlier words' } };
let failPost = false;
globalThis.fetch = async (url, o) => {
  const u = String(url); const J = (x, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => x, text: async () => '' });
  if (u.includes('/v1/subscriptions/')) {
    stripe.push({ m: (o && o.method) || 'GET', u, body: o && o.body ? Object.fromEntries(new URLSearchParams(o.body)) : null });
    if ((o && o.method) === 'POST') return failPost ? J({ error: { message: 'nope' } }, false) : J(stripeSub);
    return u.includes('sub_ABC12345') ? J(stripeSub) : J({ error: { message: 'No such subscription' } }, false);
  }
  throw new Error('unexpected fetch ' + u);
};
function call(method, query, body) {
  return new Promise(resolve => {
    const r = { headers: {}, code: 0, statusCode: 0, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, send(b) { resolve({ code: this.code, body: String(b), headers: this.headers }); } };
    EP({ method, query: query || {}, body: body || {}, headers: {} }, r);
  });
}
const k = L.cancelFeedbackToken('sub_ABC12345');
let p = await call('GET', { s: 'sub_ABC12345', k, r: 'too_expensive' });
check('the link opens the page with her choice picked', /What can we do better\?/.test(p.body) && /value="too_expensive" checked/.test(p.body) && (p.body.match(/type="radio"/g) || []).length === 8, p.body.slice(0, 300));
check('opening the link records nothing (mail scanners open links)', stripe.length === 0);
check('the page is not indexed or cached', p.headers['X-Robots-Tag'] && /noindex/.test(p.headers['X-Robots-Tag']) && p.headers['Cache-Control'] === 'no-store');
check('the page has the friendly line and no em dash', /always looking to improve/.test(p.body) && !/—/.test(p.body));
p = await call('GET', { s: 'sub_ABC12345', k: 'f'.repeat(32), r: 'unused' });
check('a bad token gets a plain page with no form', /expired/.test(p.body) && !/<form/.test(p.body));
p = await call('GET', { s: 'sub_OTHER999', k, r: 'unused' });
check('her token on another subscription gets no form', /expired/.test(p.body) && !/<form/.test(p.body));
p = await call('GET', { s: 'sub_ABC12345', k, r: '<script>' });
check('an unknown reason code picks nothing and is never echoed', !/checked/.test(p.body) && !/<script>/.test(p.body));
p = await call('POST', {}, { s: 'sub_ABC12345', k, r: 'bogus', words: '   ' });
check('Send with nothing chosen shows the form again and saves nothing', /<form/.test(p.body) && stripe.length === 0);
p = await call('POST', {}, 's=sub_ABC12345&k=' + k + '&r=missing_features&words=' + encodeURIComponent('I need <b>gift cards</b>'));
const post = stripe.find(x => x.m === 'POST');
check('Send saves it on the subscription in Stripe', post && post.body['cancellation_details[feedback]'] === 'missing_features' && /earlier words \/ I need <b>gift cards<\/b>/.test(post.body['cancellation_details[comment]']) && post.body['metadata[sc_reason_at]'], JSON.stringify(post && post.body));
check('and thanks her, welcome back', /Thank you so much/.test(p.body) && /always welcome back/.test(p.body) && !/<b>gift/.test(p.body));
stripe = []; p = await call('POST', {}, { s: 'sub_OTHER999', k, r: 'unused' });
check('a forged post for another subscription never reaches Stripe', stripe.length === 0 && /expired/.test(p.body));

// ── Saving: our table first, Stripe second ──
const rows = new Map(); const sqlSeen = [];
const q = async (strs, ...v) => {
  const t = strs.join('?'); sqlSeen.push({ t, v });
  if (/CREATE TABLE/.test(t)) return [];
  if (/INSERT INTO cancel_feedback/.test(t)) { rows.set(v[0], { sub_id: v[0], email: v[1], feedback: v[2], comment: v[3] }); return []; }
  if (/FROM cancel_feedback WHERE updated_at/.test(t)) return [...rows.values()];
  if (/FROM cancel_feedback WHERE sub_id = ANY/.test(t)) return [...rows.values()].filter(r => v[0].includes(r.sub_id));
  if (/FROM providers/.test(t)) return [{ e: 'jo@x.com', name: 'Jo Smith' }];
  if (/FROM invoices/.test(t)) return [];
  throw new Error('unexpected sql ' + t);
};
failPost = true; stripe = [];
let x = await L.recordCancelFeedback(q, 'sub_ABC12345', 'too_complex', 'menus confused me');
check('if Stripe refuses, the answer is still kept on our side', x.ok && !x.stripe && rows.get('sub_ABC12345') && rows.get('sub_ABC12345').feedback === 'too_complex' && rows.get('sub_ABC12345').email === 'jo@x.com');
failPost = false;
x = await L.recordCancelFeedback(q, 'not-a-sub', 'unused', '');
check('a malformed id is refused before any call', !x.ok && x.error === 'bad');
x = await L.recordCancelFeedback(q, 'sub_ABC12345', 'nonsense', '');
check('an unknown reason with no words is refused', !x.ok && x.error === 'empty');

// ── The daily cancel list sees answers that came in today ──
const subsList = [
  { id: 'sub_ABC12345', status: 'trialing', cancel_at_period_end: true, canceled_at: now - 3 * D, trial_end: now + 4 * D, customer: { email: 'jo@x.com' }, items: { data: [] }, cancellation_details: { reason: 'cancellation_requested' } }
];
globalThis.fetch = async (url) => {
  const u = String(url); const J = x => ({ ok: true, status: 200, json: async () => x });
  if (u.includes('/v1/subscriptions')) return J({ data: subsList, has_more: false });
  if (u.includes('/v1/invoices')) return J({ data: [] });
  throw new Error('unexpected ' + u);
};
const rep = await L.cancellationReport(q, 30, e => e.slice(0, 3) + '…');
check('her answer fills in the reason on her cancel line', /Said: too complicated, menus confused me/.test(rep.lines[0]), rep.lines.join(' | '));
check('an answer given today is in the last-24-hours list even though she cancelled days ago', rep.last24h.some(l => /^Jo \(jo@…\): answered "what can we do better\?" after cancelling\. Said: too complicated, menus confused me/.test(l)), rep.last24h.join(' | '));

// ── Win-back email ──
const upd = [{ title: 'Gift cards', body: 'Sell gift cards from your booking page.' }];
let w = N.winbackEmail({ first: 'Jo', email: 'jo@x.com', step: 0, updates: upd, subId: 'sub_ABC12345', hasReason: false });
check('win-back asks what we can do better, with the one-tap reasons', /always looking to improve/.test(w.text) && (w.text.match(/cancel-feedback\?s=sub_ABC12345/g) || []).length === 8, w.text);
check('win-back says welcome back, brand new app, screenshots', /always welcome back/.test(w.text) && /self-taught esthetician/.test(w.text) && /screenshots/i.test(w.text) && /Unsubscribe/.test(w.text));
w = N.winbackEmail({ first: 'Jo', email: 'jo@x.com', step: 1, updates: upd, subId: 'sub_ABC12345', hasReason: true });
check('someone who already told us gets no reason buttons, still the friendly line', !/cancel-feedback/.test(w.text + w.html) && /always looking to improve/.test(w.text));
check('win-back has no em dash', !/—/.test(w.text.split('\n\n—')[0]));
check('the win-back cut-off is midnight Pacific on Dec 12 2026', N.WINBACK_FROM === '2026-12-12T08:00:00Z');

// ── Stripe's own cancel screen gets all 8 reasons ──
let portalCalls = [];
globalThis.fetch = async (url, o) => {
  const u = String(url); const J = x => ({ ok: true, status: 200, json: async () => x });
  portalCalls.push({ m: (o && o.method) || 'GET', u, body: o && o.body ? decodeURIComponent(o.body) : '' });
  if (u.includes('/billing_portal/configurations?')) return J({ data: [{ id: 'bpc_1', features: { subscription_cancel: { enabled: true, cancellation_reason: { enabled: true, options: ['too_expensive', 'switched_service', 'unused', 'other'] } } } }] });
  if (u.includes('/billing_portal/configurations/bpc_1')) return J({ id: 'bpc_1' });
  throw new Error('unexpected ' + u);
};
let pr = await L.ensurePortalReasons();
const up = portalCalls.find(c => c.m === 'POST');
check('a short Stripe reason list is widened to all 8', pr.changed && up && L.REASON_CODES.every((c, i) => up.body.includes('[options][' + i + ']=' + c)), up && up.body);
portalCalls = []; pr = await L.ensurePortalReasons();
check('once widened, later cancels make no Stripe call for it', pr.ok && !pr.changed && portalCalls.length === 0);

res.forEach(r => console.log((r[1] ? 'PASS ' : 'FAIL ') + r[0] + (r[1] ? '' : '  ' + String(r[2] || '').slice(0, 500))));
const bad = res.filter(r => !r[1]); console.log(`\n${res.length - bad.length}/${res.length} passed`); process.exit(bad.length ? 1 : 0);
