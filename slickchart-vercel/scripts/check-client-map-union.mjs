// CI: api/store.js must keep a client that another device wrote when a device that has not read it yet
// saves its smaller per-client map (lib/client-map-union.js, 2026-12-27: an unsaved note draft and a
// saved visit summary were erased this way). Pure: no database. Also checks store.js still calls it.
import fs from 'fs';
import { unionClientMap, CLIENT_UNION_KEYS } from '../lib/client-map-union.js';
let fail = 0; const ok = (n, c) => { if (!c) { fail++; console.log('FAIL ' + n); } };
const J = JSON.stringify, P = s => JSON.parse(s);
const nd = (t, x) => Object.assign({ sections: { a: t }, ts: 1000 }, x || {});
ok('keys', CLIENT_UNION_KEYS.sc_note_drafts && CLIENT_UNION_KEYS.sc_session_summaries && !CLIENT_UNION_KEYS.sc_client_recs && !CLIENT_UNION_KEYS.sc_client_homecare);
let r = P(unionClientMap('sc_note_drafts', J({ c1: nd('A') }), J({ c2: nd('B') }), {}));
ok('stale device keeps the other client', r.c1 && r.c2);
r = P(unionClientMap('sc_note_drafts', J({ c1: nd('old') }), J({ c1: nd('new') }), {}));
ok('incoming wins on the same client', r.c1.sections.a === 'new');
r = P(unionClientMap('sc_note_drafts', J({ c1: nd('A') }), J({ c2: nd('B') }), { noteTomb: { 'nd:c1': 2000 } }));
ok('retired draft leaves', !r.c1);
r = P(unionClientMap('sc_note_drafts', J({ c1: nd('A', { ts: 3000 }) }), J({ c2: nd('B') }), { noteTomb: { 'nd:c1': 2000 } }));
ok('draft newer than its retirement stays', !!r.c1);
r = P(unionClientMap('sc_session_summaries', J({ c1: [{ ts: 1 }] }), J({ c2: [{ ts: 2 }] }), { deleted: { c1: 5 } }));
ok('deleted client leaves', !r.c1 && r.c2);
r = P(unionClientMap('sc_session_summaries', J({ c1: [{ ts: 1 }] }), J({ c2: [] }), { deleted: { c1: 5 }, undeleted: { c1: 9 } }));
ok('put-back client stays', !!r.c1);
r = P(unionClientMap('sc_session_summaries', J({ c1: [{ ts: 1 }] }), J({}), { merged: ['c1'] }));
ok('merged client leaves', !r.c1);
r = P(unionClientMap('sc_note_drafts', J({ maya: nd('s', { _sample: true }) }), J({}), {}));
ok('sample draft leaves', !r.maya);
ok('other keys untouched', unionClientMap('sc_client_recs', J({ c1: ['p'] }), J({}), {}) === J({}));
const same = J({ c1: nd('A'), c2: nd('B') });
ok('merge(X,X) is X', unionClientMap('sc_note_drafts', same, same, {}) === same);
ok('bad JSON passes through', unionClientMap('sc_note_drafts', '{bad', J({ c2: 1 }), {}) === J({ c2: 1 }));
const store = fs.readFileSync(new URL('../api/store.js', import.meta.url), 'utf8');
ok('api/store.js applies it before the write', /unionClientMap\(/.test(store) && store.indexOf('unionClientMap(') < store.indexOf('snapshotBeforeWrite(owner'));
const hist = fs.readFileSync(new URL('../lib/kv-history.js', import.meta.url), 'utf8');
const rv = hist.slice(hist.indexOf('export async function restoreVersion'));
ok('Earlier copies "Put back" only ADDS missing clients for these maps (lib/kv-history.js)', /CLIENT_UNION_KEYS\[k\]/.test(rv) && rv.indexOf('unionClientMap(') > 0 && rv.indexOf('unionClientMap(') < rv.indexOf('INSERT INTO kv ('));
console.log(fail ? fail + ' failed' : 'client-map-union: clean'); process.exit(fail ? 1 : 0);
