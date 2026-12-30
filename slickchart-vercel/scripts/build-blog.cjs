#!/usr/bin/env node
/* Build both blogs.
 *
 * Sources:  blog-src/<slug>.md        — the SlickChart blog (solo estheticians)
 *           build-blog-src/<slug>.md  — the Build Your Own App blog
 * Outputs:  blog/…                    — served at /blog
 *           build-blog/…              — served at /build/blog (vercel.json rewrite)
 *           sitemap.xml               — regenerated to include every public page
 *
 * ONE script builds both on purpose: sitemap.xml lists every page from both blogs, so a second
 * generator writing its own sitemap would silently clobber the first one's entries.
 *
 * Run from slickchart-vercel/:  node scripts/build-blog.cjs
 *
 * Adding a post = drop a new .md in blog-src/ and re-run this. The SEO head
 * (canonical, Open Graph, Twitter, JSON-LD Article + breadcrumbs) and the
 * sitemap entry are generated, so a new post can't ship half-optimised.
 */
const fs = require('fs');
const path = require('path');
const { SITE, TITLE_SUFFIX, esc, chromeFooter, head, buildBanner } = require('./lib/site-chrome.cjs');
const { guides: switchGuides } = require('./lib/switch-guides.cjs');
const { markdown } = require('./lib/md.cjs');

const ROOT = path.resolve(__dirname, '..');
// Each blog: where the markdown lives, where the pages go, the URL base, and the chrome that
// differs between them (index copy, the end-of-post CTA, the breadcrumb label).
const BLOGS = [{
  key: 'SlickChart', src: 'blog-src', out: 'blog', base: '/blog', crumb: 'Blog',
  indexTitle: 'The SlickChart Blog | Guides for solo estheticians',
  indexDesc: 'Practical guides for solo estheticians: client charting and SOAP notes, consent forms, pricing, rebooking, and running a one-person treatment room.',
  indexKeywords: 'esthetician blog, solo esthetician, esthetician software, esthetician app, esthetician business tips',
  indexH1: 'The SlickChart Blog',
  indexLede: 'Practical guides for solo estheticians: charting, client care, and the unglamorous business bits that keep a one-person treatment room running.',
  blogName: 'The SlickChart Blog',
  blogDesc: 'Practical guides for solo estheticians on charting, client care, and running the business side.',
  // Content board 2026-12-18: the end box says what she gets, and the trial length matches checkout.
  // 2026-12-30 (board Now #1): say before the button that checkout asks for a card and charges nothing for 14 days, as the homepage does.
  ctaText: 'Your notes, photos and signed forms in one place, on your phone. 14 days free: you add a card, nothing is charged for 14 days, and you can cancel in the app.',
  // A visible byline linking /about (content board, trust seat).
  byline: 'By <a href="/about">Ashley Watson</a>, licensed esthetician',
  ctaHref: '/try', ctaLabel: 'Try SlickChart free',
  headerCta: { href: '/slickchart', label: 'Open the app' },
  banner: true,
  // Ashley, 2026-12-17: on SlickChart blog POSTS the Build banner goes below the article, not above the H1
  // (the blog index keeps it on top). Same decision as the forms hubs and /free.
  bannerBelowPosts: true,
  // Form guides link to the profession's forms page (and the index groups by it). See HUBS below.
  hubs: true
}, {
  key: 'Build', src: 'build-blog-src', out: 'build-blog', base: '/build/blog', crumb: 'Build blog',
  indexTitle: 'Build Your Own App | SlickChart',
  indexDesc: 'How a working esthetician built and shipped her own app with AI and no coding background: what to do first, what it costs, and where people get stuck.',
  indexKeywords: 'build your own app, build an app with AI, app without coding, Claude Code, no code app, ship an app',
  indexH1: 'Build Your Own App',
  indexLede: 'I built SlickChart with no coding background. These are the parts nobody explains: what to do first, what it actually costs, and where people get stuck.',
  blogName: 'Build Your Own App',
  blogDesc: 'Notes on building and shipping your own app with AI, from someone who did it without a coding background.',
  ctaText: 'Turn your idea into a clickable demo of your own app, on your phone. Free, no coding.',
  ctaHref: '/free', ctaLabel: 'Get the free starter',
  headerCta: { href: '/build-an-app', label: 'Build your own app' },
  ogImage: 'og-build.jpg?v=1',
  // This blog is for any business, so its banner sells the any-business roadmap (site-chrome buildBannerAny).
  banner: 'any'
}];

