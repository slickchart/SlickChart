// A refused provider sign-in points a client to the client sign-in (2026-12-04): someone on the iPhone
// app tried the provider sign-in 11 times with an email that has no provider account, asked for a
// reset and gave up. A client who downloaded the app lands exactly there.
//  A. web: after "Email or password is incorrect" there is an "I'm a client" button
//  B. tapping it opens the client sign-in with the email already filled in
//  C. the iPhone app (native) shows the same button under its own hint
//  D. the hint is the same whatever the email (nothing says whether an account exists)
//  E. a wrong password with Too many attempts (429) still shows only that message (no hint)
//  F. no page errors
// PORT (default 8900) serves slickchart-vercel/. PW_ENGINE=webkit for Safari.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const PORT = process.env.PORT || 8900, ENGINE = process.env.PW_ENGINE || process.env.ENGINE || 'chromium';
const b = ENGINE === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch();
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
for (const native of [false, true]) {
  for (const [size, vp] of [['phone', { width: 390, height: 844 }], ['mac', { width: 1440, height: 900 }]]) {
    if (native && size === 'mac') continue;
    const ctx = await b.newContext({ viewport: vp, serviceWorkers: 'block' });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(String(e.message).slice(0, 160)));
    let status = 401;
    if (native) await p.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: {} }; });
    await p.route('**/api/**', r => { const u = r.request().url();
      if (u.includes('/api/login')) return r.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ error: status === 429 ? 'Too many attempts. Please wait a few minutes and try again.' : 'Email or password is incorrect.' }) });
      r.fulfill({ status: 200, contentType: 'application/json', body: u.includes('cloud-status') ? '{"enabled":true}' : '{"ok":true}' }); });
    await p.route(/^(?!http:\/\/localhost:\d+).*/, r => r.abort());
    await p.goto('http://localhost:' + PORT + '/slickchart.html'); await p.waitForTimeout(2500);
    const tag = (native ? 'iPhone app' : 'web') + ' ' + size;
    const tryLogin = async (email) => { await p.evaluate(() => _setLoginMode('login')); await p.waitForTimeout(200);
      await p.fill('#login-email', email); await p.fill('#login-pw', 'wrongpass1'); await p.evaluate(() => doLogin()); await p.waitForTimeout(700);
      return p.evaluate(() => { const e = document.getElementById('login-err'); return e ? e.innerText : ''; }); };
    const t1 = await tryLogin('maybe.client@gmail.com');
    const hasBtn = await p.evaluate(() => !!document.querySelector('#login-client-hint button'));
    ok(/incorrect/.test(t1) && /Booked with a provider\?/.test(t1) && hasBtn, `${native ? 'C' : 'A'} ${tag}: refusal offers "I'm a client" [${t1.replace(/\s+/g, ' ').slice(0, 160)}]`);
    const t2 = await tryLogin('someone.else@yahoo.com');
    ok(t2.replace('someone.else@yahoo.com', 'X') === t1.replace('maybe.client@gmail.com', 'X'), `D ${tag}: same words for any email`);
    await p.click('#login-client-hint button'); await p.waitForTimeout(400);
    const v = await p.evaluate(() => { const i = document.getElementById('client-email'); return i ? i.value : null; });
    ok(v === 'someone.else@yahoo.com', `B ${tag}: client sign-in opens with the email filled in (${v})`);
    status = 429; const t3 = await tryLogin('maybe.client@gmail.com');
    ok(/Too many attempts/.test(t3) && !/Booked with a provider/.test(t3), `E ${tag}: too many attempts shows only that`);
    ok(!errs.length, `F ${tag}: no page errors ` + errs.join(' | '));
    await ctx.close();
  }
}
await b.close();
console.log(fail ? fail + ' FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
