// Jaimie (2026-12-30, iPhone): pages "jump back to the top while I'm scrolling, entering information, or simply
// reading without touching the screen". Background redraws (sync, Square, photos) went through nav(), which
// put every screen at the top. A redraw now keeps her place; a real move still starts at the top.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const eng=process.env.SC_ENGINE==='webkit'?pw.webkit:pw.chromium;
const b=await eng.launch(process.env.SC_ENGINE==='webkit'?{}:{executablePath:'/opt/pw-browsers/chromium'});
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
for(const width of [390,1280]){
  const p=await (await b.newContext({viewport:{width,height:800}})).newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
  await p.goto('http://localhost:8899/slickchart.html');await p.waitForTimeout(2500);
  const r=await p.evaluate(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));const o={};
    for(const sc of ['more','forms','note-formats']){
      // Measure what she SEES: the text at the top of the screen must still be the same text in the same spot.
      const top=()=>{const els=[...S.querySelectorAll('button,div,span,a,p,h2,h3')].filter(e=>{const t=e.getBoundingClientRect().top;return t>250&&t<550&&e.children.length===0&&(e.textContent||'').trim();});const el=els[0];return el?(el.textContent||'').trim().slice(0,40)+'@'+Math.round(el.getBoundingClientRect().top):'';};
      nav(sc);await w(300);S.scrollTop=400;await w(50);const y=top();
      _redrawCurrentScreen();await w(250);const a1=top();
      _navRedrawKeep(_navCur.screen,_navCur.data);await w(250);const a2=top();
      o[sc]={y,a1,a2,still:_navCur.screen};
    }
    nav('help');await w(200);S.scrollTop=400;nav('more');await w(200);o.moveTop=S.scrollTop;
    S.scrollTop=300;nav('more');await w(200);o.tapSame=S.scrollTop;
    return o;});
  for(const sc of ['more','forms','note-formats']){const x=r[sc];
    ok(x.y&&x.a1===x.y&&x.a2===x.y&&x.still===sc, width+': '+sc+' keeps its place through a background redraw ("'+x.y+'" -> "'+x.a1+'", "'+x.a2+'")');}
  ok(r.moveTop===0, width+': going to another screen still starts at the top');
  ok(r.tapSame===0, width+': tapping the same screen on purpose still goes to the top');
  ok(!errs.length, width+': no page errors '+errs.join('|'));
}
await b.close();console.log(fail?fail+' FAILED':'ALL PASS');process.exit(fail?1:0);
