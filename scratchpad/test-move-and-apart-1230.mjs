// 2026-12-30 Jaimie: (1) homecare drag on iPhone inconsistent, "an alternative way to move steps";
// tapping the grip now opens "Move to". (2) family members sharing contact shown as duplicates:
// "Not the same person". Chromium and WebKit, 390 and 1280. Run from slickchart-vercel with :8899 up.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const eng=process.env.SC_ENGINE==='webkit'?pw.webkit:pw.chromium;
const b=await eng.launch(process.env.SC_ENGINE==='webkit'?{}:{executablePath:'/opt/pw-browsers/chromium'});
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
for(const width of [390,1280]){
  const ctx=await b.newContext({viewport:{width,height:900},hasTouch:width===390});
  const p=await ctx.newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
  await p.goto('http://localhost:8899/slickchart.html');await p.waitForTimeout(2500);
  await p.evaluate(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));
    try{const ls=document.getElementById('login-screen');if(ls)ls.remove();}catch(e){}
    Object.keys(CL).forEach(k=>delete CL[k]);
    CL.c1={id:'c1',name:'Dana Lee',email:'fam@x.com',phone:'5551234567'};
    CL.c2={id:'c2',name:'Mia Lee',email:'fam@x.com',phone:'5551234567'};
    CL.c3={id:'c3',name:'Ann Park',email:'ann@x.com',phone:'5559990000'};
    localStorage.removeItem('sc_not_dupes');
    const t=getClientHomecare('c3');t.length=0;t.push('Cleanser','Toner','Serum','SPF');
    _clientTab='homecare';_clientTabFor='c3';nav('client','c3');await w(400);});
  // (1) tap grip of "SPF" -> Move to sheet -> tap 2
  const grips=p.locator('[data-sort="homecare"] [data-sort-grip]');
  ok(await grips.count()===4, width+': four grips on the routine');
  const gb=await grips.nth(3).boundingBox();
  ok(gb&&gb.width>=30&&gb.height>=36, width+': grip is a finger-sized target ('+(gb&&Math.round(gb.width))+'x'+(gb&&Math.round(gb.height))+')');
  await grips.nth(3).click();await p.waitForTimeout(250);
  const sheet=await p.evaluate(()=>{const o=document.getElementById('sort-move');return o?{txt:o.innerText,n:o.querySelectorAll('[data-sort-to]').length,cur:o.querySelector('[aria-current]')&&o.querySelector('[aria-current]').getAttribute('data-sort-to')}:null;});
  ok(sheet&&sheet.n===4&&/Tap where SPF should go/.test(sheet.txt)&&sheet.cur==='3', width+': tap opens Move to with every step and marks where SPF is now');
  await p.locator('#sort-move [data-sort-to="1"]').click();await p.waitForTimeout(400);
  const order=await p.evaluate(()=>getClientHomecare('c3').join(','));
  ok(order==='Cleanser,SPF,Toner,Serum', width+': SPF moved to number 2 ('+order+')');
  ok(await p.evaluate(()=>!document.getElementById('sort-move')), width+': sheet closes');
  const shown=await p.evaluate(()=>[...document.querySelectorAll('[data-sort="homecare"] input')].map(i=>i.value).join(','));
  ok(shown==='Cleanser,SPF,Toner,Serum', width+': screen shows the new order');
  // a drag still works and does not also open the sheet
  const g0=await p.locator('[data-sort="homecare"] [data-sort-grip]').nth(0).boundingBox();
  const g2=await p.locator('[data-sort="homecare"] [data-sort-grip]').nth(2).boundingBox();
  await p.mouse.move(g0.x+g0.width/2,g0.y+g0.height/2);await p.mouse.down();
  for(let i=1;i<=10;i++){await p.mouse.move(g0.x+g0.width/2,g0.y+g0.height/2+(g2.y-g0.y+12)*i/10);await p.waitForTimeout(20);}
  await p.mouse.up();await p.waitForTimeout(400);
  const o2=await p.evaluate(()=>getClientHomecare('c3').join(','));
  ok(o2==='SPF,Toner,Cleanser,Serum', width+': drag still reorders ('+o2+')');
  ok(await p.evaluate(()=>!document.getElementById('sort-move')), width+': a drag does not open the Move to sheet');
  // keyboard: Enter on a grip opens the sheet too
  await p.waitForTimeout(600);await p.locator('[data-sort="homecare"] [data-sort-grip]').nth(1).focus();await p.keyboard.press('Enter');await p.waitForTimeout(200);
  ok(await p.evaluate(()=>!!document.getElementById('sort-move')), width+': keyboard Enter opens Move to');
  await p.evaluate(()=>{const o=document.getElementById('sort-move');if(o)o.remove();});
  // (2) duplicates
  await p.evaluate(()=>nav('merge-clients'));await p.waitForTimeout(300);
  const d1=await p.evaluate(()=>({groups:_findDuplicateGroups().length,btn:[...document.querySelectorAll('button')].some(b=>/Not the same person/.test(b.textContent))}));
  ok(d1.groups===1&&d1.btn, width+': Dana and Mia (same email and phone) show as a possible duplicate with Not the same person');
  await p.locator('button:has-text("Not the same person")').click();await p.waitForTimeout(400);
  const d2=await p.evaluate(()=>({groups:_findDuplicateGroups().length,kept:document.getElementById('S').innerText,store:localStorage.getItem('sc_not_dupes')}));
  ok(d2.groups===0, width+': they no longer show as duplicates');
  ok(/Kept apart/i.test(d2.kept)&&/Dana Lee and Mia Lee/.test(d2.kept), width+': listed under Kept apart');
  ok(/"c1\+c2":\d+/.test(d2.store), width+': saved as a dated decision');
  // a device that has not seen it: merge keeps it (tomb obj, newer wins)
  const m=await p.evaluate(()=>{const loc=localStorage.getItem('sc_not_dupes');const a=_mergeTombstone('sc_not_dupes','{}',loc);const b2=_mergeTombstone('sc_not_dupes',loc,'{}');const same=_mergeTombstone('sc_not_dupes',loc,loc);return {a,b2,same,loc};});
  ok(m.a===m.loc&&JSON.parse(m.b2)['c1+c2']>0&&m.same===m.loc, width+': merges across devices and settles (merge(X,X)=X)');
  // Show again
  await p.locator('button:has-text("Show again")').click();await p.waitForTimeout(300);
  const d3=await p.evaluate(()=>({groups:_findDuplicateGroups().length,v:JSON.parse(localStorage.getItem('sc_not_dupes'))['c1+c2']}));
  ok(d3.groups===1&&d3.v<0, width+': Show again brings the pair back as a duplicate');
  const m2=await p.evaluate(()=>{const now=localStorage.getItem('sc_not_dupes');const older=JSON.stringify({'c1+c2':1});return JSON.parse(_mergeTombstone('sc_not_dupes',older,now))['c1+c2'];});
  ok(m2<0, width+': an older "kept apart" on another device does not undo Show again');
  ok(await p.evaluate(()=>document.getElementById('S').scrollWidth<=document.getElementById('S').clientWidth+1), width+': no overflow');
  ok(!errs.length, width+': no page errors '+errs.join('|'));
  await ctx.close();
}
await b.close();console.log(fail?fail+' FAILED':'ALL PASS');process.exit(fail?1:0);
