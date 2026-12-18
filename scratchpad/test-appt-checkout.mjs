// Check out from an appointment (2026-12-18, a provider asked for "a check button that directly links to square
// check out"). The appointment sheet has a Check out button that opens Take payment for that client; no button
// when the appointment has no matching client.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const {chromium,webkit}=pw;const W=process.env.SC_ENGINE==='webkit';
const b=await (W?webkit:chromium).launch(W?{}:{executablePath:'/opt/pw-browsers/chromium-1194/chrome-linux/chrome'});
let fail=0;const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m);if(!c)fail++;};
for(const width of [390,1280]){
  const p=await b.newPage({viewport:{width,height:844}});await p.route('**/api/**',r=>r.fulfill({status:200,body:'{}'}));
  await p.goto('http://localhost:8899/slickchart.html');await p.waitForTimeout(1500);
  await p.evaluate(()=>{document.getElementById('login-screen')?.remove();
    Object.keys(CL).forEach(k=>delete CL[k]);CL['c_t1']={name:'Test Client',phone:'',email:'',treatment:'Facial'};
    const d=new Date();const ds=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    manualAppts.length=0;manualAppts.push({id:'ma_t1',client:'Test Client',clientId:'c_t1',tx:'Facial',date:ds,time:'10:00'});
    manualAppts.push({id:'ma_t2',client:'Walk In Nobody',tx:'Facial',date:ds,time:'11:00'});
    openApptDetail('manual','ma_t1');});
  await p.waitForTimeout(300);
  const btn=p.locator('[data-appt-checkout]');ok(await btn.count()===1,width+': Check out shows on the appointment');
  await btn.click();await p.waitForTimeout(500);
  ok(await p.evaluate(()=>_navCur&&_navCur.screen==='checkout'&&_navCur.data==='c_t1'),width+': it opens Take payment for that client');
  ok(await p.evaluate(()=>!document.getElementById('appt-detail')),width+': the sheet closes');
  ok(await p.evaluate(()=>/Take Payment/.test(document.getElementById('tt').textContent)),width+': Take Payment screen is showing');
  await p.evaluate(()=>openApptDetail('manual','ma_t2'));await p.waitForTimeout(300);
  ok(await p.locator('[data-appt-checkout]').count()===0,width+': no button when no client matches');
  await p.close();
}
await b.close();console.log(fail?'FAILED '+fail:'PASS');process.exit(fail?1:0);
