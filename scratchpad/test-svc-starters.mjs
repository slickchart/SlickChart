// New providers stopped at "Add your services and prices" (2026-12-28): an empty list offers tap-to-add
// services for her profession, names only, price 0 for her to fill in. Chromium and WebKit, 390 and 1280.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const eng=process.env.SC_ENGINE==='webkit'?pw.webkit:pw.chromium;
const b=await eng.launch(process.env.SC_ENGINE==='webkit'?{}:{executablePath:'/opt/pw-browsers/chromium-1194/chrome-linux/chrome'});
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
for(const width of [390,1280]){
  const p=await (await b.newContext({viewport:{width,height:900}})).newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
  await p.goto('http://localhost:8899/slickchart.html');await p.waitForTimeout(2500);
  const r=await p.evaluate(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));
    selectedProfessions.length=0;selectedProfessions.push('lash');_svcMenu.length=0;
    nav('service-menu');await w(300);
    const chips=[...document.querySelectorAll('[data-svc-starter]')].map(b=>b.dataset.svcStarter);
    document.querySelector('[data-svc-starter="Lash fill"]').click();await w(200);
    const after=_svcMenu.map(x=>x.name+':'+x.price);
    const stillChip=!!document.querySelector('[data-svc-starter="Lash fill"]');
    const more=document.querySelectorAll('[data-svc-starter]').length;
    _svcAddStarter('Lash fill');const dup=_svcMenu.filter(x=>x.name==='Lash fill').length;
    for(const n of ['Classic full set','Hybrid full set','Volume full set','Lash lift'])_svcAddStarter(n);
    renderServiceMenu();await w(100);
    const hidden=!document.querySelector('[data-svc-starters]');
    selectedProfessions.length=0;selectedProfessions.push('coach');_svcMenu.length=0;renderServiceMenu();await w(100);
    const noneForCoach=!document.querySelector('[data-svc-starters]');
    const ov=document.getElementById('S').scrollWidth>document.getElementById('S').clientWidth+1;
    return {chips,after,stillChip,more,dup,hidden,noneForCoach,ov,custom:_svcMenuIsCustom()};});
  ok(r.chips.includes('Lash fill')&&r.chips.length>=5, width+': lash pro sees lash services ('+r.chips.length+')');
  ok(r.after.join()==='Lash fill:0', width+': tapping adds it with no price set ('+r.after+')');
  ok(!r.stillChip&&r.more>0, width+': added one leaves, the rest stay to tap');
  ok(r.dup===1, width+': tapping twice never makes two');
  ok(r.hidden, width+': chips go away once she has 5 services');
  ok(r.noneForCoach, width+': no made-up list for a profession without one');
  ok(r.custom, width+': counts as her own menu (setup step ticks)');
  ok(!r.ov, width+': no overflow');
  ok(!errs.length, width+': no page errors '+errs.join('|'));
}
await b.close();console.log(fail?fail+' FAILED':'ALL PASS');process.exit(fail?1:0);
