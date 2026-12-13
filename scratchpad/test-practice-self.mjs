// "Practice on yourself" (2026-12-13, research rank 1, build 2026-12-13d): adds the provider as a client marked
// practice:true with her own email, never to Square, left out of the setup count, removable from her file.
//   node scratchpad/test-practice-self.mjs   (serve slickchart-vercel on :8899; ENGINE=webkit for Safari)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENGINE = process.env.ENGINE || 'chromium';
const browser = ENGINE==='webkit' ? await pw.webkit.launch() : await pw.chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)fails++;};
const errs=[]; const W=(p,ms)=>p.waitForTimeout(ms);
for (const width of [390,1280]) {
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width,height:844}});
  const page = await ctx.newPage(); page.on('pageerror',e=>errs.push(width+': '+e.message));
  await page.addInitScript(()=>{localStorage.setItem('sc_token','T');localStorage.setItem('sc_onboarded','1');localStorage.setItem('sc_login_email','dana@example.com');});
  const sq=[];
  await page.route('**/api/**',r=>{if(/square\/customers/.test(r.request().url())&&r.request().method()!=='GET')sq.push(r.request().method()+' '+r.request().url()+' '+(r.request().postData()||'').slice(0,80));r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"data":{},"clients":[],"events":[]}'});});
  await page.goto('http://localhost:8899/slickchart.html',{waitUntil:'load'}); await W(page,2600);
  await page.evaluate(()=>{const ls=document.getElementById('login-screen');if(ls)ls.remove();document.querySelectorAll('[data-first-tip]').forEach(x=>x.remove());Cloud._pulledOnce=true;bizInfo.ownerName='Dana Lee, LE';bizInfo.phone='5551234567';});
  const before=await page.evaluate(()=>_gsState().realCount);
  await page.evaluate(()=>nav('data-setup')); await W(page,400);
  const entry=await page.evaluate(()=>[...document.querySelectorAll('#S [onclick]')].find(e=>/startPracticeSelf/.test(e.getAttribute('onclick'))));
  ok(await page.evaluate(()=>[...document.querySelectorAll('#S [onclick]')].some(e=>/startPracticeSelf/.test(e.getAttribute('onclick'))&&/Practice on yourself/.test(e.textContent))), `${width}: Get Set Up has Practice on yourself`);
  await page.evaluate(()=>{[...document.querySelectorAll('#S [onclick]')].find(e=>/startPracticeSelf/.test(e.getAttribute('onclick'))).click();}); await W(page,600);
  const r=await page.evaluate(()=>{const id=_practiceId();const c=CL[id];return {id,name:c&&c.name,email:c&&c.email,phone:c&&c.phone,screen:_navCur.screen,data:_navCur.data,banner:!!document.querySelector('[data-practice-banner]'),txt:(document.querySelector('[data-practice-banner]')||{}).textContent||''};});
  ok(r.id&&r.name==='Dana (you)'&&r.email==='dana@example.com'&&r.phone==='5551234567', `${width}: she is added as "${r.name}" with her own email and phone`);
  ok(r.screen==='client'&&r.data===r.id&&r.banner&&/your own email/.test(r.txt), `${width}: her file opens with the practice banner`);
  ok(await page.evaluate(()=>_gsState().realCount)===before, `${width}: she does not count as a real client for setup`);
  await W(page,1500);
  ok(sq.length===0, `${width}: nothing is sent to Square (${sq.join(" ; ")})`);
  ok(await page.evaluate(()=>{const n=Object.keys(CL).length;startPracticeSelf();return Object.keys(CL).length===n;}), `${width}: tapping again opens the same practice client, never a second one`);
  ok(await page.evaluate(()=>document.getElementById('S').scrollWidth<=document.getElementById('S').clientWidth+1), `${width}: her file fits`);
  ok(await page.evaluate(()=>{const m=_findMatches?_findMatches('practice'):null;return !m||JSON.stringify(m).includes('startPracticeSelf');}), `${width}: the find box knows "practice"`);
  ok(await page.evaluate(()=>_helpList().some(a=>a.id==='gs-practice')), `${width}: Help explains it`);
  await page.click('[data-practice-remove]'); await W(page,300);
  const btn=await page.evaluate(()=>{const b=[...document.querySelectorAll('button')].filter(x=>x.offsetParent&&/^Remove/.test(x.textContent.trim()));return b.length;});
  if(btn){await page.evaluate(()=>{[...document.querySelectorAll('button')].filter(x=>x.offsetParent&&/^Remove/.test(x.textContent.trim())).pop().click();});await W(page,400);}
  ok(await page.evaluate(()=>!_practiceId()), `${width}: Remove me takes her off the list`);
  // No email on file: still works, banner tells her to add one
  await page.evaluate(()=>{bizInfo.email='';localStorage.removeItem('sc_login_email');startPracticeSelf();}); await W(page,400);
  ok(await page.evaluate(()=>{const c=CL[_practiceId()];return c&&c.email===''&&/Add your email with Edit/.test(document.querySelector('[data-practice-banner]').textContent);}), `${width}: with no email on file it says how to add one`);
  await ctx.close();
}
ok(!errs.length,'no page errors'+(errs.length?': '+errs.slice(0,3).join(' | '):''));
await browser.close(); console.log(fails?`\n${fails} FAILED`:'\nALL PASS'); process.exit(fails?1:0);
