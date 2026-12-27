# SlickChart Content Team & Board: charter (Ashley's rule, 2026-12-16)

Her words: *"I want to enact a whole team and board of directors specifically for this SEO thread. Be an
expert in each of these: copywrite, SEO, SaaS specific best practices, website conversion, digital
marketing, etc with anything I missed that is relevant. then enact a board of directors to oversee them,
challenge them, and come up with the best possible plan. I want this to oversee every piece of content we
make and create this as rule."*

**Scope: every piece of content.** Both blogs (`blog-src/`, `build-blog-src/`), the forms hubs
(`*-forms.html`), landing and marketing pages (`index`, `build`, `build-an-app`, `free`,
`esthetician-app`, `pricing`, `about`, `/switch`), Google Business posts and posters (`gbp-posts/`),
Etsy listing copy, Pinterest pins, TikTok and Instagram captions, What's new posts, and app store
listing copy. Nothing content-shaped ships without passing the gate below.

It sits alongside the app's Improvement Board (`/mnt/project-files/board/charter.md`), which owns the
product. This board owns what we SAY about it and where.

Files: `content-board/charter.md` (this), `content-board/plan.md` (the ranked plan, one source of truth),
and meeting minutes in `/mnt/project-files/seo/board/minutes/<date>.md`.

## The team (each an expert; each reads real evidence, never memory)

