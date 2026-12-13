// Simple view, Undo instead of "Are you sure?", and the plain-word pass (2026-12-13, build 2026-12-13e).
//   node scratchpad/test-simple-undo.mjs   (serve slickchart-vercel on :8899; ENGINE=webkit for Safari)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENGINE = process.env.ENGINE || 'chromium';
const browser = ENGINE==='webkit' ? await pw.webkit.launch() : await pw.chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)fails++;};
const errs=[]; const W=(p,ms)=>p.waitForTimeout(ms);
for (const width of [390,1280]) {
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width,height:844}});
  const page = await ctx.newPage(); page.on('pageerror',e=>errs.push(width+': '+e.message));
  await page.addInitScript(()=>{localStorage.setItem('sc_token','T');localStorage.setItem('sc_onboarded','1');});
  await page.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"data":{},"clients":[],"events":[]}'}));
  await page.goto('http://localhost:8899/slickchart.html',{waitUntil:'load'}); await W(page,2600);
  await page.evaluate(()=>{const ls=document.getElementById('login-screen');if(ls)ls.remove();Cloud._pulledOnce=true;});
  // Simple view
  const rows=()=>page.evaluate(()=>[...document.querySelectorAll('#S .card')].filter(e=>e.offsetParent).map(e=>e.textContent.replace(/\s+/g,' ').trim().slice(0,30)));
  await page.evaluate(()=>nav('more')); await W(page,300);
  const all=await rows();
  ok(await page.evaluate(()=>!!document.querySelector('[data-simple-toggle][aria-checked="false"]')), `${width}: More has a Simple view switch, off by default`);
  await page.click('[data-simple-toggle]'); await W(page,300);
  const few=await rows();
  const gone=all.filter(x=>!few.includes(x));
  ok(few.length<all.length&&gone.some(x=>/Inventory/.test(x))&&!few.some(x=>/Inventory|My docs|Full walkthrough/.test(x)), `${width}: Simple view leaves out ${gone.length} tools (${gone.map(x=>x.split(' ').slice(0,2).join(' ')).join(', ')})`);
  ok(few.some(x=>/Services/.test(x))&&few.some(x=>/Settings/.test(x))&&few.some(x=>/Help/.test(x))&&few.some(x=>/Resources/.test(x)), `${width}: the everyday tools stay`);
  ok(await page.evaluate(()=>!!document.querySelector('[data-simple-toggle][aria-checked="true"]')), `${width}: the switch says On`);
  // a hidden tool that needs her still shows
  await page.evaluate(()=>{window._remDue=()=>[{id:'r1'}];renderMore();}); await W(page,200);
  ok((await rows()).some(x=>/Reminders/.test(x)), `${width}: a hidden tool with something due still shows`);
  await page.evaluate(()=>{window._remDue=()=>[];});
  // find still reaches a hidden tool
  await page.fill('#find-q','inventory'); await W(page,200);
  ok(await page.evaluate(()=>[...document.querySelectorAll('[data-find-tool]')].some(b=>/inventory/.test(b.getAttribute('data-find-tool')))), `${width}: the find box still finds a hidden tool`);
  await page.evaluate(()=>nav('more')); await W(page,200); await page.click('[data-simple-toggle]'); await W(page,300);
  ok((await rows()).length===all.length, `${width}: turning it off brings every tool back`);
  ok(await page.evaluate(()=>document.getElementById('S').scrollWidth<=document.getElementById('S').clientWidth+1), `${width}: More fits`);

  // Undo: service
  await page.evaluate(()=>nav('service-menu')); await W(page,400);
  const n0=await page.evaluate(()=>_svcMenu.length), nm=await page.evaluate(()=>_svcMenu[0].name);
  await page.evaluate(()=>_svcDel(0)); await W(page,200);
  ok(await page.evaluate(()=>!document.querySelector('.modal-bg,[data-confirm-modal]')&&!!document.getElementById('undo-bar')), `${width}: removing a service asks nothing and offers Undo`);
  ok(await page.evaluate(()=>_svcMenu.length)===n0-1, `${width}: the service is removed at once`);
  await W(page,6000);
  ok(await page.evaluate(()=>!!document.getElementById('undo-bar')), `${width}: Undo is still there after 6 seconds`);
  const bar=await page.evaluate(()=>{const r=document.getElementById('undo-bar').getBoundingClientRect();const n=document.querySelector('.nav').getBoundingClientRect();return r.bottom<=n.top+1&&document.querySelector('[data-undo]').getBoundingClientRect().height>=44;});
  ok(bar, `${width}: the Undo bar sits above the tabs with a 44px button`);
  await page.click('[data-undo]'); await W(page,300);
  ok(await page.evaluate(()=>_svcMenu.length)===n0&&await page.evaluate(n=>_svcMenu[0].name===n,nm), `${width}: Undo puts "${nm}" back in the same place`);
  ok(await page.evaluate(n=>{const tk=_LIB_TOMB['sc_service_menu'];const t=Array.isArray(tk)?tk[0]:tk;const o=JSON.parse(_lsGet(t)||'{}');const k=_libKeyFn('sc_service_menu')(_svcMenu[0]);return !(k in o)||o[k]<0;},nm), `${width}: its delete record is cancelled, so another device will not remove it`);
  await page.evaluate(()=>_svcDel(0)); await W(page,200); await page.evaluate(()=>nav('home')); await W(page,700);
  ok(await page.evaluate(()=>!document.getElementById('undo-bar')), `${width}: leaving the screen closes the Undo bar`);
  // Undo: product on a plan
  const pr=await page.evaluate(()=>{let a=affiliateLinks.find(x=>x&&x.active!==false);if(!a){a={id:'aff_t1',name:'Gentle Cleanser',brand:'Test',icon:'🧴',active:true};affiliateLinks.push(a);}CL.u1={id:'u1',name:'Ava Chen',initials:'AC'};clientRecs.u1=[a.id];nav('client','u1');return a.id;});
  if(pr){await W(page,400);
    await page.evaluate(id=>removeClientProd('u1',id),pr); await W(page,200);
    ok(await page.evaluate(()=>(clientRecs.u1||[]).length===0&&/from the plan/.test(document.getElementById('undo-bar').textContent)), `${width}: removing a product from a plan offers Undo`);
    await page.click('[data-undo]'); await W(page,200);
    ok(await page.evaluate(id=>(clientRecs.u1||[])[0]===id,pr), `${width}: Undo puts the product back on the plan`);
  } else console.log('SKIP no products to test the plan undo');
  // plain words
  const src=await page.evaluate(()=>document.documentElement.innerHTML);
  ok(!/they read it in Journey|Changes sync both ways|one-time CSV import/.test(src), `${width}: the plain-word fixes are in`);
  await ctx.close();
}
ok(!errs.length,'no page errors'+(errs.length?': '+errs.slice(0,3).join(' | '):''));
await browser.close(); console.log(fails?`\n${fails} FAILED`:'\nALL PASS'); process.exit(fails?1:0);
