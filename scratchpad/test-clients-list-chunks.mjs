// Long client list: first rows draw at once, the rest a moment later, and nothing a provider does can
// miss a row (2026-12-30, "Make SlickChart load much faster"). Also the Square-key purge shortcut.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import http from 'http'; import fs from 'fs'; import path from 'path';
const ROOT = new URL('../slickchart-vercel/', import.meta.url).pathname;
const PORT = 8000 + Math.floor(Math.random() * 900);
const srv = http.createServer((q, s) => { const p = decodeURIComponent(q.url.split('?')[0]); const f = path.join(ROOT, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.statusCode = 404; return s.end(); }
  s.setHeader('content-type', /\.html$/.test(f) ? 'text/html' : /\.js$/.test(f) ? 'text/javascript' : /\.woff2$/.test(f) ? 'font/woff2' : 'application/octet-stream'); s.end(fs.readFileSync(f)); }).listen(PORT);
const engine = process.env.PW_ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const browser = await engine.launch(process.env.PW_ENGINE === 'webkit' ? {} : (fs.existsSync('/opt/pw-browsers/chromium')?{ executablePath: '/opt/pw-browsers/chromium' }:{}));
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs=[]; page.on('pageerror', e => errs.push(String(e.message).slice(0,200)));
const now = Date.now(); const N=+process.env.N||700;
const clients = {}; const recs={}, home={}, sums={};
for (let i = 0; i < N; i++) { const id = 'sq_C' + i;
  const notes=[];for(let j=0;j<6;j++)notes.push({id:'n'+i+'_'+j,date:new Date(now-86400000*30*j).toISOString().slice(0,10),text:'Performed hydrating facial with enzyme peel, extractions on T-zone, LED 10 min. Skin responded well, mild redness. '.repeat(3),_ts:now-86400000*30*j});
  clients[id] = { id, name: ['Ava','Bea','Cora','Dana','Eve'][i%5]+' '+['Lane','Moss','Reed','Stone'][i%4]+' '+i, email:'c'+i+'@ex.com', phone:'555010'+String(i).padStart(4,'0'), squareId:'C'+i, created: now-86400000*90, _ts: now-86400000*3, notes, visits: notes.map(n=>({date:n.date,svc:'Facial'})), forms:[{id:'f'+i,title:'Intake',answers:{a:'yes',b:'no',c:'some text here'}}], tags:['vip'] };
  recs[id]=['p1','p2','p3']; home[id]=['Cleanser AM','SPF daily','Retinol PM']; sums[id]=[{_ts:now,text:'Summary '.repeat(40)}]; }
const evc=[],eve=[];for(let i=0;i<N;i++){evc.push({id:'sq_C'+i,name:clients['sq_C'+i].name,email:'c'+i+'@ex.com',phone:clients['sq_C'+i].phone,token:'tk'+i,opened_at:i%3?null:new Date(now).toISOString()});}
for(let i=0;i<400;i++)eve.push({id:'ev'+i,client_id:'sq_C'+(i%N),type:i%2?'form':'message',created_at:new Date(now-i*3600000).toISOString(),payload:{formId:'f'+i,title:'Intake',answers:{q1:'Yes',q2:'No','q3':'Some longer answer text '.repeat(5)},text:'hello'}});
const EVB=JSON.stringify({ok:true,clients:evc,events:eve});
const seed = { sc_clients: JSON.stringify(clients), sc_onboarded:'1', sc_professions: JSON.stringify(['esthetician']), sc_wsname: JSON.stringify('Test Studio'), sc_bizinfo: JSON.stringify({name:'Test Studio',phone:'5550100000',email:'s@ex.com'}), sc_client_recs: JSON.stringify(recs), sc_client_homecare: JSON.stringify(home), sc_session_summaries: JSON.stringify(sums) };
await page.addInitScript(() => { try { localStorage.setItem('sc_onboarded','1'); localStorage.setItem('sc_token','TESTTOKEN'); localStorage.setItem('sc_login_email','new@spa.com'); localStorage.setItem('sc_hide_sample','1'); } catch (e) {} window.open=()=>null; });
await page.route('**/api/**', r => { const u = r.request().url(); const m = r.request().method();
  if (u.includes('cloud-status')) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"enabled":true}' });
  if (u.includes('/api/store') && m === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: seed }) });
  if (u.includes('/api/square/')) return r.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"x","code":"nosquare"}' });
  if (u.includes('/api/clients') && m === 'GET' && (globalThis.__evn=(globalThis.__evn||0)+1)) return r.fulfill({ status: 200, contentType: 'application/json', headers:{ETag:'"e1"'}, body: EVB });
  return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"data":{},"clients":[],"events":[],"appointments":[],"items":[]}' }); });
