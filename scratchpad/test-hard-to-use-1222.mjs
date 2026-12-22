// "Hard to use" deep dive, 2026-12-22: payments last of the must-haves, a practice visit step, and a Find box
// that understands questions people really typed ("Where can I add service descriptions?").
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENGINE=process.env.ENGINE||'chromium';
const b=ENGINE==='webkit'?await pw.webkit.launch():await pw.chromium.launch({executablePath:'/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'});
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
for(const width of [390,1280]){
  const ctx=await b.newContext({viewport:{width,height:900}});const p=await ctx.newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.route('**/api/square/connection**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"connected":false,"oauth":false}'}));
  await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
  await p.goto('http://localhost:8899/slickchart.html');await p.waitForTimeout(2600);
  await p.evaluate(()=>{const ls=document.getElementById('login-screen');if(ls)ls.remove();});
  const r=await p.evaluate(async()=>{
    const w=t=>new Promise(r=>setTimeout(r,t));const out={};
    _sqPayState={connected:false,oauth:false};_sqPayStateAt=Date.now();
    localStorage.removeItem('scsetup_skipped');localStorage.removeItem('scsetup_cashonly');
    const ids=_setupSteps().map(s=>s.id);out.payIdx=ids.indexOf('pay');out.bookIdx=ids.indexOf('booking');out.clientsIdx=ids.indexOf('clients');
    out.practiceGrp=(_setupSteps().find(s=>s.id==='practice')||{}).grp;
    // practice step: not done with no summaries, done once a summary exists (practice client counts)
    Object.keys(sessionSummaries).forEach(k=>delete sessionSummaries[k]);
    out.p0=_setupSteps().find(s=>s.id==='practice').done;
    startPracticeSelf();await w(200);const pid=_practiceId();out.pid=!!pid;
    sessionSummaries[pid]=[{ts:Date.now(),text:'Practice'}];
    out.p1=_setupSteps().find(s=>s.id==='practice').done;
    nav('data-setup');await w(300);
    out.rowDone=(document.querySelector('[data-setup-step="practice"]')||{dataset:{}}).dataset.done;
    delete sessionSummaries[pid];
    nav('data-setup');await w(300);
    const row=document.querySelector('[data-setup-step="practice"]');out.rowShown=!!row;
    row.click();await w(300);out.afterTap=_navCur&&_navCur.screen;
    // Find: real questions from the Feedback Inbox
    const t=q=>_findMatches(q).tools.map(e=>e[0]);
    out.f1=t('Where can I add Service descriptions?');
    out.f2=t('Where can I add the different time for services?');
    out.f3=t('Are there any pop up prompts for add ons?');
    out.f4=t('Add my own intake forms?');
    out.f5=t('logo');out.f6=t('help');out.f7=t('zzqx');out.f8=t('booking link');
    out.h1=_findMatches('how do I send a form').help.length;
    out.c1=_findMatches('where is the').tools.length;
    return out;
  });
  console.log(width,JSON.stringify(r));
  ok(r.clientsIdx<r.bookIdx&&r.bookIdx<r.payIdx,`${width}: payments comes after clients, services, hours and booking`);
  ok(r.practiceGrp==='extra',`${width}: practice visit is in Make it yours, so Ready to see clients is unchanged`);
  ok(r.p0===false&&r.pid&&r.p1===true&&r.rowDone==='1',`${width}: practice step ticks itself once a visit summary is saved`);
  ok(r.rowShown&&r.afterTap==='client',`${width}: tapping the practice step opens her practice file`);
  ok(r.f1.includes('Service times and descriptions'),`${width}: "Where can I add Service descriptions?" finds it (${r.f1})`);
  ok(r.f2.includes('Service times and descriptions'),`${width}: "different time for services" finds service times (${r.f2})`);
  ok(r.f3.includes('Add-ons when clients book'),`${width}: "pop up prompts for add ons" finds add-ons (${r.f3})`);
  ok(r.f4.includes('Make your own form'),`${width}: "Add my own intake forms" finds Make your own form (${r.f4})`);
  ok(r.f5[0]==='Logo and brand colors'&&r.f6.includes('Help')&&r.f7.length===0&&r.f8[0]==='Booking link',`${width}: single words still work, nonsense finds nothing`);
  ok(r.h1>0,`${width}: a how-do-I question finds a help article`);
  ok(r.c1===0,`${width}: a question with only small words finds nothing rather than everything`);
  // the Find box UI
  const ui=await p.evaluate(async()=>{nav('more');await new Promise(r=>setTimeout(r,300));const i=document.querySelector('#find-q, input[data-find], input[oninput*="_findRender"]');if(!i)return 'no input';i.value='Where can I add service descriptions?';i.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,400));return [...document.querySelectorAll('[data-find-tool]')].map(e=>e.textContent.trim()).join('|');});
  ok(/Service times and descriptions/.test(ui),`${width}: the Find box on More shows it (${ui})`);
  ok(!errs.length,`${width}: no page errors ${errs.join(';')}`);
  await ctx.close();
}
await b.close();console.log(fail?fail+' FAILED':'ALL PASS');process.exit(fail?1:0);
