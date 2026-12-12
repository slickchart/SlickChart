---
title: The four safety mistakes in a homemade app
h1: The four safety mistakes that cover most of the risk in an app you built
description: Before your app takes money and stores client details, check these four mistakes. Plain words, no scaremongering, and nothing that needs you to read code.
date: 2026-11-30
keywords: app security for beginners, build an app without coding, is my app safe, protect client data app, AI app builder security, app testing checklist
draft: false
---

There is a moment in every app build when it stops being a project and starts being responsible for something. It is the day a real client types in their phone number, their allergies, or their card for a deposit.

![From the Build page: the safety checks that protect your clients, from a full test that tries to break booking to a copy of each client's data](/assets/blog/four-safety-mistakes-protecting-client-data.jpg)

That moment makes a lot of people nervous, and it should, a little. But most of the risk in a small business app comes from a short list of mistakes. Fix these four and you have dealt with most of what actually goes wrong. None of them needs you to read code. They need you to ask the right questions and then check the answers yourself.

## 1. One client can see another client's information

This is the big one, and it is the easiest to miss because everything looks fine when you test it as yourself.

Your app shows a client their own appointments, their own forms, their own notes. The question is what stops it from showing them someone else's. Often a client's page is found by a number or a code in the link. If someone changes that number, do they see a stranger's record?

How to check it: make two test clients. Sign in as the first, copy the link to something private, then sign in as the second and open that link. You should be refused. Do the same for every screen that shows client details, including photos and signed forms. Ask the AI to write a test that tries this on purpose, and read what it reports.

## 2. Secrets in the wrong place

Your app talks to other services: payments, email, text messages, storage. Each one gives you a secret key, which is a long password that lets your app act as you.

The mistake is putting that key somewhere other people can read it. In the page your clients load, in a file you share, or pasted into a public post when you ask for help. Anyone who has it can use those services in your name.

How to check it: ask the AI where every key in your app lives, and whether any of them could reach a client's browser. The answer you want is that keys live only on the server, in the hosting service's private settings. Never paste a key into a chat, a screenshot or a support forum. If one ever leaks, the service will let you replace it, so do that first and worry second.

## 3. Handling money yourself

Your app should never see or store a client's full card number. Payment companies exist so that you do not have to. They show the card form, they keep the card, and your app only hears "paid" or "not paid".

The other money mistake is trusting totals you have not checked. A deposit that is subtracted twice, a refund that goes to the wrong place, a discount that applies to everything. These are not hacks. They are ordinary bugs, and they cost real money and trust.

How to check it: use the payment company's test mode, and run every money path before you turn real payments on. A full price, a deposit, a balance paid later, a refund, a cancellation inside your policy window and outside it. Write down what each total should be before you press the button, then compare. I wrote more about that kind of checking in [testing an app when you cannot read code](/build/blog/testing-an-app-you-cannot-read).

## 4. A backup you have never restored

Most hosting services make backups. Very few people ever try to bring one back, and a backup you have not restored is a hope, not a plan.

The same goes for a client who asks for a copy of their information, or asks you to delete it. If the only way to do that is to dig through the database by hand, it will not happen well on a busy day.

How to check it: ask the AI to show you how to restore a backup into a test copy of your app, then actually do it once and look for a real client record in the copy. Then make sure you have a simple way to export one client's information, and to remove it when they ask.

## What this list leaves out

These four are not everything. You still need [a privacy policy and terms](/build/blog/privacy-policy-before-app-store) written in plain words, and your state and your insurer may have their own expectations for client records, so check with them. But if you are about to take money and store other people's information, these are the four to deal with first, because they are the ones that hurt real clients.

The good news is that this is checking, not coding. AI writes the code now. Your job is to know what a safe result looks like and to refuse to launch until you have seen it. The same habit applies to every rule in your business, as I wrote in [the booking your app should refuse](/build/blog/booking-your-app-should-refuse).

If you have not built anything yet, the [free starter](/free) lets you make a clickable demo of your app first, with nothing real in it, so you can learn the shape of it before any client's information is involved.
