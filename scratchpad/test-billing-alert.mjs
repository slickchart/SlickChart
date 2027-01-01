// lib/billing-alert.js (Ashley 2026-12-24: "Yes, one alert per failed payment").
// Real SQL (pglite), stubbed senders. Checks: only the event that MOVES her to past_due sends; one
// alert per subscription per period however often Stripe retries or redelivers; only her own provider
// id is pushed (a second account with another email gets nothing); a new period sends again; the
// payload is plain words and routes to an allow-listed screen.
//   node scratchpad/test-billing-alert.mjs   (needs /tmp/claude-0/9264-pgl or PGLITE_DIR)
import fs from 'fs'; import os from 'os'; import path from 'path';
const HERE = path.dirname(new URL(import.meta.url).pathname);
const PGL = process.env.PGLITE_DIR || '/tmp/claude-0/9264-pgl';
const { PGlite } = await import(path.join(PGL, 'node_modules/@electric-sql/pglite/dist/index.js'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ba-'));
fs.mkdirSync(path.join(dir, 'lib'));
fs.copyFileSync(path.join(HERE, '..', 'slickchart-vercel/lib/billing-alert.js'), path.join(dir, 'lib/billing-alert.js'));
fs.copyFileSync(path.join(HERE, '..', 'slickchart-vercel/lib/stripe-period.js'), path.join(dir, 'lib/stripe-period.js'));
fs.writeFileSync(path.join(dir, 'lib/fcm.js'), 'export async function pushReport(){return {sent:0};}');
fs.writeFileSync(path.join(dir, 'lib/push.js'), 'export function pushConfigured(){return false;} export async function sendPushToAll(){return 0;}');
fs.writeFileSync(path.join(dir, 'lib/provider-push.js'), 'export async function listProviderPushSubs(){return [];} export async function deleteProviderPushSubById(){}');
const M = await import(path.join(dir, 'lib/billing-alert.js'));
const db = new PGlite();
const q = async (strings, ...vals) => { let t = ''; strings.forEach((s, i) => { t += s + (i < vals.length ? '$' + (i + 1) : ''); }); return (await db.query(t, vals)).rows; };
await q`CREATE TABLE providers (id text PRIMARY KEY, email text)`;
await q`INSERT INTO providers VALUES ('p_her','her@x.com'), ('p_other','other@x.com')`;
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const pushed = []; const webSent = [];
const deps = { pushReport: async (k, id, p) => { pushed.push({ k, id, p }); return { sent: 1 }; }, pushConfigured: () => true,
  listProviderPushSubs: async id => [{ id: 'w_' + id, sub: {} }], sendPushToAll: async (subs, p) => { webSent.push(subs.map(s => s.id)); return subs.length; } };
const ev = (status, prev, period = 1800000000, id = 'sub_1') => ({ type: 'customer.subscription.updated', data: { object: { id, status, current_period_end: period }, previous_attributes: prev } });
ok(await M.sendBillingFailedAlert(q, ev('past_due', { status: 'active' }), 'Her@X.com', deps) === 'sent:2', 'active -> past_due sends (phone + browser)');
ok(pushed.length === 1 && pushed[0].id === 'p_her' && pushed[0].k === 'provider', 'only her own provider id');
ok(webSent.length === 1 && webSent[0].join() === 'w_p_her', 'browser subs read for her id only');
ok(await M.sendBillingFailedAlert(q, ev('past_due', { status: 'active' }), 'her@x.com', deps) === 'already-sent', 'redelivered event: no second alert');
ok(await M.sendBillingFailedAlert(q, ev('past_due', { latest_invoice: 'in_2' }), 'her@x.com', deps) === 'not-new', 'retry while already past_due: nothing');
ok(await M.sendBillingFailedAlert(q, ev('active', { status: 'past_due' }), 'her@x.com', deps) === 'not-new', 'card fixed: nothing');
ok(await M.sendBillingFailedAlert(q, ev('past_due', { status: 'active' }), '', deps) === 'no-email', 'no email: nothing');
ok(await M.sendBillingFailedAlert(q, ev('past_due', { status: 'active' }, 1802600000), 'her@x.com', deps) === 'sent:2', 'next period failing again: one new alert');
ok(pushed.every(p => p.id === 'p_her'), 'p_other never pushed');
ok(await M.sendBillingFailedAlert(q, ev('past_due', { status: 'active' }, 1800000000, 'sub_9'), 'nobody@x.com', deps) === 'sent:0', 'email with no account: claim recorded, nothing pushed');
// The shape Stripe really sends (API 2026-06-24.dahlia): no top-level current_period_end, the period is
// on items.data[] (2026-12-31: the old field was always undefined, so every period read as '').
const evNew = (period, id) => ({ type: 'customer.subscription.updated', data: { object: { id, status: 'past_due',
  items: { data: [{ id: 'si_1', current_period_end: period }] } }, previous_attributes: { status: 'active' } } });
ok(await M.sendBillingFailedAlert(q, evNew(1801264124, 'sub_new'), 'her@x.com', deps) === 'sent:2', 'real Stripe shape: alert sent');
ok(await M.sendBillingFailedAlert(q, evNew(1801264124, 'sub_new'), 'her@x.com', deps) === 'already-sent', 'real Stripe shape: same period not sent twice');
ok(await M.sendBillingFailedAlert(q, evNew(1803942524, 'sub_new'), 'her@x.com', deps) === 'sent:2', 'real Stripe shape: a failure next month alerts again');
ok((await q`SELECT period FROM billing_alerts WHERE sub_id = 'sub_new' ORDER BY period`).map(r => r.period).join() === '1801264124,1803942524', 'period stored from the item, never blank');
const SP = await import(path.join(dir, 'lib/stripe-period.js'));
ok(SP.subPeriodEnd({ current_period_end: 5, items: { data: [{ current_period_end: 9 }] } }) === 5, 'old API field still read first');
ok(SP.subPeriodEnd({ items: { data: [{ current_period_end: 9 }, { current_period_end: 7 }] } }) === 7, 'several items: earliest end');
ok(SP.subPeriodEnd({}) === 0 && SP.subPeriodEnd(null) === 0, 'no period: 0');
const P = M.BILLING_ALERT_PAYLOAD;
ok(/^\/slickchart\?n=go&i=subscription-billing$/.test(P.url), 'opens the allow-listed billing screen');
ok(!/\$|\d/.test(P.title + P.body), 'no amounts or numbers in the words');
const html = fs.readFileSync(path.join(HERE, '..', 'slickchart-vercel/slickchart.html'), 'utf8');
ok(/'subscription-billing':1/.test(html), "app allow-list still has 'subscription-billing'");
console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
