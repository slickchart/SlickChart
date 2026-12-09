// UX sweep (2026-12-09, "make it as user friendly and intuitive as possible"): Take a payment on the Payments
// tab, "Find a setting or tool" on More and Settings, 44px targets in the top bar, bigger tab icons, and Remove
// moved from the top of a client to the bottom of Their file.
//   node scratchpad/test-ux-sweep.mjs   (serve slickchart-vercel on :8899; ENGINE=webkit for Safari)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENGINE = process.env.ENGINE || 'chromium';
const browser = ENGINE==='webkit' ? await pw.webkit.launch() : await pw.chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)fails++;};
const errs=[];
for (const width of [390,1280]) {
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width,height:844}});
  const page = await ctx.newPage(); page.on('pageerror',e=>errs.push(width+': '+e.message));
  await page.addInitScript(()=>{localStorage.setItem('sc_token','T');localStorage.setItem('sc_onboarded','1');});
  await page.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"data":{},"clients":[],"events":[]}'}));
  await page.goto('http://localhost:8899/slickchart.html',{waitUntil:'load'}); await page.waitForTimeout(2600);
  await page.evaluate(()=>{const ls=document.getElementById('login-screen');if(ls)ls.remove();document.querySelectorAll('[data-first-tip]').forEach(x=>x.remove());localStorage.setItem('schints_on','0');
    if(!Object.keys(CL).length){[['ux1','Jamie Rivera'],['ux2','Ava Chen'],['ux3','Noor Haddad']].forEach(([id,n])=>{CL[id]={id,name:n,initials:n.split(' ').map(w=>w[0]).join(''),bg:'var(--accent-tint)',tc:'var(--accent-strong)',email:id+'@example.com'};});}});
  const W=ms=>page.waitForTimeout(ms);
  const noOverflow=()=>page.evaluate(()=>document.getElementById('S').scrollWidth<=document.getElementById('S').clientWidth+1);

  // 1. Take a payment
  await page.evaluate(()=>nav('payments')); await W(300);
  const pay = await page.evaluate(()=>{const b=document.querySelector('[data-pay-take]');const all=[...document.getElementById('S').querySelectorAll('button')];return {has:!!b,first:all.find(x=>x.offsetParent)===b,text:b&&b.textContent.trim()};});
  ok(pay.has && pay.first && /Take a payment/.test(pay.text), `${width}: Take a payment is the first button on Payments`);
  ok(await noOverflow(), `${width}: Payments fits`);
  await page.click('[data-pay-take]'); await W(300);
  const sheet = await page.evaluate(()=>({rows:[...document.querySelectorAll('[data-pay-take-client]')].map(b=>b.getAttribute('data-pay-take-client')),n:Object.keys(CL).length,newBtn:!!document.querySelector('[data-pay-take-new]'),h:Math.min(...[...document.querySelectorAll('[data-pay-take-client]')].map(b=>b.getBoundingClientRect().height))}));
  ok(sheet.rows.length===sheet.n && sheet.n>0 && sheet.newBtn, `${width}: the sheet lists every client (${sheet.rows.length}) and New client`);
  ok(sheet.h>=44, `${width}: client rows are at least 44px tall (${Math.round(sheet.h)})`);
  const pick = sheet.rows[0];
  await page.click(`[data-pay-take-client="${pick}"]`); await W(400);
  ok(await page.evaluate(id=>!document.getElementById('pay-take-sheet')&&!!document.getElementById('co-amt')&&document.getElementById('S').textContent.includes(CL[id].name),pick), `${width}: picking a client opens checkout for them`);
  await page.evaluate(()=>{nav('payments');}); await W(200); await page.click('[data-pay-take]'); await W(200);
  {const r=await page.evaluate(()=>{const b=document.getElementById('pay-take-sheet').getBoundingClientRect();return [b.left+4,b.top+4];});await page.mouse.click(r[0],r[1]);} await W(200);
  ok(await page.evaluate(()=>!document.getElementById('pay-take-sheet')), `${width}: tapping outside closes it`);
  // today's clients first: put a real appointment today for one client
  const todayFirst = await page.evaluate(()=>{const ids=Object.keys(CL);const last=ids.sort((a,b)=>String(CL[b].name).localeCompare(String(CL[a].name)))[0];
    const orig=window._apptsToday;window._apptsToday=()=>[{client:CL[last].name,at:new Date()}];const r=_payTakeIds();window._apptsToday=orig;return {first:r.today[0]===last,rest:r.rest.indexOf(last)<0};});
  ok(todayFirst.first && todayFirst.rest, `${width}: a client with a visit today is listed first, once`);

  // 2. Find a setting or tool
  await page.evaluate(()=>nav('more')); await W(300);
  ok(await page.evaluate(()=>!!document.querySelector('[data-find] #find-q')), `${width}: More has "Find a setting or tool"`);
  const find = async q=>{await page.fill('#find-q',q); await W(150); return page.evaluate(()=>({tools:[...document.querySelectorAll('[data-find-tool]')].map(b=>b.getAttribute('data-find-tool')),clients:[...document.querySelectorAll('[data-find-client]')].map(b=>b.getAttribute('data-find-client')),help:[...document.querySelectorAll('[data-find-help]')].length,none:!!document.querySelector('[data-find-none]')}));};
  const cases=[['tax','service-menu'],['logo','business-branding'],['hours','biz-info'],['glossgenius','setup-clients'],['cancel subscription','subscription-billing'],['reminder','automations'],['booking link','booking-link'],['charge','_payTakeOpen()'],['merge','merge-clients'],['backup','export-data']];
  for (const [q,want] of cases){ const r=await find(q); ok(r.tools[0]===want || r.tools.includes(want), `${width}: "${q}" finds ${want} (${r.tools.slice(0,3).join(', ')})`); }
  const cl = await page.evaluate(()=>{const id=Object.keys(CL)[0];return [id,String(CL[id].name).split(' ')[0]];});
  let r = await find(cl[1]); ok(r.clients.includes(cl[0]), `${width}: a client's first name finds their file`);
  r = await find('zzqxw'); ok(r.none && !r.tools.length, `${width}: nothing found says so and offers Ask Ashley`);
  await find('logo'); await page.click('[data-find-tool="business-branding"]'); await W(300);
  ok(await page.evaluate(()=>!document.querySelector('[data-find]')&&!!document.getElementById('tt').textContent), `${width}: tapping a result opens it`);
  // every target in the index opens without an error
  const bad = await page.evaluate(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));const out=[];
    for(let i=0;i<_FIND_INDEX.length;i++){const e=_FIND_INDEX[i];if(/^(delete-account|openBetaFeedback|_previewClientApp|_checkGiftCard)/.test(e[2]))continue;
      nav('home');await w(60);const before=S.innerHTML;let err='';try{_findGo(i);}catch(x){err=x.message;}await w(160);
      const sheet=document.getElementById('pay-take-sheet');if(sheet)sheet.remove();
      if(err||(S.innerHTML===before&&!sheet))out.push(e[2]+(err?': '+err:' did not open'));}
    return out;});
  ok(!bad.length, `${width}: every one of the ${await page.evaluate(()=>_FIND_INDEX.length)} tools in the index opens (${bad.join('; ')})`);
  await page.evaluate(()=>nav('account')); await W(300);
  ok(await page.evaluate(()=>document.getElementById('tt').textContent==='Settings'&&!!document.querySelector('[data-find] #find-q')), `${width}: Settings is titled Settings and has the same search`);
  ok(await noOverflow(), `${width}: Settings fits`);

  // 3. targets
  const tb = await page.evaluate(()=>{const sz=id=>{const e=document.getElementById(id);if(!e||!e.offsetParent)return null;const r=e.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)];};
    nav('client',Object.keys(CL)[0]);return {bell:sz('notif-bell'),gear:sz('prov-av'),back:sz('topbar-back'),icon:parseFloat(getComputedStyle(document.querySelector('.ni i')).fontSize),label:parseFloat(getComputedStyle(document.querySelector('.ni span')).fontSize)};});
  ok([tb.bell,tb.gear,tb.back].filter(Boolean).every(([w,h])=>w>=44&&h>=44), `${width}: bell, settings and back are 44px targets (${JSON.stringify([tb.bell,tb.gear,tb.back])})`);
  ok(tb.icon>=22 && tb.label>=12, `${width}: tab bar icons ${tb.icon}px, labels ${tb.label}px`);

  // 4. Remove moved to the bottom of Their file
  await W(300);
  const rm = await page.evaluate(()=>{const b=document.querySelector('[aria-label="Remove client"]');const tab=b&&b.closest('.ctab');return {inFile:!!tab&&tab.getAttribute('data-tab')==='file',last:tab&&[...tab.querySelectorAll('button')].pop()===b,exportTop:!!document.querySelector('[aria-label="Export or print client file"]')};});
  ok(rm.inFile && rm.last && rm.exportTop, `${width}: Remove is the last thing in Their file, Export stays at the top`);
  ok(await page.evaluate(()=>_helpList().some(a=>a.id==='cl-remove')), `${width}: Help explains where Remove is`);
  ok(await noOverflow(), `${width}: client file fits`);
  await ctx.close();
}
ok(!errs.length,'no page errors'+(errs.length?': '+errs.slice(0,3).join(' | '):''));
await browser.close(); console.log(fails?`\n${fails} FAILED`:'\nALL PASS'); process.exit(fails?1:0);
