# SlickChart Content Board: the plan

Set 2026-12-17, re-set at the first Friday meeting 2026-12-18. One source of truth; the daily runs work the Now items.
Score = Impact (1-5) x Confidence (1-3) / Effort (S=1, M=2, L=4). Minutes: `/mnt/project-files/seo/board/minutes/` (2026-12-17 with seat reports, 2026-12-18).

## Now (ranked; the team does these without Ashley)

Re-set 2026-12-25 at the Friday meeting (minutes `/mnt/project-files/seo/board/minutes/2026-12-25.md`).
The 2026-12-18 Now items are all shipped: /try and true trial wording, rule breaks (em dashes 89 -> 0),
and the Build banner below the content. Their grades are under "Last week graded".

1. **[2026-12-30: /try itself only redirects to Stripe, so the words a visitor reads first are the blog end box. It now says "you add a card, nothing is charged for 14 days, and you can cancel in the app", matching the homepage (release 5a683c9, live overnight). Next: compare the Stripe checkout page's own words, which is app config.] [2026-12-26: tagging proven to work (Chromium: Google -> /blog/esthetician-booking-app -> /try sent `ref__google_com___blog_esthetician-booking-app` to Stripe), so a /try checkout from a post WOULD show its post. The 6 tagged `ref_____try` had no earlier page and no referrer: the visitor opened /try directly. No email, app, GBP post or project file links to slickchart.app/try, so the likeliest source is our own checks (2 on launch day) plus visitors whose browser kept no storage; not a page-wording problem. Also 2026-12-26: Brand and Risk caught "payments built in" / "SlickChart has its own payments" on index.html and 2 posts, false because card payments and deposits run through the provider's own Square; fixed same day, homepage back to Ashley's approved 12-17 line. 2026-12-27: the same false payments line was in 65 posts' closing paragraph ("its own booking and payments, or works alongside Square"), best-software-solo-esthetician ("works without Square ... invoicing and payments"), the GlossGenius, Fresha and Vagaro comparisons, and the /pricing FAQ; all corrected and live (pricing FAQ now says card payments run through the provider's own Square, so Square's processing fees apply). Left: re-read /try numbers next Friday; if real visitors keep starting and dropping, the card step on Stripe is the next suspect.] Find out why /try checkouts never finish.** 6 started since launch (Dec 17-21), 0 finished, none
   reached an email; homepage checkouts finished 4 of about 19 in the same week. Read the /try page at
   phone width as a new visitor: does it say a card is asked and nothing is charged for 14 days, before
   the button? Compare its words with the homepage's. Content fixes go to main; anything in checkout
   itself is app code and goes through the release train. **8** (4x2/1). Seat 5, seat 6 checks wording.
   Metric: /try checkouts finished (today 0 of 6).
2. **[2026-12-28: makeup-artist-client-records +2 (esthetician-client-charting, pmu-software-one-place), waxing-software-one-person-studio +2 (waxing and brow wax consent guides); 2026-12-29: esthetician-booking-app +2, microneedling-consent-form +2, dermaplaning-consent-form +1, paper-vs-digital-intake-forms +2; 2026-12-31: all-in-one-vs-best-of-breed +2 (real cost, choosing an app). Next: head-spa, SMP, fine-line tattoo.] Posts under 5 inbound links, weakest first.** 36 of 91 /blog posts (built pages, 2026-12-25);
   lowest makeup-artist-client-records 1, waxing-software-one-person-studio 2, then 13 at 3. Add links
   only where they help the reader. **6** (3x2/1). Seat 1, main. Metric: posts under 5 (today 36).
3. **[2027-01-02: vagaro-alternatives links Vagaro, Square and GlossGenius pricing pages, every price re-checked that day and matching; next: best-software, glossgenius-alternatives, fresha-alternatives.] Comparison posts link the competitor pricing page they cite**, re-fetched that day. **6**. Seat 10,
   main. Metric: comparison posts with a cited, linked pricing source (count it on the first pass).