// Static pages that belong in the sitemap alongside the blog.
const STATIC_PAGES = [
  // lastmod: the date the page's content last changed, bumped by hand when you edit it (2026-12-02).
  { loc: '/', priority: '1.0', changefreq: 'weekly', lastmod: '2026-12-03' },
  // The page aimed at "app for estheticians" / "esthetician software" searches (Ashley, 2026-12-02).
  { loc: '/esthetician-app', priority: '0.9', changefreq: 'monthly', lastmod: '2026-12-03' },
  // Pricing (2026-12-07): ChatGPT answers 'best esthetician app' from each company's own pricing page.
  { loc: '/pricing', priority: '0.8', changefreq: 'monthly', lastmod: '2026-12-07' },
  { loc: '/blog', priority: '0.8', changefreq: 'weekly' },
  { loc: '/build/blog', priority: '0.8', changefreq: 'weekly' },
  { loc: '/privacy', priority: '0.3', changefreq: 'yearly' },
  { loc: '/terms', priority: '0.3', changefreq: 'yearly' },
  { loc: '/support', priority: '0.4', changefreq: 'monthly' },
  { loc: '/about', priority: '0.6', changefreq: 'monthly', lastmod: '2026-12-02' },
  // The free starter opt-in. /free is meant to spread, and every copy of the freebie links back to it.
  { loc: '/free', priority: '0.9', changefreq: 'monthly', lastmod: '2026-12-02' },
  // The two Build sales pages (2026-11-16, Ashley wants search traffic to both): /build sells the
  // Beauty Biz roadmap, /build-an-app the Master Build Roadmap. Both are index,follow.
  { loc: '/build', priority: '0.8', changefreq: 'monthly', lastmod: '2026-12-02' },
  { loc: '/build-an-app', priority: '0.8', changefreq: 'monthly', lastmod: '2026-12-02' },
  // Hand-written forms hubs (Ashley's collections, linking her Etsy shop and SlickChart signup), and /forms, the page that lists all eight.
  { loc: '/forms', priority: '0.8', changefreq: 'monthly', lastmod: '2026-12-02' },
  { loc: '/esthetician-forms', priority: '0.8', changefreq: 'monthly', lastmod: '2026-12-02' },
  { loc: '/lash-brow-forms', priority: '0.8', changefreq: 'monthly', lastmod: '2026-12-02' },
  { loc: '/hair-salon-forms', priority: '0.8', changefreq: 'monthly', lastmod: '2026-12-02' },
  { loc: '/pmu-forms', priority: '0.8', changefreq: 'monthly', lastmod: '2026-12-02' },
  { loc: '/nail-tech-forms', priority: '0.8', changefreq: 'monthly', lastmod: '2026-12-02' },
  { loc: '/massage-therapist-forms', priority: '0.8', changefreq: 'monthly', lastmod: '2026-12-02' },
  { loc: '/head-spa-forms', priority: '0.8', changefreq: 'monthly', lastmod: '2026-12-02' },
  { loc: '/tattoo-artist-forms', priority: '0.8', changefreq: 'monthly', lastmod: '2026-12-02' }
];

// ── frontmatter ────────────────────────────────────────────────────────────
// Size of a blog picture, read from the file itself. The picture must live in assets/blog/, be a
// JPEG or PNG, have a file name made of words (it is part of what Google reads) and alt text that
// describes it in at least a few words.
function imageSize(src, alt, slug) {
  const where = slug + ': image ' + src;
  if (!/^\/assets\/blog\/[a-z0-9]+(-[a-z0-9]+){2,}\.(jpe?g|png)$/.test(src)) throw new Error(where + ' must be /assets/blog/<descriptive-words>.jpg (lowercase words joined by hyphens)');
  if (alt.trim().split(/\s+/).length < 5) throw new Error(where + ': alt text "' + alt + '" is too short; describe what the picture shows');
  const file = path.join(ROOT, src);
  if (!fs.existsSync(file)) throw new Error(where + ' does not exist');
  const b = fs.readFileSync(file);
  if (b[0] === 0x89 && b[1] === 0x50) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  for (let i = 2; i < b.length - 9;) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1], len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
    i += 2 + len;
  }
  throw new Error(where + ': could not read its size');
}

