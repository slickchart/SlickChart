// 2026-12-29: one provider saw "Saved your note (couldn't auto-file it this time)" twice in 12 days and
// nothing said why. The fallback must still save the note, and must log the reason (lengths only).
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const {chromium,webkit}=pw;
const engine=process.env.SC_ENGINE==='webkit'?webkit:chromium;
const b=await engine.launch(engine===chromium?{executablePath:'/opt/pw-browsers/chromium-1194/chrome-linux/chrome'}:{});
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
const p=await b.newPage({viewport:{width:390,height:844}});
await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
await p.goto('http://localhost:8899/slickchart.html');
await p.waitForFunction(()=>typeof _voiceSmartSave==='function');
for(const [name,stub,want] of [['ai throws',"async()=>{throw new Error('HTTP 529 overloaded')}",/ai error: HTTP 529/],['not JSON',"async()=>'sorry, I cannot'",/reply not JSON \(\d+ chars\)/],['no section',"async()=>'{\"zzz\":\"x\"}'",/no section matched/]]){
  const r=await p.evaluate(async([stub])=>{
    aiEnabled=true;window._aiComplete=eval(stub);const ev=[];const o=_alAdd;window._alAdd=function(e,d){ev.push([e,d]);};
    let saved=null;const sv=_voiceSave;window._voiceSave=function(raw,msg){saved=[raw,msg];};
    _voiceClientId='c1';_voiceText='Client tolerated the peel well, mild redness';
    try{await _voiceSmartSave();}catch(e){}
    window._alAdd=o;window._voiceSave=sv;
    return {ev,saved};},[stub]);
  const hit=r.ev.find(e=>e[0]==='autofile-miss');
  ok(r.saved&&/couldn’t auto-file/.test(r.saved[1])&&/peel/.test(r.saved[0]),`${name}: note still saved as typed`);
  ok(hit&&want.test(hit[1])&&!/peel/.test(hit[1]),`${name}: reason logged without the words (${hit&&hit[1]})`);
}
await b.close();console.log(fail?`${fail} FAILED`:'ALL PASS');process.exit(fail?1:0);
