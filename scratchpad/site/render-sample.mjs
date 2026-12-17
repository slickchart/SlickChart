// Renders every template with sample data into scratchpad/site/out/<id>.html (no database needed).
import fs from 'fs';
import path from 'path';
import { renderSite } from '../../slickchart-vercel/lib/site-page.js';
import { TEMPLATES } from '../../slickchart-vercel/lib/site-templates.js';
import { defaultConfig } from '../../slickchart-vercel/lib/site.js';
const out = path.join(path.dirname(new URL(import.meta.url).pathname), 'out'); fs.mkdirSync(out, { recursive: true });
const cover = process.argv[2] === 'nocover' ? '' : 'aaaaaa111111';
for (const t of TEMPLATES) {
  const cfg = Object.assign(defaultConfig(), { on: true, template: t.id, about: 'Hi, I\'m Ashley. I have been a licensed esthetician for 9 years.\n\nMy studio is calm, quiet and all about results you can see.', coverId: cover, aboutPhotoId: 'bbbbbb222222', portfolio: ['cccccc333333', 'dddddd444444', 'eeeeee555555'], reviews: [{ id: 'r1aa', name: 'Jenna M.', svc: 'Signature Facial', text: 'Best facial I have ever had. My skin has never looked better!', stars: 5 }, { id: 'r2aa', name: 'Sara', text: 'So calm and professional.', stars: 5 }, { id: 'r3aa', name: 'Kim', text: 'Lovely.', stars: 5 }, { id: 'r4aa', name: 'Dee', text: 'My go-to.', stars: 4 }, { id: 'r5aa', name: 'Ann', text: 'Wonderful peel.', stars: 5 }], offer: '$15 off your first facial', popular: ['Chemical Peel'], faq: [{ q: 'How long is a facial?', a: 'The Signature Facial takes 60 minutes.' }, { q: 'How do I cancel?', a: 'Please give 24 hours notice.' }], policies: 'Please give 24 hours notice to cancel.', showPhone: true });
  cfg.sections.forEach(s => s.on = true);
  const html = renderSite({ slug: 'botanical-aesthetics', origin: 'https://slickchart.app', brand: { name: 'Botanical Aesthetics', accent: '#2bc7ac', tagline: 'Results-driven skincare', site: 'https://example.com', logo: '' },
    biz: { name: 'Botanical Aesthetics', ownerName: 'Ashley Watson', phone: '(555) 123-4567', email: 'hi@example.com', address: '123 Main St', city: 'Austin', state: 'TX', zip: '78701', instagram: '@botanical', license: 'x' },
    cfg, photos: ['aaaaaa111111', 'bbbbbb222222', 'cccccc333333', 'dddddd444444', 'eeeeee555555'].map(id => ({ id, w: 1200, h: 1500, caption: id === 'cccccc333333' ? 'Signature Facial' : '' })),
    menu: [{ name: 'Signature Facial', price: 95, mins: 60, desc: 'Deep cleanse, exfoliation, extractions and a custom mask.' }, { name: 'Chemical Peel', price: '120', mins: 45 }, { name: 'Brow Wax', price: 20, mins: 15 }, { name: 'Dermaplaning', price: 'From $65', mins: 30, desc: 'Smooth, glowing skin.' }],
    hours: { mon: { open: true, start: '09:00', end: '17:00' }, tue: { open: true, start: '09:00', end: '17:00' }, wed: { open: false }, thu: { open: true, start: '10:00', end: '19:00' }, fri: { open: true, start: '09:00', end: '15:00' }, sat: { open: false }, sun: { open: false } },
    tz: 'America/Chicago', profs: ['esty', 'wax'], bookHref: '/book/botanical-aesthetics?book=1', ig: null, preview: false });
  fs.writeFileSync(path.join(out, t.id + '.html'), html);
}
console.log('wrote', TEMPLATES.length);
