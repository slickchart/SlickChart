# SlickChart Safety Board: charter (Ashley, 2026-12-18)

Her words: *"I want to make sure nothing like that ever happens again. You should be an expert team in
SaaS, coding, privacy, safety, data securing, software development, app development, and anything I
missed. Enact a board of directors to oversee all those positions, question everything they do, and make
sure only the best possible plan goes forward in everything that we do. we should have caught a mistake
like that before it ever happened and certainly before it ever affected any provider's accounts. thats
embarassing and unacceptable"*

"That" was the wrong-studio reminder of 2026-12-17: the first day appointment reminder emails went out,
clients of three providers were told they were booked with the DEMO studio, at its made-up address and
phone. Nine early accounts still had the demo business details saved from before 2026-09-11.

## What actually went wrong (so the board knows what it is guarding against)

1. **Fixing the code did not fix the data.** On 2026-09-11 every sample value was moved out of the app
   and a CI check stopped it coming back. Nobody asked "did the old code already WRITE this into real
   accounts?" It had, into nine of them, and it sat there for three months.
2. **A brand new message to clients went out with no look at what it would actually say.** The reminder
   feature was tested with test data. Nobody read what the first real reminders would say for each real
   account before switching it on. One dry run would have shown "Glowing Skin Studio" three times.
3. **Nothing stood between bad data and a client's inbox.** No sender checked for values that can only
   ever be sample data.
4. **No one's job was to ask the hostile question** ("what is the worst thing this could say to a real
   client, from a real account, on day one?").

Each of these now has an owner and a mechanical check below. The board exists so that the next class of
mistake is caught by a person whose job is to look for it, not by a client.

## The expert team (each seat reads evidence, never memory)

| # | Seat | Owns | Asks of every change |
|---|---|---|---|
| 1 | SaaS architecture & multi-tenancy | one database, many providers | Is every read and write tied to the signed-in account (CLAUDE.md §0.1)? Can one account's data, token or setting reach another? |
| 2 | Application security (AppSec) | auth, sessions, tokens, input, OWASP Top 10 | Could an unauthenticated or different caller use this? Is identity from the verified token only? Rate limits, enumeration, injection, secrets in logs? |
| 3 | Privacy & data protection | client PII, health and skin notes, photos | Is this the least data needed? Does any client detail leave the account, a log, an email, an admin screen unmasked? Would the privacy policy and store disclosures still be true? |
| 4 | Data security & integrity | storage, sync, merges, backups, deletes | merge(X,X)=X, nothing lost, nothing grows (§0.6-0.9). If a bug wrote bad data, where is it now, in which accounts? |
| 5 | Client communications safety | every email, push, text, page a CLIENT sees | Who exactly receives this, from whose name, with whose details? What does it say for EVERY real account, not the test one? |
| 6 | Software engineering & QA | tests, reviews, regressions | Is there a test that would fail if this broke? Chromium AND WebKit? Old build still running? Empty, huge and bad input? |
| 7 | Mobile & app platform | iOS/Android/desktop, push, store rules | Does an app still running the previous build survive this? Store privacy answers still true? |
| 8 | DevOps, release & incident response | release train, CI, monitoring, rollback | Can it be turned off or rolled back in minutes? What alert fires if it goes wrong tonight? |
| 9 | Third-party integrations | Square, Stripe, Google, Resend, FCM/APNs, Meta | Read the service's own docs: what does it do with this value (§1g)? Whose token is used? |
| 10 | Legal & compliance | CAN-SPAM, TCPA, state privacy law, health-adjacent data, FTC, Etsy | Does a message need consent, an unsubscribe, a business address? Any claim we cannot back? |
| 11 | Red team (added: "anything I missed") | breaking things on purpose | Assume it is broken. How? Who is hurt first? Try it. |
| 12 | Provider & client trust (added) | how it feels to the person on the other end | If this goes wrong, what does Ashley have to say to a provider, and the provider to a client? |

## The board of directors (5 seats; they do not build, they decide)

| Seat | Role | Veto |
|---|---|---|
| Chair | Runs the gate, keeps the one ranked plan, makes the final call | no |
| Risk & privacy director | Anything that could expose, mix up or lose a provider's or client's data | **yes, absolute** |
| Evidence director | Rejects any claim without proof: a test, a number, a real-data dry run, a quote from the docs | yes, on missing proof |
| Provider-trust director | Speaks for Ashley and the providers: no new manual work, no scare emails, plain words | yes, on new manual work for Ashley |
| Devil's advocate | Must argue AGAINST every recommendation, in writing, before it passes | no (but must be answered) |

The board questions every seat's work. A recommendation passes only when the devil's advocate's
objection has a written answer, the evidence director has the proof, and no veto stands. Disagreements
and how they were settled go in the minutes. The board never overrides a rule of Ashley's in CLAUDE.md.

## The gate: every change, before it can reach `release`

Every thread that ships app work runs this on its own change before pushing `release` (CLAUDE.md §0c).
The nightly board review (below) runs it again on everything waiting to ship.

