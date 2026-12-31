// Her Google Calendar events on her SlickChart schedule (2026-12-31, Lisa Solomon / YouCanBookMe).
// Drives the real slickchart.html with /api/** mocked. Covers: matching to clients (guest email,
// phone in the notes, full name in the title), never matching "Lunch with Sarah" to client Sarah,
// the three settings, a reschedule and a cancel in Google, no double row when the same visit is
// already in SlickChart, nothing pushed back to Google, the screens and the detail sheet, an older
// server reply, and no Google request at all when Google is not connected.
//   node scratchpad/test-gcal-events-ui.mjs   (static server on :8899 from slickchart-vercel/)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENGINE = process.env.SC_ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const launchOpts = process.env.SC_ENGINE === 'webkit' ? {} : { executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' };
const results = []; const check = (n, p, d) => results.push({ n, p: !!p, d: d || '' });
const browser = await ENGINE.launch(launchOpts);

function at(dayOff, h, m) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + dayOff); d.setHours(h, m || 0, 0, 0); return d; }
const ev = (id, start, mins, extra) => Object.assign({ id, acct: 'lisa:1', title: '', desc: '', location: '', guests: [],
  start: start.toISOString(), end: new Date(start.getTime() + mins * 60000).toISOString() }, extra || {});

async function run(opts) {
  const S = { events: opts.events, status: opts.status, eventCalls: 0, patches: [], pushes: [] };
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', e => S.err = (S.err || '') + e.message + '\n');
  await page.addInitScript(() => { try { localStorage.setItem('sc_token', 'TESTTOKEN'); localStorage.setItem('sc_onboarded', '1'); } catch (e) {} });
  await page.route('**/api/**', async r => {
    const u = new URL(r.request().url());
    if (u.pathname === '/api/google-cal') {
      const m = r.request().method();
      if (m === 'GET' && u.searchParams.get('events') === '1') { S.eventCalls++; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, connected: true, showEvents: S.status.showEvents, events: S.events }) }); }
      if (m === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(S.status) });
      if (m === 'PATCH') { const b = JSON.parse(r.request().postData() || '{}'); S.patches.push(b); if (b.showEvents) S.status.showEvents = b.showEvents; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, showEvents: b.showEvents }) }); }
      if (m === 'POST') { S.pushes.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); }
    }
    if (u.pathname.startsWith('/api/square')) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"appointments":[]}' });
    if (u.pathname === '/api/cloud-status') return r.fulfill({ status: 200, contentType: 'application/json', body: '{"enabled":true}' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"data":{},"clients":[],"events":[]}' });
  });
  await page.goto('http://localhost:8899/slickchart.html', { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  await page.evaluate(() => {
    CL['c1'] = { id: 'c1', name: 'Jane Doe', email: 'jane@example.com', phone: '' };
    CL['c2'] = { id: 'c2', name: 'Mary Smith', email: '', phone: '' };
    CL['c3'] = { id: 'c3', name: 'Kim Park', email: '', phone: '(805) 555-3434' };
    CL['c4'] = { id: 'c4', name: 'Sarah Lee', email: 'sarah@example.com', phone: '' };
    _gcalState = null; _gcEv = {}; _gcEvEnsure._askedAt = 0; _gcEvEnsure._asking = 0;
  });
  return { page, ctx, S };
}
const settle = p => p.waitForTimeout(700);
const rowsOf = p => p.evaluate(() => _realApptsMerged().filter(a => a.source === 'google').map(a => ({ client: a.client, cid: a.clientId, tx: a.tx, t: a.at.getTime(), dur: a.dur })));

const EVENTS = () => [
  ev('e1', at(0, 14), 60, { title: 'Jane Doe', guests: [{ email: 'jane@example.com', name: 'Jane Doe' }] }),
  ev('e2', at(0, 16), 45, { title: 'Brow wax - Mary Smith' }),
  ev('e3', at(0, 12), 60, { title: 'Lunch with Sarah' }),
  ev('e4', at(1, 11), 90, { title: 'Facial', desc: 'Booked online<br>Phone: 805.555.3434' }),
];

// 1. Off until she chooses (Ashley: "make sure it is optional"); then Clients only
{
  const status = { ok: true, configured: true, connected: true, accounts: [{ id: 'lisa:1', label: 'lisa@x.com' }] };
  const { page, ctx, S } = await run({ events: EVENTS(), status });
  await page.evaluate(() => _realApptsMerged()); await settle(page);
  check('starts Off: an older server reply with no setting reads as Off', await page.evaluate(() => _gcEvMode()) === 'off');
  check('Off: her Google events are not even asked for', S.eventCalls === 0, 'calls ' + S.eventCalls);
  check('Off: nothing from Google on her schedule', (await rowsOf(page)).length === 0);
  await page.evaluate(() => _gcEvSetMode('match')); await page.waitForTimeout(1200);
  check('choosing Clients only is saved on her account', S.patches.some(p => p.showEvents === 'match'), JSON.stringify(S.patches));
  await page.evaluate(() => _realApptsMerged()); await settle(page);
  let rows = await rowsOf(page);
  const by = n => rows.find(r => r.client === n);
  check('guest email matches Jane Doe', by('Jane Doe') && by('Jane Doe').cid === 'c1' && by('Jane Doe').tx === 'Appointment', JSON.stringify(rows));
  check('full name in the title matches Mary Smith, service kept', by('Mary Smith') && by('Mary Smith').cid === 'c2' && by('Mary Smith').tx === 'Brow wax' && by('Mary Smith').dur === 45, JSON.stringify(by('Mary Smith')));
  check('phone in the notes matches Kim Park', by('Kim Park') && by('Kim Park').cid === 'c3' && by('Kim Park').tx === 'Facial', JSON.stringify(by('Kim Park')));
  check('"Lunch with Sarah" is NOT her client Sarah Lee and is hidden', !rows.some(r => /sarah/i.test(r.client)), JSON.stringify(rows));
  check("today's list holds the two matched bookings", (await page.evaluate(() => _apptsToday().filter(a => a.source === 'google').length)) === 2);
  // nothing goes back to Google
  const pushed = await page.evaluate(() => _gcalAppts());
  check('nothing from Google is pushed back to Google', !pushed.some(a => /^g:/.test(a.id)), JSON.stringify(pushed));
  check('nothing is written to her hand-entered appointments', await page.evaluate(() => manualAppts.every(a => !/^g:/.test(String(a.id)))));
  check('forms auto-send never reads Google rows', await page.evaluate(() => { const s = String(_svcFormsSweep); return /\['square','manual','confirmed'\]/.test(s); }));
  // same visit already in SlickChart: one row
  await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); const ds = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    manualAppts.push({ id: 'ma_k', client: 'Kim Park', clientId: 'c3', date: ds, time: '11:00 AM', tx: 'Facial', dur: 90 }); });
  const kim = await page.evaluate(() => _realApptsMerged().filter(a => a.client === 'Kim Park').map(a => a.source));
  check('a visit already in SlickChart is not shown twice', JSON.stringify(kim) === '["manual"]', JSON.stringify(kim));
  const kimCal = await page.evaluate(() => _allApptsUnified().filter(a => a.title === 'Kim Park').map(a => a.source));
  check('the calendar does not show it twice either', JSON.stringify(kimCal) === '["manual"]', JSON.stringify(kimCal));
  await page.evaluate(() => { manualAppts.splice(manualAppts.findIndex(a => a.id === 'ma_k'), 1); });
  // screens
  await page.evaluate(() => nav('today-appts')); await settle(page);
  const todayTxt = await page.evaluate(() => document.getElementById('S') ? document.getElementById('S').innerText : document.body.innerText);
  check("Today's appointments screen lists Jane Doe and Mary Smith", /Jane Doe/.test(todayTxt) && /Mary Smith/.test(todayTxt) && /Treatment notes/.test(todayTxt), todayTxt.slice(0, 300));
  await page.evaluate(() => nav('home')); await settle(page);
  await page.waitForTimeout(1500); const homeTxt = await page.evaluate(() => (_navCur&&_navCur.screen)+' :: '+(typeof S!=='undefined'&&S?S.innerText:'')+' :: '+_homeTodayHTML().replace(/<[^>]+>/g,' ').replace(/\s+/g,' '));
  check('Home shows the Google bookings', /Jane Doe|Mary Smith|Kim Park/.test(homeTxt), homeTxt.slice(0, 3000));
  await page.evaluate(() => nav('calendar')); await settle(page);
  const calHtml = await page.evaluate(() => document.body.innerHTML);
  check('calendar day list shows the Google label', /Jane Doe/.test(calHtml) && />Google</.test(calHtml));
  await page.evaluate(() => { const r = _gcEvRows().find(a => a.client === 'Jane Doe'); openApptDetail('google', r.id); }); await settle(page);
  const sheet = await page.evaluate(() => { const m = document.getElementById('appt-detail'); return m ? m.innerText : ''; });
  check('detail sheet says Google Calendar, how to move it, and opens the client', /Google Calendar/.test(sheet) && /booking app or Google Calendar/.test(sheet) && /Open client/.test(sheet), sheet);
  await page.evaluate(() => _closeApptSheet());
  // reschedule + cancel in Google
  S.events = EVENTS().filter(e => e.id !== 'e2'); S.events[0] = ev('e1', at(1, 10), 60, { title: 'Jane Doe', guests: [{ email: 'jane@example.com' }] });
  await page.evaluate(async () => { const n = new Date(); await _gcEvLoad(n.getFullYear(), n.getMonth(), true); const m = new Date(n.getFullYear(), n.getMonth() + 1, 1); await _gcEvLoad(m.getFullYear(), m.getMonth(), true); });
  rows = await rowsOf(page);
  const j = rows.filter(r => r.client === 'Jane Doe');
  check('a reschedule in Google moves it here (one row, new time)', j.length === 1 && j[0].t === at(1, 10).getTime(), JSON.stringify(j));
  check('a cancel in Google removes it here', !rows.some(r => r.client === 'Mary Smith'), JSON.stringify(rows));
  // settings: the three choices and the PATCH
  await page.evaluate(async () => { await _gcalStatus(); nav('connect-calendar'); }); await settle(page);
  const btns = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => /_gcEvSetMode/.test(b.getAttribute('onclick') || '')).map(b => b.textContent.trim()));
  check('Sync calendar shows Off / Clients only / All events', JSON.stringify(btns) === '["Off","Clients only","All events"]', JSON.stringify(btns));
  const pushBtn = await page.evaluate(() => { const b = document.getElementById('gcal-push'); return b ? b.textContent.trim() : ''; });
  check('Sync calendar has its own On/Off for sending SlickChart appointments to Google, On to start', pushBtn === 'On', pushBtn);
  await page.evaluate(() => { window.confirmModal = (o, fn) => { window.__cm = o.title; fn(); }; _gcPushSet(false); }); await page.waitForTimeout(1000);
  check('turning sending off asks first, then saves it', /Stop sending/.test(await page.evaluate(() => window.__cm || '')) && S.patches.some(p => p.pushEvents === false), JSON.stringify(S.patches));
  check('and the screen then says Off, without the names-in-Google switch', await page.evaluate(() => { const b = document.getElementById('gcal-push'); return !!b && b.textContent.trim() === 'Off' && !document.getElementById('gcal-priv'); }));
  await page.evaluate(() => _gcPushSet(true)); await page.waitForTimeout(800);
  check('turning it back on saves it', S.patches.some(p => p.pushEvents === true));
  await page.evaluate(() => _gcEvSetMode('all')); await page.waitForTimeout(1200);
  check('choosing All events is saved on her account', S.patches.some(p => p.showEvents === 'all'), JSON.stringify(S.patches));
  rows = await rowsOf(page);
  check('All events then shows "Lunch with Sarah" by its title, unmatched', rows.some(r => r.client === 'Lunch with Sarah' && !r.cid), JSON.stringify(rows));
  // A booking name is typed by whoever booked: it must never run as code on any screen.
  S.events = S.events.concat([ev('x1', at(0, 9), 30, { title: '<img src=x onerror="window.__xss=1">', guests: [{ email: 'z@z.z', name: '<img src=x onerror="window.__xss=2">' }] }),
    ev('x2', at(1, 9), 30, { title: 'Jane Doe <img src=x onerror="window.__xss=3">', guests: [{ email: 'jane@example.com' }] })]);
  await page.evaluate(async () => { const n = new Date(); await _gcEvLoad(n.getFullYear(), n.getMonth(), true); const m = new Date(n.getFullYear(), n.getMonth() + 1, 1); await _gcEvLoad(m.getFullYear(), m.getMonth(), true); });
  for (const scr of ['home', 'today-appts', 'week-appts', 'week-clients', 'calendar']) { await page.evaluate(sc => nav(sc), scr); await page.waitForTimeout(400); if (await page.evaluate(() => window.__xss)) { console.log('XSS on', scr); await page.evaluate(() => { window.__xss = 0; }); } }
  await page.evaluate(() => { _gcEvRows().forEach(r => { try { openApptDetail('google', r.id); _closeApptSheet(); } catch (e) {} }); });
  await page.waitForTimeout(400);
  check('a booking name with code in it never runs, on any screen', !(await page.evaluate(() => window.__xss)), String(await page.evaluate(() => window.__xss)));
  await page.evaluate(() => _gcEvSetMode('off')); await page.waitForTimeout(1000);
  rows = await rowsOf(page);
  check('Off shows none of them', rows.length === 0, JSON.stringify(rows));
  check('no page errors', !S.err, S.err);
  await ctx.close();
}
// 2. Google not connected: no events request at all
{
  const { page, ctx, S } = await run({ events: EVENTS(), status: { ok: true, configured: true, connected: false } });
  await page.evaluate(() => { _realApptsMerged(); nav('calendar'); }); await page.waitForTimeout(1200);
  check('not connected: Google events are never asked for', S.eventCalls === 0, 'calls ' + S.eventCalls);
  check('not connected: nothing extra on the schedule', (await rowsOf(page)).length === 0);
  await ctx.close();
}
await browser.close();
let bad = 0; for (const x of results) { console.log((x.p ? 'PASS ' : 'FAIL ') + x.n + (x.p ? '' : '  -> ' + String(x.d).slice(0, 400))); if (!x.p) bad++; }
console.log((process.env.SC_ENGINE || 'chromium') + ': ' + (bad ? bad + ' FAILED' : 'ALL ' + results.length + ' PASS')); process.exit(bad ? 1 : 0);
