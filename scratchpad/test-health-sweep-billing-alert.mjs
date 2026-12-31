// Board B2 (2026-12-31): the health sweep's billing check says whether the failed-payment phone alert
// (lib/billing-alert.js, billing_alerts) went out for each past-due provider. Lift the check out and
// run it against a fake database.
import fs from 'fs';
const src = fs.readFileSync(new URL('../slickchart-vercel/api/admin/health-sweep.js', import.meta.url), 'utf8');
const a = src.indexOf("await check('billing',"), b = src.indexOf('// 9. Someone who keeps failing');
const body = src.slice(a, b);
const maskEmail = e => e.slice(0, 3) + '…@' + e.split('@')[1];
let fail = 0; const ok = (n, c, x) => { if (!c) { fail++; console.log('FAIL', n, x || ''); } else console.log('ok', n); };
async function run(alerts, alertThrows) {
  let out; const seen = [];
  const check = async (id, t, fn) => { out = await fn(); };
  const q = (strs, ...vals) => {
    const sql = strs.join('?');
    if (/FROM subscriptions s JOIN providers/.test(sql)) return [{ email: 'mar@outlook.com', status: 'past_due' }, { email: 'zed@gmail.com', status: 'unpaid' }];
    if (/FROM billing_alerts/.test(sql)) { seen.push(vals[0]); if (alertThrows) throw new Error('no table'); return alerts[vals[0]] || []; }
    return [];
  };
  const getFounderSettings = async () => ({ orphan_email_hours: 3 });
  await new Function('check', 'q', 'maskEmail', 'getFounderSettings', 'return (async () => {' + body + '})();')(check, q, maskEmail, getFounderSettings);
  return { out, seen };
}
let r = await run({ 'mar@outlook.com': [{ d: 'Dec 28', devices: 2 }] });
ok('alert shown with devices', r.out.items[0] === 'mar…@outlook.com: payment past due, still using the app (phone alert sent Dec 28 to 2 devices)', r.out.items[0]);
ok('no alert said plainly', r.out.items[1] === 'zed…@gmail.com: payment unpaid, still using the app (no phone alert on record)', r.out.items[1]);
ok('each read scoped to that email', r.seen.join(',') === 'mar@outlook.com,zed@gmail.com', r.seen);
ok('level stays warn', r.out.level === 'warn');
r = await run({ 'mar@outlook.com': [{ d: 'Dec 28', devices: 1 }] });
ok('singular device', r.out.items[0].endsWith('to 1 device)'), r.out.items[0]);
r = await run({}, true);
ok('missing table does not break the check', r.out.items.length === 2 && r.out.items[0].endsWith('(no phone alert on record)'));
console.log(fail ? fail + ' FAILED' : 'all passed'); process.exit(fail ? 1 : 0);
