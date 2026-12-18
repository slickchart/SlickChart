// Rage taps on the page background must log "empty space", not the page's script text (2026-12-18).
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const {chromium,webkit}=pw;const eng=process.env.SC_ENGINE==='webkit'?webkit:chromium;
const b=await eng.launch(process.env.SC_ENGINE==='webkit'?{}:{executablePath:'/opt/pw-browsers/chromium-1194/chrome-linux/chrome'});
const p=await b.newPage();await p.route('**/api/**',r=>r.fulfill({status:200,body:'{}'}));
await p.goto('http://localhost:8899/slickchart.html');await p.waitForTimeout(1500);
const r=await p.evaluate(()=>{const btn=document.createElement('button');btn.textContent='Save visit';document.body.appendChild(btn);
 const sp=document.createElement('span');sp.textContent='Form · sent Dec 16';document.body.appendChild(sp);
 return [_rageLabel(document.documentElement),_rageLabel(document.body),_rageLabel(btn),_rageLabel(sp)];});
console.log(JSON.stringify(r));
const ok=r[0]==='(not a button) empty space'&&r[1]==='(not a button) empty space'&&r[2]==='button: Save visit'&&/span: Form/.test(r[3])&&!r.join('').includes('/*');
console.log(ok?'PASS':'FAIL');await b.close();process.exit(ok?0:1);
