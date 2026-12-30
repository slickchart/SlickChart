// Regression (2026-12-29, new provider, iPhone app): on Business & Branding, typing a website and then
// picking a logo redrew the screen as Branding only, so the unsaved website (and an unsaved tagline)
// disappeared. The typing backup offered "Put it back". Picking or removing a logo must keep the
// combined screen and every box's typed text.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const {chromium,webkit}=pw;
const engine=process.env.SC_ENGINE==='webkit'?webkit:chromium;
const b=await engine.launch(engine===chromium?{executablePath:'/opt/pw-browsers/chromium-1194/chrome-linux/chrome'}:{});
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
for(const vp of [{width:390,height:844},{width:1440,height:900}]){
  const p=await b.newPage({viewport:vp});
  await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
  await p.goto('http://localhost:8899/slickchart.html');
  await p.waitForFunction(()=>typeof _uploadLogo==='function');
  await p.evaluate(()=>{const l=document.getElementById('login-screen');if(l)l.remove();nav('business-branding');});
  await p.fill('#bi-website','mystudio.com');
  await p.fill('#brand-tagline','Skin first');
  const [fc]=await Promise.all([p.waitForEvent('filechooser'),p.evaluate(()=>_uploadLogo())]);
  await fc.setFiles({name:'logo.png',mimeType:'image/png',buffer:png});
  await p.waitForFunction(()=>!!(brandColors&&brandColors.logoDataUrl),null,{timeout:5000}).catch(()=>{});
  await p.waitForTimeout(250);
  let st=await p.evaluate(()=>({web:(document.getElementById('bi-website')||{}).value,tag:(document.getElementById('brand-tagline')||{}).value,name:!!document.getElementById('bi-name'),title:document.getElementById('tt').textContent,logo:!!brandColors.logoDataUrl}));
  ok(st.logo,`${vp.width}px logo saved`);
  ok(st.name&&st.title==='Business & Branding',`${vp.width}px still the combined Business & Branding screen (title "${st.title}")`);
  ok(st.web==='mystudio.com',`${vp.width}px typed website kept after picking a logo (got "${st.web}")`);
  ok(st.tag==='Skin first',`${vp.width}px typed tagline kept after picking a logo (got "${st.tag}")`);
  // Remove the logo (confirm) keeps them too.
  await p.evaluate(()=>_removeLogo());
  await p.waitForTimeout(150);
  await p.evaluate(()=>{const m=document.getElementById('confirm-modal');const bt=m&&[...m.querySelectorAll('button')].find(x=>/Remove/.test(x.textContent));if(bt)bt.click();});
  await p.waitForTimeout(250);
  st=await p.evaluate(()=>({web:(document.getElementById('bi-website')||{}).value,logo:!!brandColors.logoDataUrl,name:!!document.getElementById('bi-name')}));
  ok(!st.logo&&st.name&&st.web==='mystudio.com',`${vp.width}px removing the logo keeps the screen and the typed website (logo ${st.logo}, web "${st.web}")`);
  // Leaving saves it.
  await p.evaluate(()=>nav('home'));await p.waitForTimeout(150);
  ok(await p.evaluate(()=>bizInfo.website==='mystudio.com'),`${vp.width}px leaving the screen saves the website`);
  // Branding opened on its own still redraws as Branding.
  await p.evaluate(()=>nav('branding'));await p.waitForTimeout(100);
  const alone=await p.evaluate(()=>!!document.getElementById('brand-tagline'));
  if(alone){
    const [fc2]=await Promise.all([p.waitForEvent('filechooser'),p.evaluate(()=>_uploadLogo())]);
    await fc2.setFiles({name:'logo.png',mimeType:'image/png',buffer:png});await p.waitForTimeout(300);
    ok(await p.evaluate(()=>!!document.getElementById('brand-tagline')&&!document.getElementById('bi-name')),`${vp.width}px Branding alone still redraws as Branding`);
  }
  await p.close();
}
await b.close();console.log(fail?`${fail} FAILED`:'ALL PASS');process.exit(fail?1:0);
