// explainShrink (api/admin/health-sweep.js), 2026-12-21: a per-client map (summaries, product plans,
// homecare) that lost entries says how many belong to clients she deleted or merged, so a tidy-up
// is told apart from the §0.8 sync loss. The module imports the DB, so lift the functions out.
//   node scratchpad/test-health-sweep-client-maps.mjs
import fs from 'fs';
const src = fs.readFileSync(new URL('../slickchart-vercel/api/admin/health-sweep.js', import.meta.url), 'utf8');
const lines = src.split('\n');
const from = lines.findIndex(l => l.startsWith('const COMPOUND'));
const to = lines.findIndex(l => l.startsWith('export default async function handler'));
let body = lines.slice(from, to).join('\n').replace(/^export /gm, '');
const fn = new Function(body + '; return {explainShrink, deletedSet};')();
let fail = 0; const ok = (c, n, got) => { if (!c) { fail++; console.log('FAIL', n, got); } else console.log('ok', n); };
const sum = t => [{ _draftDate: '2026-12-01', notes: 'x'.repeat(300), _ts: t }];
const old = JSON.stringify({ c1: sum(1), c2: sum(2), c3: sum(3), c4: [] });
const del = fn.deletedSet([JSON.stringify({ c2: 1797819105665 }), JSON.stringify(['c3'])]);
let w = fn.explainShrink('sc_session_summaries', old, JSON.stringify({ c1: sum(1) }), {}, del);
ok(/ \(2 of the 3 gone are clients she deleted or merged; every one gone was deleted or empty\)/.test(w), 'deleted + merged + empty slot: all tidy', w);
w = fn.explainShrink('sc_session_summaries', old, JSON.stringify({ c4: [] }), {}, del);
ok(/2 of the 3 gone are clients she deleted or merged\)/.test(w) && !/every one gone/.test(w), 'a live client\'s summaries gone: not called tidy', w);
w = fn.explainShrink('sc_client_recs', JSON.stringify({ c1: ['p1'], c2: ['p2'] }), JSON.stringify({ c1: ['p1'] }), {}, {});
ok(/0 of the 1 gone are clients she deleted or merged\)/.test(w), 'plans: nothing deleted says 0', w);
w = fn.explainShrink('sc_session_summaries', old, JSON.stringify({ c1: sum(1) }), {}, null);
ok(!/deleted or merged/.test(w) && /held nothing/.test(w), 'no delete record readable: old wording only', w);
w = fn.explainShrink('sc_clients', JSON.stringify([{ id: 'c1' }, { id: 'c2' }]), JSON.stringify([{ id: 'c1' }]), { c2: 1 }, { c2: 1 });
ok(/1 of the 1 gone were deleted by her\)/.test(w) && !/deleted or merged/.test(w), 'sc_clients unchanged', w);
const negDel = fn.deletedSet([JSON.stringify({ c2: -5 })]);
w = fn.explainShrink('sc_session_summaries', old, JSON.stringify({ c1: sum(1), c3: sum(3), c4: [] }), {}, negDel);
ok(/0 of the 1 gone are clients she deleted or merged\)/.test(w), 'a put-back (negative stamp) is not a delete', w);
console.log(fail ? fail + ' FAILED' : 'all passed'); process.exit(fail ? 1 : 0);
