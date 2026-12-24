// Board B2 (2026-12-24): the past-due banner is logged once a day per device ('billing-banner'),
// and a tap on its button is logged ('billing-banner-tap'), so card-failure cancels can be read
// against "did she ever see it". A paying provider logs nothing.
//   PW_ENGINE=webkit|chromium node scratchpad/test-billing-banner-log.mjs
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENGINE = process.env.PW_ENGINE || 'chromium';
const browser = await pw[ENGINE].launch(ENGINE==='chromium'?{executablePath:'/opt/pw-browsers/chromium-1194/chrome-linux/chrome'}:{});
let fails = 0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) fails++;};
async function run(status){
  const ctx = await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  const page = await ctx.newPage();
  await page.addInitScript(()=>{try{localStorage.setItem('sc_token','TESTTOKEN');localStorage.setItem('sc_onboarded','1');}catch(e){}});
  const sent=[];
  await page.route('**/api/**', r=>{ if(r.request().url().includes('/api/app-launch')) sent.push(r.request().postData()||''); r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"data":{},"clients":[],"events":[]}'});});
  await page.route('**/api/billing-status*', r=>r.fulfill({status:200,contentType:'application/json',
    body:JSON.stringify({ok:true, subscription: status?{status, plan_amount:1000}:null, payUrl:'https://invoice.stripe.com/i/acct_test/x', payLabel:'Update card'})}));
  await page.goto('http://localhost:8899/slickchart.html',{waitUntil:'load'});
  await page.waitForTimeout(2600);
  const r = await page.evaluate(async ()=>{
    window._alOn=()=>true;
    await _checkBillingBanner(); await _checkBillingBanner(); await _checkBillingBanner();
    const b=document.querySelector('#billing-banner a,#billing-banner button');
    if(b){ b.addEventListener('click',e=>e.preventDefault()); b.click(); }
    const log=JSON.parse(localStorage.getItem('scnat_log')||'[]');
    return {shown:!!b, seen:log.filter(e=>e.e==='billing-banner').length, taps:log.filter(e=>e.e==='billing-banner-tap').length};
  });
  await ctx.close(); return r;
}
const due = await run('past_due');
ok(due.shown, 'banner shows for past_due');
ok(due.seen===1, 'logged once a day, not on every check (got '+due.seen+')');
ok(due.taps===1, 'tap on its button logged (got '+due.taps+')');
const paid = await run('active');
ok(!paid.shown && paid.seen===0 && paid.taps===0, 'paying provider: no banner, nothing logged');
await browser.close();
console.log(fails?'FAILED '+fails:'ALL PASS'); process.exit(fails?1:0);
