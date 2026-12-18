# SlickChart Content Board: the plan

Set 2026-12-17. One source of truth; the daily runs work the Now items.
Score = Impact (1-5) x Confidence (1-3) / Effort (S=1, M=2, L=4). Minutes and seat reports: `/mnt/project-files/seo/board/minutes/2026-12-17*.md`.

## Now (ranked; the team does these without Ashley)

1. **[On release 2026-12-17, live overnight] Every "Try SlickChart free" reaches checkout, credited to its page.** Done via the new /try page (same Stripe link and source tagging as the homepage, CI-checked identical). Left for a later run: about 60 inline "try SlickChart" links inside blog-src posts still go to /slickchart; on esthetician-app the new button sits below the first phone screen because the Build banner fills it (board to decide). 104 pages send new
   visitors to the sign-in screen (`/slickchart`); only the homepage goes straight to the Stripe
   trial with its source. (a) `pricing.html`, `esthetician-app.html`: a "Try it free for 14 days"
   button under the H1 and at the end, with the homepage's trial link and source script.
   (b) `ctaHref` in `scripts/build-blog.cjs`, `endcta` in `scripts/build-switch.cjs`: same route.
   Header keeps "Open the app". Test as a new visitor at 390px.
   **7.5** (5x3/2). Seat 5, seat 6 checks prices. Ships: (a) main same day, (b) release train.
   Metric: trial checkouts from non-homepage sources (Stripe).

