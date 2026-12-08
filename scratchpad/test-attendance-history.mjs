// Cancel & reschedule history in the client's file (Ashley, 2026-12-08).
//
//   (serve slickchart-vercel on PORT, default 8899)   node scratchpad/test-attendance-history.mjs
//   SC_ENGINE=webkit PLAYWRIGHT_BROWSERS_PATH=<webkit browsers> node scratchpad/test-attendance-history.mjs
//
// Covers: Square cancels / no-shows / moved bookings picked up once (no duplicates on reload, CLAUDE.md
// §0.9), late vs early by HER window, her correction surviving the next Square read, cancelling and
// moving from the appointment sheet with "who asked", manual appointments (cancel, mistake, move,
// no-show), edit / excuse / remove, the settings, the flag on the profile, union across two devices,
// a removal never coming back, merge(X,X)=X, phone and computer width, and that none of it reaches
// the client's own data.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const PORT = process.env.PORT || 8899;
// The app's own files are answered from the repo inside the browser, so no web server is needed.
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'slickchart-vercel');
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const results = []; const check = (n, p, d) => results.push({ n, pass: !!p, d: d || '' });
const H = 3600e3, now = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const future = now + 5 * 864e5, future2 = now + 6 * 864e5;
let appts = [
  { id: 'BK1', startAt: iso(future), customerName: 'Pat Lee', customerId: 'SQPAT', durationMinutes: 60, serviceName: 'Facial', status: 'ACCEPTED', updatedAt: iso(now - 864e5) },
  { id: 'BK2', startAt: iso(future2), customerName: 'Pat Lee', customerId: 'SQPAT', durationMinutes: 60, serviceName: 'Peel', status: 'ACCEPTED', updatedAt: iso(now - 864e5) },
  { id: 'BKP', startAt: iso(now - 3 * H), customerName: 'Jen Moss', customerId: 'SQJEN', durationMinutes: 60, serviceName: 'Brow', status: 'ACCEPTED', updatedAt: iso(now - 864e5) }];
const lateAt = now - 2 * 864e5;            // was booked 2 days ago, cancelled 5h before
const earlyAt = now - 10 * 864e5;          // cancelled 3 days before
let cancelled = [
  { id: 'CX1', startAt: iso(lateAt), updatedAt: iso(lateAt - 5 * H), customerName: 'Pat Lee', customerId: 'SQPAT', serviceName: 'Facial', status: 'CANCELLED_BY_CUSTOMER' },
  { id: 'CX2', startAt: iso(earlyAt), updatedAt: iso(earlyAt - 72 * H), customerName: 'Pat Lee', customerId: 'SQPAT', serviceName: 'Facial', status: 'CANCELLED_BY_CUSTOMER' },
  { id: 'NS1', startAt: iso(now - 20 * 864e5), updatedAt: iso(now - 20 * 864e5), customerName: 'Pat Lee', customerId: 'SQPAT', serviceName: 'Facial', status: 'NO_SHOW' },
  { id: 'SX1', startAt: iso(now - 30 * 864e5), updatedAt: iso(now - 30 * 864e5 - 2 * H), customerName: 'Pat Lee', customerId: 'SQPAT', serviceName: 'Facial', status: 'CANCELLED_BY_SELLER' },
  { id: 'ZZ1', startAt: iso(now - 4 * 864e5), updatedAt: iso(now - 4 * 864e5), customerName: 'Nobody Here', customerId: 'SQNONE', serviceName: 'Facial', status: 'CANCELLED_BY_CUSTOMER' }];
const calls = { cancel: [], resched: [] };
const kv = { sc_hide_sample: '1', sc_onboarded: '1',
  sc_manual_appts: JSON.stringify([
    { id: 'ma_a', client: 'Jen Moss', tx: 'Brow', date: new Date(now + 3 * 864e5).toISOString().slice(0, 10), time: '3:00 PM', _ts: 1 },
    { id: 'ma_b', client: 'Jen Moss', tx: 'Brow', date: new Date(now + 4 * 864e5).toISOString().slice(0, 10), time: '3:00 PM', _ts: 1 },
    { id: 'ma_c', client: 'Jen Moss', tx: 'Brow', date: new Date(now + 8 * 864e5).toISOString().slice(0, 10), time: '3:00 PM', _ts: 1 }]),
  sc_clients: JSON.stringify({ c_pat: { name: 'Pat Lee', squareId: 'SQPAT', email: 'pat@example.com' }, c_jen: { name: 'Jen Moss', squareId: 'SQJEN' } }) };
