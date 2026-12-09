// Setup resumes where she left it (2026-10-24): a new provider on Android Chrome followed setup's own
// "Add SlickChart to your phone" step, the installed app opened as a fresh page, and setup restarted
// from the first screen every time. Drives the real page: walk setup to the install step, reload as
// the installed (home-screen) app, and require the next step with her answers kept and already saved.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import http from 'http'; import fs from 'fs'; import path from 'path';
const ROOT = [new URL('../slickchart-vercel/', import.meta.url).pathname, new URL('../../slickchart-vercel/', import.meta.url).pathname].find(d => fs.existsSync(d));
const PORT = 8000 + Math.floor(Math.random() * 900);
const srv = http.createServer((q, s) => { const p = q.url.split('?')[0]; const f = p === '/slickchart' ? path.join(ROOT, 'slickchart.html') : path.join(ROOT, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.statusCode = 404; return s.end(); } s.setHeader('content-type', /\.html$/.test(f) ? 'text/html' : 'application/octet-stream'); s.end(fs.readFileSync(f)); }).listen(PORT);
const b = await (process.env.SC_ENGINE === 'webkit' ? pw.webkit.launch() : pw.chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' }));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const ctx = await b.newContext({ serviceWorkers: 'block' }); let p = await ctx.newPage(); let posted = '';
// Each launch is a fresh page on the same phone (shared storage), like the installed app opening.
async function relaunch() { await p.close(); p = await ctx.newPage(); await p.goto('http://localhost:' + PORT + '/slickchart'); await p.waitForTimeout(8000); }
await ctx.route('**/api/**', r => { const u = r.request().url(); const m = r.request().method();
  if (u.includes('/api/store') && m !== 'GET') posted += (r.request().postData() || '');
  if (u.includes('cloud-status')) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"enabled":true}' });
  if (u.includes('/api/store') && m === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: '{"data":{}}' });
  return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
await p.addInitScript(() => { try { if (!localStorage.getItem('sc_token')) { localStorage.setItem('sc_token', 'tok-new'); localStorage.setItem('sc_login_email', 'new@spa.com'); } } catch (e) {} });
await p.goto('http://localhost:' + PORT + '/slickchart'); await p.waitForTimeout(8000);
const stepNow = () => p.evaluate(() => document.getElementById('onboard-overlay') ? ONBOARD_STEPS[onboardStep] : 'none');
ok(await stepNow() === 'welcome', 'a new account opens on setup');
ok(await p.evaluate(() => /Step 1 of 6/.test(document.getElementById('onboard-overlay').innerText)), 'shows "Step 1 of 6" (six screens, not eleven)');
await p.evaluate(() => onboardNext());
ok(await stepNow() === 'profession', 'reaches profession straight after welcome');
await p.evaluate(() => { selectedProfessions = ['massage']; onboardNext(); });
await p.fill('#onboard-overlay input >> nth=0', 'BP Massage and Esthetics');
await p.evaluate(() => onboardNext()); await p.evaluate(() => onboardNext()); await p.evaluate(() => onboardNext());
ok(await stepNow() === 'install', 'walks to "Get the SlickChart app", the last screen');
ok(await p.evaluate(() => { const a = [...document.querySelectorAll('#onboard-overlay a')].map(x => x.href); return a.some(h => h.includes('apps.apple.com/app/id6792418818')) && a.some(h => h.includes('play.google.com/store/apps/details?id=com.slickchart.app')) && !/Add to Home Screen|Install app/.test(document.getElementById('onboard-overlay').innerText); }), 'the step links the real App Store and Google Play apps, no home-screen shortcut steps');
ok(await p.evaluate(() => /Start my setup checklist/.test(document.querySelector('[data-ob-primary]').textContent)), 'its button hands over to the setup checklist');
await p.waitForTimeout(1500);
ok(/BP Massage and Esthetics/.test(posted), 'her business name is already saved to her account before setup ends');
// She installs it; the home-screen app opens as a fresh page on the same phone.
await relaunch();
ok(await p.evaluate(() => !document.getElementById('onboard-overlay') && localStorage.getItem('sc_onboarded') === '1' && _navCur && _navCur.screen === 'data-setup'), 'the installed app opens on her setup checklist, not the first screen (got ' + await stepNow() + ')');
ok(await p.evaluate(() => bizInfo.name === 'BP Massage and Esthetics' && selectedProfessions.join() === 'massage'), 'her answers are still there');
// A reload on a step lands on that same step.
await p.evaluate(() => { localStorage.removeItem('sc_onboarded'); showOnboarding(); onboardStep = ONBOARD_STEPS.indexOf('square'); renderOnboard(); }); await relaunch();
ok(await stepNow() === 'square', 'a crash mid-setup resumes on the step she was on');
await p.evaluate(() => { onboardStep = ONBOARD_STEPS.indexOf('install'); renderOnboard(); const a = [...document.querySelectorAll('#onboard-overlay a')].find(x => /play.google/.test(x.href)); a.removeAttribute('target'); a.removeAttribute('href'); a.click(); });
ok(await p.evaluate(() => localStorage.getItem('sc_onboarded') === '1' && !localStorage.getItem('scob_progress')), 'tapping a store button counts setup as done, so the app never opens on setup again');
await p.evaluate(() => { localStorage.removeItem('sc_onboarded'); window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {} }; showOnboarding(); onboardStep = ONBOARD_STEPS.indexOf('square'); renderOnboard(); });
ok(await p.evaluate(() => /Step 5 of 5/.test(document.getElementById('onboard-overlay').innerText)), 'inside the app the store screen is not counted (Step 5 of 5)');
await p.evaluate(() => onboardNext()); await p.waitForTimeout(400);
ok(await p.evaluate(() => !document.getElementById('onboard-overlay') && localStorage.getItem('sc_onboarded') === '1' && _navCur.screen === 'data-setup'), 'inside the app, Next on payments finishes setup and opens the checklist');
await p.evaluate(() => { delete window.Capacitor; });
ok(await p.evaluate(() => !localStorage.getItem('scob_progress') && localStorage.getItem('schints_on') === '1'), 'finishing clears the saved place and turns on first-time tips');
// A phone part-way through the OLD eleven-screen setup.
await p.evaluate(() => { localStorage.removeItem('sc_onboarded'); localStorage.setItem('scob_progress', JSON.stringify({ who: 'new@spa.com', at: Date.now(), step: 'beta', data: onboardData, profs: ['massage'] })); });
await relaunch();
ok(await stepNow() === 'profession', 'old "what\'s included" screen resumes at profession');
await p.evaluate(() => { localStorage.setItem('scob_progress', JSON.stringify({ who: 'new@spa.com', at: Date.now(), step: 'tips', data: onboardData, profs: ['massage'] })); });
await relaunch();
ok(await p.evaluate(() => !document.getElementById('onboard-overlay') && localStorage.getItem('sc_onboarded') === '1' && _navCur.screen === 'data-setup'), 'old "tips" screen goes straight to her checklist');
// Another account on the same phone starts its own setup from the beginning.
await p.evaluate(() => { localStorage.removeItem('sc_onboarded'); onboardStep = 4; _obSave(); localStorage.setItem('sc_login_email', 'other@spa.com'); });
await relaunch();
ok(await stepNow() === 'welcome', 'a different account never inherits someone else’s place');
await b.close(); srv.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
