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
  const res = {}; const seen = [];
  const check = async (id, t, fn) => { res[id] = await fn(); };
  const q = (strs, ...vals) => {
    const sql = strs.join('?');
    if (/FROM subscriptions s JOIN providers/.test(sql)) return [{ email: 'mar@outlook.com', status: 'past_due' }, { email: 'zed@gmail.com', status: 'unpaid' }];
    if (/FROM subscriptions WHERE status IN/.test(sql)) return [{ email: 'mar@outlook.com', status: 'past_due' }, { email: 'don@net.net', status: 'past_due' }, { email: 'mir@yahoo.com', status: 'past_due' }];
    if (/FROM billing_alerts/.test(sql)) { seen.push(vals[0]); if (alertThrows) throw new Error('no table'); return alerts[vals[0]] || []; }
    return [];
  };
  const getFounderSettings = async () => ({ orphan_email_hours: 3 });
  await new Function('check', 'q', 'maskEmail', 'getFounderSettings', 'return (async () => {' + body + '})();')(check, q, maskEmail, getFounderSettings);
  return { out: res.billing, all: res.billing_alerts || res['billing-alerts'], seen };
}
let r = await run({ 'mar@outlook.com': [{ d: 'Dec 28', devices: 2 }] });
ok('alert shown with devices', r.out.items[0] === 'mar…@outlook.com: payment past due, still using the app (phone alert sent Dec 28 to 2 devices)', r.out.items[0]);
ok('no alert said plainly', r.out.items[1] === 'zed…@gmail.com: payment unpaid, still using the app (no phone alert on record)', r.out.items[1]);
ok('each read scoped to that email', r.seen.slice(0, 2).join(',') === 'mar@outlook.com,zed@gmail.com', r.seen);
ok('level stays warn', r.out.level === 'warn');
r = await run({ 'mar@outlook.com': [{ d: 'Dec 28', devices: 1 }] });
ok('singular device', r.out.items[0].endsWith('to 1 device)'), r.out.items[0]);
r = await run({}, true);
ok('missing table does not break the check', r.out.items.length === 2 && r.out.items[0].endsWith('(no phone alert on record)'));
// 8b: everyone past due since the alert went live, not only those still opening the app.
r = await run({ 'mar@outlook.com': [{ d: 'Dec 28', devices: 2 }], 'mir@yahoo.com': [{ d: 'Dec 29', devices: 0 }] });
ok('8b lists the one with no alert', r.all.items.includes('don…@net.net: payment past due, no phone alert on record'), r.all.items);
ok('8b says when the alert had no phone', r.all.items.some(x => x.startsWith('mir…@yahoo.com: payment past due, alert tried Dec 29 but she has no phone linked')), r.all.items);
ok('8b leaves out the one that was alerted', !r.all.items.some(x => x.startsWith('mar…')), r.all.items);
ok('8b level warn', r.all.level === 'warn');
ok('8b reads each email on its own', r.seen.slice(2).join(',') === 'mar@outlook.com,don@net.net,mir@yahoo.com', r.seen);
r = await run({ 'mar@outlook.com': [{ d: 'Dec 28', devices: 2 }], 'don@net.net': [{ d: 'Dec 29', devices: 1 }], 'mir@yahoo.com': [{ d: 'Dec 29', devices: 3 }] });
ok('8b ok when all alerted', r.all.level === 'ok' && r.all.items.length === 0);
console.log(fail ? fail + ' FAILED' : 'all passed'); process.exit(fail ? 1 : 0);
