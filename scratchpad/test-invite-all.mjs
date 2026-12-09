// "Invite everyone at once" + "Tell them I've moved to SlickChart" (2026-12-09, onboarding phase 2).
// Server: the moved line only when moved === true, escaped, no free text. App: one card, one confirm, only
// her own un-invited clients with an email (never sample clients), moved on by default for a new provider.
//   node scratchpad/test-invite-all.mjs   (serve slickchart-vercel on :8899; ENGINE=webkit for Safari)
import fs from 'fs'; import os from 'os'; import path from 'path'; import { pathToFileURL } from 'url';
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)fails++;};
const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../slickchart-vercel');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inv-')); fs.mkdirSync(dir + '/api'); fs.mkdirSync(dir + '/lib');
fs.writeFileSync(dir + '/package.json', '{"type":"module"}');
fs.copyFileSync(SRC + '/api/client-invite.js', dir + '/api/client-invite.js');
fs.writeFileSync(dir + '/lib/auth.js', `export function verifyToken(t){return t==='good'?{u:'p1'}:null;} export async function sessionOk(){return true;}`);
fs.writeFileSync(dir + '/lib/db.js', `export function dbEnabled(){return true;}`);
fs.writeFileSync(dir + '/lib/clients.js', `export async function ensureClientTables(){} export const MARKED=[];
export async function listClients(p){ return p==='p1'?[{id:'a',name:'Ann Lee',email:'ann@x.com',token:'ta'},{id:'b',name:'Bo <b>',email:'bo@x.com',token:'tb'}]:[]; }
export async function markInvited(p,ids){ MARKED.push([p,ids]); }`);
fs.writeFileSync(dir + '/lib/email.js', `export const SENT=[]; export async function sendEmail(m){SENT.push(m);} export function safeLinkOrigin(){return 'https://slickchart.app';} export function trustedOrigin(){return 'https://slickchart.app';}`);
process.env.SESSION_SECRET='s';
const h = (await import(pathToFileURL(dir + '/api/client-invite.js'))).default;
const { SENT } = await import(pathToFileURL(dir + '/lib/email.js'));
const call = body => new Promise(r => { const res = { status(){return this;}, json(j){r(j);} }; h({ method:'POST', headers:{ authorization:'Bearer good' }, body }, res); });
await call({ ids:['a','b'], studio:'Glow <Spa>', from:'Kim', moved:true });
ok(SENT.length===2 && /Glow <Spa> has a new home for your visits/.test(SENT[0].subject), 'moved: subject says she has a new home ('+(SENT[0]||{}).subject+')');
ok(/has moved to SlickChart for booking, forms and aftercare/.test(SENT[0].html) && /Glow &lt;Spa&gt;/.test(SENT[0].html) && !/Glow <Spa>/.test(SENT[0].html), 'moved: the line is in the email, studio name escaped');
ok(/has moved to SlickChart/.test(SENT[0].text), 'moved: plain-text version says it too');
SENT.length=0; await call({ ids:['a'], studio:'Glow', from:'Kim', moved:'yes' });
ok(SENT.length===1 && !/moved to SlickChart/.test(SENT[0].html) && SENT[0].subject==='Your space at Glow', 'without moved === true: the usual invite, unchanged');

const ENGINE = process.env.ENGINE || 'chromium';
const browser = ENGINE==='webkit' ? await pw.webkit.launch() : await pw.chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
const errs=[];
for (const width of [390,1280]) {
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width,height:844}}); const page = await ctx.newPage();
  page.on('pageerror',e=>errs.push(e.message));
  let body=null;
  await page.addInitScript(()=>{localStorage.setItem('sc_token','T');localStorage.setItem('sc_onboarded','1');localStorage.setItem('scsetup_started','1');});
  await page.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"data":{},"clients":[],"events":[]}'}));
  await page.route('**/api/client-invite*',r=>{body=JSON.parse(r.request().postData()||'{}');r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,sent:body.ids.length,invitedIds:body.ids})});});
  await page.goto('http://localhost:8899/slickchart.html',{waitUntil:'load'}); await page.waitForTimeout(2600);
  const r = await page.evaluate(async()=>{
    const w=ms=>new Promise(r=>setTimeout(r,ms));
    document.getElementById('login-screen')&&document.getElementById('login-screen').remove();
    try{Cloud.token=Cloud.token||'T';}catch(e){}
    _syncSpecificClientsToServer=async()=>{};
    CL['r1']={id:'r1',name:'Ann Lee',email:'ann@x.com'};CL['r2']={id:'r2',name:'Bea Kay',email:'bea@x.com'};
    CL['r3']={id:'r3',name:'Cy Done',email:'cy@x.com',appInvited:true};CL['r4']={id:'r4',name:'Di NoMail'};
    nav('invite-clients'); await w(300);
    const card=document.querySelector('[data-invite-all]'); const cardText=card?card.textContent.replace(/\s+/g,' '):'';
    document.querySelector('[data-invite-all-btn]').click(); await w(200);
    const moved=document.getElementById('inv-moved').checked;
    document.querySelector('[data-invite-all-send]').click(); await w(800); renderInviteClients(); await w(100);
    return {cardText,moved,ov:document.getElementById('S').scrollWidth>document.getElementById('S').clientWidth+1,after:!!document.querySelector('[data-invite-all]'),inv:['r1','r2'].every(id=>CL[id].appInvited)};
  });
  ok(/2 clients with an email have not been invited yet/.test(r.cardText), `${width}: card counts only her un-invited clients with an email (${r.cardText.slice(0,80)})`);
  ok(r.moved, `${width}: "Tell them I've moved" is on by default for a new provider`);
  ok(body && body.moved===true && body.ids.slice().sort().join()==='r1,r2', `${width}: one send, just those two, with the moved line (${body&&body.ids})`);
  ok(r.inv && !r.after, `${width}: they are marked invited and the card goes away`);
  ok(!r.ov, `${width}: no overflow`);
  await ctx.close();
}
ok(!errs.length,'no page errors'+(errs.length?': '+errs.slice(0,3).join(' | '):''));
await browser.close(); console.log(fails?`\n${fails} FAILED`:'\nALL PASS'); process.exit(fails?1:0);
