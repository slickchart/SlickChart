---
title: Your app needs a privacy policy first
h1: Why your beauty app needs a privacy policy and terms before you submit it anywhere
description: Apple and Google both ask for a privacy policy link and a data questionnaire before your app goes live. What they ask, and why to write it early.
date: 2026-12-12
keywords: app privacy policy, privacy policy for app store, google play data safety, app store privacy label, beauty app privacy policy, build your own app
draft: false
---

There is a moment near the end of an app build where everything works, the icon looks right, and you open the store's submission page expecting to press a button. Instead it asks for a link to your privacy policy, then hands you a long questionnaire about every kind of data your app touches. If you haven't written the policy yet, that's where the build stops.

![From the Build page: the safety checks that protect your clients, including a privacy policy, terms and booking policy written in plain words](/assets/blog/privacy-policy-before-app-store-protecting-client-data.jpg)

For a beauty app this matters more than most. Your app holds names, phone numbers, health history, allergies, and before and after photos of people's faces. That's exactly the kind of information both stores ask about by name.

## What the stores actually ask for

Store rules change, so read the current pages yourself before you submit. As of December 2026, here is what their own pages say.

**Google Play.** Every app on Google Play has to complete the Data safety form, and Google's help page is plain about it: even apps that collect no user data must fill it in "and provide a link to their privacy policy." The User Data policy asks for that link in two places, in the Play Console and inside the app itself. It has to be a public web page, not a PDF. Google also says the Data safety answers must "consistently match your app's privacy policy disclosures," and that you alone are responsible for making them accurate.

**Apple.** Apple's App Privacy Details page lists the privacy policy URL as required, and says the privacy information "is required to submit new apps and app updates to the App Store." That information is the privacy label people see on your store page: which data you collect, what you use it for, and whether it's linked to the person. Apple's review guidelines, under 5.1.1, also cover where the policy link must appear and what happens if your app lets people create an account. Check that section before you submit.

Both stores ask about the same categories a beauty app collects: name, phone number, health information, and photos. Apple's page even says that if you ask someone to type a specific kind of information into a text box, like their name, you have to declare it.

## Why write it early, not at the end

The privacy policy isn't paperwork you bolt on. It's a description of how your app actually works, and writing it forces decisions you'd rather make before the build is finished:

- **What do you really need to collect?** Every field on your intake form is a line in your policy and an answer in two store questionnaires. If you don't need someone's home address, don't ask for it.
- **Where do photos live, and who can see them?** If you can't answer that in one plain sentence, your app isn't ready for real clients yet.
- **How long do you keep records?** Google's policy asks you to state your data retention and deletion practices. Your state board may also have a rule about how long client records are kept, so check it.
- **How does someone delete their account?** Google requires apps that let people create an account to offer deletion both in the app and through a web link. Freezing an account doesn't count. That's a feature you build, not a sentence you write, so it belongs on the list early.

Answer those first and the policy almost writes itself. Leave them to the end and you'll be rebuilding parts of the app while the submission page waits.

When I built SlickChart, I never hit that wall. Claude told me about the privacy policy before I got anywhere near the submission page, and wrote it with me from how the app actually worked. I still had a lawyer review it, and he said it was perfect. That's why [the roadmap](/build) puts it before submission, not after.

## What about terms?

Terms are the other half: the rules for using your app. For a beauty business that usually means your booking policy (deposits, late cancellations, no-shows), what happens if a client books something they shouldn't, and that the app doesn't replace a consultation. Neither store's pages that I checked require terms the way they require a privacy policy. But your clients will be agreeing to deposits and cancellation fees inside the app, so put those rules somewhere they can read before they pay.

## Keep it in plain words

You don't need legal language to be clear, and a policy your clients can actually read is better for them and for you. Say what you collect, why, who else sees it (your payment processor, for example), how long you keep it, and how to reach you. Then make sure your store answers say the same thing. Then have it checked by someone qualified where you live, the way I did, especially if you work with medical treatments. This post isn't legal advice.

The [four safety mistakes post](/build/blog/four-safety-mistakes) covers the security side of the same question: who can see a client's notes, and what happens if the app breaks. And if you haven't started yet, [the free starter](/free) walks you through the first steps in order, so things like this come up when they're cheap to decide.
