import assert from 'assert';
const base=new URL('../lib/', import.meta.url).href;
const P = await import(base+'pricing.js');
const fri=Date.parse('2026-11-06T23:59:00-08:00'), sat=Date.parse('2026-11-07T00:00:00-08:00');
// before the cutoff -> $10 on the old link; after it -> $17 on the links in lib/pricing.js
assert.equal(P.signupPricing(fri).month,10); assert.equal(P.signupPricing(fri).checkoutUrl,'https://buy.stripe.com/14AeVc0YH1Qd2DO1yl4wM00');
assert.equal(P.newPriceLive(sat),true);
assert.deepEqual([P.signupPricing(sat).checkoutUrl,P.signupPricing(sat).checkoutUrlYear],[P.NEW_MONTHLY_LINK,P.NEW_YEARLY_LINK]);
// env overrides the built-in links
process.env.STRIPE_PAYMENT_LINK_17='https://buy.stripe.com/new17';
process.env.STRIPE_PAYMENT_LINK_YEARLY_170='https://buy.stripe.com/new170';
const s=P.signupPricing(sat); assert.deepEqual([s.month,s.year,s.yearFull,s.checkoutUrl,s.checkoutUrlYear],[17,170,204,'https://buy.stripe.com/new17','https://buy.stripe.com/new170']);
// renewals
const late=sat+86400e3;
assert.equal(P.renewPricing({planAmount:1000,planInterval:'month',createdAt:'2026-12-01'},late).month,10,'$10 payer keeps $10');
assert.equal(P.renewPricing({planAmount:10000,planInterval:'year'},late).year,100);
assert.equal(P.renewPricing({planAmount:1700,planInterval:'month'},late).month,17);
assert.equal(P.renewPricing({planAmount:17000,planInterval:'year'},late).month,17);
assert.equal(P.renewPricing({createdAt:'2026-10-01T00:00:00Z'},late).month,10);
assert.equal(P.renewPricing({createdAt:new Date(late)},late).month,17);
assert.equal(P.renewPricing({},late).month,10,'unknown = early');
// PRICE FOR LIFE after a FUTURE raise: append a $25 era and every earlier member keeps theirs.
const later=Date.parse('2027-06-01T00:00:00-07:00'), after=later+86400e3;
const ERAS3=[...P.PRICE_ERAS, { from: later, month: 25, year: 250, link: () => 'https://buy.stripe.com/l25', linkYear: () => 'https://buy.stripe.com/l250' }];
assert.equal(P.signupPricing(after, ERAS3).month, 25, 'new people pay the new price');
assert.equal(P.signupPricing(later-1, ERAS3).month, 17, 'not before its date');
assert.equal(P.renewPricing({planAmount:1700,planInterval:'month'}, after, ERAS3).month, 17, 'a returning $17 member keeps $17');
assert.equal(P.renewPricing({planAmount:17000,planInterval:'year'}, after, ERAS3).year, 170);
assert.equal(P.renewPricing({planAmount:1000,planInterval:'month'}, after, ERAS3).month, 10);
assert.equal(P.renewPricing({planAmount:2500,planInterval:'month'}, after, ERAS3).month, 25);
assert.equal(P.renewPricing({planAmount:1200,planInterval:'month'}, after, ERAS3).month, 10, 'an odd amount never rounds UP');
assert.equal(P.renewPricing({createdAt:'2026-12-01T00:00:00Z'}, after, ERAS3).month, 17, 'joined in the $17 era');
assert.equal(P.renewPricing({createdAt:'2027-07-01T00:00:00Z'}, after, ERAS3).month, 25);
assert.equal(P.renewPricing({}, after, ERAS3).month, 10, 'unknown = earliest');
// an era with a missing link is never sold
const ERAS_NOLINK=[...P.PRICE_ERAS, { from: later, month: 25, year: 250, link: () => '', linkYear: () => '' }];
assert.equal(P.signupPricing(after, ERAS_NOLINK).month, 17);
assert.equal(P.yearlyCentsFor(1000),10000); assert.equal(P.yearlyCentsFor(1700),17000); assert.equal(P.yearlyCentsFor(null),null);
// welcome email follows the clock
const E = await import(base+'email.js');
const realNow=Date.now; 
Date.now=()=>fri; let h=E.welcomeEmailHtml({name:'A B',link:'x'}), t=E.welcomeEmailText({name:'A',link:'x'});
assert(h.includes('$100 a year</strong> instead of $120') && t.includes('$100 a year instead of $120'));
Date.now=()=>sat; h=E.welcomeEmailHtml({name:'A B',link:'x'}); t=E.welcomeEmailText({name:'A',link:'x'});
assert(h.includes('$170 a year</strong> instead of $204') && t.includes('$170 a year instead of $204'), h.match(/Pay yearly.{0,80}/)[0]);
Date.now=realNow;
console.log('pricing tests pass');