function parse(raw, slug) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) throw new Error(slug + ': missing --- frontmatter block');
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim()) continue;
    const i = line.indexOf(':');
    if (i < 0) throw new Error(slug + ': bad frontmatter line: ' + line);
    meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  for (const k of ['title', 'description', 'date']) {
    if (!meta[k]) throw new Error(slug + ': frontmatter is missing "' + k + '"');
  }
  // `title` is the SEO <title> and must stay short — Google truncates around 60 characters once the
  // " | SlickChart" suffix is on, and a cut-off title reads badly in results. `h1` is optional and is
  // what shows on the page, so a heading can be more descriptive than the title tag. Enforced here so
  // a future post can't quietly ship over-long.
  const full = meta.title + TITLE_SUFFIX;
  if (full.length > 60) throw new Error(slug + ': title is ' + full.length + ' chars with the suffix (max 60): "' + full + '"');
  if (meta.description.length > 160) throw new Error(slug + ': description is ' + meta.description.length + ' chars (max 160)');
  if (meta.description.length < 70) throw new Error(slug + ': description is only ' + meta.description.length + ' chars (aim for 110-160)');
  if (!meta.h1) meta.h1 = meta.title;
  meta.draft = /^(true|yes|1)$/i.test(meta.draft || '');
  return { meta, body: m[2] };
}

const readTime = body => Math.max(1, Math.round(body.split(/\s+/).length / 210)) + ' min read';
const pretty = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

// ── shared page chrome ─────────────────────────────────────────────────────
// Words that say what a post is ABOUT, for linking posts on the same topic. The words every post
// shares (consent, form, esthetician...) are left out, or everything would look related to everything.
const TOPIC_STOP = new Set('a an and the for to of in on your you my with what how why is are do does it vs or form forms consent release template templates aftercare instructions contraindications esthetician estheticians app apps software one person solo client clients beauty pro best should guide permanent'.split(' '));
const _topicCache = new Map();
function topicWords(p) {
  if (_topicCache.has(p)) return _topicCache.get(p);
  const words = new Set((p.slug + ' ' + (p.meta.keywords || '')).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2 && !TOPIC_STOP.has(w)));
  _topicCache.set(p, words);
  return words;
}

// ── forms hubs ─────────────────────────────────────────────────────────────
// Which forms page each form guide belongs to, read from the hand-written hub pages' own links
// (esthetician-forms.html links /blog/chemical-peel-consent-form, and so on), so adding a guide to a
// hub's list is all it takes. A guide gets a box pointing at its collection, and the blog index groups
// guides under their trade. Most guides never linked their hub, so the hubs got almost no links in.
const HUB_ORDER = ['esthetician-forms', 'lash-brow-forms', 'pmu-forms', 'hair-salon-forms', 'nail-tech-forms', 'massage-therapist-forms', 'head-spa-forms', 'tattoo-artist-forms'];
const HUBS = HUB_ORDER.map(slug => {
  const html = fs.readFileSync(path.join(ROOT, slug + '.html'), 'utf8');
  const h1 = (html.match(/<h1>([^<]*)<\/h1>/) || [])[1] || slug;
  const name = h1.split(':')[0].trim();            // "Esthetician forms"
  const guides = new Set([...html.matchAll(/href="\/blog\/([a-z0-9-]+)"/g)].map(m => m[1]));
  return { slug, href: '/' + slug, name, guides };
});
const hubFor = slug => HUBS.find(h => h.guides.has(slug)) || null;

const card = (B, p) => `<a class="card" href="${B.base}/${p.slug}">
  <h2>${esc(p.meta.h1)}</h2>
  <p>${esc(p.meta.description)}</p>
  <p class="meta">${esc(pretty(p.meta.date))} &middot; ${esc(readTime(p.body))}</p>
</a>`;
// The SlickChart blog index: the business guides first, then the form guides grouped by trade, each
// group headed by a link to that trade's forms page. A blog without hubs stays one newest-first list.
function indexBody(B, posts) {
  if (!B.hubs) return posts.map(p => card(B, p)).join('\n');
  const loose = posts.filter(p => !hubFor(p.slug));
  const groups = HUBS.map(h => ({ h, ps: posts.filter(p => hubFor(p.slug) === h) })).filter(g => g.ps.length);
  return `<nav class="lede" aria-label="Topics">Jump to: <a href="#business">Running your business</a>${groups.map(g => ` &middot; <a href="#${g.h.slug}">${esc(g.h.name)}</a>`).join('')}</nav>
<h2 id="business">Running your business</h2>
${loose.map(p => card(B, p)).join('\n')}
${groups.map(g => `<h2 id="${g.h.slug}">${esc(g.h.name)}</h2>
<p>What each form should cover. The ready-made forms are on the <a href="${g.h.href}">${esc(g.h.name.toLowerCase())}</a> page.</p>
${g.ps.map(p => card(B, p)).join('\n')}`).join('\n')}`;
}

// ── build ──────────────────────────────────────────────────────────────────
const built = [];   // every PUBLISHED post across both blogs, for the sitemap

