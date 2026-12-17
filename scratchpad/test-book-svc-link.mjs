// Per-service booking link (Christa 2026-12-16): the copy button builds /book/<slug>?book=1&svc=<name>.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const {chromium}=pw;
const b=await pw.chromium.launch({executablePath:'/opt/pw-browsers/chromium-1194/chrome-linux/chrome'});
const ctx=await b.newContext();
const p=await ctx.newPage();
await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
await p.goto('http://localhost:8899/slickchart.html');await p.waitForTimeout(2500);
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
const r=await p.evaluate(async()=>{
  _consultSlug='glow-studio';
  const u=_bookSvcUrl('Brow Lamination & Tint');
  let copied=null,toast='';
  try{Object.defineProperty(navigator,'clipboard',{value:{writeText:t=>{copied=t;return Promise.resolve();}},configurable:true});}catch(e){}
  window.proToast=m=>{toast=m;};
  const svcs=_bookServices();
  if(svcs.length){_bookSvcLink(0);await new Promise(r=>setTimeout(r,50));}
  _consultSlug='';const none=_bookSvcUrl('X');
  return {u,copied,toast,first:svcs[0]&&svcs[0].name,none};
});
ok(/\/book\/glow-studio\?book=1&svc=Brow%20Lamination%20%26%20Tint$/.test(r.u),'service URL '+r.u);
ok(r.none==='','no link without a booking page');
if(r.first){ok(r.copied&&r.copied.endsWith('svc='+encodeURIComponent(r.first)),'copy button copies '+r.copied);ok(/copied/.test(r.toast),'toast: '+r.toast);}
else console.log('note: no default services to click');
await b.close();console.log(fail?'FAILED':'ALL PASS');process.exit(fail?1:0);
