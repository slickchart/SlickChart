// Two devices, one account (mek…, 2026-12-27): device A writes a client's unsaved note draft and saves a
// visit; device B, open since before that and not yet refreshed, writes a different client. The server
// used to store B's smaller map whole and erase A's work. The mock server here applies the real
// lib/client-map-union.js on write, as api/store.js now does. CONTROL=1 = plain overwrite (must fail).
import { launch, page, mk, boot } from './sweep3-session-lib.mjs';
import { unionClientMap } from '../slickchart-vercel/lib/client-map-union.js';
const T = mk(); const { b, ctx } = await launch(); const ctx2 = await b.newContext();
const raw = { sc_clients: JSON.stringify({ c1: { name: 'Cooper Howard', treatment: 'Facial', _token: 'TOKC1' }, c2: { name: 'Dana Lee', treatment: 'Peel', _token: 'TOKC2' } }) };
const server = new Proxy(raw, { set(t, k, v) { t[k] = process.env.CONTROL ? v : unionClientMap(k, t[k], v, { deleted: t.sc_deleted_clients, undeleted: t.sc_undeleted_clients, merged: t.sc_merged_ids, noteTomb: t.sc_deleted_note_drafts }); return true; } });
const B = await page(ctx2, server); await boot(B.p);
const A = await page(ctx, server); await boot(A.p);
const type = (id, txt) => { nav('write-note', id); const t = noteTemplates[activeNoteTemplate]; const el = document.getElementById('wn-sec-' + t.sections[0].id); el.value = txt; el.dispatchEvent(new Event('input', { bubbles: true })); };
await A.p.evaluate(`(${type})('c1','${'x'.repeat(154)}')`); await A.p.waitForTimeout(2500);
await B.p.evaluate(`(${type})('c2','B note')`); await B.p.waitForTimeout(3000);
let nd = JSON.parse(raw.sc_note_drafts || '{}');
T.check("A's unsaved note draft for c1 is still on the account after stale B writes c2", nd.c1 && /x{154}/.test(JSON.stringify(nd.c1)), Object.keys(nd).join(','));
T.check("B's own draft for c2 is on the account too", !!nd.c2, Object.keys(nd).join(','));
// saved visits
await A.p.evaluate(() => { _saveWriteNote('c1'); }); await A.p.waitForTimeout(2500);
await B.p.evaluate(() => { _saveWriteNote('c2'); }); await B.p.waitForTimeout(3000);
let ss = JSON.parse(raw.sc_session_summaries || '{}');
T.check("A's saved visit for c1 survives stale B saving c2", Array.isArray(ss.c1) && ss.c1.length > 0, Object.keys(ss).join(','));
// both devices converge after a relaunch
await B.p.reload(); await B.p.waitForTimeout(6000);
const bSees = await B.p.evaluate(() => ({ d: !!providerNoteDrafts.c1, s: Array.isArray(sessionSummaries.c1) && sessionSummaries.c1.length > 0 }));
T.check('B sees c1\'s draft and visit after it reopens', bSees.d && bSees.s, JSON.stringify(bSees));
await A.p.reload(); await A.p.waitForTimeout(6000);
const aSees = await A.p.evaluate(() => ({ d: !!providerNoteDrafts.c2, s: Array.isArray(sessionSummaries.c2) && sessionSummaries.c2.length > 0 }));
T.check('A sees c2\'s draft and visit after it reopens', aSees.d && aSees.s, JSON.stringify(aSees));
T.check('no page errors', !A.errs.length && !B.errs.length, A.errs.concat(B.errs).join(' | '));
await b.close(); process.exit(T.done() ? 1 : 0);
