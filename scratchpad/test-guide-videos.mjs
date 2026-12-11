// "Watch" videos for each "Show me how" guide (2026-12-09, onboarding phase 3). Every guide named in
// _GUIDE_VIDEOS has its mp4 and poster on disk with the length the button says, the Watch buttons open it,
// and "Now try it with me" starts the live guide.
//   node scratchpad/test-guide-videos.mjs   (serve slickchart-vercel on :8899; ENGINE=webkit for Safari)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
const ROOT = new URL('../slickchart-vercel/', import.meta.url).pathname;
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
  const vids = await page.evaluate(()=>({map:_GUIDE_VIDEOS,guides:Object.keys(_GUIDES)}));
  if (width===390) for (const [id,secs] of Object.entries(vids.map)) {
    ok(vids.guides.includes(id), `${id}: is a real guide`);
    const mp4=ROOT+'assets/guides/'+id+'.mp4', jpg=ROOT+'assets/guides/'+id+'-poster.jpg';
    ok(fs.existsSync(mp4)&&fs.existsSync(jpg)&&fs.statSync(mp4).size<1.5e6, `${id}: video and poster on disk, under 1.5 MB`);
    const dur=+execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',mp4]).toString();
    ok(Math.abs(dur-secs)<1.5, `${id}: the button says ${secs}s and the video is ${dur.toFixed(1)}s`);
    const codec=execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=codec_name,pix_fmt','-of','csv=p=0',mp4]).toString().trim();
    ok(codec==='h264,yuv420p', `${id}: H.264 yuv420p so every iPhone plays it (${codec})`);
  }
  // Help list: a Watch button per video; tapping it opens the video, not the guide
  await page.evaluate(()=>nav('help')); await page.waitForTimeout(300);
  const btns = await page.evaluate(()=>[...document.querySelectorAll('[data-guide-video]')].map(b=>b.getAttribute('data-guide-video')));
  ok(btns.length>=4 && btns.every(id=>vids.map[id]), `${width}: Help shows a Watch button on each guide with a video (${btns.join(',')})`);
  await page.click('[data-guide-video="add-client"]'); await page.waitForTimeout(500);
  const ov = await page.evaluate(()=>{const v=document.getElementById('guide-video');return {v:!!v,src:v&&v.getAttribute('src'),poster:v&&v.getAttribute('poster'),guide:!!_gd};});
  ok(ov.v && ov.src==='/assets/guides/add-client.mp4' && ov.poster==='/assets/guides/add-client-poster.jpg' && !ov.guide, `${width}: Watch opens the video only`);
  const served = await page.evaluate(async()=>{const r=await fetch('/assets/guides/add-client.mp4',{method:'HEAD'});return r.status;});
  ok(served===200, `${width}: the video is served (${served})`);
  if (ENGINE==='webkit') {
    const meta = await page.evaluate(()=>new Promise(r=>{const v=document.getElementById('guide-video');if(v.readyState>=1)return r(v.duration);v.addEventListener('loadedmetadata',()=>r(v.duration));v.addEventListener('error',()=>r(-1));setTimeout(()=>r(-2),6000);}));
    ok(meta>10, `${width}: Safari loads the video (${meta.toFixed?meta.toFixed(1):meta}s)`);
  }
  await page.click('[data-guide-video-try]'); await page.waitForTimeout(900);
  ok(await page.evaluate(()=>!document.getElementById('guide-video-ov')&&_gd&&_gd.id==='add-client'&&!!document.querySelector('[data-guide-bubble]')), `${width}: "Now try it with me" closes the video and starts the guide`);
  await page.evaluate(()=>endGuide());
  // close by tapping outside
  await page.evaluate(()=>openGuideVideo('send-all')); await page.waitForTimeout(200);
  await page.mouse.click(10,10); await page.waitForTimeout(200);
  ok(await page.evaluate(()=>!document.getElementById('guide-video-ov')), `${width}: tapping outside closes the video`);
  // setup checklist: the next step's card has Show me how + Watch
  await page.evaluate(()=>{_setupMark('cash');nav('data-setup');}); await page.waitForTimeout(400);
  const card = await page.evaluate(()=>({g:(document.querySelector('[data-setup-guide]')||{}).getAttribute?.('data-setup-guide'),w:(document.querySelector('[data-setup-video]')||{}).getAttribute?.('data-setup-video')}));
  ok(card.g==='add-client' && card.w===card.g, `${width}: the next-step card offers Watch beside Show me how (${card.g||'no guide on this step'})`);
  ok(await page.evaluate(()=>document.getElementById('S').scrollWidth<=document.getElementById('S').clientWidth+1), `${width}: no overflow`);
  await ctx.close();
}
// iPhone home-screen app: the notch takes 47px and the home bar 34px (env() set as on a phone, as the
// sweep does). The close buttons and "Now try it with me" must sit clear of them (2026-12-11 sweep).
{ const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}});
  const page = await ctx.newPage(); page.on('pageerror',e=>errs.push(e.message));
  await page.addInitScript(()=>{localStorage.setItem('sc_token','T');localStorage.setItem('sc_onboarded','1');});
  await page.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"data":{},"clients":[],"events":[]}'}));
  await page.route('**/slickchart.html',async r=>{const res=await r.fetch();const body=(await res.text()).replace(/env\(\s*safe-area-inset-top\s*(,[^)]*)?\)/g,'47px').replace(/env\(\s*safe-area-inset-bottom\s*(,[^)]*)?\)/g,'34px').replace(/env\(\s*safe-area-inset-(left|right)\s*(,[^)]*)?\)/g,'0px');r.fulfill({response:res,body});});
  await page.goto('http://localhost:8899/slickchart.html',{waitUntil:'load'}); await page.waitForTimeout(2600);
  await page.evaluate(()=>{const ls=document.getElementById('login-screen');if(ls)ls.remove();});
  for (const id of ['add-client','take-payment']) {
    await page.evaluate(id=>openGuideVideo(id),id); await page.waitForTimeout(300);
    const r = await page.evaluate(()=>{const ov=document.getElementById('guide-video-ov');const c=ov.querySelector('[aria-label=Close]').getBoundingClientRect();const t=ov.querySelector('[data-guide-video-try]').getBoundingClientRect();return {ct:Math.round(c.top),tb:Math.round(t.bottom),h:innerHeight};});
    ok(r.ct>=47, `notch: ${id} video close button clears the notch (top ${r.ct}, notch 47)`);
    ok(r.tb<=r.h-34, `notch: ${id} "Now try it with me" clears the home bar (bottom ${r.tb} of ${r.h}, bar 34)`);
    await page.evaluate(()=>closeGuideVideo());
  }
  await page.evaluate(()=>openSetupWalkthrough()); await page.waitForTimeout(300);
  const w = await page.evaluate(()=>{const ov=document.getElementById('setup-walkthrough-ov');return Math.round(ov.querySelector('[aria-label=Close]').getBoundingClientRect().top);});
  ok(w>=47, `notch: setup walkthrough close button clears the notch (top ${w}, notch 47)`);
  await page.evaluate(()=>closeSetupWalkthrough());
  await ctx.close(); }
ok(!errs.length,'no page errors'+(errs.length?': '+errs.slice(0,3).join(' | '):''));
await browser.close(); console.log(fails?`\n${fails} FAILED`:'\nALL PASS'); process.exit(fails?1:0);
