// The Square schedule's location lookup is remembered for 10 minutes per provider + Square connection
// (2026-12-30, "Make SlickChart load much faster"). Real api/square/appointments.js, fake Square.
import fs from 'fs'; import os from 'os'; import path from 'path';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sqloc-')); fs.mkdirSync(path.join(root, 'api', 'square'), { recursive: true }); fs.mkdirSync(path.join(root, 'lib'));
fs.writeFileSync(path.join(root, 'package.json'), '{"type":"module"}');
fs.copyFileSync(new URL('../slickchart-vercel/api/square/appointments.js', import.meta.url).pathname, path.join(root, 'api', 'square', 'appointments.js'));
fs.writeFileSync(path.join(root, 'lib', 'square.js'), "export const calls = []; const START = new Date(Date.now() + 864e5).toISOString();\nexport async function sqContext(req) { return req.ctx; }\nexport async function listBookableServices() { return []; }\nexport async function squareFetch(p, o, tok) { calls.push(tok + ' ' + p.split('?')[0]);\n  if (p.startsWith('/v2/locations')) return { locations: tok === 'TA' ? [{ id: 'LA1' }] : [{ id: 'LB1' }, { id: 'LB2' }] };\n  if (p.startsWith('/v2/bookings')) { const u = new URLSearchParams(p.split('?')[1]); const lid = u.get('location_id'); return { bookings: lid ? [{ id: 'b-' + lid, status: 'ACCEPTED', start_at: START, location_id: lid, customer_id: 'cu-' + lid }] : [] }; }\n  if (p.startsWith('/v2/customers/bulk-retrieve')) { const r = {}; for (const id of o.body.customer_ids) r[id] = { customer: { given_name: 'N' + id } }; return { responses: r }; }\n  return {}; }\n");
const h = (await import(path.join(root, 'api', 'square', 'appointments.js'))).default; const { calls } = await import(path.join(root, 'lib', 'square.js'));
const run = async (ctx) => { let out = null; const res = { setHeader() {}, status() { return { json(o) { out = o; } }; } }; await h({ method: 'GET', query: { days: '14' }, ctx }, res); return out; };
const A = { token: 'TA', providerId: 'pA', merchantId: 'mA' }, B = { token: 'TB', providerId: 'pB', merchantId: 'mB' };
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? 'ok   ' : 'FAIL ') + m); };
const loc = t => calls.filter(c => c === t + ' /v2/locations').length;
const a1 = await run(A); const a2 = await run(A);
ok(loc('TA') === 1, 'second read within 10 min skips the locations lookup (' + loc('TA') + ')');
ok(JSON.stringify(a1) === JSON.stringify(a2) && JSON.stringify(a1).includes('b-LA1'), 'same answer both times');
const b1 = await run(B);
ok(loc('TB') === 1 && JSON.stringify(b1).includes('b-LB2') && !JSON.stringify(b1).includes('LA1'), "another provider looks up its own locations, never A's");
const A2 = { token: 'TA2', providerId: 'pA', merchantId: 'mA' }; await run(A2);
ok(loc('TA2') === 1, 'a reconnected Square token looks locations up again');
console.log(pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
