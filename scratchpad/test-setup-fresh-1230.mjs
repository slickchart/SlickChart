// 2026-12-30 brief: 4 of 12 new providers stopped at "Bring your clients over". One starting fresh had no way to
// finish it. "Paper, or nowhere yet" now has "I'm starting fresh. Next step". Chromium and WebKit, 390 and 1280.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const eng=process.env.SC_ENGINE==='webkit'?pw.webkit:pw.chromium;
const b=await eng.launch(process.env.SC_ENGINE==='webkit'?{}:{executablePath:'/opt/pw-browsers/chromium'});
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
for(const width of [390,1280]){
  const p=await (await b.newContext({viewport:{width,height:900}})).newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
  await p.goto('http://localhost:8899/slickchart.html');await p.waitForTimeout(2500);
  const r=await p.evaluate(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));const o={};
    Object.keys(CL).forEach(k=>delete CL[k]);localStorage.removeItem('scsetup_noclients');
    const st=()=>_setupSteps().find(x=>x.id==='clients');
    o.before=st().done;
    _setupCliSrc='paper';nav('setup-clients');await w(300);
    const btn=document.querySelector('[data-cli-go="fresh"]');o.btn=!!btn;o.add=!!document.querySelector('[data-cli-go="add"]');
    btn.click();await w(300);
    o.screen=_navCur&&_navCur.screen;o.after=st().done;o.line=st().s;
    _setupCliSrc='other';nav('setup-clients');await w(200);o.noFreshElse=!document.querySelector('[data-cli-go="fresh"]');
    o.ov=document.getElementById('S').scrollWidth>document.getElementById('S').clientWidth+1;
    return o;});
  ok(r.before===false, width+': step open for a brand-new account');
  ok(r.btn&&r.add, width+': "Paper, or nowhere yet" shows Add a client and the starting-fresh button');
  ok(r.screen==='data-setup'&&r.after===true, width+': starting fresh ticks the step and goes back to the checklist');
  ok(/as they come in/.test(r.line), width+': step says she will add clients as they come in');
  ok(r.noFreshElse, width+': the button shows only on the paper path');
  ok(!r.ov, width+': no overflow');
  ok(!errs.length, width+': no page errors '+errs.join('|'));
}
await b.close();console.log(fail?fail+' FAILED':'ALL PASS');process.exit(fail?1:0);
