// explainListItems (api/admin/health-sweep.js): a shrink of a per-client LIST map says whether an item
// inside went missing or was edited shorter. The module imports the DB, so lift the function out.
import fs from 'fs';
const src = fs.readFileSync(new URL('../slickchart-vercel/api/admin/health-sweep.js', import.meta.url), 'utf8');
const start = src.indexOf('const LIST_ITEM_KEY'), end = src.indexOf('// Ids of a library');
const body = src.slice(start, end).replace('export function', 'function');
const explainListItems = new Function(body + '; return explainListItems;')();
let fail = 0; const eq = (n, got, want) => { if (!got.includes(want)) { fail++; console.log('FAIL', n, got); } else console.log('ok', n); };
const s = (d, txt) => ({ _draftDate: d, ts: 1, notes: txt });
const long = 'x'.repeat(400), short = 'x'.repeat(50);
eq('edited shorter', explainListItems('sc_session_summaries', { c1: [s('2026-12-01', long), s('2026-12-10', long)] }, { c1: [s('2026-12-01', short), s('2026-12-10', long)] }), 'Items inside: 2 before, 2 now; 0 gone, 1 edited much shorter');
eq('one gone', explainListItems('sc_session_summaries', { c1: [s('a', long), s('b', long)], c2: [s('c', long)] }, { c1: [s('a', long)], c2: [s('c', long)] }), '3 before, 2 now; 1 gone, 0 edited');
eq('unchanged', explainListItems('sc_session_summaries', { c1: [s('a', long)] }, { c1: [s('a', long)] }), '1 before, 1 now; 0 gone, 0 edited');
eq('other key', explainListItems('sc_clients', { a: [] }, {}), '');
eq('null now', explainListItems('sc_attendance', { c1: [{ id: 'r1' }] }, null), '1 before, 0 now; 1 gone');
console.log(fail ? fail + ' FAILED' : 'all passed'); process.exit(fail ? 1 : 0);