const engine = process.env.SC_ENGINE || 'chromium';
const b = await (engine === 'webkit' ? pw.webkit : pw.chromium).launch();
async function boot(width) {
  const ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => check('no page error: ' + e.message.slice(0, 80), false, e.stack && e.stack.slice(0, 300)));
  await p.addInitScript(() => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); localStorage.setItem('sc_token', 'TESTTOKEN'); localStorage.setItem('sc_login_email', 'pro@example.com'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_hide_sample', '1'); localStorage.setItem('sc_att_backfill', JSON.stringify({ 'pro@example.com': 1 })); });
  await p.route('http://localhost:' + PORT + '/**', async r => { const u = new URL(r.request().url());
    if (u.pathname.startsWith('/api/')) return r.fallback();
    const f = path.join(ROOT, decodeURIComponent(u.pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: '' });
    return r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) }); });
  await p.route('**/api/**', async r => { const u = r.request().url(); const m = r.request().method();
    const J = (o, s) => r.fulfill({ status: s || 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.includes('cloud-status')) return J({ enabled: true });
    if (u.includes('/api/store') && m === 'GET') return J({ data: { ...kv } });
    if (u.includes('/api/store') && m !== 'GET') { try { const j = JSON.parse(r.request().postData() || '{}'); Object.assign(kv, j.items || (j.key ? { [j.key]: j.value } : {})); } catch (e) {} return J({ ok: true }); }
    if (u.includes('/api/square/appointments')) return J({ appointments: u.includes('from=') ? [] : appts, cancelled: u.includes('from=') ? [] : cancelled });
    if (u.includes('/api/square/cancel-booking')) { calls.cancel.push(JSON.parse(r.request().postData() || '{}')); return J({ ok: true }); }
    if (u.includes('/api/square/reschedule-booking')) { calls.resched.push(JSON.parse(r.request().postData() || '{}')); return J({ ok: true }); }
    if (u.includes('/api/square/availability')) return J({ slots: [] });
    if (u.includes('/api/square/')) return J({ customers: [], retail: [], services: [], invoices: [], cards: [] });
    return J({ ok: true, data: {}, clients: [], events: [] }); });
  await p.goto('http://localhost:' + PORT + '/slickchart.html');
  await p.waitForFunction(() => typeof Cloud !== 'undefined' && Cloud._pulledOnce && !Cloud._booting, null, { timeout: 30000 });
  return { p, ctx };
}
const att = (p, cid) => p.evaluate((c) => (clientAttendance[c] || []).map(e => ({ id: e.id, k: e.k, by: e.by, late: _attIsLate(e), ex: !!e.ex, removed: !!e.removed })), cid);
const load = async (p) => { await p.evaluate(() => _loadSquareAppts(true)); await p.waitForTimeout(1500); };

const { p, ctx } = await boot(390);
await load(p);
let A = await att(p, 'c_pat');
const byId = (l, id) => l.find(e => e.id === id) || {};
check('Square late cancel (5h notice) is a late cancel by the client', byId(A, 'sq-c-CX1').late === true && byId(A, 'sq-c-CX1').by === 'client', JSON.stringify(byId(A, 'sq-c-CX1')));
check('Square cancel with 3 days notice is not late', byId(A, 'sq-c-CX2').late === false, JSON.stringify(byId(A, 'sq-c-CX2')));
check('Square no-show is picked up', byId(A, 'sq-ns-NS1').k === 'no_show', JSON.stringify(A));
check('a cancel she made in Square is listed as hers', byId(A, 'sq-c-SX1').by === 'you', JSON.stringify(byId(A, 'sq-c-SX1')));
check('a booking for someone not in her list adds nothing', !JSON.stringify(await p.evaluate(() => clientAttendance)).includes('ZZ1'));
await load(p); await load(p);
A = await att(p, 'c_pat');
check('reloading Square three times adds nothing twice', A.length === 4, A.length + ' entries');
let cnt = await p.evaluate(() => _attCounts('c_pat'));
check('counts: 1 late cancel, 1 no-show, 1 cancel, hers not counted', cnt.late_cancel === 1 && cnt.no_show === 1 && cnt.cancel === 1 && cnt.byYou === 1 && cnt.strikes === 2, JSON.stringify(cnt));
check('the history reached the account (sc_attendance pushed)', (kv.sc_attendance || '').includes('sq-c-CX1'));

