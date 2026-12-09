// "Show me how" guides (2026-12-09, phase 2 of "Perfect provider onboarding and tutorials"). Each guide rings the
// real button on the real screen, step by step; a tap step moves on when she taps that button. Every guide must
// find every one of its buttons (a ring on each step), finish with Done, and leave nothing behind.
//   node scratchpad/test-show-me-how.mjs   (serve slickchart-vercel on :8899; ENGINE=webkit for Safari)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const ENGINE = process.env.ENGINE || 'chromium';
const browser = ENGINE==='webkit' ? await pw.webkit.launch() : await pw.chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)fails++;};
const errs=[];
for (const width of [390,1280]) {
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width,height:844}});
  const page = await ctx.newPage(); page.on('pageerror',e=>errs.push(e.message));
  await page.addInitScript(()=>{localStorage.setItem('sc_token','T');localStorage.setItem('sc_onboarded','1');});
  await page.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"data":{},"clients":[],"events":[]}'}));
  await page.goto('http://localhost:8899/slickchart.html',{waitUntil:'load'}); await page.waitForTimeout(2600);
  await page.evaluate(()=>{const ls=document.getElementById('login-screen');if(ls)ls.remove();});
  const ids = await page.evaluate(()=>Object.keys(_GUIDES));
  for (const id of ids) {
    await page.evaluate(id=>{document.querySelectorAll('#send-sheet').forEach(x=>x.remove());nav('home');startGuide(id);},id);
    const n = await page.evaluate(id=>_GUIDES[id].steps.length,id);
    const rings=[];
    for (let i=0;i<n;i++){
      await page.waitForTimeout(900);
      const st = await page.evaluate(()=>({i:_gd&&_gd.i,ring:!!document.querySelector('[data-guide-ring]'),bubble:(document.querySelector('[data-guide-bubble]')||{}).textContent||'',tap:!!(_GUIDES[_gd.id].steps[_gd.i].tap),next:!!document.querySelector('[data-guide-next]')}));
      rings.push(st.ring);
      if(!st.ring) console.log('   no ring:',id,'step',i+1);
      if(st.tap){ const sel=await page.evaluate(()=>_GUIDES[_gd.id].steps[_gd.i].sel);
        if(id==='add-client'&&i===2) await page.fill('#nc-name','Guide Test Client');
        await page.click(sel); await page.waitForTimeout(700);
        const moved = await page.evaluate(i=>!_gd||_gd.i>i,i); ok(moved, `${width} ${id}: tapping the ringed button moves on (step ${i+1})`); }
      else { try{ await page.click('[data-guide-next]',{timeout:4000}); }catch(e){ ok(false, width+' '+id+' step '+(i+1)+': Next could not be tapped ('+String(e.message).match(/<[^>]*> from[^\n]*/)+')'); await page.evaluate(()=>_guideNext()); } }
    }
    await page.waitForTimeout(300);
    const end = await page.evaluate(id=>({gone:!document.getElementById('guide-ov')&&!_gd,done:localStorage.getItem('scguide_'+id)}),id);
    ok(rings.every(Boolean), `${width} ${id}: every step rings its button (${rings.map(r=>r?'Y':'n').join('')})`);
    ok(end.gone && end.done==='done', `${width} ${id}: finishes, overlay gone, marked done`);
  }
  // added client really saved through the guide
  ok(await page.evaluate(()=>Object.values(CL).some(c=>c&&c.name==='Guide Test Client')), `${width}: the add-client guide made a real client`);
  // End guide works mid-way
  await page.evaluate(()=>startGuide('send-all')); await page.waitForTimeout(800);
  await page.click('[data-guide-end]'); await page.waitForTimeout(200);
  ok(await page.evaluate(()=>!document.getElementById('guide-ov')&&localStorage.getItem('scguide_send-all')==='done'), `${width}: End guide closes it (a finished guide stays marked done)`);
  // starting points
  const starts = await page.evaluate(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));nav('help');await w(300);const h=document.querySelectorAll('[data-guide-start]').length;nav('data-setup');await w(300);return {help:h,setup:document.querySelectorAll('[data-guide-start]').length};});
  ok(starts.help>=4 && starts.setup>=4, `${width}: guides listed in Help (${starts.help}) and on the setup checklist (${starts.setup})`);
  await ctx.close();
}
ok(!errs.length,'no page errors'+(errs.length?': '+errs.slice(0,3).join(' | '):''));
await browser.close(); console.log(fails?`\n${fails} FAILED`:'\nALL PASS'); process.exit(fails?1:0);
