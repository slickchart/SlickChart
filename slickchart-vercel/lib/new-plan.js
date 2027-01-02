// What the sign-in screens may offer someone who has no account yet (2027-01-02, Ashley: "so many of
// the providers trying to sign in who don't have an account ... convert these people instantly", then
// "make sure it is hyperlinked and says 14 day free trial" in the phone apps).
//
// The SAME answer for every caller in a country, whatever email they typed, so it never says which
// emails have accounts (CLAUDE.md §0.4). No imports beyond pricing; never throws.
//
// Store rules (read 2027-01-02, developer.apple.com/app-store/review/guidelines 3.1.1(a): "These
// entitlements are not required for developers to include buttons, external links, or other calls to
// action in their United States storefront apps"; every other storefront still may not). So the
// iPhone app shows the link only to US callers. We cannot read the App Store storefront from the web
// code without a native build, so the caller's country (Vercel's x-vercel-ip-country) stands in for it.
// Google Play (support.google.com/googleplay/android-developer/answer/15582165): linking US users to a
// purchase needs the External content links program, with reporting and fees from 2026-10-01. So the
// Android app shows the link only once PLAY_EXTERNAL_LINKS=on is set in Vercel, after she enrols.
import { signupPricing } from './pricing.js';

// Both live $17/month and $170/year payment links have trial_period_days 14 (Stripe, read 2027-01-02).
// If the trial on those links ever changes, change this number with it.
export const TRIAL_DAYS = 14;

export function newPlanFor(req) {
  try {
    const pr = signupPricing();
    const country = String((req && req.headers && req.headers['x-vercel-ip-country']) || '').toUpperCase();
    return {
      checkoutUrl: pr.checkoutUrl, checkoutUrlYear: pr.checkoutUrlYear, priceMonth: pr.month, priceYear: pr.year,
      trialDays: TRIAL_DAYS,
      us: country === 'US',
      playLinks: String(process.env.PLAY_EXTERNAL_LINKS || '').toLowerCase() === 'on',
    };
  } catch (e) { return undefined; }
}