// moved in Square
appts[0] = Object.assign({}, appts[0], { startAt: iso(future + 864e5), updatedAt: iso(now - H) });
await load(p); await load(p);
A = await att(p, 'c_pat');
const rs = A.filter(e => e.k === 'reschedule');
check('a booking moved in Square is one reschedule entry', rs.length === 1, JSON.stringify(rs));

// profile + file tab
await p.evaluate(() => nav('client', 'c_pat')); await p.waitForTimeout(500);
const prof = await p.evaluate(() => ({ flag: !!document.querySelector('[role="note"]') && document.querySelector('[role="note"]').textContent, card: !!document.getElementById('att-card-c_pat'), body: (document.querySelector('.ctab[data-tab="file"]') || {}).textContent || '' }));
check('profile shows the heads-up once she reaches 2', /1 late cancel, 1 no-show/.test(prof.flag || ''), prof.flag);
check('their file has the Cancels & reschedules section', prof.card && /Late cancels/.test(prof.body) && /Late cancel/.test(prof.body) && /5 hours’ notice/.test(prof.body), prof.body.slice(0, 400));
await p.evaluate(() => _setClientTab('c_pat', 'file')); await p.waitForTimeout(300);
await p.evaluate(() => { const el = document.getElementById('att-card-c_pat'); el.scrollIntoView(); });
await p.screenshot({ path: '/tmp/att-phone.png' });

// her correction survives Square: mark the late cancel excused
await p.evaluate(() => _attEdit('c_pat', 'sq-c-CX1')); await p.waitForTimeout(200);
await p.evaluate(() => { document.getElementById('att-ex').checked = true; document.getElementById('att-note').value = 'Sick, fee waived'; _attEditSave('c_pat', 'sq-c-CX1'); }); await p.waitForTimeout(300);
await load(p);
A = await att(p, 'c_pat');
check('excused one stays excused after the next Square read', byId(A, 'sq-c-CX1').ex === true, JSON.stringify(byId(A, 'sq-c-CX1')));
cnt = await p.evaluate(() => _attCounts('c_pat'));
check('excused one is not counted (flag drops below 2)', cnt.strikes === 1 && !(await p.evaluate(() => _attFlagged('c_pat'))), JSON.stringify(cnt));

// remove; then an older account copy without the removal must not bring it back
await p.evaluate(() => _attRemove('c_pat', 'sq-c-CX2')); await p.waitForTimeout(200);
await p.evaluate(() => document.getElementById('_cf-ok').click()); await p.waitForTimeout(300);
const removedRow = await p.evaluate(() => _attList('c_pat').some(e => e.id === 'sq-c-CX2'));
check('a removed entry is gone from the list', !removedRow);
const resur = await p.evaluate(() => { const loc = localStorage.getItem('sc_attendance'); const old = JSON.parse(loc); old.c_pat = old.c_pat.map(e => e.id === 'sq-c-CX2' ? Object.assign({}, e, { removed: false, _ts: 1 }) : e); const m = _mergeClientMap(JSON.stringify(old), loc, 'sc_attendance'); return JSON.parse(m.str).c_pat.find(e => e.id === 'sq-c-CX2').removed; });
check('an older copy from another device does not bring a removed one back', resur === true);
await load(p);
check('Square seeing that cancel again does not bring it back either', !(await p.evaluate(() => _attList('c_pat').some(e => e.id === 'sq-c-CX2'))));