await page.route(/^(?!http:\/\/localhost:\d+).*/, r => r.abort());
await page.goto('http://localhost:'+PORT+'/slickchart.html', { waitUntil: 'load' });
await page.waitForTimeout(9000);
let pass=0,fail=0;const ok=(c,m,d)=>{if(c){pass++;console.log('PASS',m);}else{fail++;console.log('FAIL',m,d!==undefined?JSON.stringify(d):'');}};
let r=await page.evaluate(()=>{nav('clients');const now=document.querySelectorAll('#S .client-card').length;return {now,ph:!!document.getElementById('cl-rest')};});
ok(r.now>=60&&r.now<100&&r.ph,'first rows only right after the tap ('+r.now+')',r);
await page.waitForTimeout(1500);
r=await page.evaluate(()=>({all:document.querySelectorAll('#S .client-card').length,ph:!!document.getElementById('cl-rest'),norole:[...document.querySelectorAll('#S .client-card')].filter(c=>c.getAttribute('role')!=='button'||c.getAttribute('tabindex')!=='0').length,cv:getComputedStyle(document.querySelector('#S .client-card')).contentVisibility}));
ok(r.all===N&&!r.ph,'every client is on the list a moment later ('+r.all+'/'+N+')',r);
ok(r.norole===0,'rows added later are buttons for screen readers too',r);
ok(r.cv==='auto'||r.cv===undefined,'rows skip off-screen layout (content-visibility '+r.cv+')');
r=await page.evaluate(()=>{const names=[...document.querySelectorAll('#S .client-card')].map(c=>c.textContent.trim().slice(0,30));const sorted=[...names].sort((a,b)=>a.localeCompare(b,undefined,{sensitivity:'base'}));return {same:names.length===new Set(names).size,first:names[0],last:names[names.length-1]};});
ok(r.same,'no row drawn twice',r);
// Search typed the instant the screen opens still finds the LAST client.
r=await page.evaluate(async(n)=>{nav('home');nav('clients');const i=[...document.querySelectorAll('#S input')].find(x=>x.id!=='askbook-input');i.value=String(n-1);i.dispatchEvent(new Event('input',{bubbles:true}));const vis=[...document.querySelectorAll('#S .client-card')].filter(e=>!e.classList.contains('srch-hide'));await new Promise(r=>setTimeout(r,800));const vis2=[...document.querySelectorAll('#S .client-card')].filter(e=>!e.classList.contains('srch-hide'));return {n:vis.length,t:vis.map(e=>e.textContent.trim().slice(0,30)),n2:vis2.length,all:document.querySelectorAll('#S .client-card').length};},N);
ok(r.n>=1&&r.t.some(x=>x.includes(String(N-1)))&&r.n2===r.n,'search typed at once finds the client at the end, and stays right',r);
// A search typed while the rest is still coming applies to the late rows.
r=await page.evaluate(async()=>{nav('home');nav('clients');const i=[...document.querySelectorAll('#S input')].find(x=>x.id!=='askbook-input');i.value='zzzz';
  // bypass the flush to model a value already in the box when late rows land
  await new Promise(r=>setTimeout(r,800));return [...document.querySelectorAll('#S .client-card')].slice(60).filter(e=>!e.classList.contains('srch-hide')).length;});
ok(r===0,'rows that arrive after text is already in the search box follow it ('+r+' late rows showing for "zzzz")',r);
// Back to a deep spot in the list puts her back there.
r=await page.evaluate(async()=>{nav('home');nav('clients');await new Promise(r=>setTimeout(r,1200));const cards=[...document.querySelectorAll('#S .client-card')];const target=cards[cards.length-40];target.scrollIntoView();await new Promise(r=>setTimeout(r,200));const y=Math.max(S.scrollTop,window.scrollY);
  nav('client',Object.keys(CL)[5]);await new Promise(r=>setTimeout(r,200));navBack();await new Promise(r=>setTimeout(r,400));const y2=Math.max(S.scrollTop,window.scrollY);return {y,y2,all:document.querySelectorAll('#S .client-card').length};});
ok(r.y>2000&&Math.abs(r.y2-r.y)<60,'Back returns to the same spot deep in the list',r);
// Leaving before the rest is drawn: nothing is added to the next screen.
r=await page.evaluate(async()=>{nav('home');nav('clients');nav('home');await new Promise(r=>setTimeout(r,800));return {cards:document.querySelectorAll('#S .client-card').length,scr:_navCur.screen};});
ok(r.cards===0&&r.scr==='home','leaving at once leaves the next screen alone',r);
// Filters still list everything they should.
r=await page.evaluate(async()=>{nav('clients');_setClientFilter('all');await new Promise(r=>setTimeout(r,1200));return document.querySelectorAll('#S .client-card').length;});
ok(r===N,'"All" filter lists all '+N,r);
// The Square-key purge: an empty copy whose Square twin was deleted goes; one with notes stays; normal clients stay.
r=await page.evaluate(()=>{CL['c_empty']={name:'Empty Copy',squareId:'ZZDEL1'};CL['c_full']={name:'Full Copy',squareId:'ZZDEL2',notes:[{id:'n',text:'Real notes here',date:'2026-12-01'}]};
  _deletedClientIds[_sqLocalId('ZZDEL1')]=Date.now();_deletedClientIds[_sqLocalId('ZZDEL2')]=Date.now();const before=Object.keys(CL).length;_purgeRemovedClients();
  return {empty:!!CL['c_empty'],full:!!CL['c_full'],kept:Object.keys(CL).length,before};});
ok(!r.empty&&r.full&&r.kept===r.before-1,'purge: empty Square re-import removed, chart with notes kept, nobody else touched',r);
ok(errs.length===0,'no page errors',errs);
console.log(pass+'/'+(pass+fail)+' passed');await browser.close();srv.close();process.exit(fail?1:0);
