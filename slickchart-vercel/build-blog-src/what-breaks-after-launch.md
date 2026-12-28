---
title: What breaks after launch: the renewal calendar
h1: What breaks after your beauty app launches, and the calendar that stops it
description: The renewals that quietly take a beauty app offline after launch: store memberships, Google's yearly rule, your domain and cards on file.
date: 2026-12-28
keywords: app renewal checklist, apple developer membership expired, google play target api level, domain name expired, keep my app running, beauty app after launch
---

After launch, your beauty app rarely breaks because of the code. It breaks when something renews and nobody noticed. The common ones are your Apple developer membership (if you are in the App Store), Google's yearly rule for apps on Google Play, your web address, and the cards your hosting and tools charge. Each one has a date. Write every date on the same calendar you book clients on, with a reminder a month ahead, and most of the ways an app goes dark disappear.

![From the Beauty Biz App Build Roadmap: the optional app stores step and the open for real clients step, with real payments on and your booking link on Google and your website](/assets/blog/what-breaks-after-launch-roadmap-launch-step.jpg)

## Why this catches people out

Launch day feels like the finish line. Months later a renewal email lands in a folder you never check, or a card on file expires, and one morning a client texts that the booking link will not open.

I know this one from my own studio. I once let my establishment license lapse by accident and came close to a fine. I had been keeping those dates in my head, and that is the problem: a date you only remember is a date you can forget.

The fix is not technical. Know the date, write it down, and get a reminder before it.

## 1. Your Apple developer membership, every year

If your app is in the App Store, Apple's developer membership is annual. Apple's help page is titled ["Renewing your annual membership"](https://developer.apple.com/help/account/membership/renewal/), and you can turn on auto-renew or renew by hand starting 30 days before it expires.

If it lapses, Apple says your apps "will no longer be available for download" and you cannot send updates. Clients who already installed the app can keep using it, but nobody new can get it. Renew, and Apple says a free app comes back without resubmitting.

**On the calendar:** the renewal date, with a reminder a month ahead. Check that auto-renew is on and the card on it is current.

If you never put your app in the stores, skip this one. A web app your clients add to their home screen has no membership to renew. More on that choice in [do you need the app stores?](/build/blog/do-you-need-the-app-stores)

## 2. Google's rule for apps on Google Play

Google Play does not charge a yearly fee, but it does have a rule that moves. Google requires apps to be built for a recent version of Android, called the target API level. Its [Play Console help page](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en) sets August 31, 2026 as the date new apps and updates must target Android 16, and existing apps must target at least Android 15 to stay available to new users on newer phones.

An app that falls behind is not deleted. People who already have it keep it. But new clients on newer phones stop finding it, which is exactly who you want. The earlier dates on that page went up a step each year, so expect the next one too.

**On the calendar:** "Check Google Play's target API rule" each summer, well before the August date. In practice it is one request to Claude: tell it the new required version and ask it to update your app and check that nothing else changed.

## 3. Your web address

Your booking link, your website and any email at your own address all depend on your domain name, and a domain is rented by the year. ICANN, the group that sets the rules for web addresses, requires your registrar to send [at least two reminders before it expires](https://www.icann.org/resources/pages/registrant-about-errp-2018-12-07-en), about a month and a week out.

If it expires anyway, ICANN says the registrar can switch it off, and that this will cause "a website or email service to no longer work." There is usually a short window to renew, sometimes with a fee, and then the name can be lost.

**On the calendar:** the domain's renewal date. Turn on auto-renew, and make sure the registrar's emails go to an inbox you read, not an old one.

## 4. The cards on file

Your hosting, your database, your email sending and your AI tool all charge a card. Cards expire. If the failed-payment emails go somewhere you do not look, a service can be paused.

**On the calendar:** each card's expiry month, with a note of every service that uses it. When you get the new card, update all of them that same day.

## 5. The paperwork around the app

Some of what keeps an app open is business paperwork, not tech. If you formed an LLC, many states want a yearly report or fee, and it varies by state. Our post on [whether you need an LLC to sell an app](/build/blog/do-you-need-an-llc-to-sell-an-app) explains how to look up your own state's rules. Your privacy policy also needs to stay at the same web address, because the app stores and your clients link to it, which is covered in [privacy policy before the app store](/build/blog/privacy-policy-before-app-store).

**On the calendar:** your state's filing date, if you have one, and a yearly "read my privacy policy and terms" reminder so they still match what the app does.

## Make it one list, not five apps

The point is one place for every date. A simple list works:

- Apple membership renews (if in the App Store)
- Google Play target rule, each summer (if on Google Play)
- Domain renews
- Each card's expiry, and what uses it
- Business filing, if your state has one
- Read the privacy policy and terms

Put each on your calendar with a reminder a month before. When one comes up, ask Claude to walk you through it.

## Where to start

[The free starter](/free) builds a clickable demo of your beauty app with a free Claude account, so you can see it before you spend anything. [The Beauty Biz App Build Roadmap](/build) takes you through the whole build in order, ending with the step to open for real clients.
