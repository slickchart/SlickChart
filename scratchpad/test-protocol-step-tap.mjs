// Tapping a protocol step opens the editor with that step's box focused (2026-12-19 rage taps on step text).
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const {chromium,webkit}=pw;const W=process.env.SC_ENGINE==='webkit';
const b=await (W?webkit:chromium).launch(W?{}:{executablePath:'/opt/pw-browsers/chromium-1194/chrome-linux/chrome'});
let fail=0;const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m);if(!c)fail++;};
for(const width of [390,1280]){
  const p=await b.newPage({viewport:{width,height:844}});await p.route('**/api/**',r=>r.fulfill({status:200,body:'{}'}));
  await p.goto('http://localhost:8899/slickchart.html');await p.waitForTimeout(1500);
  const id=await p.evaluate(()=>{document.getElementById('login-screen')?.remove();const pr=protocols.find(x=>x.steps&&x.steps.length>=3);nav('protocol-detail',pr.id);return pr.id;});
  await p.waitForTimeout(300);
  ok(await p.locator('[data-proto-step]').count()>=3,width+': steps show');
  await p.click('[data-proto-step="2"]');await p.waitForTimeout(400);
  ok(await p.evaluate(()=>_navCur.screen==='edit-protocol'),width+': tapping a step opens the editor');
  ok(await p.evaluate(()=>{const a=document.activeElement;const all=[...document.querySelectorAll('input[placeholder="Step name"]')];return all.indexOf(a)===2;}),width+': that step is focused');
  await p.close();
}
await b.close();console.log(fail?'FAILED '+fail:'PASS');process.exit(fail?1:0);
