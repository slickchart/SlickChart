// Square / Google Connect return in the iPhone app (2026-12-13): a real iPhone (2026-12-13g) reported
// "app error: No active window to close!". The return link closes the in-app browser, but iOS had already
// shut it, and Browser.close() REJECTS (async), so the bare try/catch let it out as an unhandled rejection.
//  A. close() rejecting: no unhandled rejection, and the app still goes to the ?sq= return
//  B. close() resolving: same return, close was called once
//  C. a link that is not slickchart://oauth is ignored (no close, no navigation)
// PORT (default 8900) serves slickchart-vercel/. PW_ENGINE=webkit for Safari.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const PORT = process.env.PORT || 8900, ENGINE = process.env.PW_ENGINE || 'chromium';
const b = ENGINE === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch();
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
async function run(reject, url) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(String(e.message).slice(0, 160)));
  await p.addInitScript((reject) => {
    window.__rej = []; window.__nav = []; window.__closed = 0;
    window.addEventListener('unhandledrejection', e => window.__rej.push(String(e.reason && (e.reason.message || e.reason))));
    localStorage.setItem('sc_token', 'eyJ1IjoicHJvdl9hc2gifQ.sig'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_cloud_seeded', '1');
    const listeners = {};
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: n => n === 'Browser' || n === 'App',
      Plugins: { Browser: { open: () => Promise.resolve(), close: () => { window.__closed++; return reject ? Promise.reject(new Error('No active window to close!')) : Promise.resolve(); } },
        App: { addListener: (n, f) => { (listeners[n] = listeners[n] || []).push(f); return Promise.resolve({ remove() {} }); }, getLaunchUrl: () => Promise.resolve({}) } } };
    window.__fire = u => (listeners.appUrlOpen || []).forEach(f => f({ url: u }));
  }, reject);
  await p.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"data":{}}' }));
  await p.route(/^(?!http:\/\/localhost:\d+).*/, r => r.abort());
  await p.goto('http://localhost:' + PORT + '/slickchart.html'); await p.waitForTimeout(2500);
  const navs = []; p.on('framenavigated', f => { if (f === p.mainFrame()) navs.push(f.url()); });
  await p.evaluate(u => window.__fire(u), url); await p.waitForTimeout(1200);
  const r = await p.evaluate(() => ({ rej: window.__rej || [], closed: window.__closed })).catch(() => ({ rej: [], closed: -1, gone: true }));
  await ctx.close(); return { ...r, navs, errs };
}
let o = await run(true, 'slickchart://oauth?sq=ok');
ok(!o.rej.some(x => /No active window/.test(x)) && !o.errs.length, 'A: close() rejecting is not an app error ' + JSON.stringify(o.rej.concat(o.errs)));
ok(o.navs.some(u => /\/slickchart\?sq=ok/.test(u)), 'A: still goes to the Square return ' + JSON.stringify(o.navs));
o = await run(false, 'slickchart://oauth?gcal=ok');
ok(o.navs.some(u => /\/slickchart\?gcal=ok/.test(u)), 'B: close() fine: goes to the Google return ' + JSON.stringify(o.navs));
o = await run(true, 'https://example.com/x');
ok(o.closed === 0 && !o.navs.length, 'C: other links ignored ' + JSON.stringify(o));
await b.close();
console.log(fail ? fail + ' FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
