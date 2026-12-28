// First-login setup checklist (2026-11-20, build 2026-11-20b). Ashley: "the first time they log in
// there should be a whole flow that prompts them to bring over their clients (with a walkthrough
// tutorial), set up payments (the square flow), full square integration if they have it, etc."
//   - Get Set Up = ordered checklist, each step ticks itself from real data, one "Next step" card
//   - payments last of the must-haves (2026-12-22), with the one-button referral sign-up / connect; cash-only choice ticks it
//   - Square connected -> payments done + "Your Square is synced" step appears
//   - Bring your clients over walkthrough: pick old app -> export steps (verified only) -> upload
//   - Home card follows the same checklist, stays for a set-up provider with many clients
//   - wizard's last step leads to the checklist; no overflow at phone and computer width
//   node scratchpad/test-setup-checklist.mjs   (serve slickchart-vercel on :8899)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENGINE = process.env.ENGINE || 'chromium';
const browser = ENGINE==='webkit' ? await pw.webkit.launch() :
  await pw.chromium.launch({executablePath:process.env.CHROME||'/opt/pw-browsers/chromium-1194/chrome-linux/chrome'});
const REF = 'https://squareup.com/refer/2832A5A0B0';
let fails = 0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)fails++;};
const errs=[];
async function open(conn, width=390){
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width,height:844}});
  const page = await ctx.newPage();
  page.on('pageerror',e=>errs.push(e.message));
  await page.addInitScript(()=>{try{localStorage.setItem('sc_token','TESTTOKEN');localStorage.setItem('sc_onboarded','1');}catch(e){}});
  await page.route('**/api/**', r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"data":{},"clients":[],"events":[]}'}));
  await page.route('**/api/square/connection*', r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(conn)}));
  await page.goto('http://localhost:8899/slickchart.html',{waitUntil:'load'});
  await page.waitForTimeout(2600);
  await page.evaluate(()=>{const ls=document.getElementById('login-screen');if(ls)ls.remove();});
  return {ctx,page};
}
const NOSQ={connected:false,oauth:false,expired:false}, SQ={connected:true,oauth:true,expired:false};
const readSetup = (page,focus) => page.evaluate(async(focus)=>{
  nav('data-setup',focus||''); await new Promise(r=>setTimeout(r,500));
  const steps=[...document.querySelectorAll('[data-setup-step]')].map(e=>({id:e.dataset.setupStep,done:e.dataset.done==='1'}));
  const nc=document.querySelector('[data-setup-nextcard]');
  return {steps, next:nc&&nc.dataset.setupNextcard, nextText:nc?nc.textContent.replace(/\s+/g,' '):'',
    signup:(document.querySelector('[data-setup-sq="signup"]')||{}).href||null,
    count:(document.querySelector('[data-setup-count]')||{}).textContent,
    overflow:document.getElementById('S').scrollWidth>document.getElementById('S').clientWidth+1};
},focus);

