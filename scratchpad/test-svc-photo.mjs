// "Snap your price list" (2026-12-09, onboarding phase 2): a photo or PDF of her menu becomes services and
// prices after she reviews them. AI is stubbed; the parser, the review sheet and the save are real.
//   node scratchpad/test-svc-photo.mjs   (serve slickchart-vercel on :8899; ENGINE=webkit for Safari)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENGINE = process.env.ENGINE || 'chromium';
const browser = ENGINE==='webkit' ? await pw.webkit.launch() : await pw.chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)fails++;};
const errs=[];
const AI_TEXT = 'Here you go:\nS|Signature Facial|$95\nS|Dermaplaning add-on|25.00\nS|Brow Wax|from 18\nS|Lash Lift|\nS|signature facial|95\nnot a line\nS||40\nS|Back Facial|1,200';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
for (const width of [390,1280]) {
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width,height:844}}); const page = await ctx.newPage();
  page.on('pageerror',e=>errs.push(e.message));
  let aiBody=null;
  await page.addInitScript(()=>{localStorage.setItem('sc_token','T');localStorage.setItem('sc_onboarded','1');});
  await page.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"data":{},"clients":[],"events":[]}'}));
  await page.route('**/api/ai*',r=>{aiBody=JSON.parse(r.request().postData()||'{}');r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({enabled:true,content:[{type:'text',text:AI_TEXT}]})});});
  await page.goto('http://localhost:8899/slickchart.html',{waitUntil:'load'}); await page.waitForTimeout(2600);
  await page.evaluate(()=>{const l=document.getElementById('login-screen');if(l)l.remove();aiEnabled=true;nav('service-menu');});
  await page.waitForTimeout(300);
  const starter = await page.evaluate(()=>({n:_svcMenu.length,custom:_svcMenuIsCustom(),btn:!!document.querySelector('[data-svc-photo]')}));
  ok(starter.btn && starter.n>0 && !starter.custom, `${width}: "Snap your price list" on the services screen (starter menu of ${starter.n})`);
  await page.setInputFiles('#svc-photo-file',{name:'menu.png',mimeType:'image/png',buffer:PNG});
  await page.waitForSelector('#svc-photo-sheet',{timeout:8000}).catch(()=>{});
  const sheet = await page.evaluate(()=>({rows:[...document.querySelectorAll('[data-svc-photo-row]')].map(r=>r.textContent.replace(/\s+/g,' ').trim()),replace:!!document.getElementById('svc-photo-replace'),ov:document.getElementById('S').scrollWidth>document.getElementById('S').clientWidth+1}));
  ok(aiBody && aiBody.messages[0].content[0].type==='image' && /service menu/.test(aiBody.messages[0].content[1].text), `${width}: the photo goes to the AI as an image with the menu prompt`);
  ok(sheet.rows.length===5, `${width}: review lists 5 services, duplicate and blank lines dropped (${sheet.rows.join(' | ')})`);
  ok(sheet.rows.join("|")==="Signature Facial$95|Dermaplaning add-on$25|Brow Wax$18|Lash Lift$0|Back Facial$1200", `${width}: prices read: $ sign, "from", blank, thousands comma`);
  ok(sheet.replace, `${width}: offers to take off the starter services`);
  // untick Lash Lift, add
  await page.evaluate(()=>{document.querySelector('.svc-photo-pick[data-i="3"]').checked=false;});
  await page.click('[data-svc-photo-add]'); await page.waitForTimeout(300);
  const after = await page.evaluate(()=>({names:_svcMenu.map(s=>s.name+':'+s.price),custom:_svcMenuIsCustom(),stored:JSON.parse(localStorage.getItem('sc_service_menu')||'[]').length,ids:_svcMenu.every(s=>s.id&&s._ts),sheet:!!document.getElementById('svc-photo-sheet')}));
  ok(after.names.join(',')==='Signature Facial:95,Dermaplaning add-on:25,Brow Wax:18,Back Facial:1200', `${width}: starter services replaced by her 4 ticked ones (${after.names.join(',')})`);
  ok(after.custom && after.stored===4 && after.ids && !after.sheet, `${width}: saved, marked as her own menu, every row has an id, sheet closed`);
  // second time: nothing replaced, duplicates not ticked
  await page.setInputFiles('#svc-photo-file',{name:'menu.png',mimeType:'image/png',buffer:PNG});
  await page.waitForSelector('#svc-photo-sheet',{timeout:8000}).catch(()=>{});
  const again = await page.evaluate(()=>({replace:!!document.getElementById('svc-photo-replace'),ticked:[...document.querySelectorAll('.svc-photo-pick')].filter(b=>b.checked).length}));
  ok(!again.replace && again.ticked===1, `${width}: on her own menu, nothing is taken off and services she has are left unticked (${again.ticked} ticked)`);
  await page.click('[data-svc-photo-add]'); await page.waitForTimeout(300);
  ok(await page.evaluate(()=>_svcMenu.length===5), `${width}: adds only the new one`);
  // AI off
  const off = await page.evaluate(async()=>{aiEnabled=false;let t='';const o=proToast;proToast=(m)=>{t=m;};_svcPhotoPick();proToast=o;aiEnabled=true;return t;});
  ok(/Turn on AI features/.test(off), `${width}: with AI off it says where to turn it on`);
  ok(!sheet.ov, `${width}: no overflow`);
  await ctx.close();
}
ok(!errs.length,'no page errors'+(errs.length?': '+errs.slice(0,3).join(' | '):''));
await browser.close(); console.log(fails?`\n${fails} FAILED`:'\nALL PASS'); process.exit(fails?1:0);
