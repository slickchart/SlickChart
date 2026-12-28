// Setup checklist: every step can be skipped and stays marked "Still to do" (Ashley 2026-12-17).
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const b=await pw.chromium.launch({executablePath:'/opt/pw-browsers/chromium-1194/chrome-linux/chrome'});
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
for(const width of [390,1280]){
const p=await (await b.newContext({viewport:{width,height:900}})).newPage();
p.on('pageerror',e=>{console.log('PAGEERROR',e.message);fail++;});
await p.route('**/api/square/connection**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"connected":false,"oauth":false}'}));
await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
await p.goto('http://localhost:8899/slickchart.html');await p.waitForTimeout(2500);
const r=await p.evaluate(async()=>{
  localStorage.removeItem('scsetup_skipped');localStorage.removeItem('scsetup_cashonly');
  _sqPayState={connected:false,oauth:false};_sqPayStateAt=Date.now();
  nav('data-setup');await new Promise(r=>setTimeout(r,300));
  const q=s=>document.querySelector(s);
  const out={};
  out.first=q('[data-setup-nextcard]')&&q('[data-setup-nextcard]').dataset.setupNextcard;
  out.hasSkip=!!q('[data-setup-skip="clients"]');
  // payments now comes after clients, services, hours and booking (2026-12-22): skip those four to reach it
  ['clients','services','hours','booking','site'].forEach(id=>{const b=q('[data-setup-skip="'+id+'"]');if(b)b.click();});
  out.reached=q('[data-setup-nextcard]')&&q('[data-setup-nextcard]').dataset.setupNextcard;
  const total=_setupSteps().filter(s=>!s.done).length;
  q('[data-setup-skip="pay"]').click();await new Promise(r=>setTimeout(r,200));
  out.afterPay=q('[data-setup-nextcard]')&&q('[data-setup-nextcard]').dataset.setupNextcard;
  out.payTodo=!!q('[data-setup-step="pay"] [data-setup-todo]');
  out.payDone=q('[data-setup-step="pay"]').dataset.done;
  out.count=q('[data-setup-count]').textContent;
  // tapping the skipped pay row brings payments back
  q('[data-setup-step="pay"]').click();await new Promise(r=>setTimeout(r,300));
  out.backToPay=q('[data-setup-nextcard]')&&q('[data-setup-nextcard]').dataset.setupNextcard;
  // skip everything
  let guard=0;while(q('[data-setup-skip]')&&guard++<20){q('[data-setup-skip]').click();await new Promise(r=>setTimeout(r,120));}
  out.note=q('[data-setup-skipped-note]')&&q('[data-setup-skipped-note]').textContent;
  out.title=document.querySelector('#scr, #S, .scr')?'' :'';
  out.allSet=/all set up/.test(document.body.innerText);
  out.todoTags=document.querySelectorAll('[data-setup-todo]').length;out.total=total;
  out.home=(function(){try{return _gettingStartedHTML().includes('data-gs-step');}catch(e){return 'err '+e.message;}})();
  return out;
});
console.log(width,JSON.stringify(r));
ok(r.first==='clients'&&r.hasSkip,'Bring your clients over is first and has Skip for now');
ok(r.reached==='pay','skipping the quick steps reaches payments ('+r.reached+')');
ok(r.afterPay&&r.afterPay!=='pay','skip moves on to '+r.afterPay);
ok(r.payTodo&&r.payDone==='0','payments still un-ticked and marked Still to do');
ok(r.backToPay==='pay','tapping payments row opens it again');
ok(!r.allSet&&r.note&&/still to finish/.test(r.note),'all skipped: not "all set up", says what is left');
ok(r.todoTags===r.total,'every skipped step tagged ('+r.todoTags+'/'+r.total+')');
ok(r.home===true,'Home card still lists the steps');
}
await b.close();console.log(fail?'FAILED':'ALL PASS');process.exit(fail?1:0);
