// Home opens on today (2026-12-13): the next client booked today, with Start session, sits first on Home.
//   node scratchpad/test-home-next.mjs   (serve slickchart-vercel on :8899; ENGINE=webkit for Safari)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENGINE = process.env.ENGINE || 'chromium';
const browser = ENGINE==='webkit' ? await pw.webkit.launch() : await pw.chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)fails++;};
const errs=[]; const W=(p,ms)=>p.waitForTimeout(ms);
for (const width of [390,1280]) {
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width,height:844}});
  const page = await ctx.newPage(); page.on('pageerror',e=>errs.push(width+': '+e.message));
  await page.addInitScript(()=>{localStorage.setItem('sc_token','T');localStorage.setItem('sc_onboarded','1');localStorage.setItem('sc_gs_dismissed','1');});
  await page.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"data":{},"clients":[],"events":[]}'}));
  await page.goto('http://localhost:8899/slickchart.html',{waitUntil:'load'}); await W(page,2600);
  await page.evaluate(()=>{const ls=document.getElementById('login-screen');if(ls)ls.remove();Cloud._pulledOnce=true;CL.hn1={id:'hn1',name:'Jamie Rivera',initials:'JR',email:'j@x.com'};nav('home');}); await W(page,300);
  ok(await page.evaluate(()=>!document.querySelector('[data-home-next]')), `${width}: nothing booked today, no Next client card`);
  // book Jamie 90 minutes from now (and someone earlier that already finished)
  await page.evaluate(()=>{const d=new Date(Date.now()+90*60000);const pad=n=>String(n).padStart(2,'0');const f=t=>{let h=t.getHours(),m=t.getMinutes();const ap=h>=12?'PM':'AM';h=h%12||12;return h+':'+pad(m)+' '+ap;};
    const date=d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
    if(d.getDate()!==new Date().getDate())return window.__skip=1;
    manualAppts.unshift({id:'ma_t1',clientId:'hn1',client:'Jamie Rivera',tx:'Hydrafacial',date,time:f(d)});nav('home');}); await W(page,400);
  if(await page.evaluate(()=>window.__skip)){console.log('SKIP: too late in the day to book 90 minutes out');await ctx.close();continue;}
  const r=await page.evaluate(()=>{const c=document.querySelector('[data-home-next]');if(!c)return null;const heading=document.getElementById('page-heading');const stats=[...document.querySelectorAll('#S button')].find(b=>/Today's appts/.test(b.getAttribute('aria-label')||''));
    return {t:c.textContent.replace(/\s+/g,' ').trim(),beforeStats:!!stats&&!!(c.compareDocumentPosition(stats)&Node.DOCUMENT_POSITION_FOLLOWING),h:document.querySelector('[data-home-next-start]').getBoundingClientRect().height};});
  ok(r&&/Jamie Rivera/.test(r.t)&&/Hydrafacial/.test(r.t)&&/In \d+ min|Today/.test(r.t), `${width}: Home shows the next client first (${r&&r.t})`);
  ok(r&&r.beforeStats&&r.h>=44, `${width}: it sits above the day's numbers, with a big Start session`);
  await page.click('[data-home-next-start]'); await W(page,400);
  ok(await page.evaluate(()=>_navCur.screen==='room'&&_navCur.data==='hn1'), `${width}: Start session opens the session room for that client`);
  await page.evaluate(()=>nav('home')); await W(page,300);
  ok(await page.evaluate(()=>document.getElementById('S').scrollWidth<=document.getElementById('S').clientWidth+1), `${width}: Home fits`);
  await ctx.close();
}
ok(!errs.length,'no page errors'+(errs.length?': '+errs.slice(0,3).join(' | '):''));
await browser.close(); console.log(fails?`\n${fails} FAILED`:'\nALL PASS'); process.exit(fails?1:0);
