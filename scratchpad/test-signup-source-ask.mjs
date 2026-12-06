// "How did you find SlickChart?" (Ashley chose this 2026-12-05): asked once, on Home, after the app
// opens, only when the server says this account still needs asking. One tap sends it; "Other" takes
// words; "Skip" is an answer; a failed send says so and asks again next time; never shown when the
// server says no. Phone and computer width. Pages are served from the repo
// files by the test itself: node scratchpad/test-signup-source-ask.mjs   (PW_ENGINE=webkit for Safari's engine)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs';
const DIR=new URL('../slickchart-vercel/',import.meta.url).pathname;
const TYPES={html:'text/html',js:'application/javascript',css:'text/css',json:'application/json',woff2:'font/woff2',png:'image/png',svg:'image/svg+xml'};
const E=process.env.PW_ENGINE||'chromium';
const b=E==='webkit'?await pw.webkit.launch():await pw.chromium.launch();
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  ok   ':'  FAIL ')+m);};
async function open(ctx,{ask,postStatus=200}){
  const p=await ctx.newPage();const posts=[];let gets=0;
  await p.route('**/api/**',r=>{const u=r.request().url();
    if(u.includes('/api/signup-source')){
      if(r.request().method()==='POST'){posts.push(JSON.parse(r.request().postData()||'{}'));return r.fulfill({status:postStatus,contentType:'application/json',body:postStatus===200?'{"ok":true}':'{"error":"x"}'});}
      gets++;return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ask})});}
    r.fulfill({status:200,contentType:'application/json',body:u.includes('cloud-status')?'{"enabled":true}':u.includes('/api/store')?'{"data":{}}':'{"ok":true,"data":{},"clients":[],"events":[],"items":[]}'});});
  await p.route(/^(?!https:\/\/sc\.test\/).*/,r=>r.abort());
  await p.route(/^https:\/\/sc\.test\/(?!api\/).*/,r=>{const f=DIR+decodeURIComponent(new URL(r.request().url()).pathname.slice(1));
    try{const buf=fs.readFileSync(f);return r.fulfill({status:200,contentType:TYPES[f.split('.').pop()]||'application/octet-stream',body:buf});}catch(e){return r.fulfill({status:404,body:''});}});
  await p.goto('https://sc.test/slickchart.html');
  await p.evaluate(()=>{window.__toasts=[];const o=window.proToast;window.proToast=function(m){window.__toasts.push(String(m));try{o.apply(this,arguments)}catch(e){}};});
  return {p,posts,gets:()=>gets};
}
const sheet=p=>p.$('#src-sheet');
async function waitSheet(p,ms=11000){try{await p.waitForSelector('#src-sheet',{timeout:ms});return true;}catch(e){return false;}}
for(const [label,vp] of [['phone',{width:390,height:844}],['computer',{width:1280,height:900}]]){
  const mk=async()=>{const c=await b.newContext({viewport:vp,serviceWorkers:'block'});await c.addInitScript(()=>{if(!localStorage.getItem('sc_token')){localStorage.setItem('sc_token','eyJ1IjoicHJvdl9hc2gifQ.sig');localStorage.setItem('sc_onboarded','1');localStorage.setItem('sc_cloud_seeded','1');localStorage.setItem('sc_login_email','pro@example.com');}});return c;};
  // 1. one tap
  let ctx=await mk();let {p,posts,gets}=await open(ctx,{ask:true});
  ok(await waitSheet(p),`${label}: asked on Home after opening`);
  await p.click('#src-sheet [data-src="instagram"]');await p.waitForTimeout(500);
  ok(posts.length===1&&posts[0].answer==='instagram',`${label}: one tap sends "instagram" (${JSON.stringify(posts)})`);
  ok(!(await sheet(p)),`${label}: sheet closes after the tap`);
  ok((await p.evaluate(()=>window.__toasts)).some(t=>/thank/i.test(t)),`${label}: says thank you`);
  const g1=gets();await p.reload();await p.waitForTimeout(9000);
  ok(!(await sheet(p))&&gets()===g1,`${label}: never asked again on this device after answering`);
  await ctx.close();
  // 2. server says no
  ctx=await mk();({p,posts}=await open(ctx,{ask:false}));
  ok(!(await waitSheet(p,9500)),`${label}: not shown when the server says this account was asked`);
  await ctx.close();
  // 3. other
  ctx=await mk();({p,posts}=await open(ctx,{ask:true}));await waitSheet(p);
  await p.click('#src-sheet [data-src="other"]');ok(posts.length===0,`${label}: "Other" waits for her words`);
  await p.fill('#src-other-txt','a podcast');await p.click('#src-other button');await p.waitForTimeout(500);
  ok(posts.length===1&&posts[0].answer==='other'&&posts[0].other==='a podcast',`${label}: "Other" sends her words (${JSON.stringify(posts)})`);
  await ctx.close();
  // 4. skip
  ctx=await mk();({p,posts}=await open(ctx,{ask:true}));await waitSheet(p);
  await p.click('#src-sheet button:has-text("Skip")');await p.waitForTimeout(500);
  ok(posts.length===1&&posts[0].answer==='skip'&&!(await sheet(p)),`${label}: Skip is recorded so she is not asked again`);
  await ctx.close();
  // 5. failed send
  ctx=await mk();({p,posts}=await open(ctx,{ask:true,postStatus:500}));await waitSheet(p);
  await p.click('#src-sheet [data-src="google"]');await p.waitForTimeout(500);
  const t=await p.evaluate(()=>window.__toasts);const done=await p.evaluate(()=>localStorage.getItem('slick_src_done'));
  ok(t.some(x=>/couldn.t send/i.test(x))&&!t.some(x=>/thank/i.test(x))&&!done,`${label}: a failed send says so and asks again later`);
  await ctx.close();
}
await b.close();console.log(`${E} test-signup-source-ask: ${pass}/${pass+fail} passed`);process.exit(fail?1:0);
