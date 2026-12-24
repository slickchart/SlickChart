# SlickChart Content Board: the plan

Set 2026-12-17, re-set at the first Friday meeting 2026-12-18. One source of truth; the daily runs work the Now items.
Score = Impact (1-5) x Confidence (1-3) / Effort (S=1, M=2, L=4). Minutes: `/mnt/project-files/seo/board/minutes/` (2026-12-17 with seat reports, 2026-12-18).

## Now (ranked; the team does these without Ashley)

Re-set 2026-12-18 at the first Friday meeting (minutes `/mnt/project-files/seo/board/minutes/2026-12-18.md`).
Last week had 5 Now items; the cap is 3. Old Now 1 shipped, old Now 4 and 5 are merged into one
template trip, and old Now 3 (internal links) moved to the top of Next.

1. **[2026-12-18: 61 inline links now go to /try (live); "no card" removed from choosing-an-esthetician-app. Left: /esthetician-app button waits on question 1.] Finish the trial path, and make its words true.** The /try page shipped (live from the
   2026-12-18 deploy). Left: (a) 61 inline "try SlickChart" links in 61 blog-src posts still go to
   `/slickchart` (the sign-in screen): change them to `/try`. The 77 "[SlickChart](/slickchart)"
   name links stay (they read as "the app", not "start a trial"). (b) Stripe shows checkout ALWAYS
   asks for a card (`payment_method_collection: always` on all 76 trial checkouts read 2026-12-18),
   so "no card" in `choosing-an-esthetician-app.md:78` is false: say "14 days free, you are not
   charged until the trial ends". (c) On `esthetician-app.html` the first trial button sits below the
   first phone screen because the $97 Build banner fills it; that page is outside her 2026-12-17 yes,
   so it waits on Question 1 below, nothing else in this item does.
   **12** (4x3/1). Seat 5; seat 6 checks the wording against checkout. Ships: posts to main same day
   (content only: blog-src and the built blog pages). Metric: trial checkouts whose first page is a
   blog post or forms hub (Stripe `client_reference_id`). Today: 0 since 2026-11-22.

2. **[2026-12-18: em dashes fixed in the 7 posts and free.html, PMU line fixed (all live); template `&mdash;` fix on the preview, to release once CI is green. 2026-12-20: end box wording and byline on release, live overnight. Now 2 done.] Fix live rule breaks.** Em dashes: `scripts/build-blog.cjs:34,:37` (the `&mdash;` in the index
   lede and end box, on all 89 /blog pages), 61 lines in 7 posts (six-figure-esthetician-math 14,
   esthetician-client-charting 13, solo-esthetician-rebooking 10, choosing-an-esthetician-app 9,
   square-appointments-client-charting 7, best-software-solo-esthetician 5,
   leave-booking-system-for-charting 3), `free.html:22`. `pmu-intake-form.md:4`: "medications to
   pause" becomes "medications to ask about". In the same template edit: the end box says what she
   gets ("Your notes, photos and signed forms in one place. 14 days free.") and a visible byline
   links /about. If Ashley says yes to Question 2, the two "Why it pays for itself" headings and the
   "Income that can help you plan for retirement" lines on `index.html` go in this item too.
   **4.5** (3x3/2), ranked up because these break written rules. Seat 4, seat 10. Ships: posts and
   free.html main same day; the template through the release train. Metric: em dashes in built
   pages = 0 (today: 89 of 89 /blog pages carry one, from the template).

