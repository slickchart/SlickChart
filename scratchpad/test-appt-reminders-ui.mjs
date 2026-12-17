// Appointment reminder settings in the provider app (Ashley 2026-12-17): starts at 72 h + 24 h, add / change /
// remove (with Undo), set-time and day-at-time kinds, channels, options, note, saved + synced, reloads
// after a sync, reachable from More / Find / Automations. Phone and computer widths.
//   node scratchpad/test-appt-reminders-ui.mjs   (serve slickchart-vercel on :8899; ENGINE=webkit for Safari)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENGINE = process.env.ENGINE || 'chromium';
const browser = ENGINE==='webkit' ? await pw.webkit.launch() : await pw.chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)fails++;};
const errs=[];
for (const width of [390,1280]) {
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width,height:844}}); const page = await ctx.newPage();
  page.on('pageerror',e=>errs.push(width+': '+e.message));
  await page.addInitScript(()=>{localStorage.setItem('sc_token','T');localStorage.setItem('sc_onboarded','1');});
  await page.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"data":{},"clients":[],"events":[]}'}));
  await page.goto('http://localhost:8899/slickchart.html',{waitUntil:'load'}); await page.waitForTimeout(2600);
  await page.evaluate(()=>{const l=document.getElementById('login-screen');if(l)l.remove();window.__pushed=[];const o=window._pushKeyNow;window._pushKeyNow=function(k,v){window.__pushed.push([k,v]);};nav('more');});
  await page.waitForTimeout(300);
  ok(await page.evaluate(()=>/Appointment reminders/.test(document.getElementById('S').textContent)), `${width}: More lists Appointment reminders`);
  await page.evaluate(()=>nav('appt-reminders')); await page.waitForTimeout(300);
  const rows = ()=>page.evaluate(()=>[...document.querySelectorAll('[data-ar-row]')].map(r=>r.children[1].children[0].textContent));
  ok(JSON.stringify(await rows())==='["72 hours before","24 hours before"]', `${width}: starts with 72 and 24 hours before (${await rows()})`);
  ok(await page.evaluate(()=>/Email and client app/.test(document.getElementById('S').textContent)), `${width}: both go by email and app`);
  // quick add
  await page.click('[data-ar-quick="The day before at 6 PM"]'); await page.waitForTimeout(200);
  ok(JSON.stringify(await rows())==='["72 hours before","The day before at 6:00 PM","24 hours before"]', `${width}: one-tap add, sorted by how early (${await rows()})`);
  // custom: 3 days before, email only
  await page.click('[data-ar-add]'); await page.waitForTimeout(150);
  await page.selectOption('#ar-unit','days'); await page.waitForTimeout(150);
  await page.fill('#ar-n','3'); await page.uncheck('[data-ar-app]'); await page.click('[data-ar-save]'); await page.waitForTimeout(200);
  let r = await rows();
  ok(r[0]==='72 hours before' && r[1]==='3 days before' || r.includes('3 days before'), `${width}: custom "3 days before" added (${r})`);
  ok(await page.evaluate(()=>{const x=apptRem.list.find(r=>r.n===3&&r.unit==='days');return x&&x.email&&!x.app;}), `${width}: it goes by email only`);
  // day-at kind: morning of at 8:30
  await page.click('[data-ar-add]'); await page.waitForTimeout(150);
  await page.click('[data-ar-kind="dayAt"]'); await page.waitForTimeout(150);
  await page.selectOption('#ar-days','0'); await page.waitForTimeout(150);
  await page.fill('#ar-at','08:30'); await page.click('[data-ar-save]'); await page.waitForTimeout(200);
  ok((await rows()).includes('The day of the visit at 8:30 AM'), `${width}: "the day of at 8:30 AM" added (${await rows()})`);
  // validation: nothing picked
  await page.click('[data-ar-add]'); await page.waitForTimeout(150);
  await page.fill('#ar-n',''); await page.click('[data-ar-save]'); await page.waitForTimeout(150);
  ok(await page.evaluate(()=>!!document.getElementById('ar-editor')), `${width}: an empty number does not save`);
  await page.fill('#ar-n','5'); await page.uncheck('[data-ar-email]'); await page.uncheck('[data-ar-app]'); await page.click('[data-ar-save]'); await page.waitForTimeout(150);
  ok(await page.evaluate(()=>!!document.getElementById('ar-editor')&&apptRem.list.length===5), `${width}: no way picked does not save`);
  await page.evaluate(()=>{_arEdit=null;renderApptReminders();});
  // change one
  await page.evaluate(()=>{const i=apptRem.list.findIndex(r=>r.n===24&&r.unit==='hours');_arStartEdit(i);}); await page.waitForTimeout(150);
  await page.fill('#ar-n','12'); await page.click('[data-ar-save]'); await page.waitForTimeout(150);
  ok((await rows()).includes('12 hours before') && !(await rows()).includes('24 hours before'), `${width}: change 24 -> 12 hours (${await rows()})`);
  // remove + undo
  const before = await rows();
  await page.evaluate(()=>_arRemove(0)); await page.waitForTimeout(150);
  ok((await rows()).length===before.length-1 && await page.evaluate(()=>!!document.getElementById('undo-bar')), `${width}: remove shows Undo`);
  await page.click('[data-undo]'); await page.waitForTimeout(150);
  ok(JSON.stringify(await rows())===JSON.stringify(before), `${width}: Undo puts it back`);
  // options + note
  await page.evaluate(()=>_arSet('square',false)); await page.fill('#ar-note','Please come with a clean face.'); await page.click('[data-ar-note-save]'); await page.waitForTimeout(150);
  ok(await page.evaluate(()=>/clean face/.test(document.querySelector('[data-ar-preview]').textContent)), `${width}: note shows in the preview`);
  const saved = await page.evaluate(()=>JSON.parse(localStorage.getItem('sc_appt_reminders')));
  ok(saved && saved.square===false && saved.note==='Please come with a clean face.' && saved.list.length===5 && saved._ts>0, `${width}: saved to the device`);
  ok(await page.evaluate(()=>window.__pushed.some(p=>p[0]==='sc_appt_reminders')), `${width}: and sent to the account`);
  // the server reads the same shape (lib/appt-reminders normConfig)
  const R = await import('../slickchart-vercel/lib/appt-reminders.js');
  const srv = R.normConfig(saved);
  ok(srv.list.length===5 && srv.square===false && srv.list.map(R.describe).join('|')===(await rows()).join('|'), `${width}: the server reads the same schedule (${srv.list.map(R.describe)})`);
  // off
  await page.evaluate(()=>_arSet('on',false)); await page.waitForTimeout(100);
  ok(await page.evaluate(()=>!document.querySelector('[data-ar-row]')&&JSON.parse(localStorage.getItem('sc_appt_reminders')).on===false), `${width}: turning off hides the list and saves`);
  // another device's change arrives in a sync -> reloaded
  await page.evaluate(()=>{localStorage.setItem('sc_appt_reminders',JSON.stringify({on:true,list:[{id:'z',kind:'before',n:1,unit:'weeks'}]}));_reloadAll();renderApptReminders();});
  ok(JSON.stringify(await rows())==='["1 week before"]', `${width}: a change from another device shows after a sync (${await rows()})`);
  // Find + automation note
  ok(await page.evaluate(()=>_FIND_INDEX.some(e=>e[2]==='appt-reminders')), `${width}: Find knows it`);
  await page.evaluate(()=>nav('add-automation')); await page.waitForTimeout(300);
  await page.evaluate(()=>{const s=document.getElementById('auto-trigger');if(s){s.value='Before appointment (24h reminder)';_autoTriggerNote();}});
  ok(await page.evaluate(()=>!!document.querySelector('[data-auto-appt-rem]')), `${width}: the "before appointment" automation points to the reminders screen`);
  // offscreen / small targets on the screen
  await page.evaluate(()=>nav('appt-reminders')); await page.waitForTimeout(200);
  const small = await page.evaluate(()=>[...document.querySelectorAll('#S button,#S input,#S select')].filter(e=>{const b=e.getBoundingClientRect();return b.width&&(b.height<24||b.right>innerWidth+1);}).map(e=>e.outerHTML.slice(0,60)));
  ok(!small.length, `${width}: no tiny or offscreen controls ${small.join(' | ')}`);
  await ctx.close();
}
ok(!errs.length, 'no page errors '+errs.slice(0,3).join(' | '));
await browser.close();
console.log(fails?`${fails} FAILED`:'ALL PASS'); process.exit(fails?1:0);
