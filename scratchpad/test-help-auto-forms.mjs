// Help can answer "which forms get sent automatically" (2026-12-28: a provider asked Help "How can I
// change which forms get automatically sent to my clients?" and it said it was not sure, because no
// article covered a form's "Send when booked for"). Checks the article exists, is found by search and by
// Ask (its id goes to the model with her exact question), and that every step it names is on the screen.
//   node scratchpad/test-help-auto-forms.mjs   (serve slickchart-vercel on :8899; ENGINE=webkit for Safari)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENGINE = process.env.ENGINE || process.env.PW_ENGINE || 'chromium';
const browser = ENGINE==='webkit' ? await pw.webkit.launch() : await pw.chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)fails++;};
const errs=[];
for (const width of [390,1280]) {
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width,height:844}}); const page = await ctx.newPage();
  page.on('pageerror',e=>errs.push(e.message));
  let aiBody=null;
  await page.addInitScript(()=>{localStorage.setItem('sc_token','T');localStorage.setItem('sc_onboarded','1');});
  await page.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"data":{},"clients":[],"events":[]}'}));
  await page.route('**/api/ai*',r=>{aiBody=JSON.parse(r.request().postData()||'{}');r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({enabled:true,content:[{type:'text',text:'ARTICLE|[fm-auto]\nOpen the form, tap Edit, and change Send when booked for.'}]})});});
  await page.goto('http://localhost:8899/slickchart.html',{waitUntil:'load'}); await page.waitForTimeout(2600);
  await page.evaluate(()=>{const l=document.getElementById('login-screen');if(l)l.remove();aiEnabled=true;});
  const art = await page.evaluate(()=>{const a=helpArticles.find(x=>x.id==='fm-auto');return a&&{title:a.title,body:a.body};});
  ok(!!art, `${width}: the article exists`);
  ok(await page.evaluate(()=>_searchHelp('automatically').some(a=>a.id==='fm-auto')&&_searchHelp('auto send').some(a=>a.id==='fm-auto')), `${width}: searching "automatically" or "auto send" finds it`);
  ok(await page.evaluate(()=>_helpList().filter(a=>a.id==='fm-auto').length===1&&new Set(helpArticles.map(a=>a.id)).size===helpArticles.length), `${width}: one copy, ids unique`);
  await page.evaluate(()=>nav('help')); await page.waitForTimeout(300);
  await page.fill('#help-ask-q','How can I change which forms get automatically sent to my clients?'); await page.click('[data-help-ask-go]'); await page.waitForTimeout(600);
  ok(aiBody && /\[fm-auto\] Choosing which forms send on their own/.test(aiBody.messages[0].content) && /Send when booked for/.test(aiBody.messages[0].content), `${width}: her exact question is answered from this article`);
  ok(await page.evaluate(()=>{const a=document.querySelector('[data-help-ask-answer]');return a&&a.getAttribute('data-help-ask-answer')==='fm-auto';}), `${width}: the answer links the article`);
  // Every step the article names is really there.
  await page.evaluate(()=>nav('more')); await page.waitForTimeout(300);
  ok(await page.evaluate(()=>/Resources/.test(document.getElementById('S').textContent)), `${width}: More shows Resources`);
  const tid = await page.evaluate(()=>Object.keys(formTmpls).find(k=>k!=='new'&&formTmpls[k]&&formTmpls[k].qs));
  await page.evaluate(t=>renderFormBuilder(t), tid); await page.waitForTimeout(300);
  let txt = await page.evaluate(()=>document.getElementById('S').textContent);
  ok(/Edit form/.test(await page.evaluate(()=>document.getElementById('tt').textContent)) && /Send when booked for/.test(txt) && /Save form/.test(txt), `${width}: Edit shows "Send when booked for" and "Save form"`);
  await page.evaluate(()=>_fbSvcAdd('Signature facial')); await page.waitForTimeout(100);
  txt = await page.evaluate(()=>document.getElementById('S').textContent);
  ok(/Send it again/.test(txt) && await page.evaluate(()=>!!document.querySelector('#fb-svc-chips button[aria-label^="Remove"] .ti-x')), `${width}: with a service added, "Send it again" and the × to remove it show`);
  await ctx.close();
}
ok(errs.length===0, 'no page errors '+errs.slice(0,2).join(' | '));
await browser.close();
console.log(fails?`${fails} FAILED`:'ALL PASS'); process.exit(fails?1:0);