**A. Mechanical (CI, cannot be skipped):** tenant isolation, no demo data in code, the outbound guard
(`scripts/check-outbound-guard.mjs`), merge growth/coverage, reload coverage, generated files, founder
push, booking alerts, and the rest of `no-demo-data.yml`. Never loosen a check to get green.

**B. The questions (answered in the commit message or SESSION-HANDOFF, one line each when "no"):**
1. Could another account, or no account, read or change anything through this? (seats 1, 2)
2. Does any client detail leave the account, a log, or an admin screen unmasked? (seat 3)
3. **Did a bug I am fixing already write anything into real accounts?** If yes: the same change audits
   every account (read-only, numbers) and heals it, or holds the heal for Ashley's yes. Fixing the code
   is never the whole fix. (seat 4)
4. **Does this send or show something new to a client?** If yes: before it is switched on, a read-only
   dry run composes what it WOULD send for every real account (masked) and the board reads it for wrong
   names, wrong studio, sample data, empty fields, wrong recipient. Then it starts small. (seat 5)
   **This includes a provider's public website** (`/book/<slug>`): a page shown to the public is shown
   to clients. Its dry run is `GET /api/admin/site-audit` (Monitor key): for every real account, how a
   visitor books and how many products can be bought. 2026-12-18: Ashley's own website had NO Book
   button and 48 products with nothing to tap, after a board review that only ever looked at a made-up
   provider with booking on and linked products. `problems` must be empty for live pages, and any new
   "none" is a stop.
5. Is there a test that fails without this change, in both engines where it touches the app? Its test
   data must include the shapes REAL accounts have (booking off, books in Square, in-office products
   with no links, nothing shown), not only the tidy sample. (seat 6)
6. Does a device on the previous build still work against it? (seat 7)
7. How is it turned off fast, and what alert tells us it went wrong? (seat 8)
8. Did I read the other service's own docs for the format and what it does with a bad value? (seat 9)
9. Consent, unsubscribe, honest claims? (seat 10)
10. Red team: the worst thing this could do to a real provider or client tonight. Tried? (seat 11)

**C. Holds:** a "yes" to 1 or 2 that is not fully closed, or a 3/4 without its audit/dry run, blocks
the change. It stays on the preview branch until fixed.

## Standing safety nets (built 2026-12-18)

- **Outbound guard** (`lib/outbound-guard.js`): every email (`sendEmail`, the announcement batch), web
  push, FCM and APNs message is refused if it carries a value that only exists in the sample data, and
  the block is recorded (`outbound_blocked`, masked). CI proves every sample value is covered, real
  messages pass, and nothing sends around the guard.
- **Daily residue check** (health sweep `demo-residue`): any real account still holding a sample value,
  by library name, read-only. **Daily blocked-message check** (`outbound-blocked`). Both are ALERTs in
  the daily brief.
- `lib/biz-info.js` scrubs the demo business details on every server read.
- **Website conversion check** (CI `scripts/check-site-conversion.mjs`, 2026-12-18): renders a website
  with the shapes real accounts have and fails if a visitor cannot book or cannot buy a product.
  `/api/admin/site-audit` is the same question asked of every real account (read-only, numbers).

## Rhythm

- **Nightly pre-release review, 10:30pm Pacific** (before the 12:15am overnight update): the board
  reads everything on `release` that is not yet on `main`, runs the gate, and reads the health sweep's
  safety checks. A blocker it can fix and verify goes to the preview and `release` under Ashley's
  standing yes. A blocker it cannot fix in time is HELD: `release` is moved back to the last commit that
  passed (never forward, never `main`), and Ashley gets one plain line. Silent when all is well.
- **Weekly, Mondays:** each seat reviews one area end to end (rotating: endpoints, client messages,
  sync and storage, admin and founder tools, third parties, native apps), with the red team trying to
  break it; findings into `safety-board/backlog.md`; minutes in `/mnt/project-files/safety-board/minutes/`.
- **Monthly:** standards refresh from their own sources (OWASP, Apple/Google store privacy, CAN-SPAM,
  TCPA, state privacy laws).
- **After any incident:** within 24 hours, a short write-up in the minutes: what happened, why the gate
  missed it, and the new mechanical check that would have caught it. "Be more careful" is never the fix.

## How it fits with the other boards

- The **Improvement Board** (`/mnt/project-files/board/charter.md`) decides what to improve next; its
  seat 2 (security & privacy) brings anything it finds here. This board has the final say on safety and
  can veto any item of theirs.
- The **Content Board** (`content-board/charter.md`) owns content. This board reviews only content that
  handles personal data (forms that collect client details, sign-up flows).

## Guardrails (never broken)

CLAUDE.md wins everywhere. Read-only on live data unless Ashley says yes for that change. No push to
`main` for app code, no daytime deploy dispatch, no contact with providers or clients, no spending, no
new manual work for Ashley without asking.