2. **Fix live rule breaks.** Em dashes: `scripts/build-blog.cjs:34,:37` (on all 89 /blog pages),
   61 lines in 7 posts, `free.html:22`. In the same template, end box says what she gets ("Your
   notes, photos and signed forms in one place. 14 days free.") and a visible byline links /about.
   `pmu-intake-form.md`: "medications to pause" becomes "medications to ask about".
   `choosing-an-esthetician-app` says "no card"; the homepage says "not charged until the trial
   ends": read the Stripe link, then say what checkout really does.
   **4.5** (3x3/2), ranked 2nd because these break rules already. Seat 4, seat 10 on the card line.
   Ships: posts main same day, template release train. Metric: em dashes in built pages = 0.

3. **Money pages link the posts that answer buying questions.** `index.html` links only `/blog`,
   `free.html` no posts. A "Guides" row near the end of `index.html` (not the hero) to comparison
   and best-software posts; `free.html`/`build.html` to Build blog posts. Weakest posts
   (hydrodermabrasion, perm, waxing-software) to 5+ inbound links.
   **6** (3x2/1). Seat 1. Main same day. Metric: inbound links per post now; Search Console later.

4. **Build banner below the article** on blog posts, forms guides, forms hubs and /free (her yes,
   2026-12-17). Homepage, /build, /build-an-app and the Build blog unchanged. Seat 5. Ships: hubs and
   free.html main same day; the blog template through the release train. Metric: Etsy and trial clicks
   from /blog and the hubs; Build clicks from those pages, watched so the move doesn't kill them.

5. **Visitor counting, website and blogs only** (her yes, 2026-12-17). First confirm on Vercel's own
   pricing page that Web Analytics costs nothing on her plan; if it costs anything, stop and ask her.
   Then enable it for the project and add the script to marketing pages and both blog templates only.
   Never on slickchart.html, slickchart-client.html, the client page or any /api route (client PII, §0).
   Ships: release train (scripts/ and the enable step). Metric: page views and referrers visible in the
   Friday meeting.

## Next

- Comparison posts link the competitor pricing page they cite; monthly re-fetch. 6. Seat 10, main.
- `?utm_source=gbp` on Google Business buttons to our pages (never Etsy); after Now 1 it reaches
  Stripe. 4. Seat 7, main.
- Forms hubs lead with the specialty listing that sold, bundle second. 3 (6 orders is direction,
  not proof). Seat 8, main.
- Titles and descriptions to gate lengths; index vs esthetician-app titles each own one search;
  retarget duplicate "esthetician software" / "consent form template" posts. 2. Seats 1-2, main.
- Topic queue by fetched autocomplete: "esthetician consultation form", SOAP notes templates, lash
  and nail booking app. Seat 2, daily run.
- `blog-src/TOPICS.md` marks published posts as published. Seat 2, main.

## Later

- FAQPage schema in the blog template (low confidence; release train).
- Form guides answer first, then the scene; vary repeated stock phrases.
- Meta author "Ashley Watson, Botanical Aesthetics": settle with an About refresh.
- GBP Products (check Google's product rules first).
- Video card per post, only if Ashley chooses to film.
- Capterra / G2 / GetApp: accounts, so an Ashley question once we can measure.
- Free one-page consent sample: risks Etsy sales.

## Ashley's answers

- 2026-12-17, question 2: **yes**, move the $97 Build banner below the article on blog posts, forms
  pages and /free; it stays everywhere else. Now item 4 (release train for the template, main for the
  hub and /free pages).
- 2026-12-17, question 3: **yes**. Done the same night: "Keep Square for payments. Add charting, forms and
  a client app for $17." sits under the homepage headline (index.html), headline unchanged.
- 2026-12-17, question 1: **yes**, count visitors on the website and blogs only, never the apps. Now item 5.

## Questions for Ashley

1. **Turn on free page counting for marketing and blog pages only, never the apps?**
   Recommend **Yes**: today "no traffic" and "not counted" look the same. We confirm it is free
   first; it ships through the train.
2. **The $97 Build banner sits above the headline on every blog post and forms page, and above the
   email box on /free. Move it below the article there, homepage unchanged?** Recommend **Move**:
   someone searching "consent form" sees a $97 course before her answer. You said keep the banner
   (2026-11-16); this keeps it, lower down.
3. **Add "Keep Square for payments. Add charting, forms and a client app for $17." under the
   homepage headline?** Recommend **Yes**: on a phone Square first appears about 20 screens down,
   and keeping Square is why people pick us. Your headline stays.

## Weekly numbers

1. **Trial checkouts by page source** (Stripe). Readable today for the homepage only; other pages
   read 0 until Now 1 ships, meaning "not credited", not "none".
2. **Etsy orders and visits by source** (Etsy stats). Readable; small numbers, so grade a 4-week
   rolling count.
3. **Search clicks to /blog, forms hubs, /pricing** (Search Console). NOT readable by the team today.
   Proxy until then: of 5 fixed AI questions in `seo/chatgpt-checks.md`, how many name SlickChart.

## Gate changes

- **Step 0, automated lint on the BUILT pages:** em dashes, title and description lengths, trial
  buttons pointing at `/slickchart`, a sales banner above the H1 on a non-Build page. Script in
  `scripts/` (release train).
- **Templates get the full gate.** `scripts/build-blog.cjs` and `scripts/lib/site-chrome.cjs` ship
  one line to 89 pages.
- **Step 4:** click the call to action as a new visitor at 390px and reach checkout.
- **Step 5:** trial wording matches real checkout; a competitor fact links its source page.
- **Check for an Ashley decision first** (SESSION-HANDOFF, this plan). Three seats missed her
  "keep the Build banner".
- **Step 8:** if the metric can't be read today, say so and name the proxy.

## From the marketing council (2026-12-17, for this board to decide)

The weekly marketing council (project doc `claude/marketing-council-plan.md`, CLAUDE.md §4h) reviewed all
channels. Items that touch pages and posts are this board's to decide and build; listed here so nothing is lost.

- **Safer-option wording on app pages** (Ashley's Dec 17 order "always go with the safer options"): remove
  "income", "plan for retirement" and "pays for itself" from the homepage, /esthetician-app and /pricing; one
  trial button label everywhere. Build banner placement stays as she approved on Dec 17.
- **Finish Now 1:** the ~60 blog links still pointing at /slickchart, and the /esthetician-app trial button in
  the first phone screen.
- **Link tags:** `utm_source` gbp/blog/newsletter, `utm_campaign` app/build-beauty/build-any, lowercase and
  hyphens (Pinterest switches from the next top-up). Prove one tagged click lands in a sign-up row (§1g).
- **Blog:** no new single-treatment consent pages; each new post needs a search signal and a first-hand line;
  62 posts share the Oct 19 date and 34 are "what to include" pages (scaled-content risk). Cadence question is
  with Ashley (council recommends Mon-Thu). Merges wait for Search Console and her yes.
- **SEO:** homepage owns "app for estheticians", /esthetician-app owns "esthetician software"; Ashley shown as author.