for (const width of [390,1280]) {
  const {ctx,page} = await open(NOSQ,width);
  const r0 = await readSetup(page);
  const ids=r0.steps.map(s=>s.id).join(',');
  // 2026-12-22: payments moved to the END of the must-haves (5 of 12 new providers stopped there), practice visit added.
  ok(ids==='account,clients,services,hours,booking,site,pay,practice,forms,logo,invite,app', `${width}: checklist in order (${ids})`);
  ok(r0.next==='clients', `${width}: first next step is Bring your clients over (${r0.next})`);
  const r = await readSetup(page,'pay');
  ok(r.next==='pay' && /first \$1,000 in card sales, processed free/.test(r.nextText) && /run through your own Square account/.test(r.nextText) && /first \$1,000/.test(r.nextText), `${width}: next step is payments, says Square is needed, names $1,000`);
  ok(r.signup===REF, `${width}: payments button is the referral link`);
  ok(/1 of 12 done/.test(r.count||''), `${width}: progress count shown (${r.count})`);
  ok(!r.overflow, `${width}: no overflow`);
  await ctx.close();
}
// cash only ticks payments, next moves to clients
{ const {ctx,page} = await open(NOSQ);
  await readSetup(page,'pay');
  await page.click('[data-setup-sq="cash"]'); await page.waitForTimeout(300);
  const r = await readSetup(page);
  ok(r.steps.find(s=>s.id==='pay').done && r.next==='clients', 'cash only: payments ticked, next is Bring your clients over');
  // tapping the payments row still brings the Square card back
  const back = await page.evaluate(async()=>{nav('data-setup','pay');await new Promise(r=>setTimeout(r,300));const n=document.querySelector('[data-setup-nextcard]');return n&&n.dataset.setupNextcard;});
  ok(back==='pay', 'cash only: tapping Set up card payments shows the Square card again');
  // sign-up turns into connect
  const [pop] = await Promise.all([ctx.waitForEvent('page'), page.click('[data-setup-sq="signup"]')]);
  await page.waitForTimeout(500);
  ok(/2832A5A0B0/.test(pop.url()), 'checklist sign-up opens Square with the referral ('+pop.url()+')');
  const hasConnect = await page.evaluate(()=>!!document.querySelector('[data-setup-sq="connect"]'));
  ok(hasConnect, 'after sign-up the card offers Connect my Square');
  await ctx.close(); }
// Square connected
{ const {ctx,page} = await open(SQ);
  await readSetup(page); await page.waitForTimeout(500);
  const r = await readSetup(page);
  ok(r.steps.some(s=>s.id==='pay'&&s.done), 'Square connected: payments ticked');
  ok(r.steps.some(s=>s.id==='square'&&s.done), 'Square connected: "Your Square is synced" step shows');
  ok(r.next!=='pay' && !r.signup, 'Square connected: no sign-up pitch');
  await ctx.close(); }
// real data ticks steps
{ const {ctx,page} = await open(NOSQ);
  const r = await page.evaluate(async()=>{
    CL['c1']={id:'c1',name:'Real Client',email:'r@example.com'};
    brandColors.logoDataUrl='data:image/png;base64,AAAA';
    _setupMark('cash');
    nav('data-setup'); await new Promise(r=>setTimeout(r,400));
    return [...document.querySelectorAll('[data-setup-step]')].filter(e=>e.dataset.done==='1').map(e=>e.dataset.setupStep);
  });
  ok(r.includes('clients') && r.includes('logo') && r.includes('pay'), 'real client, logo and cash choice tick their steps ('+r.join(',')+')');
  await ctx.close(); }
// clients walkthrough
{ const {ctx,page} = await open(NOSQ);
  const r = await page.evaluate(async()=>{
    const w=ms=>new Promise(r=>setTimeout(r,ms));
    nav('setup-clients'); await w(800);
    const chips=[...document.querySelectorAll('[data-cli-src]')].map(b=>b.dataset.cliSrc);
    document.querySelector('[data-cli-src="vagaro"]').click(); await w(200);
    const vag=document.getElementById('S').textContent.replace(/\s+/g,' ');
    const imp=!!document.querySelector('[data-cli-go="import"]');
    document.querySelector('[data-cli-go="import"]').click(); await w(400);
    const scr=_navCur.screen, src=_impSource;
    nav('setup-clients'); await w(200);
    document.querySelector('[data-cli-src="square"]').click(); await w(200);
    const sq=!!document.querySelector('[data-cli-go="square"]');
    document.querySelector('[data-cli-src="paper"]').click(); await w(200);
    const add=!!document.querySelector('[data-cli-go="add"]');
    const ov=document.getElementById('S').scrollWidth>document.getElementById('S').clientWidth+1;
    return {chips,vag,imp,scr,src,sq,add,ov};
  });
  ok(r.chips[0]==='square' && r.chips.includes('vagaro') && r.chips.includes('other') && r.chips.includes('paper'), 'walkthrough: pick where clients are now ('+r.chips.length+' choices)');
  ok(/look for Export or Download/.test(r.vag) && /Upload it here/.test(r.vag), 'walkthrough: unverified app gets honest generic export steps, then upload');
  ok(r.scr==='import-clients' && r.src==='vagaro', 'walkthrough: Upload opens the importer set to that app');
  ok(r.sq, 'walkthrough: Square option connects instead of exporting');
  ok(r.add, 'walkthrough: paper option adds the first client');
  ok(!r.ov, 'walkthrough: no overflow');
  await ctx.close(); }
