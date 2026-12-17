// Settings sweep (area 12 round 3, 2026-11-28): words meant for us, not providers, and an empty screen.
//  A. Security: no "paid SMS provider" note; it points to a free authenticator app instead
//  B. AI Features: no "API key" wording
//  C. My Profession with nothing picked says so and how to fix it (it said "set up for these kinds of
//     work." followed by nothing)
//  D. My Profession with a profession picked still lists it, no empty-state line
//  E. no page errors
// PORT (default 8900) serves slickchart-vercel/. PW_ENGINE=webkit for Safari.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const PORT = process.env.PORT || 8900, ENGINE = process.env.PW_ENGINE || process.env.ENGINE || 'chromium';
const b = ENGINE === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch();
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
for (const [size, vp] of [['phone', { width: 390, height: 844 }], ['mac', { width: 1440, height: 900 }]]) {
  const ctx = await b.newContext({ viewport: vp, serviceWorkers: 'block' });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(String(e.message).slice(0, 160)));
  await p.addInitScript(() => { localStorage.setItem('sc_token', 'eyJ1IjoicHJvdl9hc2gifQ.sig'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_cloud_seeded', '1'); });
  await p.route('**/api/**', r => { const u = r.request().url(); r.fulfill({ status: 200, contentType: 'application/json', body: u.includes('cloud-status') ? '{"enabled":true}' : u.includes('/api/store') ? '{"data":{}}' : '{"ok":true,"data":{},"clients":[],"events":[],"items":[]}' }); });
  await p.route(/^(?!http:\/\/localhost:\d+).*/, r => r.abort());
  await p.goto('http://localhost:' + PORT + '/slickchart.html'); await p.waitForTimeout(3000);
  const txt = (fn) => p.evaluate(fn).then(() => p.waitForTimeout(400)).then(() => p.evaluate(() => document.getElementById('screen') ? S.innerText : document.body.innerText));
  let t = await txt(() => renderPasswordSecurity());
  ok(!/paid SMS provider|SMS provider/i.test(t) && /authenticator app/i.test(t), `A ${size}: security note has no internal wording`);
  t = await txt(() => nav('ai-settings'));
  ok(/AI Features/.test(t) && !/API key/i.test(t), `B ${size}: AI Features has no "API key" wording`);
  t = await txt(() => { selectedProfessions.length = 0; nav('profession-settings'); });
  ok(/haven.t picked your kind of work/.test(t) && !/set up for these kinds of work/.test(t), `C ${size}: no profession picked says so`);
  // 2026-12-03: with none picked it also showed three empty "(0)" lists and "Add another profession".
  ok(!/\(0\)/.test(t) && !/merged workspace/i.test(t) && !/Add another profession/.test(t) && /Pick my kind of work/.test(t), `E ${size}: no empty lists or "Add another" with nothing picked, one Pick button`);
  t = await txt(() => { selectedProfessions.length = 0; selectedProfessions.push(allProfessions[0].id); nav('profession-settings'); });
  const nm = await p.evaluate(() => allProfessions[0].name);
  ok(/set up for these kinds of work/.test(t) && t.includes(nm) && !/haven.t picked/.test(t), `D ${size}: a picked profession is listed (${nm})`);
  // 2026-12-17 repeat sweep: "Add another profession" ran the same picker as the top button, now "Change or add".
  ok(/merged workspace/i.test(t) && /Change or add/.test(t) && !/Add another profession/.test(t) && !/Pick my kind of work/.test(t), `F ${size}: with one picked, the merged workspace and one Change or add are there`);
  ok(!errs.length, `E ${size}: no page errors ` + errs.join(' | '));
  await ctx.close();
}
await b.close();
console.log(fail ? fail + ' FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
