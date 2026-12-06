// Every provider sign-up carries a source Stripe will KEEP (2026-12-05). Stripe silently drops a
// client_reference_id with any character but a-z A-Z 0-9 - _; from 2026-11-20 the homepage put the
// landing path's "/" in it, so every ad-tagged sign-up lost its source, and untagged sign-ups never
// had one. Runs the homepage's real buttons (Chromium or PW_ENGINE=webkit) and the server parser.
// usage: node scratchpad/test-signup-source.mjs [slickchart-vercel dir]
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs';
const DIR=process.argv[2]||new URL('../slickchart-vercel',import.meta.url).pathname; const eng=process.env.PW_ENGINE||'chromium';
const html=fs.readFileSync(DIR+'/index.html','utf8');
const b=await pw[eng].launch();
let bad=0;
async function run(name,url,referer,check){
  const ctx=await b.newContext(); const p=await ctx.newPage();
  await p.route('**/*',r=>{const u=new URL(r.request().url()); if(u.hostname==='slickchart.test'&&(u.pathname==='/'||u.pathname==='/index.html')) return r.fulfill({status:200,contentType:'text/html',body:html}); return r.fulfill({status:204,body:''});});
  await p.goto(url,referer?{referer}:{}); await p.waitForTimeout(300);
  const href=await p.$eval('a[data-cta]',a=>a.href);
  const id=new URL(href).searchParams.get('client_reference_id');
  const ok=id&&/^[A-Za-z0-9_-]{1,200}$/.test(id)&&check(id);
  console.log(ok?'ok  ':'FAIL',name,id); if(!ok)bad++; await ctx.close();
}
await run('ad link','https://slickchart.test/?utm_source=chatgpt.com&utm_campaign=blog',null,id=>id==='utm__chatgptcom__blog_____');
await run('google','https://slickchart.test/','https://www.google.com/',id=>id==='ref__google_com___');
await run('direct','https://slickchart.test/',null,id=>id==='ref_____');
await b.close();
{ const src=fs.readFileSync(DIR+'/lib/referral.js','utf8');
  const s0=src.indexOf('function _landingOf'), s1=src.indexOf('export async function recordSignupSource');
  const parse=new Function(src.slice(s0,s1).replace('export function','function')+'\nreturn parseClientRef;')();
const cases=[
 ['utm__chatgptcom__blog__x___blog_virtual-esthetician',{source:'chatgptcom',landing:'/blog/virtual-esthetician'}],
 ['utm__chatgptcom_______', {source:'chatgptcom',landing:'/'}],
 ['utm__fb__spring__', {source:'fb',landing:''}],
 ['utm__fb__c__x__/blog/old',{source:'fb',landing:'/blog/old'}],
 ['ref__www_google_com___',{referrer:'www.google.com',landing:'/',direct:false}],
 ['ref__l_instagram_com___esthetician-forms',{referrer:'l.instagram.com',landing:'/esthetician-forms'}],
 ['ref_____',{referrer:'',direct:true,landing:'/'}],
 ['ref____',{referrer:'',direct:true,landing:''}],
 ['junk',null],
];
for(const [v,exp] of cases){const r=parse(v); const ok=exp===null?r===null:Object.entries(exp).every(([k,x])=>r&&r[k]===x); if(!ok){bad++;console.log('FAIL',v,JSON.stringify(r));} else console.log('ok',v,JSON.stringify(r));}
}
process.exit(bad?1:0);