// Home card
{ const {ctx,page} = await open(NOSQ);
  const r = await page.evaluate(async()=>{
    const w=ms=>new Promise(r=>setTimeout(r,ms));
    _setupMark('started');
    for(let i=0;i<5;i++)CL['h'+i]={id:'h'+i,name:'Client '+i};
    nav('home'); await w(600);
    const card=document.querySelector('[data-gs-card]');
    return {card:!!card, steps:card?[...card.querySelectorAll('[data-gs-step]')].map(e=>e.dataset.gsStep):[], all:!!document.querySelector('[data-gs-all]')};
  });
  ok(r.card && r.steps[0]==='services' && r.all, 'Home: set-up provider with 5 clients still sees the checklist card, quick steps first, payments after ('+r.steps.join(',')+')');
  const r2 = await page.evaluate(async()=>{_setupMark('started',false);nav('home');await new Promise(r=>setTimeout(r,400));return !!document.querySelector('[data-gs-card]');});
  ok(!r2, 'Home: established provider (old rule, 3+ clients, never set up) sees no card');
  await ctx.close(); }
// wizard end leads to the checklist
{ const {ctx,page} = await open(NOSQ);
  const r = await page.evaluate(async()=>{
    const w=ms=>new Promise(r=>setTimeout(r,ms));
    showOnboarding(); onboardStep=ONBOARD_STEPS.indexOf('install'); renderOnboard(); await w(200);
    const t=document.querySelector('#onboard-overlay [data-ob-primary]').textContent.trim();
    document.querySelector('#onboard-overlay [data-ob-primary]').click(); await w(500);
    return {t, scr:_navCur&&_navCur.screen, started:localStorage.getItem('scsetup_started')};
  });
  ok(r.t==='Start my setup checklist →' && r.scr==='data-setup' && r.started==='1', 'wizard end: "Start my setup checklist" opens the checklist');
  await ctx.close(); }
// two groups, account pre-ticked, a one-time "ready" moment when the first group is done
{ const {ctx,page} = await open(NOSQ);
  const r = await page.evaluate(async()=>{
    const w=ms=>new Promise(r=>setTimeout(r,ms));
    nav('data-setup'); await w(300);
    const groups=[...document.querySelectorAll('[data-setup-group]')].map(g=>g.dataset.setupGroup+':'+[...g.querySelectorAll('[data-setup-step]')].map(e=>e.dataset.setupStep).join('/'));
    const acct=document.querySelector('[data-setup-step="account"]').dataset.done;
    const learn=/Learn the app/.test(document.getElementById('S').textContent)&&/Take the full walkthrough/.test(document.getElementById('S').textContent);
    const ready0=!!document.querySelector('[data-setup-ready]');
    // finish the core group from real data
    _setupMark('cash'); CL['c1']={id:'c1',name:'Real Client'};
    _svcMenuIsCustom=()=>true; _bookHasOpenHours=()=>true; bookCfg.on=true; bookCfg.squareUrl='https://example.com/b'; _setupSiteOn=()=>true;
    nav('data-setup'); await w(300);
    const ready1=!!document.querySelector('[data-setup-ready]'), title=document.getElementById('S').textContent;
    const next1=(document.querySelector('[data-setup-nextcard]')||{dataset:{}}).dataset.setupNextcard;
    nav('data-setup'); await w(300);
    const ready2=!!document.querySelector('[data-setup-ready]');
    return {groups,acct,learn,ready0,ready1,ready2,heading:/You’re ready to see clients/.test(title),next1,ov:document.getElementById('S').scrollWidth>document.getElementById('S').clientWidth+1};
  });
  ok(r.groups[0]==='core:account/clients/services/hours/booking/site/pay' && r.groups[1]==='extra:practice/forms/logo/invite/app', 'two groups: Ready to see clients, Make it yours ('+r.groups.join(' | ')+')');
  ok(r.acct==='1', '"Your account is ready" is already ticked');
  ok(r.learn, 'Learn the app section: walkthrough card');
  ok(!r.ready0 && r.ready1 && !r.ready2, 'ready moment shows once, when the first group is done, never again');
  ok(r.heading && r.next1==='practice', 'after the first group: heading says ready, next step moves to Make it yours');
  ok(!r.ov, 'groups: no overflow');
  await ctx.close(); }
