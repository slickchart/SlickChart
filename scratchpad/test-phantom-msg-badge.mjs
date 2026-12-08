// 2026-12-08 (Naiomy, new provider, Android app + browser): "I keep getting a notification that I have
// 1 message and nothing is there." The Messages tab counted every unread thread, but the inbox only
// draws a thread whose client is on her list. A brand-new account (no sc_threads saved yet) still holds
// the starter threads, one of them unread, for sample clients that are not on her list.
// Served by routing, no local server needed.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs';
const ROOT = new URL('../slickchart-vercel/', import.meta.url).pathname;
const engine = process.env.ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const b = await engine.launch(process.env.ENGINE === 'webkit' ? {} : { executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
const res = [];
async function page(opts = {}) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'block' });
  const p = await ctx.newPage(); p._errs = []; p.on('pageerror', e => p._errs.push(e.message));
  await p.addInitScript((o) => { localStorage.setItem('sc_token', 'TESTTOKEN'); localStorage.setItem('sc_onboarded', '1'); if (o.hide) localStorage.setItem('sc_hide_sample', '1'); }, opts);
  await p.route('http://sc.test/**', async r => {
    const u = new URL(r.request().url());
    if (u.pathname.startsWith('/api/')) {
      if (u.pathname.includes('cloud-status')) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"enabled":true}' });
      const data = opts.server || {};
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data, clients: opts.clients || [], events: [] }) });
    }
    const f = ROOT + (u.pathname === '/' ? 'slickchart.html' : u.pathname.slice(1));
    if (fs.existsSync(f) && fs.statSync(f).isFile()) return r.fulfill({ status: 200, body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'application/javascript' : undefined });
    return r.fulfill({ status: 404, body: '' });
  });
  await p.goto('http://sc.test/slickchart.html');
  await p.waitForTimeout(7000);
  return p;
}
const state = p => p.evaluate(() => {
  const el = document.getElementById('msgs-tab-badge');
  return { badge: el && el.style.display !== 'none' ? el.textContent : '', threads: threads.map(t => t.id + (t.unread ? '*' : '')), inCL: Object.keys(CL) };
});
for (const hide of [true, false]) {
  const p = await page({ hide });
  const s = await state(p);
  await p.evaluate(() => nav('messages')); await p.waitForTimeout(500);
  const cards = await p.$$eval('.thread-card', a => a.length);
  const head = await p.evaluate(() => (document.getElementById('msg-tab-content') || {}).innerText || '');
  const unreadShown = (head.match(/(\d+) unread/) || [])[1];
  const n = s.badge ? parseInt(s.badge, 10) : 0;
  res.push([`hide_sample=${hide}: tab badge matches what the inbox shows`, n <= cards && String(unreadShown) === String(Math.min(n, 99)) || (n === 0 && unreadShown === '0'), JSON.stringify({ s, cards, unreadShown })]);
  if (!cards) res.push([`hide_sample=${hide}: empty inbox says "No conversations yet"`, /No conversations yet/.test(head), head.slice(0, 200)]);
  if (!hide) {
    // a real client's unread message still counts, on the tab, in the inbox and on Home
    await p.evaluate(() => { CL['real1'] = { id: 'real1', name: 'Rae Client' }; threads.unshift({ id: 'real1', preview: 'Hi!', time: 'Just now', ts: Date.now(), unread: true }); nav('messages'); });
    await p.waitForTimeout(400);
    const b2 = await p.evaluate(() => document.getElementById('msgs-tab-badge').textContent + '|' + document.getElementById('msgs-tab-badge').style.display);
    const h2 = await p.evaluate(() => document.getElementById('msg-tab-content').innerText);
    const c2 = await p.$$eval('.thread-card', a => a.length);
    res.push(['a real unread message still shows: badge 1, 1 unread, 1 card', /^1\|flex/.test(b2) && /1 unread/.test(h2) && c2 === 1, b2 + ' ' + c2]);
    await p.evaluate(() => nav('home')); await p.waitForTimeout(600);
    res.push(['Home names the real client for the unread message', /from Rae/.test(await p.evaluate(() => document.body.innerText)), '']);
  }
  res.push([`hide_sample=${hide}: no page errors`, !p._errs.length, p._errs.join('|')]);
  await p.context().close();
}
await b.close();
let all = true; for (const [n, v, d] of res) { console.log((v ? 'PASS ' : 'FAIL ') + n + (v ? '' : ' :: ' + (d || ''))); all = all && !!v; }
console.log(all ? 'ALL PASS' : 'FAILURES'); process.exit(all ? 0 : 1);
