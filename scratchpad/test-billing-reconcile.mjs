// reconcileBilling: shut-out, paying-twice, not-in-Stripe, and the clean case (2026-12-29).
import { reconcileBilling } from '../slickchart-vercel/lib/billing-reconcile.js';
let fail=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) fail++;};
const sub=(id,email,cus,status='active',disc=false)=>({id,status,customer:{id:cus,email},discounts:disc?['di_x']:[]});
const subs=[sub('s1','a@x.com','c1'),sub('s2','dup@x.com','c2'),sub('s3','dup@x.com','c3'),
  sub('s4','free@x.com','c4','active',true),sub('s5','free@x.com','c5','active',true),
  sub('s6','mix@x.com','c6'),sub('s7','mix@x.com','c6','active',true),
  sub('s8','out@x.com','c8','trialing'),sub('s9','gone@x.com','c9','canceled'),sub('s10','renamed@stripe.com','c10')];
const rows=[{email:'a@x.com',status:'active',stripe_customer_id:'c1'},{email:'dup@x.com',status:'active',stripe_customer_id:'c2'},
  {email:'free@x.com',status:'active'},{email:'mix@x.com',status:'active'},{email:'out@x.com',status:'past_due'},
  {email:'gone@x.com',status:'active',stripe_subscription_id:'s9'},{email:'nosub@x.com',status:'active'},
  {email:'renamed@ours.com',status:'active',stripe_customer_id:'c10'}];
const r=reconcileBilling(subs,rows);
ok(r.stripeLive===9,'counts 9 live memberships ('+r.stripeLive+')');
ok(r.stripeEmails===6,'6 distinct emails ('+r.stripeEmails+')');
ok(r.shutOut.length===1&&r.shutOut[0].startsWith('out@x.com'),'trialing in Stripe but past_due here is flagged: '+JSON.stringify(r.shutOut));
ok(r.twice.length===2&&r.twice.some(x=>x.startsWith('dup@'))&&r.twice.some(x=>x.startsWith('mix@')),'two charged, and charged+free, are flagged: '+JSON.stringify(r.twice));
ok(!r.twice.some(x=>x.startsWith('free@')),'two free code memberships are not "paying twice"');
ok(r.noStripe.length===2&&r.noStripe.some(x=>x.startsWith('gone@'))&&r.noStripe.some(x=>x.startsWith('nosub@')),'active here with nothing live in Stripe is flagged: '+JSON.stringify(r.noStripe));
ok(!r.noStripe.some(x=>x.startsWith('renamed'))&&!r.shutOut.some(x=>x.startsWith('renamed')),'a different email matched by Stripe customer id is not flagged');
const clean=reconcileBilling([sub('s1','a@x.com','c1')],[{email:'a@x.com',status:'active'}]);
ok(!clean.shutOut.length&&!clean.twice.length&&!clean.noStripe.length,'clean account: nothing flagged');
const m=reconcileBilling(subs,rows,e=>e.slice(0,3)+'…');
ok(!JSON.stringify(m).includes('@'),'every line is masked when a mask is given');
// Same person under different emails (2026-12-30).
const ps=(id,email,cus,extra={})=>({id,status:extra.status||'active',customer:{id:cus,email,name:extra.name,business_name:extra.biz},
  discounts:extra.free?['di_x']:[],cancel_at:extra.cancel_at||null,default_payment_method:extra.card?{card:{fingerprint:extra.card}}:null});
const P=[ps('p1','jane.doe@gmail.com','k1',{name:'Jane Doe'}),ps('p2','janedoe+2@gmail.com','k2'),
  ps('p3','x1@a.com','k3',{name:'Mary Ann Lee'}),ps('p4','x2@b.com','k4',{name:'mary ann lee '}),
  ps('p5','t1@a.com','k5',{name:'Trial Twice',status:'trialing',cancel_at:1800000000}),ps('p6','t2@a.com','k6',{name:'Trial Twice',status:'trialing',cancel_at:1800000000}),
  ps('p7','c1@a.com','k7',{card:'fpX'}),ps('p8','c2@b.com','k8',{card:'fpX'}),
  ps('p9','f1@a.com','k9',{name:'Free Founder',free:true}),ps('p10','f2@a.com','k10',{name:'Free Founder'}),
  ps('p11','own1@a.com','k11',{name:'Owner Person'}),ps('p12','own2@a.com','k12',{name:'Owner Person'}),
  ps('p13','solo@a.com','k13',{name:'Ashley'}),ps('p14','solo2@a.com','k14',{name:'Ashley'}),
  ps('p15','end1@a.com','k15',{name:'Ending Soon'}),ps('p16','end2@a.com','k16',{name:'Ending Soon',cancel_at:1800000000})];
const pr=reconcileBilling(P,[],e=>e,new Set(['own1@a.com','own2@a.com']));
const has=(a)=>pr.samePerson.some(x=>x.includes(a));
ok(has('jane.doe@gmail.com'),'Gmail dots and +tag are the same address: '+JSON.stringify(pr.samePerson));
ok(has('x1@a.com')&&has('x2@b.com'),'same name, different emails is flagged');
ok(has('c1@a.com'),'same card, different emails is flagged');
ok(!has('t1@a.com'),'two trials both set to end before billing are not flagged');
ok(!has('f1@a.com'),'a free one plus a paid one is not paying twice');
ok(!has('own1@a.com'),"Ashley's own accounts are not flagged");
ok(!has('solo@a.com'),'a single first name alone does not match people');
ok(has('end1@a.com')&&pr.samePerson.find(x=>x.includes('end1@a.com')).includes('set to end'),'an active one set to end is still flagged, and says when');
ok(pr.samePerson.length===4,'exactly 4 groups ('+pr.samePerson.length+')');
ok(!reconcileBilling(subs,rows).samePerson.some(x=>x.includes('mix@')),'same email twice stays under paying twice only');
const rv=reconcileBilling(P,[],e=>e,new Set(),new Set(['p3','p4']));
ok(!rv.samePerson.some(x=>x.includes('x1@a.com')),'a pair she reviewed is not raised again');
const P2=P.concat([ps('p17','x3@c.com','k17',{name:'Mary Ann Lee'})]);
ok(reconcileBilling(P2,[],e=>e,new Set(),new Set(['p3','p4'])).samePerson.some(x=>x.includes('x3@c.com')),'a NEW membership joining a reviewed pair is raised');
const own=reconcileBilling([],[{email:'me@x.com',status:'active'}],e=>e,new Set(['me@x.com']));
ok(!own.noStripe.length,"Ashley's own account is not 'not in Stripe'");
console.log(fail?('FAILED '+fail):'ALL PASS'); process.exit(fail?1:0);
