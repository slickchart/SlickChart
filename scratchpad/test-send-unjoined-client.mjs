// Sandra (Ashley's client, 2026-12-29): "her links haven't been working, both for forms and session
// summary". Her link was valid, but she had NEVER opened it, and the summary + form went to her "app"
// only (Send & save / Send to their app now). With no app on her side nothing reached her, while the
// app said "Summary sent" / "Sent to Sandra's app". For a client who has not joined, both now hand
// the provider the link (Text / Email / Copy) instead, and only a joined client gets the app button.
import { launch, page, mk } from './sweep2-ui-lib.mjs';
const T = mk(); const { b, ctx } = await launch();
const server = { sc_clients: JSON.stringify({
  c1: { name: 'Cooper Howard', treatment: 'Facial', _token: 'TOKJOINED', appJoined: true, phone: '5555550101' },
  c2: { name: 'Nora Vale', treatment: 'Facial', _token: 'TOKNEW', phone: '5555550102' } }) };
const handler = async (r, u) => { if (u.includes('/api/clients')) { const j = JSON.parse(r.request().postData() || '{}'); await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, clients: (j.clients || []).map(c => ({ id: c.id, token: c.id === 'c1' ? 'TOKJOINED' : 'TOKNEW' })) }) }); return true; } };
const { p, errs, toasts } = await page(ctx, server, { handler });
await p.goto('http://localhost:8899/slickchart.html'); await p.waitForTimeout(6000);
const sheet = () => p.evaluate(() => { const s = document.getElementById('usend-sheet'); return s ? { msg: (document.getElementById('usend-msg') || {}).value || '', appBtn: /Send to their app now/.test(s.innerText), text: /Text it/.test(s.innerText) } : null; });
// 1. Summary to a client who has never opened her page
await p.evaluate(() => { nav('session-summary', 'c2'); summaryNoteDraft.c2 = 'Great session'; sendSummary('c2'); });
await p.waitForTimeout(3000);
let s2 = await sheet();
T.check('summary to a client who never opened SlickChart opens Text / Email with her link', s2 && s2.text && /\/space\?c=TOKNEW/.test(s2.msg), JSON.stringify(s2));
T.check('…and does not say "Summary sent"', !toasts.some(t => /Summary sent/.test(t)) && !(await p.evaluate(() => !!document.getElementById('sent-toast'))), toasts.join(' | '));
T.check('…and says why', toasts.some(t => /hasn.t opened SlickChart yet/.test(t)), toasts.join(' | '));
T.check('…and that sheet has no "Send to their app now"', s2 && !s2.appBtn, JSON.stringify(s2));
const nSum = await p.evaluate(() => (sessionSummaries.c2 || []).length);
T.check('the summary is saved once, not twice', nSum === 1, 'saved=' + nSum);
await p.evaluate(() => closeSendSheet());
// 2. Summary to a client who has joined: unchanged
toasts.length = 0;
await p.evaluate(() => { nav('session-summary', 'c1'); summaryNoteDraft.c1 = 'Great session'; sendSummary('c1'); });
let sawSent = false; for (let i = 0; i < 30 && !sawSent; i++) { await p.waitForTimeout(100); sawSent = await p.evaluate(() => !!document.getElementById('sent-toast')); }
const s1 = await sheet();
T.check('summary to a client in the app: no link sheet, shows Summary sent', !s1 && sawSent, JSON.stringify(s1) + ' ' + toasts.join(' | '));
// 3. Form send sheet
const fid = await p.evaluate(() => Object.keys(formTmpls)[0]);
await p.evaluate(f => shareFormLink(f, 'c2'), fid); await p.waitForTimeout(800);
s2 = await sheet();
T.check('form to a client who never opened: link sheet without "Send to their app now"', s2 && !s2.appBtn && /TOKNEW/.test(s2.msg), JSON.stringify(s2));
await p.evaluate(() => closeSendSheet());
await p.evaluate(f => shareFormLink(f, 'c1'), fid); await p.waitForTimeout(800);
const s1f = await sheet();
T.check('form to a client in the app still offers "Send to their app now"', s1f && s1f.appBtn, JSON.stringify(s1f));
T.check('no page errors', !errs.length, errs.join(' | '));
await b.close(); process.exit(T.done() ? 1 : 0);
