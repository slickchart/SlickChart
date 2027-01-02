// The two "finish starting your free trial" emails (2027-01-02). Ashley chose "Yes, both emails" on
// the thread card, with the wording to be shown to her before either is switched on. Both are OFF
// until she ticks them in Admin tools > Paid but no account (founder settings, defaults 0).
//
// 1. RESET, NO ACCOUNT: someone asks for a password reset for an address with no account and no
//    payment. Until now nothing was sent and she waited for an email that could never come. Now the
//    address gets "there is no account under this email yet, here is your free trial". Only ever to
//    the address typed, so only its owner learns anything (the screen says the same for everyone,
//    CLAUDE.md §0.4). It shares the 30-day once-per-address claim and the daily cap with the
//    existing how-to-sign-up email (lib/signup-rescue.js signup_help_sent), so nobody gets both.
// 2. ONE REMINDER: someone tapped Start free trial (api/trial-checkout.js kept the lead) and never
//    finished. After trial_reminder_hours (her setting, starts at 24) she gets one reminder with
//    Stripe's own "finish where you left off" link. Once per address ever (nurture_sends), never to
//    anyone who has an account or a live subscription, unsubscribed, or is a founder. Marketing
//    email under CAN-SPAM, so it carries the nurture footer (signed unsubscribe + postal address).
//
// Every send goes through lib/email.js sendEmail (the outbound guard). Never throws.
import { sendEmail } from './email.js';
import { wrap, ensureNurtureTables, resendUnsubscribedSet, unsubToken } from './nurture.js';
import { getFounderSettings } from './founder-settings.js';
import { signupPricing } from './pricing.js';
import { hasActiveSubscription } from './db.js';
import { stripeApi } from './referral.js';
import { TRIAL_DAYS } from './new-plan.js';
import { SIGNUP_HELP_DAILY_CAP } from './signup-rescue.js';

const FROM = process.env.NURTURE_FROM || 'Ashley at SlickChart <ashley@slickchart.app>';
const REPLY_TO = process.env.NURTURE_REPLY_TO || 'ashley@slickchart.app';
export const REMINDER_SEQ = 'trial-reminder';
export const REMINDER_CAP_PER_RUN = 30;

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function withPrefill(u, email) { try { const x = new URL(u); if (email) x.searchParams.set('prefilled_email', email); return x.toString(); } catch (e) { return u; } }
function founderSet() {
  return new Set(['botanicalaestheticsbyashley@gmail.com'].concat(String(process.env.FOUNDER_EMAILS || '').split(','), String(process.env.OWNER_EMAIL || '').split(','))
    .map(x => String(x || '').trim().toLowerCase()).filter(Boolean));
}
const btn = (href, label) => '<p style="margin:0 0 18px;"><a href="' + esc(href) + '" style="display:inline-block;background:#1a2a28;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;">' + esc(label) + '</a></p>';
const P = t => '<p style="margin:0 0 14px;">' + t + '</p>';

// ── 1. reset, no account ─────────────────────────────────────────────────────────────────────────
// It carries a trial link, so it is treated as a commercial email (CAN-SPAM): an unsubscribe that works
// and her postal address, like every nurture email. The footer says why they got it, in plain words.
const SITE = (process.env.APP_ORIGIN || 'https://slickchart.app').replace(/\/+$/, '');
const ADDR = process.env.BUSINESS_ADDRESS || '';
function resetFooter(email) {
  const em = String(email || '').toLowerCase();
  const u = SITE + '/api/unsubscribe?e=' + encodeURIComponent(em) + '&t=' + unsubToken(em);
  return {
    text: '\n\n--\nYou got this because someone asked to reset a SlickChart password for this email address.\nUnsubscribe: ' + u + (ADDR ? '\n' + ADDR : ''),
    html: '<div style="margin-top:22px;padding-top:14px;border-top:1px solid #eee;text-align:center;font-size:12px;color:#9a9a9a;line-height:1.6;">'
      + 'You got this because someone asked to reset a SlickChart password for this email address.<br>'
      + '<a href="' + esc(u) + '" style="color:#9a9a9a;text-decoration:underline;">Unsubscribe</a> · SlickChart' + (ADDR ? '<br>' + esc(ADDR) : '') + '</div>'
  };
}
export function resetNoAccountEmail(email) {
  const link = withPrefill(signupPricing().checkoutUrl, email);
  const d = TRIAL_DAYS;
  const subject = 'You don\u2019t have a SlickChart account yet';
  const text = 'Hi there,\n\nYou asked to reset your SlickChart password, but there is no account under this email yet.\n\n'
    + 'New to SlickChart? Start your ' + d + '-day free trial here:\n' + link + '\n\n'
    + 'No charge for ' + d + ' days. Cancel anytime, right from the app.\n\n'
    + 'Already have an account? You may have used a different email. Try that one, or just reply and I will help you.\n\nAshley\nSlickChart' + resetFooter(email).text;
  const html = '<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:0 auto;padding:8px;font-size:16px;line-height:1.6;color:#1a2a28;">'
    + P('Hi there,') + P('You asked to reset your SlickChart password, but there is no account under this email yet.')
    + P('<b>New to SlickChart?</b> Start your ' + d + '-day free trial here:') + btn(link, 'Start my ' + d + '-day free trial')
    + P('No charge for ' + d + ' days. Cancel anytime, right from the app.')
    + P('<b>Already have an account?</b> You may have used a different email. Try that one, or just reply and I will help you.')
    + P('Ashley<br>SlickChart') + resetFooter(email).html + '</div>';
  return { subject, text, html };
}

