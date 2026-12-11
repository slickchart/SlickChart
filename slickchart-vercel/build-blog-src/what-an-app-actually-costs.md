---
title: What building an app actually costs
h1: What building your own app actually costs, line by line
description: A cost breakdown for building an app with AI: what is free, what is optional, what only matters if you go to the app stores, and the one bill you cannot avoid.
date: 2026-09-16
keywords: cost to build an app, how much does an app cost, build an app with AI cost, app store fees, apple developer fee
---

Every time someone asks what it costs to build an app, they get an answer with a comma in it. Thirty thousand. Eighty thousand. Those numbers are real if you are hiring an agency, and they are the reason a lot of good ideas die in a browser tab.

![The SlickChart payments screen: take a payment, build an invoice, gift cards, reports and an outstanding invoice](/assets/blog/what-an-app-actually-costs-payments-screen.jpg)

That is not what it costs now. Here is the actual list from my own build, with the parts most people get wrong marked.

## The one bill you cannot avoid

**An AI subscription. Somewhere between twenty and a hundred dollars a month.**

This is your real cost, and it is the only line here that is not optional. You are paying for the thing that writes the code. Which plan you need depends on how hard you push it, and the honest answer is that heavy days cost more than light days.

Two things worth knowing before you budget it. First, this is a monthly cost while you are building, not forever at the same level. Once your app exists and you are only changing things occasionally, your usage drops. Second, how you work affects the bill enormously. Asking for one clear change at a time is cheaper than asking for a vague rewrite and then undoing it.

That is the whole mandatory list while you build. One line.

## The things that are free and that people assume are not

**Code storage. Free.** Your code lives in a repository. For a single person building one app, the free tier is not a trial or a teaser, it is just free.

**Hosting. Free while you build.** This is the one that surprises people most. You can put a real, working app on the internet at a real web address and build and test it for as long as you like without paying anyone. One catch worth knowing up front: the free tier on Vercel, the host I use, is for personal, non-commercial use. Once real customers use your app, or it makes you money, you move to the paid plan, about twenty dollars a month. Check the current price on their pricing page when you get there.

**A database. Free to start.** You only need one once your app has to remember things between visits. When you do, the free tiers are generous, and you will know when you outgrow one because something will tell you.

**Design software. Free, because you do not open any.** Icon, colours, splash screen, store graphics. All of it comes out of the same tool that writes your code. I never opened a design program once, and I am not a designer.

## The optional ones

**A domain name. Roughly twelve to twenty dollars a year.** Optional, genuinely. The address your host gives you works. A domain is worth buying when you want the thing to look like a business, which is usually not on day one.

**Apple Developer Program. Ninety nine dollars a year.** Only if you want to be in the App Store. It renews annually, which means it is a subscription, not a purchase.

**Google Play. Twenty five dollars, one time.** Only if you want to be on Google Play. One payment, not annual.

**A business entity.** This is the one with the widest range, because it depends entirely on where you live. Some states charge under a hundred dollars to form an LLC, some charge several hundred, and some add an annual report fee or a franchise tax on top. Look up your own state's actual filing fee on your own state's actual website. Do not take a number from a company that wants to file it for you, and do not pay anyone hundreds of dollars for a form you can submit yourself in twenty minutes.

**Payment processing. A percentage, only when money moves.** You do not pay to set up a payment processor. You pay a cut of each sale. Which means it costs you nothing until it is already working. The roadmap uses Square. If you are new to Square, signing up through [our Square referral link](https://squareup.com/refer/2832A5A0B0) means Square waives processing fees on up to $1,000 in card sales in your first 180 days. Square sets those terms, and SlickChart gets a referral reward too. Already on Square? Use the account you have.

## What that adds up to

If you never go to the app stores, never buy a domain, and never form an entity, your total cost to build and test a real working app on the internet is the price of your AI plan. Once real customers use it, add your host's paid plan, about twenty dollars a month. That is it.

If you do all of it, add roughly a hundred and twenty five dollars in the first year for both stores, twenty for a domain, and whatever your state charges.

Neither of those numbers has a comma in it.

## The cost nobody puts on the list

Time, and specifically time lost to doing things in the wrong order.

A free form filed in week six instead of week one can cost you a month of waiting. A step you did not know had to come before another step can mean redoing work you already finished. There is no invoice for that, which is exactly why people do not plan for it, and it is more expensive than every line above put together. I wrote up [the clearest example of it](/build/blog/google-play-testing-rule), because it catches almost everybody.

The second hidden cost is your own research. Before every step of my build I looked things up until I was sure, because I was building between clients and could not afford to do anything twice. Hundreds of hours went into that, and none of it was building.

## The honest summary

The money was never the wall. Thirty thousand dollars was the wall, and that wall is gone. What is left is an AI subscription, some optional fees that mostly only apply if you want a store listing, and a lot of decisions that are cheap if you make them in the right order and expensive if you do not.

If you want to find out what the first day feels like before spending anything at all, the [free starter](/free) turns your idea into a clickable demo on your phone. And if you are wondering whether the store fees above apply to you in the first place, start with [whether you need the app stores](/build/blog/do-you-need-the-app-stores).

And if you want the whole build laid out in order, so the expensive decisions get made at the cheap moment, that is what the [Master Build Roadmap](/build-an-app) is for.