// merge(X,X) = X, and two devices union
const mm = await p.evaluate(() => { const x = localStorage.getItem('sc_attendance'); const r = _mergeClientMap(x, x, 'sc_attendance'); return { same: JSON.stringify(JSON.parse(r.str)) === JSON.stringify(JSON.parse(x)), changed: r.changed }; });
check('merge(X,X) is X and reports no change', mm.same && !mm.changed, JSON.stringify(mm));
const un = await p.evaluate(() => { const x = JSON.parse(localStorage.getItem('sc_attendance')); const other = JSON.parse(JSON.stringify(x)); other.c_pat.unshift({ id: 'h-otherdevice', k: 'no_show', by: 'client', ts: Date.now() - 1e6, appt: Date.now() - 1e6, src: 'hand', _ts: Date.now() }); other.c_jen = [{ id: 'h-jen', k: 'cancel', by: 'client', ts: 1, appt: 2, src: 'hand', _ts: 5 }]; const r = _mergeClientMap(JSON.stringify(x), JSON.stringify(other), 'sc_attendance'); const o = JSON.parse(r.str); return { pat: o.c_pat.some(e => e.id === 'h-otherdevice'), jen: !!(o.c_jen && o.c_jen.length), changed: r.changed }; });
check('an entry made on the other device is kept (union, pushed back)', un.pat && un.jen && un.changed, JSON.stringify(un));

// settings
await p.evaluate(() => _attSettings('c_pat')); await p.waitForTimeout(150);
await p.evaluate(() => { document.getElementById('att-hours').value = '4'; document.getElementById('att-flag').value = '1'; _attSettingsSave('c_pat'); }); await p.waitForTimeout(200);
const st = await p.evaluate(() => ({ h: _attLateHours(), f: _attFlagAt(), late: _attIsLate(_attFind('c_pat', 'sq-c-CX1')), saved: JSON.parse(localStorage.getItem('sc_bizinfo') || '{}').lateCancelHours }));
check('her late window is hers: at 4 hours the 5-hour cancel is no longer late', st.h === 4 && st.f === 1 && st.late === false && st.saved === 4, JSON.stringify(st));
await p.evaluate(() => { bizInfo.lateCancelHours = 24; bizInfo.attendFlagAt = 2; saveBizInfo(true); });
const bad = await p.evaluate(() => { _attSettings(''); document.getElementById('att-hours').value = '0'; _attSettingsSave(''); const still = !!document.getElementById('att-sheet'); _attClose(); return { still, h: _attLateHours() }; });
check('0 hours is refused and nothing changes', bad.still && bad.h === 24, JSON.stringify(bad));

// cancel a Square booking from the sheet: client cancelled, late (tomorrow is within 24h? use BK2 at +6 days -> not late)
await p.evaluate(() => { nav('calendar'); openApptDetail('square', 'BK2'); }); await p.waitForTimeout(300);
const sheet = await p.evaluate(() => (document.getElementById('appt-detail') || {}).textContent || '');
check('the appointment sheet says what came before', /Before: /.test(sheet), sheet.slice(0, 300));
check('the appointment sheet asks who asked to move it', /Who asked to move it/.test(sheet));
await p.evaluate(() => _apptCancelSquare('BK2')); await p.waitForTimeout(150);
const ask = await p.evaluate(() => (document.getElementById('att-sheet') || {}).textContent || '');
check('cancelling asks who called it off', /Who called it off\?/.test(ask) && /Pat cancelled/.test(ask) && /I cancelled it/.test(ask), ask);
await p.evaluate(() => _attAskPick('client')); await p.waitForTimeout(800);
A = await att(p, 'c_pat');
check('Square cancel from SlickChart is sent and logged as the client\'s', calls.cancel.some(c => c.bookingId === 'BK2') && byId(A, 'sq-c-BK2').by === 'client' && byId(A, 'sq-c-BK2').late === false, JSON.stringify(byId(A, 'sq-c-BK2')));
cancelled.push({ id: 'BK2', startAt: iso(future2), updatedAt: iso(now), customerName: 'Pat Lee', customerId: 'SQPAT', serviceName: 'Peel', status: 'CANCELLED_BY_SELLER' });
appts = appts.filter(a => a.id !== 'BK2');
await load(p);
A = await att(p, 'c_pat');
check('Square calling it "by seller" afterwards does not overwrite her answer', byId(A, 'sq-c-BK2').by === 'client', JSON.stringify(byId(A, 'sq-c-BK2')));

