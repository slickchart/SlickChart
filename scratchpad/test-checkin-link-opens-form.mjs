// Sarah (2026-12-15): the pre-visit check-in Ashley sent opened her space but not the form.
// The manual check-in message must carry s=previsit, and that link must land on the check-in.
import { launch, mockApi, clientRecord } from './sweep2-client-lib.mjs';
let fails = 0; const ok = (n, c, d) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d))); if (!c) fails++; };
const browser = await launch();
// Provider: the message sendCheckin builds
{
  const p = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await p.addInitScript(() => { localStorage.setItem('sc_token', 'TESTTOKEN'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_hide_sample', '1'); localStorage.setItem('sc_cloud_seeded', '1'); });
  const kv = { sc_hide_sample: '1', sc_clients: JSON.stringify({ c1: { id: 'c1', name: 'Sarah Client', _token: 't_c1', nextVisit: 'Not scheduled' } }) };
  await p.route('**/api/**', r => { const u = r.request().url(); const f = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.includes('cloud-status')) return f({ enabled: true }); if (u.includes('/api/store') && r.request().method() === 'GET') return f({ data: kv });
    return f({ ok: true, clients: [], events: [] }); });
  await p.goto('http://localhost:8899/slickchart.html');
  await p.waitForFunction(() => typeof Cloud !== 'undefined' && Cloud._pulledOnce && !Cloud._booting, null, { timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(1200);
  const r = await p.evaluate(() => { const m = _checkinMsg('c1'); return { link: m.link, msg: m.msg }; });
  ok('check-in message link opens the check-in (s=previsit)', /\/space\?c=t_c1&s=previsit$/.test(r.link) && r.msg.includes(r.link), r);
  const r2 = await p.evaluate(() => { const t = CL.c1._token; delete CL.c1._token; const m = _checkinMsg('c1'); CL.c1._token = t; return m.link; });
  ok('no token gives no link (never a demo link)', r2 === '', r2);
}
// Client: opening that link lands on the check-in form
for (const [q, want] of [['&s=previsit', 'checkin'], ['', 'home']]) {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const rec = clientRecord('c1', 'Sarah Client', { checkinReqAt: 222, checkinCfg: { skinQ: [{ id: 's1', label: 'Any skin changes?' }], extraNotes: true } });
  await mockApi(page, { records: { TOK: rec } });
  await page.goto('http://localhost:8899/slickchart-client.html?c=TOK' + q, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof client !== 'undefined' && client._real, null, { timeout: 15000 });
  await page.waitForTimeout(2500);
  const s = await page.evaluate(() => ({ scr: currentScreen, txt: document.getElementById('S').innerText.slice(0, 80) }));
  ok('client link' + (q || ' (bare)') + ' lands on ' + want, s.scr === want, s);
}
await browser.close();
console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
