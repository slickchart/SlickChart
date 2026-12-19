// Check out from an appointment fills in THAT appointment's treatment, whatever day it is on (2026-12-18: a
// provider opened Check out on an appointment that was not today, nothing filled in, and "Add line items or an
// amount first" came back 7 times in 80 seconds). An empty Take payment says what to tap on this screen.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const E=process.env.PW_ENGINE||process.env.SC_ENGINE||'chromium';const PORT=process.env.PORT||8899;
const b=E==='webkit'?await pw.webkit.launch():await pw.chromium.launch();
let fail=0;const ok=(c,m,d)=>{console.log((c?'ok   ':'FAIL ')+m+(c?'':'  '+(d||'')));if(!c)fail++;};
for(const width of [390,1280]){
  const p=await b.newPage({viewport:{width,height:844}});await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
  await p.goto('http://localhost:'+PORT+'/slickchart.html');await p.waitForTimeout(1500);
  await p.evaluate(()=>{document.getElementById('login-screen')?.remove();
    _coEnsureMenu=async()=>{};_coMenu=[{name:'Signature Facial',price:85,variationId:'v1',kind:'service',taxable:true}];
    Object.keys(CL).forEach(k=>delete CL[k]);CL['c_t1']={name:'Test Client',phone:'',email:'',treatment:''};
    const d=new Date(Date.now()-30*864e5);const ds=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    manualAppts.length=0;manualAppts.push({id:'ma_t1',client:'Test Client',clientId:'c_t1',tx:'Signature Facial',date:ds,time:'10:00'});
    manualAppts.push({id:'ma_t2',client:'Test Client',clientId:'c_t1',tx:'Something Not On The Menu',date:ds,time:'12:00'});
    openApptDetail('manual','ma_t1');});
  await p.waitForTimeout(300);
  await p.locator('[data-appt-checkout]').click();await p.waitForTimeout(700);
  const st=await p.evaluate(()=>({items:_coItems.map(i=>i.name+':'+i.price),note:(document.getElementById('co-prefill-note')||{}).textContent||''}));
  ok(st.items.join()==='Signature Facial:85',width+': a past appointment\'s treatment fills in with its menu price',JSON.stringify(st));
  ok(/from the appointment/.test(st.note)&&!/today/.test(st.note),width+': the note says it came from the appointment',st.note);
  // Opening Take payment some other way afterwards does not reuse that appointment.
  await p.evaluate(()=>nav('checkout','c_t1'));await p.waitForTimeout(500);
  ok(await p.evaluate(()=>_coItems.length===0),width+': Take payment opened later from elsewhere starts empty');
  // Not on the menu: nothing is guessed, and Charge says what to do here.
  await p.evaluate(()=>openApptDetail('manual','ma_t2'));await p.waitForTimeout(300);
  await p.locator('[data-appt-checkout]').click();await p.waitForTimeout(600);
  ok(await p.evaluate(()=>_coItems.length===0),width+': a treatment not on the menu adds nothing');
  await p.evaluate(()=>_coLink('c_t1'));await p.waitForTimeout(200);
  const msg=await p.evaluate(()=>(document.getElementById('co-result')||{}).textContent||'');
  ok(/Type the amount at the top, or tap Add from menu/.test(msg),width+': empty Take payment says what to tap',msg);
  await p.close();
}
await b.close();console.log(fail?'FAILED '+fail+' ('+E+')':'PASS ('+E+')');process.exit(fail?1:0);