for (const B of BLOGS) {
  const SRC = path.join(ROOT, B.src);
  const OUT = path.join(ROOT, B.out);
  if (!fs.existsSync(SRC)) { console.error('No ' + B.src + '/ directory — nothing to build for ' + B.key + '.'); process.exit(1); }
  // Posts are lowercase slugs (my-post.md). Files starting with an uppercase letter or an underscore
  // are documentation for whoever is writing posts (README.md, TOPICS.md) and are not built.
  const files = fs.readdirSync(SRC).filter(f => f.endsWith('.md') && !/^[A-Z_]/.test(f)).sort();
  if (!files.length) { console.error(B.src + '/ has no .md posts.'); process.exit(1); }

  const all = files.map(f => {
    const slug = f.replace(/\.md$/, '');
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new Error(slug + ': slug must be lowercase letters, digits and hyphens');
    const { meta, body } = parse(fs.readFileSync(path.join(SRC, f), 'utf8'), slug);
    const images = [];
    const html = markdown(body, { img: (src, alt) => { images.push(src); return imageSize(src, alt, slug); } });
    // Every published post shows at least one real picture (Ashley's rule, 2026-12-10): a real form
    // page or a real app screen, with a descriptive file name and alt text, so it can show in Google
    // Images. The first one is also the picture shared with the link.
    if (!meta.draft && !images.length) throw new Error(B.src + '/' + f + ': a published post needs at least one image, e.g. ![Page 1 of the ... form](/assets/blog/' + slug + '.jpg) (see ' + B.src + '/README.md)');
    return { slug, meta, body, html, images, url: SITE + B.base + '/' + slug };
  }).sort((a, b) => (a.meta.date < b.meta.date ? 1 : -1));   // newest first

  // A draft is written but NOT published: no page, no sitemap entry, no link from the index. It stays a
  // .md until someone flips `draft: true` to false and rebuilds. That's what makes the weekly scheduled
  // write-up safe — nothing reaches the live site, or Ashley's byline, without a human saying so.
  const posts = all.filter(p => !p.meta.draft);
  const drafts = all.filter(p => p.meta.draft);
  if (!posts.length) { console.error('Every ' + B.key + ' post is a draft — refusing to build an empty blog.'); process.exit(1); }

  fs.mkdirSync(OUT, { recursive: true });

  // One page per post
  for (const p of posts) {
    // Keep reading: the posts closest in topic (shared slug and keyword words), newest first on a tie.
    // It used to be the two newest posts on every page, so most posts were linked only from the index
    // and Google crawled them and left them out ("Crawled - currently not indexed").
    const related = posts.filter(o => o.slug !== p.slug)
      .map(o => ({ o, s: [...topicWords(o)].filter(w => topicWords(p).has(w)).length
        + 3 * o.slug.split('-').filter(w => !TOPIC_STOP.has(w) && p.slug.split('-').includes(w)).length }))
      .sort((a, b) => b.s - a.s).slice(0, 3).map(x => x.o);
    const jsonld = {
      '@context': 'https://schema.org',
      '@graph': [{
        '@type': 'BlogPosting',
        headline: p.meta.h1,
        description: p.meta.description,
        datePublished: p.meta.date,
        dateModified: p.meta.updated || p.meta.date,
        author: { '@type': 'Person', name: 'Ashley Watson', url: SITE + '/about' },
        publisher: { '@type': 'Organization', name: 'SlickChart', logo: { '@type': 'ImageObject', url: SITE + '/icon-512.png' } },
        mainEntityOfPage: { '@type': 'WebPage', '@id': p.url },
        image: p.images.length ? SITE + p.images[0] : SITE + '/assets/' + (B.ogImage || 'og-image-marine.jpg?v=4').split('?')[0],
        inLanguage: 'en-US'
      }, {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
          { '@type': 'ListItem', position: 2, name: B.crumb, item: SITE + B.base },
          { '@type': 'ListItem', position: 3, name: p.meta.h1, item: p.url }
        ]
      }]
    };
    const html = head({
      title: p.meta.title + TITLE_SUFFIX, description: p.meta.description, canonical: p.url,
      keywords: p.meta.keywords, jsonld, ogType: 'article', headerCta: B.headerCta, ogImage: p.images.length ? p.images[0].replace(/^\/assets\//, '') : B.ogImage, banner: B.bannerBelowPosts ? false : B.banner
    })
      + `\n<main><div class="wrap">
<a class="back" href="${B.base}">&larr; All posts</a>
<article>
<h1>${esc(p.meta.h1)}</h1>
<p class="meta">${esc(pretty(p.meta.date))} &middot; ${esc(readTime(p.body))}${B.byline ? ' &middot; ' + B.byline : ''}</p>
${p.html}
</article>
${(hub => hub ? `<div class="endcta">
  <p>Want this form ready to use? It is part of the ${esc(hub.name.replace(/ forms$/, ''))} collection: printable from Etsy and editable in Canva, or built into SlickChart for your client to sign on their phone.</p>
  <a class="cta" href="${hub.href}">See the ${esc(hub.name.toLowerCase())}</a>
</div>
` : '')(B.hubs && hubFor(p.slug))}<div class="endcta">
  <p>${B.ctaText}</p>
  <a class="cta" href="${B.ctaHref}">${B.ctaLabel}</a>
</div>
${related.length ? `<h2>Keep reading</h2>\n` + related.map(r =>
        `<a class="card" href="${B.base}/${r.slug}"><h2>${esc(r.meta.h1)}</h2><p>${esc(r.meta.description)}</p></a>`).join('\n') : ''}
</div></main>\n${B.bannerBelowPosts ? buildBanner + '\n' : ''}${chromeFooter}\n</body>\n</html>\n`;
    fs.writeFileSync(path.join(OUT, p.slug + '.html'), html);
  }

  // Index
  const indexJsonld = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: B.blogName,
    description: B.blogDesc,
    url: SITE + B.base,
    publisher: { '@type': 'Organization', name: 'SlickChart', url: SITE },
    blogPost: posts.map(p => ({ '@type': 'BlogPosting', headline: p.meta.h1, description: p.meta.description, datePublished: p.meta.date, url: p.url }))
  };
  fs.writeFileSync(path.join(OUT, 'index.html'), head({
    title: B.indexTitle, description: B.indexDesc, canonical: SITE + B.base,
    keywords: B.indexKeywords, jsonld: indexJsonld, ogType: 'website', headerCta: B.headerCta, ogImage: B.ogImage, banner: B.banner
  })
    + `\n<main><div class="wrap">
<h1>${B.indexH1}</h1>
<p class="lede">${B.indexLede}</p>
${indexBody(B, posts)}
</div></main>\n${chromeFooter}\n</body>\n</html>\n`);

  // Remove pages for posts that were unpublished (flipped back to draft) or deleted, so the live site
  // never keeps serving something that's no longer in the source.
  for (const f of fs.readdirSync(OUT)) {
    if (f === 'index.html' || !f.endsWith('.html')) continue;
    if (!posts.some(p => p.slug + '.html' === f)) { fs.unlinkSync(path.join(OUT, f)); console.log('  removed stale page: ' + B.out + '/' + f); }
  }

  built.push({ B, posts, drafts });
}

