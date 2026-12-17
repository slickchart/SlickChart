// The 2026-12-17 board-review changes to the public page, rendered with no database.
import { renderSite } from '../../slickchart-vercel/lib/site-page.js';
import { defaultConfig, cleanConfig, isThin, DEFAULT_ORDER } from '../../slickchart-vercel/lib/site.js';
let fails = 0; const ok = (m, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c ? '' : ' :: ' + (x || ''))); if (!c) fails++; };
const base = (cfg, extra) => renderSite(Object.assign({ slug: 'glow', origin: 'https://slickchart.app', brand: { name: 'Glow Studio' },
  biz: { city: 'Austin', state: 'TX', phone: '555 111 2222' }, cfg: Object.assign(defaultConfig(), { on: true }, cfg),
  photos: ['p1aaaa', 'p2aaaa', 'p3aaaa'].map(id => ({ id, w: 10, h: 10, caption: id === 'p2aaaa' ? 'Lash Lift' : '' })),
  menu: [{ name: 'Classic Set', price: 120, mins: 120 }, { name: 'Lash Lift', price: 75, mins: 60 }, { name: 'Fill', price: 65, mins: 60 }],
  hours: null, profs: ['lash'], bookHref: '/book/glow?book=1', ig: null, preview: false }, extra || {}));
const long = 'I have done lashes for eight years and specialise in soft natural sets that suit your eyes and last between fills, in a calm private studio.';
ok('new pages start with services first, Instagram last', DEFAULT_ORDER[0] === 'menu' && DEFAULT_ORDER[DEFAULT_ORDER.length - 1] === 'instagram' && defaultConfig().sections.map(s => s.id).join() === DEFAULT_ORDER.join());
ok('a saved page keeps her order; FAQ added switched off', (() => { const c = cleanConfig({ sections: [{ id: 'about', on: true }, { id: 'menu', on: true }] }); return c.sections[0].id === 'about' && c.sections.find(s => s.id === 'faq').on === false; })());
let h = base({ about: 'Short.' });
ok('near-empty page is noindex', /name="robots" content="noindex"/.test(h) && isThin({ about: 'Short.', portfolio: [] }));
h = base({ about: long + ' [Add a line about you]', portfolio: ['p1aaaa', 'p2aaaa', 'p3aaaa'] });
ok('real page is indexable', /index, follow/.test(h) && !isThin({ about: long, portfolio: [] }));
ok('a [bracket] placeholder never reaches the page', !/\[Add a line/.test(h));
ok('H1 holds name + trade + town', /<h1>Glow Studio<span class="h1s">Lash Extensions in Austin, TX<\/span><\/h1>/.test(h));
ok('title does not repeat when the name says it all', /<title>Austin Lash Extensions<\/title>/.test(base({}, { brand: { name: 'Austin Lash Extensions' } })));
ok('popular service comes first with a tag', (() => { const x = base({ popular: ['Lash Lift'] }); return /Lash Lift(<\/a>)?<span class="tag">/.test(x) && x.search(/Lash Lift(<\/a>)?<span class="tag">/) < x.indexOf('<h3>Classic Set'); })());
ok('services heading names top 2 + town once', /<p class="h2s">Classic Set &amp; Lash Lift in Austin<\/p>/.test(h));
ok('priceRange from her menu', /"priceRange":"\$65-\$120"/.test(h));
ok('no review rating in structured data', !/aggregateRating|"review"/.test(base({ reviews: Array.from({ length: 6 }, (_, i) => ({ id: 'rr' + i + 'aa', name: 'A', text: 'Great', stars: 5 })) })));
ok('review count chip only at 5+', /6 client reviews/.test(base({ reviews: Array.from({ length: 6 }, (_, i) => ({ id: 'rr' + i + 'aa', text: 'Great', stars: 5 })) })) && !/client reviews<\/a>/.test(base({ reviews: [{ id: 'r1aaa', text: 'x', stars: 5 }] })));
ok('reviews show the service', /Jen · Lash Lift client/.test(base({ reviews: [{ id: 'r1aaa', name: 'Jen', svc: 'Lash Lift', text: 'x', stars: 5 }] })));
ok('new-client offer strip under the hero', /<div class="offer"><strong>New clients<\/strong><span>\$10 off<\/span>/.test(base({ offer: '$10 off' })));
ok('FAQ as open/close questions, no FAQ schema', (() => { const x = base({ faq: [{ q: 'How long?', a: 'Two hours.' }] }); return /<details><summary>How long\?<\/summary><p>Two hours.<\/p><\/details>/.test(x) && !/FAQPage/.test(x); })());
ok('Call next to Book when she shows her phone', /<div class="bar" id="bar">.*href="tel:5551112222">Call<\/a><\/div>/.test(base({ showPhone: true })));
ok('no Call when phone hidden', !/tel:/.test(base({ showPhone: false })));
ok('tagged photo opens with "Book Lash Lift"', /data-book="\/book\/glow\?book=1&amp;svc=Lash%20Lift" data-svc="Lash Lift"/.test(base({ portfolio: ['p2aaaa'] })));
ok('cover photo is a real image with alt and high priority', /<img class="cimg" src="[^"]+" alt="[^"]+" fetchpriority="high">/.test(base({ template: 'linen', coverId: 'p1aaaa' })));
ok('cleanConfig keeps faq/popular/offer/pol within limits', (() => { const c = cleanConfig({ faq: Array.from({ length: 12 }, () => ({ q: 'q', a: 'a' })), popular: ['a', 'b', 'c', 'd'], offer: 'x'.repeat(400), pol: { notice: 999, late: 15, patch: 1 } }); return c.faq.length === 8 && c.popular.length === 3 && c.offer.length === 160 && c.pol.notice === 168 && c.pol.late === 15 && c.pol.patch === true; })());
process.exit(fails ? 1 : 0);