// Ashley 2026-12-27: booking link and website setup "very clear": both say ON or OFF and what to do
{ const {ctx,page} = await open(NOSQ);
  const r = await page.evaluate(async()=>{
    const w=ms=>new Promise(r=>setTimeout(r,ms));
    const txt=id=>{const e=document.querySelector('[data-setup-step="'+id+'"]');return e?e.textContent.replace(/\s+/g,' '):'';};
    bookCfg.on=false; bookCfg.squareUrl=''; _setupSiteOn=()=>false;
    nav('data-setup'); await w(300);
    const offB=txt('booking'), offS=txt('site');
    nav('booking-link'); await w(400);
    const btn=document.querySelector('[data-book-turnon]')||[...document.querySelectorAll('#S button')].find(b=>/Choose my link name/.test(b.textContent));
    const btnTxt=btn?btn.textContent.trim():'';
    _consultSlug='glowtest'; nav('booking-link'); await w(300);
    const b2=document.querySelector('[data-book-turnon]'); if(b2)b2.click(); await w(300);
    const onAfter=bookCfg.on, btnGone=!document.querySelector('[data-book-turnon]');
    _bookHasOpenHours=()=>false; nav('data-setup'); await w(300); const almost=txt('booking');
    _bookHasOpenHours=()=>true; _setupSiteOn=()=>true; nav('data-setup'); await w(300);
    const onB=txt('booking'), onS=txt('site');
    const help=(helpArticles||[]).find(a=>a.id==='cal-link');
    return {offB,offS,btnTxt,onAfter,btnGone,almost,onB,onS,help:help?help.body:''};
  });
  ok(/Turn on online booking/.test(r.offB)&&/Off right now/.test(r.offB), 'setup: booking step says it is off ('+r.offB.slice(0,90)+')');
  ok(/Make your website and turn it on/.test(r.offS)&&/Off right now/.test(r.offS), 'setup: website step says it is off');
  ok(/turn it on|Turn on my booking link/.test(r.btnTxt), 'booking screen: a clear turn-it-on button when it is off ('+r.btnTxt+')');
  ok(r.onAfter&&r.btnGone, 'booking screen: the button turns it on and goes away');
  ok(/Almost on/.test(r.almost), 'setup: on with no hours says to set hours, not done');
  ok(/^.*On\. Clients can book you online at .*\/book\/glowtest/.test(r.onB)&&/On\. Your website is live/.test(r.onS), 'setup: both say On, with the link');
  ok(/You do not need Square/.test(r.help), 'help: booking link article says you do not need Square');
  await ctx.close(); }
