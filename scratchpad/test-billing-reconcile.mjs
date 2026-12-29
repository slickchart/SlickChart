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
console.log(fail?('FAILED '+fail):'ALL PASS'); process.exit(fail?1:0);
