// "Make SlickChart easier to learn" (2026-12-12, build 2026-12-13a): Help on every screen, 8 new how-tos,
// "Which part was hard?" on the cancel sheet, rage-tap logging, and "How easy was that?" after first tasks.
//   node scratchpad/test-easier-to-learn.mjs   (serve slickchart-vercel on :8899; ENGINE=webkit for Safari)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENGINE = process.env.ENGINE || 'chromium';
const browser = ENGINE==='webkit' ? await pw.webkit.launch() : await pw.chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)fails++;};
const errs=[];
async function open(width, newProvider){
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width,height:844}});
  const page = await ctx.newPage(); page.on('pageerror',e=>errs.push(width+': '+e.message));
  await page.addInitScript(np=>{localStorage.setItem('sc_token','T');localStorage.setItem('sc_onboarded','1');localStorage.setItem('schints_on',np?'1':'0');localStorage.setItem('scnat_log_on','1');},newProvider);
  const posts=[];
  await page.route('**/api/**',r=>{const u=r.request().url();if(/\/api\/feedback/.test(u)&&r.request().method()==='POST')posts.push(JSON.parse(r.request().postData()||'{}'));
    r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"data":{},"clients":[],"events":[]}'});});
  await page.goto('http://localhost:8899/slickchart.html',{waitUntil:'load'}); await page.waitForTimeout(2600);
  await page.evaluate(()=>{const ls=document.getElementById('login-screen');if(ls)ls.remove();document.querySelectorAll('[data-first-tip]').forEach(x=>x.remove());
    if(typeof Cloud!=='undefined'&&!Cloud.token)Cloud.token='T';
    if(!Object.keys(CL).length){[['ux1','Jamie Rivera'],['ux2','Ava Chen']].forEach(([id,n])=>{CL[id]={id,name:n,initials:n.split(' ').map(w=>w[0]).join(''),bg:'var(--accent-tint)',tc:'var(--accent-strong)',email:id+'@example.com'};});}});
  return {ctx,page,posts};
}
const W=(p,ms)=>p.waitForTimeout(ms);
for (const width of [390,1280]) {
  const {ctx,page,posts}=await open(width,true);
  // 1. Help button, every screen
  const art = await page.evaluate(()=>{const ids=new Set(_helpList().map(a=>a.id));const missing=[];Object.entries(_SCREEN_HELP).forEach(([k,v])=>(v.a||[]).forEach(id=>{if(!ids.has(id))missing.push(k+':'+id);}));
    Object.entries(_SCREEN_HELP).forEach(([k,v])=>(v.g||[]).forEach(id=>{if(!_GUIDES[id])missing.push(k+':guide '+id);}));
    return {missing,n:_helpList().length,newOnes:['cal-add','cal-requests','cal-link','cal-sync','cal-hours','svc-add','fm-edit','cl-rebook'].filter(id=>ids.has(id)).length};});
  ok(!art.missing.length, `${width}: every article and guide named for a screen exists (${art.missing.join(',')})`);
  ok(art.newOnes===8, `${width}: the 8 new how-tos are in Help (${art.n} articles)`);
  for (const scr of ['home','clients','calendar','messages','payments','more','account','forms','service-menu','client:ux1','connect-calendar','booking-link']) {
    const [a,b]=scr.split(':');
    await page.evaluate(([a,b])=>{closeScreenHelp();b?nav(a,b):nav(a);},[a,b]); await W(page,250);
    const bt = await page.evaluate(()=>{const b=document.getElementById('help-btn');const r=b.getBoundingClientRect();const tb=document.querySelector('.topbar').getBoundingClientRect();
      const bell=document.getElementById('notif-bell').getBoundingClientRect();return {vis:!!b.offsetParent,w:r.width,h:r.height,inBar:r.right<=tb.right+1&&r.left>=tb.left,beforeBell:r.right<=bell.left+1,label:b.textContent.trim()};});
    ok(bt.vis&&bt.h>=44&&bt.w>=44&&bt.inBar&&bt.beforeBell&&bt.label==='Help', `${width} ${scr}: Help button in the top bar, labelled, ${Math.round(bt.w)}x${Math.round(bt.h)}`);
    await page.click('#help-btn'); await W(page,200);
    const sh = await page.evaluate(()=>({open:!!document.getElementById('screen-help'),arts:[...document.querySelectorAll('[data-screen-help-article]')].map(x=>x.dataset.screenHelpArticle),guides:[...document.querySelectorAll('[data-screen-help-guide]')].length,human:!!document.querySelector('[data-screen-help-human]'),fits:(()=>{const d=document.querySelector('#screen-help [role=dialog]');return d.scrollWidth<=d.clientWidth+1;})()}));
    ok(sh.open&&sh.arts.length>0&&sh.human&&sh.fits, `${width} ${scr}: help sheet shows ${sh.arts.length} how-tos, ${sh.guides} guides, Ask Ashley`);
  }
  // tapping an article opens it and closes the sheet; a guide starts
  await page.evaluate(()=>{closeScreenHelp();nav('calendar');}); await W(page,250); await page.click('#help-btn'); await W(page,150);
  await page.click('[data-screen-help-article="cal-add"]'); await W(page,250);
  ok(await page.evaluate(()=>!document.getElementById('screen-help')&&/New appointment/.test(document.getElementById('S').textContent)), `${width}: tapping a how-to opens it`);
  await page.evaluate(()=>nav('clients')); await W(page,250); await page.click('#help-btn'); await W(page,150);
  await page.click('[data-screen-help-guide="add-client"]'); await W(page,600);
  ok(await page.evaluate(()=>!document.getElementById('screen-help')&&!!document.querySelector('[data-guide-end]')), `${width}: Show me how starts the guide`);
  await page.evaluate(()=>{try{endGuide();}catch(e){}});
  // tapping the backdrop closes
  await page.click('#help-btn'); await W(page,150); {const r=await page.evaluate(()=>{const b=document.getElementById('screen-help').getBoundingClientRect();return [b.left+6,b.top+6];});await page.mouse.click(r[0],r[1]);} await W(page,150);
  ok(await page.evaluate(()=>!document.getElementById('screen-help')), `${width}: tapping outside closes the help sheet`);
  ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('scnat_log')||'[]').some(x=>x.e==='screen-help')), `${width}: opening help is noted in the launch log`);
  // long title does not push the buttons off
  await page.evaluate(()=>{CL.ux1.name='Alexandria Montgomery-Whitfield';nav('client','ux1');}); await W(page,250);
  ok(await page.evaluate(()=>{const tb=document.querySelector('.topbar');const g=document.getElementById('prov-av').getBoundingClientRect();return g.right<=tb.getBoundingClientRect().right+1&&tb.scrollWidth<=tb.clientWidth+1;}), `${width}: a long client name still fits the top bar`);

  // 2. rage taps
  await W(page,5200); await page.evaluate(()=>{_rageT.length=0;localStorage.setItem('scnat_log',JSON.stringify(JSON.parse(localStorage.getItem('scnat_log')||'[]').filter(x=>x.e!=='rage')));nav('home');}); await W(page,300);
  const h1=await page.evaluate(()=>{const e=document.querySelector('#S h1, #S div');const r=e.getBoundingClientRect();return [r.left+5,r.top+5];});
  for(let i=0;i<4;i++){await page.mouse.click(h1[0],h1[1]);await W(page,60);}
  const rage=await page.evaluate(()=>JSON.parse(localStorage.getItem('scnat_log')||'[]').filter(x=>x.e==='rage'));
  ok(rage.length===1&&/^home \|/.test(rage[0].d), `${width}: four fast taps on one spot log one rage tap (${rage[0]&&rage[0].d})`);
  for(let i=0;i<3;i++){await page.mouse.click(h1[0],h1[1]);await W(page,400);}
  ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('scnat_log')||'[]').filter(x=>x.e==='rage').length)===1, `${width}: not logged twice within 5 seconds`);

  // 3. How easy was that? (new provider)
  await page.evaluate(()=>{_easeAfter('client');}); await W(page,2500);
  ok(await page.evaluate(()=>!!document.getElementById('ease-card')), `${width}: "How easy was that?" appears after a first task`);
  const card=await page.evaluate(()=>{const r=document.getElementById('ease-card').getBoundingClientRect();const nv=document.querySelector('.nav').getBoundingClientRect();return {above:r.bottom<=nv.top+1,fits:r.left>=0&&r.right<=innerWidth};});
  ok(card.above&&card.fits, `${width}: it sits above the tab bar and fits`);
  await W(page,3000);
  ok(await page.evaluate(()=>!!document.getElementById('ease-card')), `${width}: it waits for her (does not vanish)`);
  await page.click('[data-ease="1"]'); await W(page,200);
  ok(await page.evaluate(()=>!!document.getElementById('ease-words')), `${width}: Hard asks what would have made it easier`);
  await page.fill('#ease-words','I could not find the save button'); await page.click('[data-ease-send]'); await W(page,400);
  const p=posts.find(x=>x.kind==='ease');
  ok(p&&p.rating===1&&/Adding a client: Hard/.test(p.message)&&/save button/.test(p.message), `${width}: sent to the Feedback Inbox as kind ease (${p&&p.message.replace(/\n/g,' ')})`);
  await W(page,2500);
  ok(await page.evaluate(()=>!document.getElementById('ease-card')), `${width}: it closes after thanks`);
  await page.evaluate(()=>{_easeAfter('client');}); await W(page,2500);
  ok(await page.evaluate(()=>!document.getElementById('ease-card')), `${width}: never asked twice for the same task`);
  await page.evaluate(()=>{_easeAfter('appt');}); await W(page,2500); await page.click('[data-ease="5"]'); await W(page,300);
  ok(posts.filter(x=>x.kind==='ease').length===2&&posts.filter(x=>x.kind==='ease')[1].rating===5, `${width}: Easy is one tap and sent`);
  await page.evaluate(()=>{localStorage.removeItem('scease_note');localStorage.setItem('scease_n','4');_easeAfter('note');}); await W(page,2500);
  ok(await page.evaluate(()=>!document.getElementById('ease-card')), `${width}: never more than four in all`);
  // real hook: adding a client through the form
  await page.evaluate(()=>{localStorage.setItem('scease_n','0');localStorage.removeItem('scease_client');_easeClose();nav('new-client');}); await W(page,400);
  await page.fill('#nc-name','Robin Hale'); await page.click('button[onclick="ncSaveBasic()"]'); await W(page,2800);
  ok(await page.evaluate(()=>!!document.getElementById('ease-card')&&document.getElementById('ease-card').dataset.task==='client'), `${width}: saving a real new client asks`);
  await page.evaluate(()=>_easeClose());
  await ctx.close();
  // existing provider: never asked
  const o=await open(width,false);
  await o.page.evaluate(()=>{_easeAfter('client');}); await W(o.page,2600);
  ok(await o.page.evaluate(()=>!document.getElementById('ease-card')), `${width}: a provider already using the app is never asked`);
  // 4. cancel sheet: which part was hard
  await o.page.evaluate(()=>_cancelAsk(function(){window.__went=1;})); await W(o.page,200);
  ok(await o.page.evaluate(()=>document.getElementById('cancel-hard').hidden), `${width}: the hard-part list is hidden until Hard to use is ticked`);
  await o.page.click('#cancel-ask .cancel-why[value="Hard to use"]'); await W(o.page,100);
  ok(await o.page.evaluate(()=>!document.getElementById('cancel-hard').hidden&&document.querySelectorAll('.cancel-hard').length===11), `${width}: ticking Hard to use shows "Which part was hard?"`);
  await o.page.click('.cancel-hard[value="Writing visit notes"]'); await o.page.click('.cancel-hard[value="Forms"]');
  await o.page.click('#cancel-ask-send'); await W(o.page,400);
  const cp=o.posts.find(x=>x.kind==='cancel');
  ok(cp&&/Hard to use/.test(cp.message)&&/The hard part: Writing visit notes, Forms/.test(cp.message)&&await o.page.evaluate(()=>window.__went===1), `${width}: the parts are sent with the reason and cancelling carries on`);
  await o.ctx.close();
}
ok(!errs.length,'no page errors'+(errs.length?': '+errs.slice(0,3).join(' | '):''));
await browser.close(); console.log(fails?`\n${fails} FAILED`:'\nALL PASS'); process.exit(fails?1:0);
