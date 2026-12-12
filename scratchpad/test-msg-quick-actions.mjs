// Ashley 2026-12-12: "messages should have quick actions like being able to go right into a client's
// file by clicking their name." Drives the real provider app (mocked /api/**) at phone and computer
// width: the chip row under the chat header, the header name, the "..." sheet on each inbox row, the
// inbox name link, and that every action opens THAT client (never another).
// Serve slickchart-vercel on :8899 first (python3 -m http.server 8899).
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const { chromium, webkit } = pw;
const engine = process.env.ENGINE === 'webkit' ? webkit : chromium;
const browser = await engine.launch();
let fails = 0; const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + JSON.stringify(d))); if (!ok) fails++; };
const clients = {
  c1: { id: 'c1', name: 'Dana Client', phone: '(555) 123-4567', treatment: 'Hydrafacial', _token: 't_c1' },
  c2: { id: 'c2', name: `Sam O'Brien "<b>x</b>"`, _token: 't_c2' },
};
const now = Date.now();
const threads = [{ id: 'c1', preview: 'Can I move my appointment?', unread: true, ts: now }, { id: 'c2', preview: 'Thanks!', ts: now - 86400000 }];
const msgs = { c1: [{ from: 'them', text: 'Hi! Can I move my appointment?', ts: now }], c2: [{ from: 'me', text: 'See you soon', ts: now - 86400000 }] };
const kv = { sc_hide_sample: '1', sc_clients: JSON.stringify(clients), sc_threads: JSON.stringify(threads), sc_msgstore: JSON.stringify(msgs), sc_bizinfo: JSON.stringify({ name: 'Botanical Aesthetics' }) };

