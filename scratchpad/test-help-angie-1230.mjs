// Angie (2026-12-30): "Do my clients have to download the app to complete the forms?" and can she use only notes,
// intake forms and photos without offering services. Both now have a help answer that Find returns. Both engines.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const eng=process.env.SC_ENGINE==='webkit'?pw.webkit:pw.chromium;
const b=await eng.launch(process.env.SC_ENGINE==='webkit'?{}:{executablePath:'/opt/pw-browsers/chromium'});
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
const p=await (await b.newContext({viewport:{width:390,height:800}})).newPage();
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
await p.goto('http://localhost:8899/slickchart.html');await p.waitForTimeout(2500);
const r=await p.evaluate(()=>{const q=s=>(_findMatches(s).help||[]).map(a=>a.id);return {
  a:q('do my clients have to download the app to complete the forms'),b:q('download app'),
  c:q('only client notes intake forms and pictures without offering services'),d:q('just charting no booking'),
  skip:/Skip for now/.test(_helpList().find(x=>x.id==='start-charting-only').body)};});
ok(r.a.includes('cl-no-download')&&r.b.includes('cl-no-download'),'download question finds the answer ('+r.a+')');
ok(r.c.includes('start-charting-only')&&r.d.includes('start-charting-only'),'notes-only question finds the answer ('+r.c+' / '+r.d+')');
ok(r.skip,'answer names the real Skip for now button');
ok(!errs.length,'no page errors '+errs.join('|'));
await b.close();console.log(fail?fail+' FAILED':'ALL PASS');process.exit(fail?1:0);