## Next

- **[HeyCatch SEO audit 2026-12-31, board reviewed; minutes `/mnt/project-files/seo/board/minutes/2026-12-31-heycatch-seo.md`]**
  (a) The 24 posts it flagged open with a scene, not the answer: rewrite only the first paragraph to
  answer in 40-60 words, and turn one H2 per post into the reader's question. 2-3 posts a day on the
  daily run, main. Score **6** (3x2/1). Seat 4, seat 3 checks. Metric: HeyCatch g_answer_first 24 -> 0.
  (b) Sources: only 4 of 124 pages link 2+ primary sources. Forms and consent posts first (state board,
  FDA, CDC), each link opened that day. Score **4** (4x2/2). Seat 10. Metric: HeyCatch a_external_sources.
  (c) Images as WebP with a JPEG fallback, made at build time (no paid Vercel image service).
  Score **2** (2x2/2), release train (scripts/). Seat 1.
- **[Ashley 2026-12-27] Posts that sell "SlickChart builds and hosts your website, no web skills, made for Google".** Four topics at the top of the blog-src app queue; app days take them first. Also check that /esthetician-app and the homepage say it (today neither names Your website). Seat 6 positioning, seat 10 checks every claim against lib/site-page.js, never a ranking promise. Metric: trial checkouts from these posts (Stripe first page).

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
- Form guides answer first, then the scene; vary repeated stock phrases. (Moved up 2026-12-31: see the HeyCatch item in Next.)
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
2. **[ANSWERED 2026-12-28: YES ("ok make the homepage recommendations"). Done and live the same day by the marketing council thread: homepage retirement bullet, retirement paragraph, FAQ retirement line (visible + schema) and both "Why it pays for itself" eyebrows replaced; "$17 tool built to help you earn more" now "One flat $17 a month". "Earn outside the treatment room" positioning kept. /esthetician-app got a deposits sentence and an id="website" anchor. /pricing not touched.]** Take "Why it pays for itself" and "Income that can help you plan for retirement" off the
   homepage?** Recommend **Yes**: the marketing council reads your Dec 17 "always go with the safer
   options" as covering these, but the retirement section was your own Nov 11 idea, so we won't
   remove it without your word. "Income reports" (a feature name) stays.
3. **Page counting costs a little on your Vercel plan. OK to turn it on?** It is $0.03 per 1,000
   page views (about 30 cents at 10,000 views a month), on marketing and blog pages only, never the
   apps. Recommend **Yes**: without it we cannot tell "nobody came" from "not counted".

## Weekly numbers

Read 2026-12-25 for 2026-12-18 to 2026-12-25: 25 trial checkouts started, 4 finished (2 Google, 2 no
referrer). From a post or hub: 0. /try: 6 started, 0 finished. Instagram test ad: 5 started, 0 finished
(for the marketing council). Build: 3 started, 0 finished, one from /esthetician-forms via Google.
ChatGPT tag: 1 started. Etsy, Search Console, GBP and ChatGPT itself: not readable here.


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

## Last week graded (2027-01-01)

- Now 1 (/try wording): blog end box now states card asked, nothing charged for 14 days (live 12-31). /try checkouts 0 started this week; ungraded, stays.
- Now 2 (weak posts): 11 links to 9 posts. Partly met, stays.
- Now 3 (comparison pricing links): not started, stays.
- Stripe Dec 25-Jan 1: 21 checkouts, 7 finished; all tagged ones landed on the homepage, 0 from posts.
- Beauty build queue thin (see minutes 2027-01-01); Ashley asked.

## Last week graded (2026-12-25)

- Old Now 1 (/try, true wording): shipped; metric still 0 and /try 0 of 6. Now item 1 this week.
- Old Now 2 (rule breaks): met. Em dashes in built pages 0.
- Old Now 3 (banner below content): met. Build checkouts steady (3 vs 3).
- Posts this week: search and Etsy unreadable; 0 trial checkouts from posts. Incomplete.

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
