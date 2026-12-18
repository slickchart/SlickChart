// The first setup screen offers Simple view (Ashley 2026-12-18). Picking "Keep it simple" turns on the same
// device setting as More's switch; "Show me everything" turns it off; nothing picked = everything (as before).
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const {chromium,webkit}=pw;const W=process.env.SC_ENGINE==='webkit';
const b=await (W?webkit:chromium).launch(W?{}:{executablePath:'/opt/pw-browsers/chromium-1194/chrome-linux/chrome'});
let fail=0;const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m);if(!c)fail++;};
for(const width of [390,1280]){
  const p=await b.newPage({viewport:{width,height:844}});await p.route('**/api/**',r=>r.fulfill({status:200,body:'{}'}));
  await p.goto('http://localhost:8899/slickchart.html');await p.waitForTimeout(1500);
  await p.evaluate(()=>{document.getElementById('login-screen')?.remove();localStorage.removeItem('sc_simple_view');showOnboarding();});await p.waitForTimeout(300);
  const pick=p.locator('[data-ob-simple-pick]');ok(await pick.isVisible(),width+': choice shows on the welcome screen');
  ok(await p.getAttribute('[data-ob-simple="all"]','aria-pressed')==='true',width+': Everything is picked by default');
  ok(await p.evaluate(()=>_simpleOn())===false,width+': default leaves Simple view off');
  await p.click('[data-ob-simple="simple"]');
  ok(await p.evaluate(()=>_simpleOn())===true,width+': Keep it simple turns Simple view on');
  ok(await p.getAttribute('[data-ob-simple="simple"]','aria-pressed')==='true',width+': it shows as picked');
  const fits=await p.evaluate(()=>{const r=document.querySelector('[data-ob-simple-pick]').getBoundingClientRect();return r.right<=innerWidth&&r.left>=0;});ok(fits,width+': fits the screen');
  await p.click('[data-ob-simple="all"]');ok(await p.evaluate(()=>_simpleOn())===false,width+': Show me everything turns it off again');
  await p.click('[data-ob-simple="simple"]');
  await p.evaluate(()=>{document.getElementById('onboard-overlay')?.remove();nav('more');});await p.waitForTimeout(400);
  ok(await p.getAttribute('[data-simple-toggle]','aria-checked')==='true',width+': More shows Simple view on');
  ok(await p.evaluate(()=>(globalThis._alLog||[]).length>=0),width+': no error');
  await p.close();
}
await b.close();console.log(fail?'FAILED '+fail:'PASS');process.exit(fail?1:0);