const posts = built.flatMap(b => b.posts);   // sitemap covers both blogs

// Sitemap — static pages + every post, so a new post is never orphaned.
const today = new Date().toISOString().slice(0, 10);
// Switching guides are derived from the same gate the switch build uses, so the sitemap can't
// list a page that wasn't generated (or miss one that was), whichever script ran last.
const urls = STATIC_PAGES.map(s => `  <url>\n    <loc>${SITE}${s.loc}</loc>\n${s.lastmod ? `    <lastmod>${s.lastmod}</lastmod>\n` : ''}    <changefreq>${s.changefreq}</changefreq>\n    <priority>${s.priority}</priority>\n  </url>`)
  .concat(switchGuides().map(g => `  <url>\n    <loc>${g.url}</loc>\n${g.lastmod ? `    <lastmod>${g.lastmod}</lastmod>\n` : ''}    <changefreq>monthly</changefreq>\n    <priority>${g.priority}</priority>\n  </url>`))
  .concat(posts.map(p => `  <url>\n    <loc>${p.url}</loc>\n    <lastmod>${p.meta.updated || p.meta.date}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>`));
fs.writeFileSync(path.join(ROOT, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);

console.log('built sitemap.xml (' + urls.length + ' urls)');
for (const { B, posts, drafts } of built) {
  console.log('\n' + B.out + '/index.html + ' + posts.length + ' post' + (posts.length === 1 ? '' : 's') + ':');
  posts.forEach(p => console.log('  ' + B.base + '/' + p.slug + '  — ' + p.meta.title));
  if (drafts.length) {
    console.log('  ' + drafts.length + ' draft' + (drafts.length === 1 ? '' : 's') + ' awaiting review (not published, not in sitemap):');
    drafts.forEach(p => console.log('    ' + B.src + '/' + p.slug + '.md  — ' + p.meta.h1));
  }
}
