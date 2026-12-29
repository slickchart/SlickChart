---
title: Bookings and payments in your own app
h1: A booking app for your business: what bookings and payments need on day one
description: What your own booking app needs on day one: real open times, a deposit or saved card, reminders and a cancellation rule, with three examples.
date: 2026-12-29
keywords: booking app for my business, build a booking app, deposits in my own app, take payments in my app, appointment app for small business, build an app for my business
---

A booking app for your business needs four things on day one: times that are really open, a way to hold the slot with money (a deposit or a saved card), a reminder before the visit, and a cancellation rule the customer agreed to before they booked. Everything else can come later. Get those four right and a dog groomer, a tutor or a contractor can let customers book without a single back-and-forth text.

![From the Master Build Roadmap: the step that adds a database, keeps your keys out of the code, adds a health check and turns on payments if you charge](/assets/blog/booking-app-for-your-business-roadmap-payments-step.jpg)

## 1. Times that are really open

The hardest part of booking is not the calendar. It is knowing what a real opening is for your business.

A **dog groomer** cannot book a large doodle into a half-hour gap that fits a small terrier. The length depends on the breed and the coat, so the app needs the dog's size before it can show times.

A **tutor** has a weekly rhythm. Most students want the same slot every week, so the app should book a series, and a holiday week should not quietly double-book.

A **contractor** books an estimate visit, not the job. The app needs the address first, because a visit across town needs travel time around it.

None of this is code you have to write. It is rules you have to describe. Before any building, write down how long each service takes, what changes that length, and what has to sit between two bookings. That page becomes the brief Claude builds from. When I built my own app, real open and bookable hours were the first thing I set up, and once the rules were written down, none of them were hard to explain. Our post on [the interview that decides your app's features](/build/blog/app-features-for-your-business) walks through those questions.

## 2. A deposit or a saved card, with terms they agree to

A booking with no money attached is easy to forget. There are two common ways to hold a slot:

- **A deposit** taken when they book. The tutor takes the first lesson up front. The contractor takes a deposit before ordering materials.
- **A saved card** charged only if they miss. The groomer saves a card and charges a fee only for a no-show.

Stripe, one of the payment companies small apps use, supports both. Its docs describe [saving a customer's card without charging it](https://docs.stripe.com/payments/save-and-reuse) to charge later, and taking a payment while saving the card, with the example of "charging a deposit and storing the payment details to charge the full amount later."

The part people skip is permission. Stripe's same page tells you to add terms that say how you plan to use the saved card, to "explicitly collect consent from the customer for this specific use," and to keep a record of that agreement. In plain terms: your booking screen shows your no-show rule, the customer ticks that they agree, and the app saves that they did. If you would not be comfortable reading the rule out loud to a customer, rewrite it before it goes in the app.

A third option, a hold, authorizes the card now and captures later. Stripe notes it is [typically held for 7 days for online payments](https://docs.stripe.com/payments/place-a-hold-on-a-payment-method), then released. That suits a booking a few days out, not one a month away, so most appointment businesses use a deposit or a saved card instead.

## 3. A reminder before the visit

Some no-shows are simply people who forgot. A reminder the day before, with the time, the address and a way to reschedule, does a lot of the work a deposit does.

Decide what your reminder says before it is built. The groomer reminds people about vaccination records. The tutor reminds students what to bring. The contractor confirms the address and who will be home. And let the reminder timing be a setting you can change, not a number baked into the code.

## 4. A cancellation rule the app can follow

Write the rule as the app will run it: how close to the visit a customer can cancel for free, what happens after that, and whether the deposit moves to the new date when they reschedule. A rule the app can follow treats every customer the same, and you do not have to argue about it at the door.

## What can wait

Gift cards, memberships, packages, a shop and loyalty points are all real features, and all of them can come after your first customers are booking. Day one is the four things above, working on a phone.

## Where to start

[The free starter](/free) builds a clickable demo of your booking app with a free Claude account, so you can see your own screens before you spend anything. [The Master Build Roadmap](/build-an-app) takes you through the whole build in order, with payments as one of its steps and the prompts written for each.
