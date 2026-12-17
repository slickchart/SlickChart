// Reorder booking services (Christa 2026-12-16; drag grip since 2026-12-17, _bookSvcMove stays as the one-step move).
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const b=await pw.chromium.launch({executablePath:'/opt/pw-browsers/chromium-1194/chrome-linux/chrome'});
const p=await (await b.newContext()).newPage();
await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
await p.goto('http://localhost:8899/slickchart.html');await p.waitForTimeout(2500);
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
const r=await p.evaluate(async()=>{
  bookCfg.services=[{name:'Facial',mins:60,adds:[{name:'Mask',price:10}]},{name:'Peel',mins:45},{name:'Brows',mins:30}];saveBookCfg();
  _consultSlug='glow';bookCfg.on=true;try{renderBookingLink();}catch(e){}await new Promise(r=>setTimeout(r,400));try{renderBookingLink();}catch(e){}
  const ups=document.querySelectorAll('[data-sort="booksvc"] [data-sort-grip]').length;
  _bookSvcMove(2,-1);const a=bookCfg.services.map(s=>s.name).join(',');
  _bookSvcMove(0,-1);const b2=bookCfg.services.map(s=>s.name).join(',');
  _bookSvcMove(2,1);const c=bookCfg.services.map(s=>s.name).join(',');
  _bookSvcMove(0,1);const d=bookCfg.services.map(s=>s.name).join(',');
  const kept=bookCfg.services.find(s=>s.name==='Facial');
  const stored=JSON.parse(localStorage.getItem('sc_booking_page')||'null');
  return {ups,a,b2,c,d,adds:kept.adds&&kept.adds.length,mins:kept.mins,stored:stored&&stored.services&&stored.services.map(s=>s.name).join(',')};
});
ok(r.ups===3,'a drag grip for each service ('+r.ups+')');
ok(r.a==='Facial,Brows,Peel','move up: '+r.a);
ok(r.b2===r.a,'top item cannot go higher');
ok(r.c===r.a,'bottom item cannot go lower');
ok(r.d==='Brows,Facial,Peel','move down: '+r.d);
ok(r.adds===1&&r.mins===60,'add-ons and time kept');
ok(r.stored==='Brows,Facial,Peel','saved order '+r.stored);
await b.close();console.log(fail?'FAILED':'ALL PASS');process.exit(fail?1:0);