// Called by api/request-reset.js when the address has no account and no payment. Same answer to the
// caller whatever happens here.
export async function sendResetNoAccountEmail(q, email, { send = sendEmail } = {}) {
  const em = String(email || '').trim().toLowerCase();
  if (!em || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return { sent: false, why: 'bad email' };
  try {
    let on = 0; try { on = (await getFounderSettings(q)).reset_trial_email_on; } catch (e) {}
    if (!on) return { sent: false, why: 'off' };
    if (founderSet().has(em)) return { sent: false, why: 'founder' };
    await ensureNurtureTables(q);
    const out = await q`SELECT 1 FROM nurture_optout WHERE email = ${em} LIMIT 1`;
    if (out.length) return { sent: false, why: 'unsubscribed' };
    await q`CREATE TABLE IF NOT EXISTS signup_help_sent (email text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), times int NOT NULL DEFAULT 1)`;
    const today = await q`SELECT count(*)::int AS n FROM signup_help_sent WHERE at > now() - interval '24 hours'`;
    if (((today[0] && today[0].n) || 0) >= SIGNUP_HELP_DAILY_CAP) return { sent: false, why: 'daily cap' };
    const claim = await q`INSERT INTO signup_help_sent (email, at) VALUES (${em}, now())
      ON CONFLICT (email) DO UPDATE SET at = now(), times = signup_help_sent.times + 1
      WHERE signup_help_sent.at <= now() - interval '30 days' RETURNING email`;
    if (!claim.length) return { sent: false, why: 'sent recently' };
    const m = resetNoAccountEmail(em);
    const r = await send({ to: em, subject: m.subject, text: m.text, html: m.html, from: FROM, replyTo: REPLY_TO });
    if (r && r.skipped) { try { await q`DELETE FROM signup_help_sent WHERE email = ${em} AND times = 1`; } catch (_) {} return { sent: false, why: r.blocked ? 'blocked' : 'not configured' }; }
    return { sent: true };
  } catch (e) { console.error('[trial-followup] reset email failed:', (e && e.message) || e); return { sent: false, why: 'error' }; }
}

// ── 2. one reminder ──────────────────────────────────────────────────────────────────────────────
export function trialReminderEmail(email, link) {
  const d = TRIAL_DAYS;
  const subject = 'Your ' + d + '-day free trial is waiting';
  const body = P('Hi there,')
    + P('You started signing up for SlickChart but did not finish. Your spot is saved.')
    + btn(link, 'Finish starting my free trial')
    + P('It takes about a minute. No charge for ' + d + ' days, and you can cancel anytime right from the app.')
    + P('Questions? Just reply to this email. I read every one.');
  const text = 'Hi there,\n\nYou started signing up for SlickChart but did not finish. Your spot is saved.\n\n'
    + 'Finish starting my free trial: ' + link + '\n\n'
    + 'It takes about a minute. No charge for ' + d + ' days, and you can cancel anytime right from the app.\n\n'
    + 'Questions? Just reply to this email. I read every one.\n\nWith love,\nAshley\nSlickChart';
  return { subject, text, html: wrap(body, email) };
}

// Stripe's recovery link (only once the session has expired and recovery was on), else the trial
// link with her email filled in.
async function reminderLink(lead) {
  if (lead.session_id) {
    const r = await stripeApi('GET', '/checkout/sessions/' + encodeURIComponent(lead.session_id));
    const u = r.ok && r.data && r.data.after_expiration && r.data.after_expiration.recovery && r.data.after_expiration.recovery.url;
    if (r.ok && r.data && r.data.status === 'complete') return { done: true };
    if (u && /^https:\/\/(checkout|buy)\.stripe\.com\//.test(u)) return { link: u };
  }
  const pr = signupPricing();
  return { link: withPrefill(lead.plan === 'y' ? pr.checkoutUrlYear : pr.checkoutUrl, lead.email) };
}

// Who would get the reminder right now, and why the others would not. dry=true sends nothing.
export async function runTrialReminders(q, { dry = false, send = sendEmail } = {}) {
  const out = { on: false, hours: 24, due: 0, sent: 0, skipped: {}, people: [] };
  try {
    const set = await getFounderSettings(q);
    out.on = !!set.trial_reminder_on; out.hours = set.trial_reminder_hours;
    if (!out.on && !dry) return out;
    await ensureNurtureTables(q);
    await q`CREATE TABLE IF NOT EXISTS trial_leads (id bigserial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), email text NOT NULL, lead_from text, plan text, session_id text)`;
    const h = Math.max(1, Math.min(168, Number(out.hours) || 24));
    // Newest lead per address, old enough to remind and no older than a week past that.
    const rows = await q`SELECT DISTINCT ON (email) email, at, lead_from, plan, session_id FROM trial_leads
      WHERE at <= now() - make_interval(hours => ${h}) AND at > now() - make_interval(hours => ${h + 168})
      ORDER BY email, at DESC`;
    const founders = founderSet();
    let unsub = new Set(); try { unsub = await resendUnsubscribedSet(); } catch (e) {}
    const skip = (why) => { out.skipped[why] = (out.skipped[why] || 0) + 1; };
    for (const lead of rows) {
      const em = String(lead.email || '').toLowerCase();
      if (out.sent >= REMINDER_CAP_PER_RUN) { skip('cap for this run'); continue; }
      if (founders.has(em)) { skip('founder'); continue; }
      const prior = await q`SELECT 1 FROM nurture_sends WHERE email = ${em} AND seq = ${REMINDER_SEQ} LIMIT 1`;
      if (prior.length) { skip('already reminded'); continue; }
      const opt = await q`SELECT 1 FROM nurture_optout WHERE email = ${em} LIMIT 1`;
      if (opt.length || unsub.has(em)) { skip('unsubscribed'); continue; }
      const acct = await q`SELECT 1 FROM providers WHERE lower(email) = ${em} AND NOT coalesce(needs_setup, false) LIMIT 1`;
      if (acct.length) { skip('has an account'); continue; }
      let paid = false; try { paid = await hasActiveSubscription(em); } catch (e) { paid = true; /* any doubt: no email */ }
      if (paid) { skip('already paid'); continue; }
      const lk = await reminderLink(lead);
      if (lk.done) { skip('finished checkout'); continue; }
      out.due++;
      out.people.push({ email: em, from: lead.lead_from || '', startedAt: new Date(lead.at).toISOString(), recoveryLink: /checkout\.stripe\.com/.test(lk.link) });
      if (dry) continue;
      const claim = await q`INSERT INTO nurture_sends (email, seq, step) VALUES (${em}, ${REMINDER_SEQ}, 1) ON CONFLICT DO NOTHING RETURNING email`;
      if (!claim.length) { skip('already reminded'); continue; }
      try {
        const m = trialReminderEmail(em, lk.link);
        const r = await send({ to: em, subject: m.subject, text: m.text, html: m.html, from: FROM, replyTo: REPLY_TO });
        if (r && r.skipped) throw new Error(r.blocked ? 'blocked by the outbound guard' : 'not configured');
        out.sent++;
      } catch (e) {
        // Not sent: release the claim so the next hour tries again.
        try { await q`DELETE FROM nurture_sends WHERE email = ${em} AND seq = ${REMINDER_SEQ} AND step = 1`; } catch (_) {}
        skip('send failed');
      }
    }
  } catch (e) { console.error('[trial-followup] reminders failed:', (e && e.message) || e); out.error = String((e && e.message) || e).slice(0, 160); }
  return out;
}
