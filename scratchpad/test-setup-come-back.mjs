// "Make sure [the setup checklist] is somewhere they can come back to if not fully set up yet" (Ashley 2026-12-13,
// build 2026-12-13c). Unfinished setup shows: the Home card (and a slim "Finish setting up" row once she hides it),
// a row at the top of More, a permanent "Setup checklist" row in More, the Help screen, and the Help sheet.
// Finished setup shows none of the "Finish" prompts; the permanent row stays.
//   node scratchpad/test-setup-come-back.mjs   (serve slickchart-vercel on :8899; ENGINE=webkit for Safari)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENGINE = process.env.ENGINE || 'chromium';
const browser = ENGINE==='webkit' ? await pw.webkit.launch() : await pw.chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)fails++;};
const errs=[];
const W=(p,ms)=>p.waitForTimeout(ms);
for (const width of [390,1280]) {
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width,height:844}});
  const page = await ctx.newPage(); page.on('pageerror',e=>errs.push(width+': '+e.message));
  await page.addInitScript(()=>{localStorage.setItem('sc_token','T');localStorage.setItem('sc_onboarded','1');localStorage.setItem('scsetup_started','1');});
  await page.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"data":{},"clients":[],"events":[]}'}));
  await page.goto('http://localhost:8899/slickchart.html',{waitUntil:'load'}); await W(page,2600);
  await page.evaluate(()=>{const ls=document.getElementById('login-screen');if(ls)ls.remove();document.querySelectorAll('[data-first-tip]').forEach(x=>x.remove());Cloud._pulledOnce=true;});
  const left = await page.evaluate(()=>_setupLeft());
  ok(left&&left.n<left.of&&left.next, `${width}: a new account has setup left (${left&&left.n} of ${left&&left.of}, next: ${left&&left.next})`);
  // Home: big card, then hide it -> slim row right away and after a redraw
  await page.evaluate(()=>nav('home')); await W(page,400);
  ok(await page.evaluate(()=>!!document.querySelector('[data-gs-card]')), `${width}: Home shows the setup card`);
  await page.click('button[aria-label="Hide getting started"]'); await W(page,300);
  const slim = await page.evaluate(()=>{const b=document.querySelector('[data-setup-resume="home"]');return b&&{t:b.textContent.replace(/\s+/g,' ').trim(),h:b.getBoundingClientRect().height};});
  ok(slim&&/Finish setting up/.test(slim.t)&&/Next:/.test(slim.t)&&slim.h>=44, `${width}: hiding the card leaves a slim "Finish setting up" row (${slim&&slim.t})`);
  ok(await page.evaluate(()=>!document.querySelector('[data-gs-card]')), `${width}: the big card stays hidden`);
  await page.evaluate(()=>nav('clients')); await W(page,200); await page.evaluate(()=>nav('home')); await W(page,400);
  ok(await page.evaluate(()=>!!document.querySelector('[data-setup-resume="home"]')&&!document.querySelector('[data-gs-card]')), `${width}: after coming back to Home the slim row is still there`);
  await page.click('[data-setup-resume="home"]'); await W(page,500);
  ok(await page.evaluate(()=>_navCur.screen==='data-setup'&&!!document.querySelector('[data-setup-step]')), `${width}: the row opens the checklist`);
  // More
  await page.evaluate(()=>nav('more')); await W(page,400);
  const more = await page.evaluate(()=>{const top=document.querySelector('[data-setup-resume="more"]');const all=[...document.getElementById('S').querySelectorAll('button,.card,input')].filter(e=>e.offsetParent);return {top:!!top,first:all[0]===top,row:!!document.querySelector('[data-more-setup] .card'),rowText:(document.querySelector('[data-more-setup]')||{}).textContent||''};});
  ok(more.top&&more.first, `${width}: More opens with "Finish setting up" at the top`);
  ok(more.row&&/Setup checklist/.test(more.rowText)&&/of .* done/.test(more.rowText), `${width}: More also has a Setup checklist row (${more.rowText.replace(/\s+/g,' ').trim()})`);
  await page.click('[data-more-setup] .card'); await W(page,400);
  ok(await page.evaluate(()=>_navCur.screen==='data-setup'), `${width}: the More row opens the checklist`);
  // Help screen + help sheet
  await page.evaluate(()=>nav('help')); await W(page,400);
  ok(await page.evaluate(()=>!!document.querySelector('[data-setup-resume="help"]')), `${width}: the Help screen offers Finish setting up`);
  await page.evaluate(()=>nav('calendar')); await W(page,300); await page.click('#help-btn'); await W(page,200);
  ok(await page.evaluate(()=>!!document.querySelector('[data-screen-help-setup]')), `${width}: the Help button sheet offers Finish setting up`);
  await page.click('[data-screen-help-setup]'); await W(page,400);
  ok(await page.evaluate(()=>_navCur.screen==='data-setup'&&!document.getElementById('screen-help')), `${width}: it opens the checklist`);
  // overflow
  for (const scr of ['home','more','help']) { await page.evaluate(s=>nav(s),scr); await W(page,250);
    ok(await page.evaluate(()=>document.getElementById('S').scrollWidth<=document.getElementById('S').clientWidth+1), `${width}: ${scr} fits`); }
  // Finished: no Finish prompts, the permanent row stays
  await page.evaluate(()=>{window._setupDone=()=>({n:10,of:10,steps:[],coreN:6,coreOf:6});}); 
  for (const scr of ['home','more','help']) { await page.evaluate(s=>nav(s),scr); await W(page,250); }
  await page.evaluate(()=>nav('more')); await W(page,300);
  const done = await page.evaluate(()=>({resume:document.querySelectorAll('[data-setup-resume]').length,row:(document.querySelector('[data-more-setup]')||{}).textContent||''}));
  ok(done.resume===0&&/All done/.test(done.row), `${width}: once setup is done the prompts go and More says All done`);
  await page.evaluate(()=>nav('home')); await W(page,300);
  ok(await page.evaluate(()=>!document.querySelector('[data-setup-resume]')), `${width}: no Finish row on Home when done`);
  await ctx.close();
}
// An older account with real clients that never started the new setup sees no prompt (as the Home card).
{
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}});
  const page = await ctx.newPage(); page.on('pageerror',e=>errs.push('old: '+e.message));
  await page.addInitScript(()=>{localStorage.setItem('sc_token','T');localStorage.setItem('sc_onboarded','1');localStorage.setItem('sc_gs_dismissed','1');});
  await page.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"data":{},"clients":[],"events":[]}'}));
  await page.goto('http://localhost:8899/slickchart.html',{waitUntil:'load'}); await W(page,2600);
  await page.evaluate(()=>{const ls=document.getElementById('login-screen');if(ls)ls.remove();Cloud._pulledOnce=true;['a1','a2','a3','a4'].forEach(id=>{CL[id]={id,name:'Client '+id,initials:'C',email:id+'@x.com'};});nav('home');}); await W(page,400);
  ok(await page.evaluate(()=>_setupLeft()===null&&!document.querySelector('[data-setup-resume]')), 'an established account is not nagged on Home');
  await page.evaluate(()=>nav('more')); await W(page,300);
  ok(await page.evaluate(()=>!document.querySelector('[data-setup-resume]')&&!!document.querySelector('[data-more-setup]')), 'it still has the Setup checklist row in More');
  await ctx.close();
}
ok(!errs.length,'no page errors'+(errs.length?': '+errs.slice(0,3).join(' | '):''));
await browser.close(); console.log(fails?`\n${fails} FAILED`:'\nALL PASS'); process.exit(fails?1:0);