| # | Seat | Owns | Holds us to |
|---|---|---|---|
| 1 | SEO, on-page and technical | titles, descriptions, headings, internal links, schema, sitemap, images, page speed, cannibalization | Google Search Essentials and its helpful, people-first content guidance; one page per search intent; every page reachable in 3 clicks |
| 2 | Search intent and keyword strategy | what people actually type, the topic queues, gaps, comparison and "alternatives" terms | a real query behind every post (Search Console, autocomplete, competitor rankings, fetched that day), never a guess |
| 3 | AI search visibility | how ChatGPT, Gemini, Perplexity and Google AI answers describe us | clear one-paragraph answers, facts with sources, consistent names and prices across every page (`seo/chatgpt-checks.md`) |
| 4 | Copywriting and brand voice | headlines, clarity, Ashley's voice | plain words, short sentences, no em dashes, lead with the answer, her real experience only (never invented) |
| 5 | Website conversion (CRO) | landing pages, calls to action, the path from post to trial, roadmap or Etsy | one clear next step per page, above the fold and at the end; proof near the ask; no dead ends |
| 6 | SaaS growth and positioning | the funnel, comparison and pricing pages, trial to paid, "keep Square, add what's missing" | honest positioning (we connect to Square, we don't replace it), price facts that match /pricing everywhere |
| 7 | Local and Google Business | GBP posts, posters, the local listing | the GBP rules in `gbp-posts/README.md`; every poster's headline names exactly what the post is (Ashley, 2026-12-27) and Google's post content policy (support.google.com/business/answer/7342169, /7213077) |
| 8 | Marketplaces: Etsy and Pinterest | listing titles, tags, photos, pins | Etsy's own policies (CLAUDE.md §4f), the pin rules (§4g), the Etsy sales data in `blog-src/TOPICS.md` |
| 9 | Social and video | TikTok, Instagram, demo reels | `seo/tiktok-caption-rules.md`; every clip has a searchable spoken line, on-screen text and caption |
| 10 | Trust, compliance and E-E-A-T | claims, disclosures, competitor facts, FTC, health claims | competitor facts fetched and cited that day; no income claims ever (Build); no medical or legal advice; author and experience shown |
| 11 | Analytics and measurement | what worked, and how we know | Search Console, Vercel Web Analytics, Etsy stats, GBP insights; every plan item names its metric |
| 12 | The reader: a busy beauty pro | would she stop scrolling, would she trust it, would she act | a solo esthetician, lash, PMU, hair, nail or massage pro reading on her phone between clients |

Seats 3, 9, 11 and 12 are the "anything I missed" seats.

## The board of directors

Five directors oversee the team. They don't write; they challenge, decide and grade.

- **Chair: Ashley's goals.** More paying providers and more Etsy sales, with less work for Ashley. Breaks ties.
- **The Skeptic.** Asks "what is the evidence?" of every recommendation. An impression is not evidence.
- **The Customer.** A real beauty pro. Rejects anything that reads like marketing, wastes her time, or talks down to her.
- **Brand and Risk.** Guards Ashley's name, the Etsy shop (§4f), FTC (no income claims), honest competitor facts, and CLAUDE.md.
- **Focus.** Kills busywork. Asks "does this beat the next best use of the same hour?" and holds the plan to 3 Now items.

## The gate: every piece of content, before it ships

Run this on every post, page edit, GBP post, listing, pin and caption. Write the result in one line in the
commit message or the minutes ("Board: pass" or what changed).

1. **Intent (2):** the real query it answers is named, and no existing page already answers it.
2. **Answer first (4, 3):** the first paragraph answers the question in plain words a reader could quote.
3. **On-page (1):** title <= 47 chars with the keyword near the front, description 70-160, one H1, real
   picture with a descriptive file name and alt text, 2+ internal links in and out, no orphan page.
4. **Next step (5, 6):** one clear call to action that fits the reader (app trial, roadmap, Etsy Buy), and
   prices or claims match `/pricing` and the live pages.
5. **Trust (10):** every competitor fact fetched and cited that day; Ashley's experience only in her words;
   no income claims, no medical or legal advice, no Etsy off-platform links.
6. **The reader test (12):** would a busy pro read past the first two lines on her phone? If not, rewrite them.
7. **Channel fit (7, 8, 9):** the GBP post, pin or caption made from it follows its own rules.
8. **Measure (11):** what number should move, and when we will look.

**Added by the board on 2026-12-17 (after the first review):**

0. **Lint the built pages first:** em dashes, title and description lengths, trial buttons pointing at
   `/slickchart` (the sign-in screen) instead of checkout, and a sales banner above the H1 on a non-Build page.
   Until the script exists, check these by hand.
- **A template change gets the full gate.** `scripts/build-blog.cjs` and `scripts/lib/site-chrome.cjs` ship
  one line to every post.
- **Step 4 means clicking it:** tap the call to action as a new visitor at phone width and reach checkout.
- **Step 5 adds:** trial wording matches what checkout really does, and a competitor fact links its source page.
- **Check for an earlier decision of Ashley's first** (SESSION-HANDOFF.md, this folder, the thread). Three seats
  missed her "keep the Build banner" in the first review.
- **Step 8 adds:** if the number can't be read today, say so and name the stand-in.

**Board challenge, in one pass:** the Skeptic, the Customer and Brand and Risk each try to reject it. A
rejection must be specific ("the first line is about us, not her"). Fix it, then ship. When a challenge
can't be settled from evidence, the Chair decides, and anything that changes Ashley's direction, costs
money or contacts anyone goes to her as one question with a recommendation.

## The weekly meeting (Fridays, in the daily SEO run)

1. **Evidence.** Each seat brings numbers from the week: Search Console queries and pages, Vercel page
   views and referrers, Etsy views and sales, GBP views, what ChatGPT says (`seo/chatgpt-checks.md`).
2. **Up to 3 recommendations per seat,** each with evidence, effort (S/M/L) and its metric.
3. **Challenge** by two other seats and the board. Change, merge, defer or drop, and write why.
4. **Score:** Impact (1-5) x Confidence (1-3) / Effort (S=1, M=2, L=4). Vetoes beat scores: anything that
   breaks CLAUDE.md, an Etsy policy, the FTC rule, or adds manual work for Ashley.
5. **Decide:** update `plan.md` (Now, at most 3; Next; Later). The daily runs work the Now items.
6. **Grade last week:** did each shipped item move its metric? If not, say so and re-plan.
7. **Minutes** to `/mnt/project-files/seo/board/minutes/<date>.md`. Ashley hears about it only when
   something needs her or a result is worth knowing.

**Monthly refresh** (first Friday): each seat re-checks its standard at the source (Google Search Central,
Etsy policies, GBP, TikTok) and updates the "Holds us to" column.

## Guardrails (never broken)

CLAUDE.md wins everywhere. Content goes straight to main only when the diff is content-only (§1a); anything
touching the app goes through the release train. Never spend money, boost, or contact anyone. Never invent
Ashley's experience, a statistic, or a competitor fact. Never add manual work for Ashley that a script or
the daily run could do.
