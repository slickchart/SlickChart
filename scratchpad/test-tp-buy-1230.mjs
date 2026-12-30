// 2026-12-30 Jaimie: Buy now on a recommended package through HER Square package link (Square keeps
// the session count). Provider: only Square https links accepted. Client: Buy now opens that link.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const eng=process.env.SC_ENGINE==='webkit'?pw.webkit:pw.chromium;
const b=await eng.launch(process.env.SC_ENGINE==='webkit'?{}:{executablePath:'/opt/pw-browsers/chromium'});
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
const p=await (await b.newContext({viewport:{width:390,height:900}})).newPage();
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
await p.goto('http://localhost:8899/slickchart.html');await p.waitForTimeout(2500);
const r=await p.evaluate(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));const o={};
  try{document.getElementById('login-screen').remove();}catch(e){}
  o.ok=['https://square.link/u/AbC123','https://jaimie.square.site/product/x','https://checkout.square.site/merchant/x','https://squareup.com/pay'].map(_tpBuyUrl).every(Boolean);
  o.bad=[_tpBuyUrl('http://square.link/u/x'),_tpBuyUrl('https://evil.com/square.link'),_tpBuyUrl('https://square.link.evil.com/x'),_tpBuyUrl('javascript:alert(1)')];
  Object.keys(CL).forEach(k=>delete CL[k]);CL.t1={id:'t1',name:'Tia Moss',pkgRecs:[]};
  _tpEdit('t1','');await w(200);
  const ov=document.getElementById('tp-edit');ov.querySelector('#tp-name').value='Glow series';ov.querySelector('#tp-price').value='450';
  ov.querySelector('#tp-buy').value='https://evil.com/pay';
  const save=[...ov.querySelectorAll('button')].find(x=>x.textContent.trim()==='Save');save.click();await w(200);
  o.refused=!!document.getElementById('tp-edit')&&!(CL.t1.pkgRecs||[]).length;
  ov.querySelector('#tp-buy').value='https://square.link/u/AbC123';save.click();await w(200);
  o.saved=(CL.t1.pkgRecs[0]||{}).buy;
  o.out=JSON.stringify(_tpClientOut('t1'));
  return o;});
ok(r.ok, 'Square links accepted');
ok(r.bad.every(x=>x===null), 'non-Square, http and look-alike links refused '+JSON.stringify(r.bad));
ok(r.refused, 'saving with a non-Square link is stopped with a message');
ok(r.saved==='https://square.link/u/AbC123', 'Square link saved on the recommendation');
ok(/"buy":"https:\/\/square.link\/u\/AbC123"/.test(r.out), 'link goes to the client app');
// client side
const c=await (await b.newContext({viewport:{width:390,height:900}})).newPage();
c.on('pageerror',e=>errs.push('client: '+e.message));
await c.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
await c.goto('http://localhost:8899/slickchart-client.html');await c.waitForTimeout(2000);
const cr=await c.evaluate(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));
  const pv=activeProvider();pv.pkgRecs=[{id:'tp1',name:'Glow series',price:'$450',sessions:6,buy:'https://square.link/u/AbC123'},{id:'tp2',name:'Evil',buy:'https://evil.com/x'}];
  const d=document.createElement('div');d.innerHTML=_tpRecsHTML();
  const as=[...d.querySelectorAll('a')];return {n:as.length,href:as[0]&&as[0].href,txt:as[0]&&as[0].textContent,target:as[0]&&as[0].target,rel:as[0]&&as[0].rel,foot:d.innerText};});
ok(cr.n===1&&cr.href==='https://square.link/u/AbC123'&&/Buy now · \$450/.test(cr.txt), 'client sees Buy now for the Square link only: '+cr.txt);
ok(cr.target==='_blank'&&/noopener/.test(cr.rel), 'opens in a new tab safely');
ok(/Square checkout/.test(cr.foot), 'says where Buy now goes');
ok(!errs.length, 'no page errors '+errs.join('|'));
await b.close();console.log(fail?fail+' FAILED':'ALL PASS');process.exit(fail?1:0);
