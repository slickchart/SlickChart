---
title: App rejected? What to do when the store says no
h1: App rejected by the App Store or Google Play? What to do next
description: A rejection from Apple or Google is normal and comes with a reason. How to read it, fix it, reply, and when an appeal makes sense, from each store's own pages.
date: 2026-12-20
keywords: app rejected app store, app store rejection, google play app rejected, app review guideline 2.1, appeal app store rejection, build your own app
draft: true
---

If Apple or Google turns your app down, it is not the end of the build. A rejection comes with a reason, usually a guideline number, and most of the time the fix is small: a broken link, a missing demo login, a screenshot that doesn't match the app. Read the reason, fix that one thing, reply in the store's own message area, and resubmit. If you truly think the reviewer got it wrong, both stores have an appeal. Everything below comes from Apple's and Google's own help pages, linked as we go.

![From the SlickChart Build roadmap: the app stores step is marked optional, after the app is tested, branded and on clients' phones](/assets/blog/app-store-rejection-roadmap-app-stores-step.jpg)

First, a reminder that changes how much a rejection matters: the app stores are optional. A web app your clients add to their home screen already works, and plenty of beauty businesses never submit to a store at all. If you are submitting, your clients can still book with you while you sort out a rejection. More on that choice in [do you need the app stores?](/build/blog/do-you-need-the-app-stores)

## Why Apple says no most often

Apple's own [App Review page](https://developer.apple.com/distribute/app-review/) says it plainly: "On average, over 40% of unresolved issues are related to guideline 2.1: App Completeness."

Guideline 2.1 in the [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) asks for "final versions with all necessary metadata and fully functional URLs." In practice, for a booking app, that means:

- **No placeholder text** anywhere, including a "coming soon" page or a lorem ipsum box you forgot about.
- **Every link works.** Your privacy policy, your terms, your support page.
- **A demo login for the reviewer** if the app has sign-in, with the back end turned on so they can actually get in. A reviewer who can't log in can't approve anything.
- **No crashes.** Apple says it will "reject incomplete app bundles and binaries that crash."

The same page lists other common reasons: screenshots that don't match the app, misleading users, and apps without enough lasting value. On that last one, guideline 4.2 asks for features "that elevate it beyond a repackaged website." A booking app with client sign-in, forms and reminders is more than a website, but say so in your review notes, because the reviewer only sees what you show them.

Two privacy rules catch people too. Apple wants a privacy policy link in the app and in its listing, and "If your app supports account creation, you must also offer account deletion within the app." If your clients make accounts, build the delete button before you submit, not after the rejection. That is why the privacy work sits early in the roadmap, and why we wrote about [having a privacy policy before you submit](/build/blog/privacy-policy-before-app-store).

## How to answer Apple

When a submission doesn't pass, Apple says "details are provided, including any specific App Review Guidelines that your submission didn't follow." You read them and answer in the App Review section of your app in App Store Connect. Apple's help page on [replying to App Review](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/reply-to-app-review-messages/) shows you can attach screenshots and documents to your reply.

A good reply is short and specific:

1. Name the guideline they cited.
2. Say exactly what you changed, or exactly where in the app the thing they missed already is.
3. Attach a screenshot that shows it.
4. If they could not log in, give the demo login again and confirm it works.

Then fix and resubmit. You don't need to argue. Most rejections end right there.

## When to appeal Apple

If you believe the reviewer misunderstood the app or treated you unfairly, Apple's App Review page says you "may choose to submit an appeal to the App Review Board." Its rules: give "specific reasons" the app complies, answer any requests for more information first, and "Submit only one appeal per submission that didn't pass review."

An appeal is for a real misunderstanding. If the guideline is right and the app is missing something, the fix is faster than the appeal.

## How Google Play tells you no

Google shows it under **Policy status** in Play Console, as its page on [checking your app's policy status](https://support.google.com/googleplay/android-developer/answer/9842754?hl=en) explains. The status words matter:

- **Rejected:** the update didn't go out. If an earlier version was live, it stays live.
- **Removed:** the app is unavailable until you submit a version that complies.
- **Suspended:** the app is no longer available, and you can start an appeal from there.

Google's warning on the same page is worth taping above your desk: until a policy violation has been fixed, don't republish a rejected or removed app. Sending the same thing again doesn't help.

To appeal, Google's page on [policy violations and appeals](https://support.google.com/googleplay/android-developer/answer/9899142?hl=en) says to follow the instructions in the enforcement email it sent you. If it finds it made a mistake and the app follows its policies, it reinstates the app.

## Make the next submission boring

Rejections cost the most when they surprise you. Before you press submit, run through it like a reviewer would: log out, use the demo login, tap every link, read every screen for placeholder words, and check that the screenshots show the app as it is today. In the [SlickChart Build roadmap](/build), the app stores come after testing and branding for exactly this reason. By the time you submit, the app has already been used by you and your clients, so the reviewer sees a finished app.

And if a rejection still comes, it's a note with a guideline number, not a verdict on you or your business.
