// The nightly update starter (api/cron-ship.js, lib/cron-ship.js). Ashley 2026-12-09: approved changes
// kept missing midnight because GitHub's own schedule ran hours late. This proves the starter:
//   - only acts between 12:00am and 5:59am Pacific, in both winter and summer time,
//   - does nothing without its key, and says so,
//   - does nothing when release has nothing main lacks,
//   - presses Run workflow exactly the way GitHub's docs say (POST .../dispatches, {"ref":"main"}, 204),
//   - is on the Vercel cron schedule at hours that cover midnight Pacific all year.
import { runShip, pacificHour } from '../lib/cron-ship.js';
import fs from 'node:fs';
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };

function fakeGitHub({ ahead = 3, compareStatus = 200, dispatchStatus = 204 } = {}) {
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url, init });
    if (url.includes('/compare/')) return { ok: compareStatus === 200, status: compareStatus, json: async () => ({ status: ahead ? 'ahead' : 'identical', ahead_by: ahead, behind_by: 0 }) };
    if (url.includes('/dispatches')) return { ok: dispatchStatus < 300, status: dispatchStatus, json: async () => ({}) };
    return { ok: false, status: 404, json: async () => ({}) };
  };
  f.calls = calls; return f;
}

const winterMidnight = Date.UTC(2026, 11, 10, 8, 10);   // 12:10am PST
const winterLate = Date.UTC(2026, 11, 10, 7, 10);       // 11:10pm PST, the day before
const summerMidnight = Date.UTC(2027, 6, 10, 7, 10);    // 12:10am PDT
const noon = Date.UTC(2026, 11, 10, 20, 0);             // noon PST
ok(pacificHour(winterMidnight) === 0 && pacificHour(winterLate) === 23 && pacificHour(summerMidnight) === 0, 'Pacific hour handles winter and summer time');

let f = fakeGitHub();
let r = await runShip({ now: noon, token: 't', fetchImpl: f });
ok(!r.started && f.calls.length === 0, 'daytime: does nothing, calls nobody');
f = fakeGitHub();
r = await runShip({ now: winterLate, token: 't', fetchImpl: f });
ok(!r.started && f.calls.length === 0, '11pm the night before: waits');

f = fakeGitHub();
r = await runShip({ now: winterMidnight, token: '', fetchImpl: f });
ok(!r.started && r.ok === false && r.noToken === true && f.calls.length === 0, 'no key: does nothing, reports noToken');

f = fakeGitHub({ ahead: 0 });
r = await runShip({ now: winterMidnight, token: 't', fetchImpl: f });
ok(!r.started && r.ok && f.calls.length === 1, 'nothing waiting: no dispatch');

f = fakeGitHub({ ahead: 7 });
r = await runShip({ now: winterMidnight, token: 'secret-t', fetchImpl: f });
const d = f.calls[1];
ok(r.started && r.ok && r.waiting === 7, 'approved changes waiting: starts the update');
ok(d && d.url === 'https://api.github.com/repos/slickchart/slickchart/actions/workflows/deploy-at-2am.yml/dispatches' && d.init.method === 'POST', 'dispatch goes to the deploy workflow');
ok(d && JSON.parse(d.init.body).ref === 'main' && Object.keys(JSON.parse(d.init.body)).length === 1, 'body is exactly {"ref":"main"}');
ok(d && d.init.headers.Authorization === 'Bearer secret-t' && d.init.headers['User-Agent'], 'sends the key and a User-Agent');
ok(f.calls[0].url === 'https://api.github.com/repos/slickchart/slickchart/compare/main...release', 'compares main...release');
ok(!JSON.stringify(r).includes('secret-t'), 'the key never appears in the result');

f = fakeGitHub({ ahead: 2, dispatchStatus: 403 });
r = await runShip({ now: summerMidnight, token: 't', fetchImpl: f });
ok(!r.started && r.ok === false, 'GitHub refuses: reported as a failed run');

const v = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
const c = (v.crons || []).find(x => x.path === '/api/cron-ship');
ok(!!c, 'on the Vercel cron list');
if (c) {
  const [min, hrs] = c.schedule.split(' ');
  const hours = hrs.split(',').map(Number);
  ok(hours.includes(7) && hours.includes(8), 'runs at 07 and 08 UTC (midnight Pacific in summer and winter)');
  const pacific = hours.map(h => pacificHour(Date.UTC(2026, 11, 10, h, Number(min)))).concat(hours.map(h => pacificHour(Date.UTC(2027, 6, 10, h, Number(min)))));
  ok(pacific.some(h => h === 0), 'some run lands in the midnight hour');
}
const hs = fs.readFileSync('api/admin/health-sweep.js', 'utf8');
ok(/'cron-ship':\s*\d+/.test(hs), 'the health sweep watches it');

if (fails) { console.log(fails + ' failed'); process.exit(1); }
console.log('all passed');