// reschedule from the sheet, "I did" -> not counted, and Square's next read does not add a second one
await p.evaluate(() => { openApptDetail('square', 'BK1'); }); await p.waitForTimeout(300);
const newStart = future + 2 * 864e5;
await p.evaluate((ns) => { const r = document.querySelector('input[name="ad-who"][value="you"]'); r.checked = true; r.dispatchEvent(new Event('change')); _adSelSlot = { startAt: new Date(ns).toISOString() }; _apptRescheduleSquare('BK1'); }, newStart); await p.waitForTimeout(800);
appts[0] = Object.assign({}, appts[0], { startAt: iso(newStart), updatedAt: iso(Date.now()) });
await load(p);
A = await att(p, 'c_pat');
const rs2 = A.filter(e => e.k === 'reschedule');
check('moving it in SlickChart as "I did" is one entry, hers, after Square reports the move too', rs2.length === 2 && rs2.filter(e => e.by === 'you').length === 1, JSON.stringify(rs2));

// past Square booking: mark no-show
await p.evaluate(() => { openApptDetail('square', 'BKP'); }); await p.waitForTimeout(300);
const hasNs = await p.evaluate(() => /Mark as no-show/.test((document.getElementById('appt-detail') || {}).textContent || ''));
check('a booking that already started offers Mark as no-show', hasNs);
await p.evaluate(() => { const bt = [...document.querySelectorAll('#appt-detail button')].find(x => /Mark as no-show/.test(x.textContent)); bt.click(); }); await p.waitForTimeout(300);
await p.evaluate(() => { openApptDetail('square', 'BKP'); [...document.querySelectorAll('#appt-detail button')].find(x => /Mark as no-show/.test(x.textContent)).click(); }); await p.waitForTimeout(300);
const jn = await att(p, 'c_jen');
check('no-show marked once even when tapped twice', jn.filter(e => e.k === 'no_show').length === 1, JSON.stringify(jn));

// manual appointments
await p.evaluate(() => { _manualApptDelete('ma_a'); }); await p.waitForTimeout(150);
const mAsk = await p.evaluate(() => (document.getElementById('att-sheet') || {}).textContent || '');
check('manual cancel offers "delete, it was a mistake"', /Delete it, it was a mistake/.test(mAsk) && !/Square/.test(mAsk), mAsk);
await p.evaluate(() => _attAskPick('mistake')); await p.waitForTimeout(300);
check('a mistake adds nothing to the history and removes the appointment', !(await att(p, 'c_jen')).some(e => e.id === 'ma-c-ma_a') && !(await p.evaluate(() => manualAppts.some(a => a.id === 'ma_a'))));
await p.evaluate(() => { _manualApptDelete('ma_b'); }); await p.waitForTimeout(150);
await p.evaluate(() => _attAskPick('client')); await p.waitForTimeout(300);
check('a manual cancel by the client is in the history', byId(await att(p, 'c_jen'), 'ma-c-ma_b').by === 'client' && !(await p.evaluate(() => manualAppts.some(a => a.id === 'ma_b'))));
await p.evaluate(() => { openApptDetail('manual', 'ma_c'); document.getElementById('ad-mdate').value = new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10); _manualApptSave('ma_c'); }); await p.waitForTimeout(400);
const conf = await p.evaluate(() => { const ok = document.getElementById('_cf-ok'); if (ok) ok.click(); return !!ok; }); await p.waitForTimeout(300);
check('moving a manual appointment logs a reschedule by the client', (await att(p, 'c_jen')).some(e => e.k === 'reschedule' && e.by === 'client'), JSON.stringify(await att(p, 'c_jen')) + ' confirm=' + conf);
await p.evaluate(() => { openApptDetail('manual', 'ma_c'); _manualApptSave('ma_c'); }); await p.waitForTimeout(300);
await p.evaluate(() => { const ok = document.getElementById('_cf-ok'); if (ok) ok.click(); }); await p.waitForTimeout(200);
check('saving without changing the time adds no reschedule', (await att(p, 'c_jen')).filter(e => e.k === 'reschedule').length === 1);

