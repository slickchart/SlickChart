// 2026-12-17 sweep: a 60-character client name, $99,999 prices, 40 clients with long names and a
// 40-service menu. Nothing on Home, Clients, the client file, Take payment (with the menu picker),
// the service menu, the schedule or Payments may run off the side of a phone, show NaN/undefined,
// or throw. Runs at 320 and 390 wide. ENGINE=webkit for Safari.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const W=process.env.ENGINE==='webkit'||process.env.PW_ENGINE==='webkit';
const b=await (W?pw.webkit:pw.chromium).launch(W?{}:{executablePath:'/opt/pw-browsers/chromium'});
let fails=0;const check=(n,ok,x)=>{console.log((ok?'PASS ':'FAIL ')+n+(ok?'':' — '+JSON.stringify(x).slice(0,600)));if(!ok)fails++;};
const LONG='Maximiliana Alexandra Constantinopoulou-Worthington-Smythe'; // 60 chars
for(const width of [320,390]){
  const p=await (await b.newContext({serviceWorkers:'block',viewport:{width,height:800}})).newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.dismiss().catch(()=>{}));
  await p.goto('http://localhost:'+(process.env.PORT||8899)+'/slickchart-provider-demo.html',{waitUntil:'load'});await p.waitForTimeout(2500);
  await p.evaluate(LONG=>{
    CL.maya.name=LONG;CL.maya.treatment='Signature Hydrating Brightening Facial with Dermaplaning and LED Add-on';
    for(let i=0;i<40;i++)CL['long'+i]={name:LONG.slice(0,40+(i%20))+' '+i,initials:'ML',phone:'(510) 555-01'+String(i).padStart(2,'0'),email:'very.long.email.address.for.testing'+i+'@example-salon-domain.com',treatment:'Extremely long treatment name that keeps going and going '+i,lastVisit:'Jun 10, 2026'};
    try{_svcMenu.length=0;for(let i=0;i<40;i++)_svcMenu.push({id:'svcx'+i,name:'Deluxe Signature Restorative Treatment Package Number '+i,price:99999,taxable:i%2===0});}catch(e){}
    try{_payments.push({id:'payx1',clientId:'maya',amount:'99999.99',status:'unpaid',date:new Date().toISOString(),desc:'Very long description of a package payment for many sessions'});}catch(e){}
  },LONG);
  const screens=[['home'],['clients'],['client','maya'],['checkout','maya'],['service-menu'],['schedule'],['payments']];
  for(const [k,d] of screens){
    errs.length=0;
    const r=await p.evaluate(async ([k,d])=>{
      document.querySelectorAll('body > div, .shell > div').forEach(e=>{const cs=getComputedStyle(e);if(cs.position==='fixed'&&e.id!=='S'&&!e.classList.contains('shell')&&e.getBoundingClientRect().height>innerHeight*.5)e.remove();});
      nav(k,d);await new Promise(r=>setTimeout(r,250));
      if(k==='checkout'){const btn=[...document.querySelectorAll('#S button')].find(b=>/from menu/i.test(b.textContent));if(btn){btn.click();await new Promise(r=>setTimeout(r,250));}}
      const vw=document.documentElement.clientWidth;const wide=[];
      const scroller=e=>{let x=e.parentElement;while(x&&x!==document.body){const o=getComputedStyle(x).overflowX;if(o==='auto'||o==='scroll'||o==='hidden')return true;x=x.parentElement;}return false;};
      document.querySelectorAll('body *').forEach(e=>{const r=e.getBoundingClientRect();if(!r.width||!r.height)return;const cs=getComputedStyle(e);if(cs.visibility==='hidden'||cs.display==='none')return;
        if(r.right>vw+1&&!scroller(e))wide.push(e.tagName+' '+Math.round(r.right)+' '+(e.innerText||'').trim().slice(0,40));});
      const t=document.body.innerText;
      const money=k==='checkout'?/\$99,999\.00/.test((document.getElementById('co-menu-list')||document.body).innerText):true;
      return {money,doc:document.documentElement.scrollWidth>vw+1,wide:[...new Set(wide)].slice(0,5),bad:[...new Set(t.match(/\b(undefined|NaN|\[object Object\]|Invalid Date)\b/g)||[])]};
    },[k,d]);
    check(`${width}px ${k}${k==='checkout'?' + menu picker':''}: nothing runs off the screen`,!r.doc&&!r.wide.length,r.wide);
    if(k==='checkout')check(`${width}px menu picker shows $99,999.00 with a comma`,r.money);
    check(`${width}px ${k}: no NaN/undefined`,!r.bad.length,r.bad);
    check(`${width}px ${k}: no errors`,!errs.length,errs);
  }
  await p.close();
}
console.log(fails?fails+' failed':'all passed');await b.close();process.exit(fails?1:0);