// first-time tips: only for providers who set up from this build, once per screen, Got it ends it
{ const {ctx,page} = await open(NOSQ);
  const r = await page.evaluate(async()=>{
    const w=ms=>new Promise(r=>setTimeout(r,ms));
    nav('messages'); await w(200);
    const oldProvider=!!document.querySelector('[data-first-tip]');
    localStorage.setItem('schints_on','1');
    const seen={};
    for(const s of ['clients','calendar','messages','forms','payments']){nav(s);await w(1100);const t=document.querySelector('[data-first-tip="'+s+'"]');seen[s]=t?t.textContent.replace(/\s+/g,' ').trim():'';}
    nav('messages'); await w(200);
    const again=!!document.querySelector('[data-first-tip="messages"]');
    document.querySelector('[data-first-tip="messages"] button:last-child').click(); await w(100);
    const gone=!document.querySelector('[data-first-tip="messages"]');
    nav('home'); await w(100); nav('messages'); await w(200);
    const after=!!document.querySelector('[data-first-tip="messages"]');
    // the "Show me how" button opens the help article and ends the tip
    nav('payments'); await w(200);
    const pbtn=document.querySelector('[data-first-tip="payments"] button');
    if(pbtn)pbtn.click(); await w(200);
    const art=!!(_gd&&_gd.id==='take-payment');endGuide();
    nav('payments'); await w(200);
    return {oldProvider,seen,again,gone,after,art,payGone:!document.querySelector('[data-first-tip="payments"]'),ov:document.getElementById('S').scrollWidth>document.getElementById('S').clientWidth+1};
  });
  ok(!r.oldProvider, 'tips: a provider who set up before this build sees none');
  ok(Object.values(r.seen).every(Boolean), 'tips: each main screen shows one tip the first time ('+Object.keys(r.seen).filter(k=>r.seen[k]).join(',')+')');
  ok(/Send to clients, then Select all/.test(r.seen.messages) && /Take a payment/.test(r.seen.payments), 'tips name the features cancellers could not find (send to all, take payment)');
  ok(r.again && r.gone && !r.after, 'tips: shows at most twice, Got it ends it for good');
  ok(r.art && r.payGone, 'tips: Show me how starts the take-a-payment guide and ends that tip');
  ok(!r.ov, 'tips: no overflow');
  await ctx.close(); }
// the device report carries her checklist as step ids, so the daily brief can see where she stopped
{ const {ctx,page} = await open(NOSQ);
  let body=null; await page.route('**/api/device-report*', r=>{body=JSON.parse(r.request().postData()||'{}');r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'});});
  await page.evaluate(async()=>{CL['c9']={id:'c9',name:'R'};try{Cloud.token=Cloud.token||'TESTTOKEN';}catch(e){} _devRepAt=0; await _sendDeviceReport();});
  await page.waitForTimeout(300);
  const rep=body&&body.report||{};
  ok(rep.setupDone==='account,clients' && rep.setupNext==='services' && rep.setupCore===2 && rep.setupCoreOf===7, 'device report: setupDone '+rep.setupDone+', next '+rep.setupNext+', core '+rep.setupCore+'/'+rep.setupCoreOf);
  const fs=await import('fs');const src=fs.readFileSync(new URL('../slickchart-vercel/lib/device-report.js',import.meta.url),'utf8').replace(/^import .*$/mg,'');
  const {cleanReport}=await import('data:text/javascript,'+encodeURIComponent(src));
  const c=cleanReport({setupDone:'account,<b>Jane</b> Doe,pay',setupNext:'Booking!',setupCore:3,setupCoreOf:6});
  ok(c.setupDone==='account,bjanebdoe,pay'&&c.setupNext==='booking'&&c.setupCore===3, 'server keeps only lowercase letters and commas ('+c.setupDone+')');
  await ctx.close(); }
ok(!errs.length, 'no page errors'+(errs.length?': '+errs.slice(0,3).join(' | '):''));
await browser.close();
console.log(fails?`\n${fails} FAILED`:'\nALL PASS'); process.exit(fails?1:0);
