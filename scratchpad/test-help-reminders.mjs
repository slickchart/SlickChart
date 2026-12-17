// Help "Appointment reminders" (Improvement Board B1, 2026-12-17): a provider asked Help "Booking reminders"
// and got no answer (help-miss). The article must be found by search, listed in the Calendar screen's help,
// and must not promise a reminder to clients who have no app.
//   node scratchpad/test-help-reminders.mjs   (serve slickchart-vercel on :8899; ENGINE=webkit for Safari)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENGINE = process.env.ENGINE || 'chromium';
const browser = ENGINE==='webkit' ? await pw.webkit.launch() : await pw.chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)fails++;};
const errs=[];
for (const width of [390,1280]) {
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width,height:844}}); const page = await ctx.newPage();
  page.on('pageerror',e=>errs.push(e.message));
  await page.addInitScript(()=>{localStorage.setItem('sc_token','T');localStorage.setItem('sc_onboarded','1');});
  await page.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"data":{},"clients":[],"events":[]}'}));
  await page.goto('http://localhost:8899/slickchart.html',{waitUntil:'load'}); await page.waitForTimeout(2600);
  await page.evaluate(()=>{const l=document.getElementById('login-screen');if(l)l.remove();});
  for (const q of ['Booking reminders','reminder','no show','remind my clients']) {
    const ids = await page.evaluate(q=>{const r=_searchHelp(q);return (r||[]).map(a=>a.id||(a.a&&a.a.id)).filter(Boolean);},q);
    ok(ids.includes('cal-remind'), `${width}: search "${q}" finds the reminders article (${ids.slice(0,4)})`);
  }
  await page.evaluate(()=>nav('help-article','cal-remind')); await page.waitForTimeout(300);
  const t = await page.evaluate(()=>document.getElementById('S').textContent);
  ok(/Appointment reminders/.test(t) && /morning before/.test(t) && /does not get a reminder from SlickChart yet/.test(t) && /Invite to the app/.test(t), `${width}: article opens and is honest about who gets reminders`);
  await page.evaluate(()=>{nav('calendar');}); await page.waitForTimeout(400);
  await page.evaluate(()=>openScreenHelp&&openScreenHelp()); await page.waitForTimeout(300);
  const sh = await page.evaluate(()=>{const m=document.getElementById('screen-help');return m?m.textContent:'';});
  ok(/Appointment reminders/.test(sh), `${width}: Calendar's Help lists Appointment reminders`);
  await ctx.close();
}
ok(!errs.length, 'no page errors '+errs.slice(0,3).join(' | '));
await browser.close();
console.log(fails?`${fails} FAILED`:'ALL PASS'); process.exit(fails?1:0);