3. **[2026-12-18: (b) visitor counting dropped, Ashley said no; do (a) only. 2026-12-19: banner moved below the content on the 8 forms hubs and /free (live); blog post template on release 2026-12-19, live overnight. Now 3 done.] One template trip for Ashley's two yeses: the Build banner below the article, and visitor
   counting.** (a) Banner below the article on blog posts, forms guides, the 8 forms hubs and /free
   (her yes, 2026-12-17). Homepage, /build, /build-an-app and the Build blog unchanged. Today it sits
   above the H1 on all of them (hubs: banner line 97, H1 line 106; free.html 143 vs 155).
   (b) Visitor counting on marketing pages and both blog templates only, never slickchart.html,
   slickchart-client.html, the client page or /api (client PII, §0). Checked 2026-12-18: Web Analytics
   is already switched on for the project (since 2026-12-06) but no page carries the script, so it
   counts 0. It is NOT free on her plan: the team is on Vercel Pro, which charges $0.03 per 1,000 page
   views (Vercel's pricing page, read 2026-12-18), and her usage is already past the Pro credit. Her
   yes was "if it costs anything, stop and ask", so (b) waits on Question 3; (a) goes ahead.
   **4.5** (3x3/2). Seat 5 (banner), seat 11 (counting). Ships: hubs and free.html main same day; the
   blog template and the counting script through the release train. Metric: Etsy and trial clicks
   from /blog and the hubs (Stripe first-page tag until counting is on); Build checkouts by page,
   watched so the move does not kill them (today: 3 Build checkouts started this week, from /build
   and the homepage, 0 from posts).

## Next

- **[2026-12-21: index.html now has a "Comparing apps?" guides box after the FAQ, 7 posts linked. 2026-12-22: free.html "Before you start" box links 5 Build posts. 2026-12-23: build.html "Free guides for beauty pros" box links 6 Build posts. 2026-12-24: perm and hydrodermabrasion guides went from 0 to 2 inbound post links each. Left: weakest posts to 5+ inbound links.] Money pages link the posts that answer buying questions** (was Now 3, score 6). `index.html`
  links /blog once and no post; `free.html` 0 posts. A "Guides" row near the end of `index.html` to
  comparison and best-software posts; `free.html`/`build.html` to Build blog posts. Weakest posts to
  5+ inbound links (hydrodermabrasion 3, perm 3 today). Moved down only for the 3-item cap: it can't
  be measured until counting or Search Console is readable. Seat 1. Main.
- Comparison posts link the competitor pricing page they cite; monthly re-fetch. 6. Seat 10, main.
- Link tags (council): `?utm_source=gbp|blog|newsletter` on our own buttons (never Etsy), lowercase and hyphens; the /try page already carries them to
  Stripe. Prove one tagged click lands in a sign-up row. 4. Seats 7, 11, main.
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

The 2026-12-17 questions are answered (above). The 2026-12-18 questions, answered by Ashley the same day: (1) "keep it at the top but make it smaller": done on /esthetician-app 2026-12-18 (slim one-line banner, trial button now on the first 390px screen); (2) "keep": both homepage sections stay, do not raise again; (3) "no": no visitor counting, so Now 3(b) is dropped and page-level numbers stay unreadable (use Stripe first-page source as the stand-in). The questions as asked:

1. **On /esthetician-app, move the $97 Build banner below the page too, like the blog posts?**
   Recommend **Yes**: that page sells the $17 app, and on a phone the banner fills the whole first
   screen, so the new "Try it free" button is out of sight. The banner stays, lower down.
2. **Take "Why it pays for itself" and "Income that can help you plan for retirement" off the
   homepage?** Recommend **Yes**: the marketing council reads your Dec 17 "always go with the safer
   options" as covering these, but the retirement section was your own Nov 11 idea, so we won't
   remove it without your word. "Income reports" (a feature name) stays.
3. **Page counting costs a little on your Vercel plan. OK to turn it on?** It is $0.03 per 1,000
   page views (about 30 cents at 10,000 views a month), on marketing and blog pages only, never the
   apps. Recommend **Yes**: without it we cannot tell "nobody came" from "not counted".

## Weekly numbers

Read 2026-12-18 for 2026-12-11 to 2026-12-18 (minutes have the detail):

1. **Trial checkouts by first page** (Stripe, read only). 31 app trial checkouts started, 4 finished
   (all 4 first landed on the homepage: 2 typed in, 1 Google, 1 Yahoo). The week before: 5 finished.
   Instagram test ad: 10 started, 0 finished. First page a blog post or forms hub: 0 (since 2026-11-22).
   4 started from /try typed in directly on 2026-12-17/18, 0 finished; likely the team's own checks.
2. **Etsy orders and visits by source.** Nothing new readable; the last numbers are Ashley's of
   2026-12-11 (6 orders in 2 months). No Etsy tool here; grade on her next share.
3. **Search clicks** (Search Console). Not readable. Stand-in: the AI checks. ChatGPT itself could not
   be asked from here, and `seo/chatgpt-checks.md` holds 3 questions, not 5. A plain web search of the
   same 3 named SlickChart in 0 of 3. ChatGPT-tagged checkouts: 0 this week (3 started, 1 finished,
   2026-12-06 to 12-09).
4. **Page views** (Vercel). 0, because no page carries the counting script (Now 3b).

## Last week graded (2026-12-18)

- **/try trial path:** shipped, live from the 2026-12-18 deploy. Metric (non-homepage trial
  checkouts) not movable yet: one day live. Stand-in: Stripe tags work (4 "/try" checkouts arrived
  tagged).
- **"Keep Square for payments" line under the homepage headline:** shipped 12-17. No per-line
  metric; stand-in: homepage trials finished (4, steady with last week's 5). Too early.
- **Posts: Fresha alternatives (12-14), skin analysis form (12-15), 3 Build posts (12-13, 12-17 x2),
  each with a Google Business post:** metric is search clicks and Etsy visits, neither readable.
  Stand-in: inbound links (Fresha 7, skin analysis 17) and Stripe first-page tags (0 from any post).
  Grade: incomplete, not failed.
- **Old Now 2, 3, 4, 5:** not started this week (the week was 1 day long).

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

## From the marketing council (2026-12-17, decided 2026-12-18)

Decided: safer wording goes to Ashley as Question 2 (it reverses her own Nov 11 section); "Finish
Now 1" is Now 1; link tags are Next (with the GBP item); blog rules feed the daily run's queue;
the SEO ownership line is in the Next titles item.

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
