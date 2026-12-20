// Build invoice with no client chosen (2026-12-20, real provider on iPhone: tapped a button, saw
// "Pick a client first." twice and left; the Client box was at the top, off screen). Every invoice button
// now opens the client list for her; picking one clears the message. With no clients at all, it says how
// to add one instead of opening an empty list.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const E=process.env.PW_ENGINE||'chromium';const PORT=process.env.PORT||8900;
const b=E==='webkit'?await pw.webkit.launch():await pw.chromium.launch();
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  ok   ':'  FAIL ')+m);};
const boot=async(vp,touch)=>{const ctx=await b.newContext({viewport:vp,serviceWorkers:'block',hasTouch:touch});const p=await ctx.newPage();
 const errs=[];p.on('pageerror',e=>errs.push(String(e)));
 await p.addInitScript(()=>{localStorage.setItem('sc_token','eyJ1IjoicHJvdl9hc2gifQ.sig');localStorage.setItem('sc_onboarded','1');localStorage.setItem('sc_cloud_seeded','1');});
 await p.route('**/api/**',r=>{const u=r.request().url();r.fulfill({status:200,contentType:'application/json',body:u.includes('cloud-status')?'{"enabled":true}':u.includes('/api/store')?'{"data":{}}':u.includes('/api/square/connection')?'{"connected":true,"oauth":true}':'{"ok":true,"data":{},"clients":[],"events":[],"items":[]}'})});
 await p.route(/^(?!http:\/\/localhost:\d+).*/,r=>r.abort());
 await p.goto(`http://localhost:${PORT}/slickchart.html`);await p.waitForTimeout(2200);return {ctx,p,errs};};
const tap=async(p,label)=>{await p.evaluate(l=>{const bt=[...document.querySelectorAll('button')].find(x=>x.offsetParent&&x.textContent.trim()===l);bt.click();},label);await p.waitForTimeout(700);
 return p.evaluate(()=>({m:(document.getElementById('co-result')||{}).textContent||'',sheet:!!document.getElementById('bi-client-sheet')}));};
for (const [n,vp] of [['phone',{width:390,height:844}],['mac',{width:1440,height:900}]]){
 const {ctx,p,errs}=await boot(vp,n==='phone');
 await p.evaluate(()=>{CL['c1']={id:'c1',name:'Pat Lane',email:'pat@ex.com',squareId:'SQ1'};nav('build-invoice');_coItems.push({name:'Facial',price:'80',qty:1});_coRenderItems();});await p.waitForTimeout(400);
 for (const l of ['Send invoice via Square','Charge card on file','Text a payment link','Save as unpaid (mark paid later)']){
  await p.evaluate(()=>{_biClient='';const s=document.getElementById('bi-client-sheet');if(s)s.remove();});
  const r=await tap(p,l);ok(/Pick a client first/.test(r.m)&&r.sheet,`${n}: ${l} with no client opens the client list (${JSON.stringify(r)})`);}
 const r2=await p.evaluate(async()=>{const row=[...document.querySelectorAll('#bi-client-list div')].find(d=>/Pat Lane/.test(d.textContent));row.click();await new Promise(r=>setTimeout(r,200));
  return {sheet:!!document.getElementById('bi-client-sheet'),label:document.getElementById('bi-client-label').textContent,m:document.getElementById('co-result').textContent};});
 ok(!r2.sheet&&r2.label==='Pat Lane'&&!/Pick a client/.test(r2.m),`${n}: picking Pat closes the list, shows her name, clears the message (${JSON.stringify(r2)})`);
 ok(!errs.length,`${n}: no page errors ${errs.slice(0,2).join(' | ')}`);
 await ctx.close();}
{const {ctx,p,errs}=await boot({width:390,height:844},true);
 await p.evaluate(()=>{Object.keys(CL).forEach(k=>delete CL[k]);nav('build-invoice');});await p.waitForTimeout(400);
 const r=await tap(p,'Send invoice via Square');
 ok(/no clients yet/i.test(r.m)&&/Clients tab/.test(r.m)&&!r.sheet,`no clients: says how to add one, no empty list (${JSON.stringify(r)})`);
 ok(!errs.length,'no clients: no page errors');await ctx.close();}
await b.close();console.log(`${E} test-invoice-pick-client: ${pass}/${pass+fail} passed`);process.exit(fail?1:0);
