// Eva (2026-12-29): "How do I edit my Instagram @ that is on the bottom of my website?" The name lives in
// Business info, and nothing on the website screen or in Find said so once a name was set. Chromium and WebKit.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const eng=process.env.SC_ENGINE==='webkit'?pw.webkit:pw.chromium;
const b=await eng.launch(process.env.SC_ENGINE==='webkit'?{}:{executablePath:'/opt/pw-browsers/chromium'});
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
for(const width of [390,1280]){
  const p=await (await b.newContext({viewport:{width,height:900}})).newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
  await p.goto('http://localhost:8899/slickchart.html');await p.waitForTimeout(2500);
  const r=await p.evaluate(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));const out={};
    for(const s of ['change my instagram','instagram name on website','edit instagram handle','how do i edit my instagram @ on the bottom of my website']){
      const f=_findMatches(s);out[s]=(f.tools||[]).map(e=>e[2]).concat((f.help||[]).map(a=>a.id));}
    bizInfo.instagram='@evaskin';
    _site={cfg:{on:true,sections:[],portfolio:[],faq:[]},slug:'eva',templates:[],photos:[],instagram:{connected:false,available:false},book:{how:'form'}};
    _siteTokNow=()=>'t';
    nav('site-page');await w(300);
    const btn=[...document.querySelectorAll('#S button')].find(x=>/Change my Instagram name/.test(x.textContent));
    out.btn=!!btn;out.shows=/@evaskin/.test(document.getElementById('S').textContent);
    _site.instagram={connected:true,username:'oldname'};renderSitePage();await w(200);
    out.connBtn=!![...document.querySelectorAll('#S button')].find(x=>/Change my Instagram name/.test(x.textContent));
    out.connShows=/go to @evaskin/.test(document.getElementById('S').textContent.replace(/\s+/g,' '));
    _site.instagram={connected:false,available:false};renderSitePage();await w(100);
    [...document.querySelectorAll('#S button')].find(x=>/Change my Instagram name/.test(x.textContent)).click();await w(300);
    out.landed=_navCur&&_navCur.screen;out.field=!!document.getElementById('bi-instagram');
    out.hint=/Instagram buttons use this name/.test(document.getElementById('S').textContent);
    bizInfo.instagram='';_site.instagram={connected:false,available:false};nav('site-page');await w(200);
    out.addBtn=!![...document.querySelectorAll('#S button')].find(x=>/Add my Instagram/.test(x.textContent));
    out.ov=document.getElementById('S').scrollWidth>document.getElementById('S').clientWidth+1;
    return out;});
  for(const s of ['change my instagram','instagram name on website','edit instagram handle','how do i edit my instagram @ on the bottom of my website'])
    ok(r[s].includes('biz-info'), width+': Find "'+s+'" -> Business info ('+r[s].slice(0,4)+')');
  ok(r.btn&&r.shows, width+': website screen shows the name and a Change button');
  ok(r.connBtn&&r.connShows, width+': connected Instagram still shows which name the buttons use, with Change');
  ok(r.landed==='biz-info'&&r.field&&r.hint, width+': Change opens Business info with the Instagram box and its hint');
  ok(r.addBtn, width+': no name yet still offers Add my Instagram');
  ok(!r.ov, width+': no overflow');
  ok(!errs.length, width+': no page errors '+errs.join('|'));
}
await b.close();console.log(fail?fail+' FAILED':'ALL PASS');process.exit(fail?1:0);
