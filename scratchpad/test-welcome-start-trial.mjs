// /welcome (2026-12-05): where Stripe returns a new provider after paying. It tells Meta "StartTrial"
// ONCE per checkout session (eventID = session id) with the plan price, then opens
// /slickchart?paid=<id>. Never sends anything else, never twice, never without the Pixel's consent
// check, and never holds her up when the Pixel is blocked or off. Pages are served from the repo by the
// test itself; Meta's script is a stub that reports every call.
// node scratchpad/test-welcome-start-trial.mjs   (PW_ENGINE=webkit for Safari's engine)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs';
const DIR=new URL('../slickchart-vercel/',import.meta.url).pathname;
const E=process.env.PW_ENGINE||'chromium';
const b=E==='webkit'?await pw.webkit.launch():await pw.chromium.launch();
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  ok   ':'  FAIL ')+m);};
const STUB=`(function(){var f=window.fbq;function send(a){var i=new Image();i.src='https://fb.test/tr?d='+encodeURIComponent(JSON.stringify(a));}
 f.callMethod=function(){send(Array.prototype.slice.call(arguments));};(f.queue||[]).forEach(function(a){send(Array.prototype.slice.call(a));});f.queue=[];})();`;
async function visit(ctx,url,{blockFb=false}={}){
  const p=await ctx.newPage();const fb=[];
  await p.route(/^https:\/\/fb\.test\/.*/,r=>{fb.push(JSON.parse(new URL(r.request().url()).searchParams.get('d')));r.fulfill({status:204,body:''});});
  await p.route(/^https:\/\/connect\.facebook\.net\/.*/,r=>blockFb?r.abort():r.fulfill({status:200,contentType:'application/javascript',body:STUB}));
  await p.route(/^https:\/\/sc\.test\/.*/,r=>{const u=new URL(r.request().url());let f=u.pathname.slice(1)||'index.html';if(!/\.[a-z0-9]+$/.test(f))f+='.html';
    if(f==='slickchart.html')return r.fulfill({status:200,contentType:'text/html',body:'<title>app</title>'});
    try{return r.fulfill({status:200,contentType:f.endsWith('.js')?'application/javascript':'text/html',body:fs.readFileSync(DIR+f)});}catch(e){return r.fulfill({status:404,body:''});}});
  const t0=Date.now();await p.goto(url);
  try{await p.waitForURL(/\/slickchart/,{timeout:4000});}catch(e){}
  const ms=Date.now()-t0;await p.waitForTimeout(300);
  return {p,fb,ms,url:p.url()};
}
const SID='cs_live_a1B2c3D4e5F6g7H8i9J0';
let ctx=await b.newContext();
let v=await visit(ctx,`https://sc.test/welcome?plan=m&paid=${SID}`);
const st=v.fb.filter(a=>a[0]==='track'&&a[1]==='StartTrial');
ok(st.length===1,`monthly: one StartTrial sent (${JSON.stringify(st)})`);
ok(st[0]&&st[0][2].value===17&&st[0][2].currency==='USD'&&st[0][3]&&st[0][3].eventID===SID,'monthly: $17 USD, eventID is the checkout session');
ok(st[0]&&Object.keys(st[0][2]).sort().join()==='currency,value','nothing about her is sent, only value and currency');
ok(v.url.endsWith('/slickchart?paid='+SID),`goes on to the app with the payment (${v.url})`);
ok(v.ms<2600,`never holds her up (${v.ms} ms)`);
v=await visit(ctx,`https://sc.test/welcome?plan=m&paid=${SID}`);
ok(!v.fb.some(a=>a[1]==='StartTrial'),'a reload of the same payment is not counted twice');
await ctx.close();
ctx=await b.newContext();
v=await visit(ctx,`https://sc.test/welcome?plan=y&paid=cs_live_ZZyyXXwwVVuu1234`);
const y=v.fb.find(a=>a[1]==='StartTrial');ok(y&&y[2].value===170,'yearly: $170');
v=await visit(ctx,`https://sc.test/welcome?plan=m&paid=not-a-session"><script>`);
ok(!v.fb.some(a=>a[1]==='StartTrial')&&/\/slickchart$/.test(v.url),`a bad or missing id: no event, straight to the app (${v.url})`);
await ctx.close();
ctx=await b.newContext();
v=await visit(ctx,`https://sc.test/welcome?plan=m&paid=${SID}`,{blockFb:true});
ok(v.url.endsWith('/slickchart?paid='+SID)&&v.ms<2600,`Meta blocked: still goes straight on (${v.ms} ms)`);
await ctx.close();
// Global Privacy Control: the Pixel stays off, she goes straight on.
ctx=await b.newContext();await ctx.addInitScript(()=>{try{Object.defineProperty(Navigator.prototype,'globalPrivacyControl',{get:()=>true});}catch(e){}});
v=await visit(ctx,`https://sc.test/welcome?plan=m&paid=${SID}`);
ok(v.fb.length===0&&v.url.endsWith('/slickchart?paid='+SID)&&v.ms<1200,`privacy signal on: nothing sent, no wait (${v.ms} ms)`);
await ctx.close();
await b.close();console.log(`${E} test-welcome-start-trial: ${pass}/${pass+fail} passed`);process.exit(fail?1:0);