for (const vp of [{ width: 375, height: 812, tag: 'phone' }, { width: 1280, height: 900, tag: 'computer' }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { localStorage.setItem('sc_token', 'TESTTOKEN'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_hide_sample', '1'); localStorage.setItem('sc_cloud_seeded', '1'); });
  await p.route('**/api/**', r => { const u = r.request().url(); const ok = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.includes('cloud-status')) return ok({ enabled: true }); if (u.includes('/api/store') && r.request().method() === 'GET') return ok({ data: kv });
    return ok({ ok: true, clients: [], events: [] }); });
  await p.goto('http://localhost:8899/slickchart.html');
  await p.waitForFunction(() => typeof Cloud !== 'undefined' && Cloud._pulledOnce && !Cloud._booting, null, { timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(1200);
  const cur = () => p.evaluate(() => ({ screen: _navCur && _navCur.screen, data: _navCur && _navCur.data }));
  const T = s => vp.tag + ': ' + s;

  // Chat: chip row
  await p.evaluate(() => nav('chat', 'c1')); await p.waitForTimeout(300);
  const chips = await p.$$eval('#chat-quick [data-quick]', b => b.map(x => x.dataset.quick));
  check(T('chat shows the quick actions, Call because she has a phone'), JSON.stringify(chips) === JSON.stringify(['file', 'book', 'pay', 'notes', 'forms', 'call']), chips);
  const h = await p.$eval('#chat-quick [data-quick="file"]', b => b.getBoundingClientRect().height);
  check(T('chips are at least 40px tall'), h >= 40, h);
  const expect = { file: 'client', book: 'rebook', pay: 'checkout', notes: 'notes', forms: 'client-forms' };
  for (const [k, scr] of Object.entries(expect)) {
    await p.evaluate(() => nav('chat', 'c1')); await p.waitForTimeout(200);
    await p.locator(`#chat-quick [data-quick="${k}"]`).scrollIntoViewIfNeeded();
    await p.click(`#chat-quick [data-quick="${k}"]`); await p.waitForTimeout(250);
    const c = await cur();
    check(T(`chip "${k}" opens ${scr} for this client`), c.screen === scr && c.data === 'c1', c);
    if (k === 'file') {
      await p.click('#topbar-back'); await p.waitForTimeout(250);
      const b = await cur(); check(T('back from their file returns to the conversation'), b.screen === 'chat' && b.data === 'c1', b);
    }
  }
  const tel = await p.evaluate(() => _msgQuickActions('c1').find(a => a.k === 'call').go);
  check(T('Call dials her number, digits only'), tel === "_openExternal('tel:5551234567')", tel);
  // Header name and the arrow open the file
  await p.evaluate(() => nav('chat', 'c1')); await p.waitForTimeout(200);
  await p.click(`div[onclick="nav('client','c1')"]`); await p.waitForTimeout(250);
  let c = await cur(); check(T('tapping the name in the chat header opens their file'), c.screen === 'client' && c.data === 'c1', c);
  // Client with no phone and an awkward name
  await p.evaluate(() => nav('chat', 'c2')); await p.waitForTimeout(300);
  const chips2 = await p.$$eval('#chat-quick [data-quick]', b => b.map(x => x.dataset.quick));
  check(T('no Call without a phone number'), !chips2.includes('call') && chips2.includes('file'), chips2);
  const injected = await p.evaluate(() => !!document.querySelector('#chat-quick b, .shell b'));
  check(T('a name with quotes and tags shows as text'), !injected, injected);

  // Inbox
  await p.evaluate(() => nav('messages')); await p.waitForTimeout(300);
  const dots = await p.$$('.thread-card button[aria-label^="Quick actions for"]');
  check(T('every inbox row has a "..." quick actions button'), dots.length === 2, dots.length);
  const db = await p.$eval('.thread-card button[aria-label^="Quick actions for"]', b => { const r = b.getBoundingClientRect(); return [r.width, r.height]; });
  check(T('"..." is a 44px target'), db[0] >= 44 && db[1] >= 44, db);
  await p.click('.thread-card button[aria-label="Quick actions for Dana Client"]'); await p.waitForTimeout(250);
  c = await cur();
  check(T('"..." opens the sheet, not the conversation'), c.screen === 'messages' && !!(await p.$('#msg-quick-sheet')), c);
  const sheet = await p.$$eval('#msg-quick-sheet [data-quick]', b => b.map(x => x.dataset.quick));
  check(T('sheet has Open conversation + the same actions'), JSON.stringify(sheet) === JSON.stringify(['chat', 'file', 'book', 'pay', 'notes', 'forms', 'call']), sheet);
  await p.click('#msg-quick-sheet [data-quick="book"]'); await p.waitForTimeout(250);
  c = await cur();
  check(T('sheet Book opens booking for that client and closes the sheet'), c.screen === 'rebook' && c.data === 'c1' && !(await p.$('#msg-quick-sheet')), c);
  await p.evaluate(() => nav('messages')); await p.waitForTimeout(250);
  await p.click('.thread-card button[aria-label^="Quick actions for Sam"]'); await p.waitForTimeout(200);
  await p.click('#msg-quick-sheet [data-quick="file"]'); await p.waitForTimeout(250);
  c = await cur(); check(T('second row\'s sheet opens the second client, not the first'), c.screen === 'client' && c.data === 'c2', c);
  await p.evaluate(() => nav('messages')); await p.waitForTimeout(250);
  await p.click('.thread-card button[aria-label="Quick actions for Dana Client"]'); await p.waitForTimeout(200);
  { const bx = await p.$eval('#msg-quick-sheet', o => { const r = o.getBoundingClientRect(); return [r.left + 10, r.top + 10]; }); await p.mouse.click(bx[0], bx[1]); } await p.waitForTimeout(150);
  check(T('tapping outside closes the sheet'), !(await p.$('#msg-quick-sheet')), null);
  await p.click('.thread-card >> nth=0 >> span[role="link"]'); await p.waitForTimeout(250);
  c = await cur(); check(T('name in the inbox opens their file'), c.screen === 'client' && c.data === 'c1', c);
  await p.evaluate(() => nav('messages')); await p.waitForTimeout(250);
  await p.click('.thread-card >> nth=1 >> text=Thanks!'); await p.waitForTimeout(250);
  c = await cur(); check(T('tapping the row still opens the conversation'), c.screen === 'chat' && c.data === 'c2', c);
  // Search still filters rows
  await p.evaluate(() => nav('messages')); await p.waitForTimeout(250);
  const sb = await p.$('#msg-tab-content input'); await sb.fill('dana'); await p.waitForTimeout(250);
  const vis = await p.$$eval('.thread-card', r => r.filter(x => x.offsetParent !== null).length);
  check(T('search still filters the inbox'), vis === 1, vis);
  check(T('no page errors'), errs.length === 0, errs);
  await ctx.close();
}
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
