// Help "Ask a question" (2026-12-09, onboarding phase 2): answers only from the help articles, cites the
// article, says "not sure" instead of guessing, and sends money / account / lost-data / medical questions
// straight to a person with no AI call. AI is stubbed; everything else is the real app.
//   node scratchpad/test-help-ask.mjs   (serve slickchart-vercel on :8899; ENGINE=webkit for Safari)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENGINE = process.env.ENGINE || 'chromium';
const browser = ENGINE==='webkit' ? await pw.webkit.launch() : await pw.chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)fails++;};
const errs=[];
for (const width of [390,1280]) {
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width,height:844}}); const page = await ctx.newPage();
  page.on('pageerror',e=>errs.push(e.message));
  let aiCalls=0, aiBody=null, aiReply='', aiStatus=200;
  await page.addInitScript(()=>{localStorage.setItem('sc_token','T');localStorage.setItem('sc_onboarded','1');});
  await page.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"data":{},"clients":[],"events":[]}'}));
  await page.route('**/api/ai*',r=>{aiCalls++;aiBody=JSON.parse(r.request().postData()||'{}');r.fulfill({status:aiStatus,contentType:'application/json',body:aiStatus===200?JSON.stringify({enabled:true,content:[{type:'text',text:aiReply}]}):'{"error":"down"}'});});
  await page.goto('http://localhost:8899/slickchart.html',{waitUntil:'load'}); await page.waitForTimeout(2600);
  await page.evaluate(()=>{const l=document.getElementById('login-screen');if(l)l.remove();aiEnabled=true;nav('help');});
  await page.waitForTimeout(300);
  ok(await page.evaluate(()=>!!document.querySelector('[data-help-ask] #help-ask-q')), `${width}: Help shows "Ask a question"`);
  const ask = async (q)=>{ await page.fill('#help-ask-q',q); await page.click('[data-help-ask-go]'); await page.waitForTimeout(500);
    return page.evaluate(()=>{const a=document.querySelector('[data-help-ask-answer]');return {kind:a&&a.getAttribute('data-help-ask-answer'),text:a?a.textContent:'',src:[...document.querySelectorAll('#help-ask-out [data-help-ask-src]')].map(b=>b.getAttribute('data-help-ask-src')),human:!!document.querySelector('#help-ask-out [data-help-ask-human]'),log:JSON.stringify(JSON.parse(localStorage.getItem('scnat_log')||'[]'))};}); };
  // 1. a real answer, with its source
  aiReply = 'ARTICLE|[gs-sample]\nOpen Settings and tap Remove sample data. Maya goes away.';
  let r = await ask('How do I get rid of the sample client?');
  ok(aiCalls===1 && /ONLY the help articles/.test(aiBody.messages[0].content) && /\[gs-sample\]/.test(aiBody.messages[0].content) && aiBody.model==='claude-haiku-4-5-20251001', `${width}: the question goes to the AI with every help article`);
  ok(r.kind==='gs-sample' && /Remove sample data/.test(r.text) && r.src.join()==='gs-sample' && !r.human, `${width}: answer shown with a link to its article (${r.kind}, ${r.src})`);
  await page.click('#help-ask-out [data-help-ask-src]'); await page.waitForTimeout(300);
  ok(await page.evaluate(()=>/Removing the sample client/.test(document.getElementById('S').textContent)), `${width}: the link opens that article`);
  await page.evaluate(()=>nav('help')); await page.waitForTimeout(200);
  // 2. NONE -> not sure, logged for the brief
  aiReply = 'NONE';
  r = await ask('Can it make me a latte?');
  ok(r.kind==='none' && /not sure/.test(r.text) && r.human, `${width}: NONE says "not sure" and offers Ask Ashley`);
  // 3. an id that is not an article -> treated as not sure (never cite a made-up article)
  aiReply = 'ARTICLE|made-up-id\nGo to the secret menu.';
  r = await ask('Where is the secret menu?');
  ok(r.kind==='none' && !/secret menu/i.test(r.text), `${width}: an unknown article id is never shown as an answer`);
  // 4. money / account / lost data / medical: no AI call at all
  const before = aiCalls;
  for (const q of ['I was charged twice, can I get a refund?','My client notes are missing','Is this HIPAA compliant?','How do I cancel my subscription?']) {
    r = await ask(q);
    ok(r.kind==='human' && r.human, `${width}: "${q}" goes to a person`);
  }
  ok(aiCalls===before, `${width}: none of those reached the AI`);
  // 5. AI error
  aiStatus=500; aiReply='';
  r = await page.evaluate(async()=>{document.getElementById('help-ask-q').value='How do I add a client?';await _helpAsk('How do I add a client?');return document.getElementById('help-ask-out').textContent;});
  ok(/can’t look that up right now/.test(r), `${width}: an AI error says so plainly`);
  aiStatus=200;
  const log = await page.evaluate(()=>localStorage.getItem('scnat_log')||'');
  ok(/help-miss/.test(log) && /help-human/.test(log) && /help-ask/.test(log), `${width}: misses, people-questions and answers are noted for the daily brief`);
  // 6. empty search offers "Ask it as a question"
  await page.evaluate(()=>{nav('help');}); await page.waitForTimeout(200);
  await page.fill('#help-q','zzqx nothing matches'); await page.dispatchEvent('#help-q','input'); await page.waitForTimeout(300);
  ok(await page.evaluate(()=>!!document.querySelector('[data-help-ask-from-search]')), `${width}: no search results offers "Ask it as a question"`);
  // 7. AI off hides it
  await page.evaluate(()=>{aiEnabled=false;nav('help');}); await page.waitForTimeout(200);
  ok(await page.evaluate(()=>!document.querySelector('[data-help-ask]')), `${width}: with AI off the box is hidden`);
  ok(await page.evaluate(()=>document.getElementById('S').scrollWidth<=document.getElementById('S').clientWidth+1), `${width}: no overflow`);
  await ctx.close();
}
ok(!errs.length,'no page errors'+(errs.length?': '+errs.slice(0,3).join(' | '):''));
await browser.close(); console.log(fails?`\n${fails} FAILED`:'\nALL PASS'); process.exit(fails?1:0);
