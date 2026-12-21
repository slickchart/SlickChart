// 2026-12-21 (Jaimie, iPhone): she tapped Upload your logo again and again and nothing happened, and
// nothing reached the launch log, so the hourly watch never saw it. Every file picker now logs pick-open
// and what came back: pick-got, pick-cancel, or pick-none (nothing at all). Checks all three, for the
// logo picker and for an in-page picker (Photos), at phone and computer width.
//   (cd slickchart-vercel && python3 -m http.server 8899) & node scratchpad/test-picker-logged.mjs
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const {chromium,webkit}=pw;
const engine=process.env.SC_ENGINE==='webkit'||process.env.ENGINE==='webkit'?webkit:chromium;
const b=await engine.launch(engine===chromium?{executablePath:process.env.CHROME||'/opt/pw-browsers/chromium-1194/chrome-linux/chrome'}:{});
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
for(const vp of [{width:390,height:844},{width:1280,height:900}]){
  const p=await b.newPage({viewport:vp});const errs=[];p.on('pageerror',e=>errs.push(String(e)));
  const sent=[];
  // WebKit does not hand keepalive requests to page.route, so watch every request leave instead.
  p.on('request',q=>{if(q.url().includes('/api/app-launch'))sent.push(q.postData()||'');});
  await p.route('**/api/**',r=>{r.fulfill({status:200,contentType:'application/json',body:'{}'});});
  await p.addInitScript(()=>{try{localStorage.setItem('sc_token','T');localStorage.setItem('sc_onboarded','1');}catch(e){}});
  await p.goto('http://localhost:8899/slickchart.html');
  await p.waitForFunction(()=>typeof _pickLogo==='function'&&typeof _pickWatch==='function');
  await p.waitForTimeout(1500);
  const log=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('scnat_log')||'[]').filter(e=>/^pick-/.test(e.e)).map(e=>e.e+':'+e.d));
  await p.evaluate(()=>{localStorage.setItem('scnat_log','[]');});
  const on=await p.evaluate(()=>typeof _alOn==='function'&&_alOn());
  ok(on,`${vp.width}px launch log is on here`);
  // 1. Files arrive.
  let [fc]=await Promise.all([p.waitForEvent('filechooser'),p.evaluate(()=>_pickLogo(()=>{}))]);
  await fc.setFiles({name:'logo.png',mimeType:'image/png',buffer:png});await p.waitForTimeout(300);
  let L=await log();ok(L.join()==='pick-open:logo,pick-got:logo 1',`${vp.width}px logo picked: open then got (${L})`);
  // 2. Nothing comes back: picker opened, page regains focus, no change, no cancel.
  await p.evaluate(()=>{localStorage.setItem('scnat_log','[]');});
  [fc]=await Promise.all([p.waitForEvent('filechooser'),p.evaluate(()=>_pickLogo(()=>{}))]);
  await p.waitForTimeout(600);await p.evaluate(()=>window.dispatchEvent(new Event('focus')));await p.waitForTimeout(3000);
  L=await log();ok(L.join()==='pick-open:logo,pick-none:logo',`${vp.width}px nothing came back: pick-none logged (${L})`);
  await p.waitForTimeout(500);ok(sent.some(x=>/pick-none/.test(x)),`${vp.width}px pick-none sent to the launch log right away (${sent.length} sends)`);
  // 3. She cancels.
  await p.evaluate(()=>{localStorage.setItem('scnat_log','[]');document.querySelectorAll('input[type=file][data-pick]').forEach(i=>i.remove());});
  await p.evaluate(()=>{_pickLogo(()=>{});const i=document.querySelector('input[type=file][data-pick="logo"]');i.dispatchEvent(new Event('cancel',{bubbles:true}));});
  await p.waitForTimeout(3200);await p.evaluate(()=>window.dispatchEvent(new Event('focus')));await p.waitForTimeout(3000);
  L=await log();ok(L.join()==='pick-open:logo,pick-cancel:logo',`${vp.width}px cancel: pick-cancel only, no pick-none after (${L})`);
  // 4. A picker written into a screen (not through _clickFileInput) is covered too.
  await p.evaluate(()=>{localStorage.setItem('scnat_log','[]');const i=document.createElement('input');i.type='file';i.id='photo-file-input';i.style.display='none';document.body.appendChild(i);});
  [fc]=await Promise.all([p.waitForEvent('filechooser'),p.evaluate(()=>document.getElementById('photo-file-input').click())]);
  await fc.setFiles({name:'a.png',mimeType:'image/png',buffer:png});await p.waitForTimeout(300);
  L=await log();ok(L.join()==='pick-open:photo,pick-got:photo 1',`${vp.width}px in-page picker logged by name (${L})`);
  // 5. The same input used twice logs twice.
  await p.evaluate(()=>{localStorage.setItem('scnat_log','[]');});
  [fc]=await Promise.all([p.waitForEvent('filechooser'),p.evaluate(()=>document.getElementById('photo-file-input').click())]);
  await fc.setFiles({name:'b.png',mimeType:'image/png',buffer:png});await p.waitForTimeout(300);
  L=await log();ok(L.join()==='pick-open:photo,pick-got:photo 1',`${vp.width}px reused picker logs again (${L})`);
  // The logo still saves end to end.
  await p.evaluate(()=>{try{nav('business-branding');}catch(e){}});
  [fc]=await Promise.all([p.waitForEvent('filechooser'),p.evaluate(()=>_uploadLogo())]);
  await fc.setFiles({name:'logo.png',mimeType:'image/png',buffer:png});
  await p.waitForFunction(()=>!!(brandColors&&brandColors.logoDataUrl),null,{timeout:5000}).catch(()=>{});
  ok(await p.evaluate(()=>!!brandColors.logoDataUrl),`${vp.width}px logo still saves`);
  ok(errs.length===0,`${vp.width}px no page errors ${errs.slice(0,2)}`);
  await p.close();
}
await b.close();console.log(fail?`${fail} FAILED`:'ALL PASS');process.exit(fail?1:0);
