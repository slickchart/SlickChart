// Short "Watch how" clips for each "Show me how" guide (2026-12-09, onboarding phase 3).
// Plays every guide in _GUIDES on the provider DEMO (sample clients only, never a real account), takes a
// frame per step with the guide's own ring and words on screen, and joins them into a 20-40 s vertical mp4
// per guide in slickchart-vercel/assets/guides/. Re-run after the screens or the guide words change:
//   (serve slickchart-vercel on :8899)  node scratchpad/guide-videos/record.mjs
// The words in the video are the guide's own `say` lines, so the video and the live guide never disagree.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
const ROOT = new URL('../../slickchart-vercel/', import.meta.url).pathname;
const OUT = ROOT + 'assets/guides/';
const TMP = '/tmp/guide-frames/';
fs.mkdirSync(OUT,{recursive:true}); fs.rmSync(TMP,{recursive:true,force:true}); fs.mkdirSync(TMP,{recursive:true});
const b = await pw.chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
// What a provider would type on the steps that ask for typing (made-up, no real person).
const TYPE = {'add-client':{1:['#nc-name','Jamie Rivera']},'take-payment':{1:['#co-amt','95']},'send-all':{1:['#ss-msg','Hi {client_name}! Holiday gift cards are here. Reply to grab one.']}};
// Steps where the video also does the thing it describes, so the next frame shows the result.
const CLICK = {'booking-link':{0:'[onclick="_bookToggle()"]'}};
// Set-up the demo needs first so the video shows the finished screen (a link name; never a real one).
const PRE = {'booking-link':()=>{_consultSlug='glow-studio';window._consultHost=()=>'slickchart.app';}};
const ids = [];
async function frame(p,file){
  await p.evaluate(()=>{try{document.activeElement&&document.activeElement.blur();}catch(e){}});
  await p.waitForTimeout(250); await p.screenshot({path:file});
}
async function open(){
  const p = await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2});
  await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'}));
  await p.goto('http://localhost:8899/slickchart-provider-demo.html'); await p.waitForTimeout(7000);  // let boot finish redrawing first
  // the demo banner and setup prompts are not part of the lesson
  await p.addStyleTag({content:'#demo-banner,.demo-banner,[id*="demoBanner"],[class*="install-nudge"],[data-first-tip]{display:none!important}*:focus,*:focus-visible{outline:none!important}'});
  await p.evaluate(()=>{document.querySelectorAll('div,section').forEach(el=>{if(/^\s*🧪?\s*Live demo/.test(el.textContent||'')&&el.children.length<6&&el.offsetHeight<200)el.style.display='none';});
    document.querySelectorAll('button,[role=button]').forEach(x=>{if(/Reset demo/.test(x.textContent))x.closest('div').style.display='none';});
    try{localStorage.setItem('schints_on','0');}catch(e){}});
  return p;
}
const guides = await (async()=>{const p=await open();const g=await p.evaluate(()=>Object.keys(_GUIDES).map(id=>({id,title:_GUIDES[id].title,steps:_GUIDES[id].steps.map(s=>({tap:!!s.tap,say:s.say}))})));await p.close();return g;})();
for (const g of guides) {
  const p = await open();
  if(PRE[g.id]) await p.evaluate(PRE[g.id]);
  await p.evaluate(id=>startGuide(id),g.id); await p.waitForTimeout(1400);
  const frames=[];
  for (let i=0;i<g.steps.length;i++){
    const st=g.steps[i];
    await p.waitForFunction(i=>{const b=document.querySelector('[data-guide-bubble]');return b&&+b.getAttribute('data-guide-step')===i;},i,{timeout:4000}).catch(()=>{});
    const shown = await p.evaluate(i=>{const b=document.querySelector('[data-guide-bubble]');return b&&+b.getAttribute('data-guide-step')===i;},i);
    if(!shown){console.log('FAIL',g.id,'step',i+1,'did not show');process.exitCode=1;break;}
    const f=TMP+g.id+'-'+i+'.png'; await frame(p,f); frames.push({f,secs:Math.max(3.2,1.2+st.say.split(/\s+/).length*0.32)});
    const ty=TYPE[g.id]&&TYPE[g.id][i];
    if(ty){ await p.fill(ty[0],ty[1]).catch(e=>console.log('fill failed',g.id,e.message.slice(0,200))); await p.waitForTimeout(600); const f2=TMP+g.id+'-'+i+'b.png'; await frame(p,f2); frames.push({f:f2,secs:2.2}); }
    const ck=CLICK[g.id]&&CLICK[g.id][i];
    if(ck){ await p.evaluate(sel=>{const el=document.querySelector(sel);if(el)el.click();},ck); await p.waitForTimeout(900); const f3=TMP+g.id+'-'+i+'c.png'; await frame(p,f3); frames.push({f:f3,secs:2.2}); }
    if(i===g.steps.length-1) break;
    if(st.tap){ await p.evaluate(sel=>{const el=document.querySelector(sel);if(el)el.click();},(await p.evaluate(({id,i})=>_GUIDES[id].steps[i].sel,{id:g.id,i}))); }
    else await p.click('[data-guide-next]');
    await p.waitForTimeout(1500);
  }
  await p.close();
  if(frames.length<g.steps.length) continue;
  // join with short crossfades, 720 wide, H.264 for every phone
  const args=['-y']; frames.forEach(x=>args.push('-loop','1','-t',String(x.secs),'-i',x.f));
  let chain='',last='[0:v]',off=0; const fade=0.35;
  for(let k=1;k<frames.length;k++){off+=frames[k-1].secs-fade;chain+=`${last}[${k}:v]xfade=transition=fade:duration=${fade}:offset=${off.toFixed(2)}[v${k}];`;last=`[v${k}]`;}
  chain+=`${last}scale=720:-2,format=yuv420p[out]`;
  args.push('-filter_complex',chain,'-map','[out]','-r','30','-c:v','libx264','-crf','26','-preset','slow','-movflags','+faststart',OUT+g.id+'.mp4');
  execFileSync('ffmpeg',args,{stdio:'ignore'});
  execFileSync('ffmpeg',['-y','-i',frames[0].f,'-vf','scale=360:-2','-q:v','4',OUT+g.id+'-poster.jpg'],{stdio:'ignore'});
  const total=frames.reduce((a,x)=>a+x.secs,0)-fade*(frames.length-1);
  console.log('made',g.id,total.toFixed(1)+'s',Math.round(fs.statSync(OUT+g.id+'.mp4').size/1024)+'KB');
  ids.push(g.id);
}
await b.close();
console.log('videos:',ids.join(', '));
