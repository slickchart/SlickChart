// Courses tab with no courses (every new provider since the starter courses were retired) used to be a
// blank page under a search bar. It now says what a course is and where to start, with no second
// "new course" button (one home per action), and the search bar shows only when there is something to search.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const E=process.env.PW_ENGINE||'chromium';const PORT=process.env.PORT||8900;
const b=E==='webkit'?await pw.webkit.launch():await pw.chromium.launch();
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  ok   ':'  FAIL ')+m);};
for (const [n,vp] of [['phone',{width:390,height:844}],['mac',{width:1440,height:900}]]){
 const ctx=await b.newContext({viewport:vp,serviceWorkers:'block'});const p=await ctx.newPage();
 await p.addInitScript(()=>{localStorage.setItem('sc_token','eyJ1IjoicHJvdl9hc2gifQ.sig');localStorage.setItem('sc_onboarded','1');localStorage.setItem('sc_cloud_seeded','1');});
 await p.route('**/api/**',r=>{const u=r.request().url();r.fulfill({status:200,contentType:'application/json',body:u.includes('cloud-status')?'{"enabled":true}':u.includes('/api/store')?'{"data":{}}':'{"ok":true,"data":{},"clients":[],"events":[],"items":[]}'})});
 await p.route(/^(?!http:\/\/localhost:\d+).*/,r=>r.abort());
 await p.goto(`http://localhost:${PORT}/slickchart.html`);await p.waitForTimeout(2500);
 const r=await p.evaluate(async()=>{courses.splice(0,courses.length);_fgTab='courses';nav('forms');await new Promise(r=>setTimeout(r,300));
  const S=document.getElementById('S');const e=S.querySelector('.courses-empty');
  const news=[...S.querySelectorAll('button')].filter(x=>/new course|first course/i.test(x.innerText));
  const search=[...S.querySelectorAll('input')].some(i=>/Search courses/.test(i.placeholder||''));
  return {shown:!!(e&&e.offsetParent),txt:e?e.innerText:'',news:news.length,search,ink:e?getComputedStyle(e.querySelector('div:nth-child(2)')).color:''};});
 ok(r.shown&&/No courses yet/.test(r.txt)&&/New course/.test(r.txt),`${n}: empty courses tab says what to do ("${r.txt.replace(/\n/g,' / ')}")`);
 ok(r.news===1,`${n}: exactly one New course button (${r.news})`);
 ok(!r.search,`${n}: no search bar when there are no courses`);
 const r2=await p.evaluate(async()=>{courses.push({id:'ct_x',title:'Aftercare basics',icon:'ti-book',bg:'',ic:'',bdg:'bg',status:'Draft',price:'Free',lessons:[]});_fgTab='courses';nav('forms');await new Promise(r=>setTimeout(r,300));
  const S=document.getElementById('S');return {empty:!!S.querySelector('.courses-empty'),cards:S.querySelectorAll('.course-card').length,search:[...S.querySelectorAll('input')].some(i=>/Search courses/.test(i.placeholder||''))};});
 ok(!r2.empty&&r2.cards===1&&r2.search,`${n}: with a course, the card and search show and the empty note is gone`);
 // dark mode: the note stays readable
 const d=await p.evaluate(async()=>{courses.splice(0,courses.length);_scSetTheme('dark');_fgTab='courses';nav('forms');await new Promise(r=>setTimeout(r,300));
  const e=document.querySelector('#S .courses-empty');const L=c=>{const m=c.match(/\d+(\.\d+)?/g).map(Number);const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(m[0])+.7152*f(m[1])+.0722*f(m[2]);};
  const fg=getComputedStyle(e.children[2]).color;let el=e,bg='';while(el){const c=getComputedStyle(el).backgroundColor;if(c&&!/rgba\(0, 0, 0, 0\)|transparent/.test(c)){bg=c;break;}el=el.parentElement;}
  const a=L(fg),c=L(bg);return ((Math.max(a,c)+.05)/(Math.min(a,c)+.05));});
 ok(d>=4.5,`${n}: dark mode note contrast ${d.toFixed(2)}:1`);
 await ctx.close();}
await b.close();console.log(`${E} test-courses-empty-state: ${pass}/${pass+fail} passed`);process.exit(fail?1:0);