// add by hand
await p.evaluate(() => { nav('client', 'c_jen'); _attEdit('c_jen', ''); const r = document.querySelector('input[name="att-kind"][value="late_reschedule"]'); r.checked = true; document.getElementById('att-date').value = '2026-01-05'; document.getElementById('att-time').value = '10:00'; _attEditSave('c_jen', ''); }); await p.waitForTimeout(300);
const hand = (await p.evaluate(() => _attList('c_jen').filter(e => e.src === 'hand').map(e => ({ l: _attLabel(e), late: e.late }))));
check('adding one by hand (from her paper book) keeps what she picked', hand.length === 1 && hand[0].l === 'Late reschedule', JSON.stringify(hand));

// the client's own "Change or cancel" link: Square then says "by seller", it must stay the client's, once
const linkDay = new Date(now + 2 * 864e5).toISOString().slice(0, 10);
await p.evaluate((d) => { const all = SlickBridge.getBookings() || []; all.unshift({ id: 'bkA', clientId: 'c_jen', client: 'Jen Moss', treatment: 'Brow', date: d, time: '2:00 PM', status: 'confirmed', squareBookingId: 'BKL', created: Date.now() - 864e5 }); SlickBridge.setBookings(all); }, linkDay);
await p.evaluate((d) => _clientBookingChanges([{ id: 'ev_link1', kind: 'booking_change', client_id: 'c_jen', created_at: Date.now(), payload: { ref: 'bkA', prevId: 'bkA', action: 'cancel', prevDate: d, prevTime: '2:00 PM', treatment: 'Brow', client: 'Jen Moss', prevStatus: 'confirmed', squareDone: true } }]), linkDay);
await p.waitForTimeout(300);
cancelled.push({ id: 'BKL', startAt: iso(Date.parse(linkDay + 'T14:00:00')), updatedAt: iso(now), customerName: 'Jen Moss', customerId: 'SQJEN', serviceName: 'Brow', status: 'CANCELLED_BY_SELLER' });
await load(p);
const lk = (await att(p, 'c_jen')).filter(e => e.k === 'cancel' && (e.id === 'bk-c-ev_link1' || e.id === 'sq-c-BKL'));
check('a cancel from the client\'s own link is theirs, once, even after Square calls it "by seller"', lk.length === 1 && lk[0].id === 'bk-c-ev_link1' && lk[0].by === 'client', JSON.stringify(lk));

// the client never gets it
const leak = await p.evaluate(() => { try { return JSON.stringify(_assembleClientData('c_pat')); } catch (e) { return 'ERR ' + e.message; } });
check('none of it is in what the client\'s app receives', !/sq-c-|sq-ns-|attendance|Late cancel/.test(leak), leak.slice(0, 120));

// computer width
const d2 = await boot(1280);
await d2.p.evaluate(() => { nav('client', 'c_pat'); _setClientTab('c_pat', 'file'); document.getElementById('att-card-c_pat').scrollIntoView(); }); await d2.p.waitForTimeout(500);
const wide = await d2.p.evaluate(() => { const el = document.getElementById('att-card-c_pat'); return !!el && el.getBoundingClientRect().width > 0 && document.documentElement.scrollWidth <= window.innerWidth + 1; });
check('computer width: the section draws, nothing runs off the side', wide);
await d2.p.screenshot({ path: '/tmp/att-wide.png' });
check('the second device reads the same history from the account', (await d2.p.evaluate(() => _attList('c_jen').length)) >= 3);

await b.close();
let badN = 0; for (const x of results) { if (!x.pass) badN++; console.log((x.pass ? 'PASS' : 'FAIL') + '  ' + x.n + (x.pass ? '' : '  — ' + x.d)); }
console.log(`\n${results.length - badN}/${results.length} pass (${engine})`); process.exit(badN ? 1 : 0);
