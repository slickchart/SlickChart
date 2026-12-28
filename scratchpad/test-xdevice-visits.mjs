// Saved visits on two devices for the SAME client (2026-12-28, Ashley: "make sure an unsaved note never
// gets lost"). Device B is open from before and has not refreshed. The server (mock below, applying the
// real lib/client-map-union.js as api/store.js does, plus newest-wins for the delete record) must:
//   1. keep a visit A saved minutes ago when stale B saves its own visit for that client;
//   2. NOT bring back a visit A deleted when stale B (still holding it) saves again;
//   3. both devices, after reopening, show the same visits, and the client's own copy agrees.
// CONTROL=1 = the old server (missing clients only, no visit union): must fail check 1.
import { launch, page, mk, boot } from './sweep3-session-lib.mjs';
import { unionClientMap } from '../slickchart-vercel/lib/client-map-union.js';
const T = mk(); const { b, ctx } = await launch(); const ctx2 = await b.newContext();
const V0 = { ts: 1700000000000, date: 'Nov 14, 2023', treatment: 'First facial', _ts: 1700000000000, notes: 'v0' };
const raw = {
  sc_clients: JSON.stringify({ c1: { id: 'c1', name: 'Cooper Howard', treatment: 'Facial', _token: 'TOKC1', summaries: [{ ts: V0.ts, date: V0.date, title: V0.treatment }] } }),
  sc_session_summaries: JSON.stringify({ c1: [V0] })
};
const newest = (a, b) => { let x = {}, y = {}; try { x = JSON.parse(a || '{}') || {}; } catch (e) {} try { y = JSON.parse(b || '{}') || {}; } catch (e) {}
  const o = Object.assign({}, x); for (const [k, v] of Object.entries(y)) { if (!(k in o) || Math.abs(+v || 0) > Math.abs(+o[k] || 0)) o[k] = v; } return JSON.stringify(o); };
const server = new Proxy(raw, { set(t, k, v) {
  if (k === 'sc_deleted_summaries') { t[k] = newest(t[k], v); return true; }
  if (process.env.CONTROL && k === 'sc_session_summaries') {
    // the server before 2026-12-28: a client both copies have keeps the incoming list as sent
    const o = JSON.parse(t[k] || '{}'), n = JSON.parse(v); for (const id of Object.keys(o)) if (!(id in n)) n[id] = o[id]; t[k] = JSON.stringify(n); return true; }
  t[k] = unionClientMap(k, t[k], v, { deleted: t.sc_deleted_clients, undeleted: t.sc_undeleted_clients, merged: t.sc_merged_ids, noteTomb: t.sc_deleted_note_drafts, summaryTomb: t.sc_deleted_summaries });
  return true; } });
const B = await page(ctx2, server); await boot(B.p);
const A = await page(ctx, server); await boot(A.p);
const save = (id, txt) => { nav('write-note', id); const t = noteTemplates[activeNoteTemplate]; const el = document.getElementById('wn-sec-' + t.sections[0].id); el.value = txt; el.dispatchEvent(new Event('input', { bubbles: true })); _saveWriteNote(id); };
const list = () => JSON.parse(raw.sc_session_summaries || '{}').c1 || [];
// 1. A saves a visit; stale B then saves its own visit for the same client. (The two pages sit in
// different time zones, so the two visits fall on different days: two visits.)
await A.p.evaluate(`(${save})('c1','A visit today')`); await A.p.waitForTimeout(3000);
const afterA = list().length;
await B.p.evaluate(`(${save})('c1','B visit today')`); await B.p.waitForTimeout(3500);
let l = list();
T.check('A saved a visit (account has 2)', afterA === 2, String(afterA));
T.check("stale B saving its own visit keeps A's visit from minutes ago", l.length === 3 && l.some(x => /A visit/.test(JSON.stringify(x))) && l.some(x => /B visit/.test(JSON.stringify(x))), JSON.stringify(l.map(x => x.ts)));
// 2. A deletes the first facial; B, still holding it, saves again.
await A.p.reload(); await A.p.waitForTimeout(6000);
const delIdx = await A.p.evaluate(() => (sessionSummaries.c1 || []).findIndex(s => s.ts === 1700000000000));
T.check('A has the first facial to delete', delIdx >= 0, String(delIdx));
await A.p.evaluate(i => { _commitDeleteSummary('c1', i); }, delIdx); await A.p.waitForTimeout(3000);
T.check('the delete is recorded on the account', /vs:c1\|/.test(raw.sc_deleted_summaries || ''), raw.sc_deleted_summaries || 'none');
await B.p.evaluate(`(${save})('c1','B second visit')`); await B.p.waitForTimeout(3500);
l = list();
// B's second save is for the same day as its first, so it updates that visit (one visit per client
// per day): the account holds A's visit and B's latest, and not the deleted one.
T.check('stale B saving again does not bring the deleted visit back, and keeps A\'s', !l.some(x => x.ts === 1700000000000) && l.length === 2 && l.some(x => /B second/.test(JSON.stringify(x))) && l.some(x => /A visit/.test(JSON.stringify(x))), JSON.stringify(l.map(x => x.ts)));
// 3. both reopen and agree; the client's own copy agrees too.
await A.p.reload(); await A.p.waitForTimeout(6000); await B.p.reload(); await B.p.waitForTimeout(6000);
const seen = p => p.evaluate(() => ({ n: (sessionSummaries.c1 || []).length, old: (sessionSummaries.c1 || []).some(s => s.ts === 1700000000000),
  clientOld: ((CL.c1 && CL.c1.summaries) || []).some(s => s.ts === 1700000000000) }));
const sa = await seen(A.p), sb = await seen(B.p);
T.check('A shows both visits and not the deleted one', sa.n === 2 && !sa.old, JSON.stringify(sa));
T.check('B shows both visits and not the deleted one', sb.n === 2 && !sb.old, JSON.stringify(sb));
T.check("the client's own copy of the deleted visit stays gone on both", !sa.clientOld && !sb.clientOld, JSON.stringify({ sa, sb }));
T.check('the account still has both visits after both reopen', list().length === 2 && !list().some(x => x.ts === 1700000000000), JSON.stringify(list().map(x => x.ts)));
T.check('no page errors', !A.errs.length && !B.errs.length, A.errs.concat(B.errs).join(' | '));
await b.close(); process.exit(T.done() ? 1 : 0);
