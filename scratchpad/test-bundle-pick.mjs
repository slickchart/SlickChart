// Add bundle: tapping the checkbox itself, or anywhere on the product row, picks the product
// (before 2026-12-17 the row's own onclick flipped it back, so a tap ON the box did nothing).
// Also: the controls found unnamed by the 12-17 screen-reader sweep now have names.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const W=process.env.ENGINE==='webkit'||process.env.PW_ENGINE==='webkit';
const b=await (W?pw.webkit:pw.chromium).launch(W?{}:{executablePath:'/opt/pw-browsers/chromium'});
const p=await (await b.newContext({serviceWorkers:'block',viewport:{width:390,height:800}})).newPage();
const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.dismiss().catch(()=>{}));
await p.goto('http://localhost:'+(process.env.PORT||8899)+'/slickchart-provider-demo.html',{waitUntil:'load'});await p.waitForTimeout(2500);
let fails=0;const check=(n,ok,x)=>{console.log((ok?'PASS ':'FAIL ')+n+(ok?'':' — '+JSON.stringify(x)));if(!ok)fails++;};
await p.evaluate(()=>nav('add-bundle'));await p.waitForTimeout(300);
const n=await p.locator('[id^=bn-prod-]').count();check('bundle shows products',n>=2,n);
await p.locator('#bn-prod-0').click();
check('tap on the box picks it',await p.locator('#bn-prod-0').isChecked());
await p.locator('label[for=bn-prod-1] div div').first().click();
check('tap on the product name picks it',await p.locator('#bn-prod-1').isChecked());
await p.locator('label[for=bn-prod-1] div div').first().click();
check('second tap on the name un-picks it',!(await p.locator('#bn-prod-1').isChecked()));
await p.locator('#bn-prod-0').click();
check('second tap on the box un-picks it',!(await p.locator('#bn-prod-0').isChecked()));
const nm=await p.locator('#bn-prod-0').evaluate(e=>e.labels&&e.labels[0]?e.labels[0].textContent.trim():'');
check('box has a name for screen readers',/\w/.test(nm),nm);
await p.evaluate(()=>nav('learn'));await p.waitForTimeout(300);
const ban=await p.evaluate(()=>[...document.querySelectorAll('.course-card div[onclick^="nav(\'course-detail\'"]')].map(e=>e.getAttribute('aria-label')));
check('course banners have names',ban.length>0&&ban.every(x=>x&&x.startsWith('Open ')),ban);
await p.evaluate(()=>nav('write-note','maya'));await p.waitForTimeout(300);
check('session date field has a name',await p.evaluate(()=>{const e=document.getElementById('wn-date');return !!e&&e.getAttribute('aria-label')==='Session date';}));
check('no page errors',!errs.length,errs);
console.log(fails?fails+' failed':'all passed');await b.close();process.exit(fails?1:0);
