// Regression (2026-12-20, Jaimie, iPhone app): a logo picked in Branding never showed.
// The file input was never put in the page, which iPhone WebKit can throw away before change fires.
// Checks every picker that used a detached input now attaches it, and the logo path saves the picture.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const {chromium,webkit}=pw;
const engine=process.env.SC_ENGINE==='webkit'?webkit:chromium;
const b=await engine.launch(engine===chromium?{executablePath:'/opt/pw-browsers/chromium-1194/chrome-linux/chrome'}:{});
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
for(const vp of [{width:390,height:844},{width:1280,height:900}]){
  const p=await b.newPage({viewport:vp});
  await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
  await p.goto('http://localhost:8899/slickchart.html');
  await p.waitForFunction(()=>typeof _pickLogo==='function');
  await p.evaluate(()=>{const l=document.getElementById('login-screen');if(l)l.remove();});
  // Each picker: the input must be IN the document when it is clicked.
  const res=await p.evaluate(()=>{
    const out={};const orig=HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click=function(){if(this.type==='file')out.last=document.body.contains(this);};
    const tries={logo:()=>_pickLogo(()=>{}),images:()=>_pickImages(()=>{}),shot:()=>{try{_cancelShots=[];}catch(e){}_cancelAddShot();},guide:()=>_pickGuideFile()};
    for(const k in tries){out.last=null;try{tries[k]();}catch(e){out[k+'_err']=String(e);}out[k]=out.last;}
    HTMLInputElement.prototype.click=orig;
    document.querySelectorAll('input[type=file]:not(#global-cam-input)').forEach(i=>i.remove());
    return out;});
  for(const k of ['logo','images','shot','guide'])ok(res[k]===true,`${vp.width}px ${k} picker input is in the page when opened ${res[k+'_err']||''}`);
  ok(await p.evaluate(()=>{let a=null;const o=HTMLInputElement.prototype.click;HTMLInputElement.prototype.click=function(){a=this.accept;};_pickLogo(()=>{});HTMLInputElement.prototype.click=o;document.querySelectorAll('input[type=file]:not(#global-cam-input)').forEach(i=>i.remove());return a==='image/*';}),`${vp.width}px logo picker accepts any picture (iPhone photo library)`);
  // The logo path end to end: pick a PNG, it is saved to brandColors and shown in Branding.
  await p.evaluate(()=>{try{nav('business-branding');}catch(e){}});
  const [fc]=await Promise.all([p.waitForEvent('filechooser'),p.evaluate(()=>_uploadLogo())]);
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
  await fc.setFiles({name:'logo.png',mimeType:'image/png',buffer:png});
  await p.waitForFunction(()=>!!(brandColors&&brandColors.logoDataUrl),null,{timeout:5000}).catch(()=>{});
  await p.waitForTimeout(200);
  const st=await p.evaluate(()=>({has:!!brandColors.logoDataUrl,shown:!!document.querySelector('img[alt="Your logo"]'),left:document.querySelectorAll('input[type=file]:not(#global-cam-input)').length}));
  ok(st.has,`${vp.width}px logo saved after picking`);ok(st.shown,`${vp.width}px logo shows in Branding`);
  ok(st.left===0,`${vp.width}px picker removed from the page after it answered (left ${st.left})`);
  await p.close();
}
await b.close();console.log(fail?`${fail} FAILED`:'ALL PASS');process.exit(fail?1:0);
