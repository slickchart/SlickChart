// Every cancellation, paying or not (2026-11-19, Ashley: "sweep should show all cancels - especially
// people who were paying. also make sure we make a cancellation confirmation for people").
//
// Two jobs:
//   1. cancellationReport(q, days): read Stripe directly (the source of truth for billing) and list every
//      subscription that was cancelled, or is set to end, in the window. Paying customers first. The
//      trial report (lib/trial-outcomes.js) only ever saw subscriptions that began with a free trial, so a
//      paying provider who cancelled never showed up anywhere.
//   2. sendCancelConfirmation(q, sub, email): the email that tells a provider her cancellation went
//      through, once per cancellation. Stripe's own portal shows a confirmation on screen, but providers
//      who closed it (Jackie, 2026-11-19: "I didn't get confirmation of it being canceled") had nothing.
//
// Founder-only data. Nothing here is reachable by a provider except her own confirmation email.
import crypto from 'crypto';
import { stripeApi } from './referral.js';
import { sendEmail } from './email.js';
import { subPeriodEnd } from './stripe-period.js';

const SITE = (process.env.APP_ORIGIN || 'https://slickchart.app').replace(/\/+$/, '');

// "What can we do better?" in one tap (Ashley, 2026-12-11: "can we find a way to collect reasons why",
// "make it friendly by saying we are always looking to improve the experience and would love to know
// what we can do better"). About half the people who cancel skip Stripe's own reason question, so the
// cancel confirmation and the win-back email carry these choices as links. A link only OPENS a page with
// that choice already picked (mail scanners open every link in an email, so a GET records nothing); her
// tap on Send records it. Codes are Stripe's own cancellation_details.feedback values, so an answer lands
// on the subscription exactly like one given on Stripe's cancel screen and the daily brief, the trial
// report and cancel-reasons.md pick it up with no new step.
export const REASON_CHOICES = [
  { code: 'too_complex', label: 'It was hard to use' },
  { code: 'low_quality', label: 'Something didn\u2019t work' },
  { code: 'missing_features', label: 'It was missing something I need' },
  { code: 'too_expensive', label: 'It cost too much' },
  { code: 'unused', label: 'I didn\u2019t use it enough' },
  { code: 'switched_service', label: 'I switched to another app' },
  { code: 'customer_service', label: 'I needed more help getting set up' },
  { code: 'other', label: 'Something else' }
];
export const REASON_CODES = REASON_CHOICES.map(r => r.code);
// Signed per subscription, so a link can only ever add a reason to the ONE cancellation it was sent about.
// A different prefix from the unsubscribe token, so one can never stand in for the other.
export function cancelFeedbackToken(subId) {
  const secret = process.env.SESSION_SECRET || '';
  if (!secret || !subId) return '';
  return crypto.createHmac('sha256', secret).update('cancel-feedback:' + String(subId)).digest('hex').slice(0, 32);
}
export function cancelFeedbackTokenOk(subId, tok) {
  const want = cancelFeedbackToken(subId);
  const got = String(tok || '');
  if (!want || got.length !== want.length) return false;
  try { return crypto.timingSafeEqual(Buffer.from(want), Buffer.from(got)); } catch (e) { return false; }
}
export function cancelFeedbackUrl(subId, code) {
  const t = cancelFeedbackToken(subId);
  if (!t) return '';
  return SITE + '/api/cancel-feedback?s=' + encodeURIComponent(subId) + '&k=' + t + (code ? '&r=' + encodeURIComponent(code) : '');
}
// The friendly ask, shared by every email that carries it.
export const IMPROVE_LINE = 'We are always looking to improve the experience, and I would love to know what we can do better.';
const _escH = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// The reason links as email HTML and as plain text. Empty when links cannot be signed (no secret).
export function reasonLinks(subId) {
  if (!cancelFeedbackToken(subId)) return { html: '', text: '' };
  const html = '<div style="margin:6px 0 16px;">' + REASON_CHOICES.map(r =>
    '<a href="' + _escH(cancelFeedbackUrl(subId, r.code)) + '" style="display:block;margin:0 0 8px;padding:12px 14px;border:1px solid #cfe7e3;border-radius:10px;color:#0b5c54;text-decoration:none;font-size:16px;background:#f5fbfa;">' + _escH(r.label) + '</a>').join('') + '</div>';
  const text = REASON_CHOICES.map(r => '- ' + r.label.replace(/\u2019/g, "'") + ': ' + cancelFeedbackUrl(subId, r.code)).join('\n');
  return { html, text };
}

const FEEDBACK = { too_expensive: 'too expensive', missing_features: 'missing features', switched_service: 'switched to another app',
  unused: 'not using it', customer_service: 'customer service', too_complex: 'too complicated', low_quality: 'quality', other: 'other' };

// Pure: is this subscription cancelled or on its way out, and did SHE choose it?
//   'scheduled' = still active or trialing, ends at the end of the period
//   'ended'     = already cancelled
//   null        = not cancelling (includes a paused plan, which is not a cancellation)
export function cancelState(sub) {
  if (!sub) return null;
  const st = String(sub.status || '');
  if ((st === 'active' || st === 'trialing' || st === 'past_due') && (sub.cancel_at_period_end || sub.cancel_at)) return 'scheduled';
  if (st === 'canceled' || st === 'incomplete_expired') return 'ended';
  return null;
}
// Stripe's own reason: payment_failed means the card gave out, not a choice to leave.
export function chosen(sub) {
  const r = sub && sub.cancellation_details && sub.cancellation_details.reason;
  return r !== 'payment_failed';
}
function day(sec) { return sec ? new Date(sec * 1000).toISOString().slice(0, 10) : ''; }
function prettyDay(sec) {
  return sec ? new Date(sec * 1000).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Los_Angeles' }) : '';
}
function firstName(n) { return n ? String(n).trim().split(/\s+/)[0] : ''; }
function planOf(sub) {
  const price = sub.items && sub.items.data && sub.items.data[0] && sub.items.data[0].price;
  return price && price.unit_amount ? '$' + (price.unit_amount / 100) + '/' + ((price.recurring && price.recurring.interval) || 'month') : '';
}
function freeCode(sub) {
  const d = sub.discount || (sub.discounts && sub.discounts[0]);
  const c = d && typeof d === 'object' && d.coupon;
  return !!(c && Number(c.percent_off) === 100);
}
// When she pressed cancel: Stripe stamps canceled_at both for "end at period end" and for "now".
function cancelledAt(sub) { return sub.canceled_at || sub.ended_at || 0; }
// When access actually stops.
function endsAt(sub) { return sub.cancel_at || sub.ended_at || subPeriodEnd(sub) || sub.trial_end || 0; }

export async function cancellationReport(q, days, maskEmail) {
  const d = Math.max(1, Math.min(365, Number(days) || 30));
  const out = { days: d, items: [], read: 0, error: '' };
  const cutoff = Math.floor(Date.now() / 1000) - d * 86400;
  const found = [];
  try {
    let after = null;
    for (let page = 0; page < 10; page++) {
      const params = { status: 'all', limit: 100, 'expand[]': 'data.customer' };
      if (after) params.starting_after = after;
      const r = await stripeApi('GET', '/subscriptions', params);
      if (!r.ok) { out.error = r.error || 'Stripe refused'; break; }
      const list = (r.data && r.data.data) || [];
      for (const sub of list) {
        out.read++;
        const state = cancelState(sub);
        if (!state) continue;
        const at = cancelledAt(sub);
        if (!at || at < cutoff) continue;
        found.push({ sub, state, at });
      }
      if (!(r.data && r.data.has_more) || !list.length) break;
      after = list[list.length - 1].id;
    }
  } catch (e) { out.error = (e && e.message) || 'Stripe read failed'; }
  const names = {};
  try {
    const emails = found.map(f => String((f.sub.customer && f.sub.customer.email) || '').toLowerCase()).filter(Boolean);
    if (emails.length) (await q`SELECT lower(email) AS e, name FROM providers WHERE lower(email) = ANY(${emails})`).forEach(r => { names[r.e] = r.name || ''; });
  } catch (e) {}
  for (const f of found) {
    const sub = f.sub;
    const email = String((sub.customer && sub.customer.email) || '').toLowerCase();
    // What she actually paid, ever, on this subscription. A handful of calls: only cancellations are read.
    let paidCount = 0, paidCents = 0;
    const inv = await stripeApi('GET', '/invoices', { subscription: sub.id, status: 'paid', limit: 100 });
    if (inv.ok) for (const i of ((inv.data && inv.data.data) || [])) { const a = Number(i.amount_paid || 0); if (a > 0) { paidCount++; paidCents += a; } }
    const cd = sub.cancellation_details || {};
    out.items.push({
      email, name: names[email] || (sub.customer && sub.customer.name) || '', state: f.state, chosen: chosen(sub),
      paying: paidCount > 0, paidCount, paidCents, freeCode: freeCode(sub), plan: planOf(sub),
      at: day(f.at), atSec: f.at, ends: day(endsAt(sub)), trial: !!sub.trial_end && paidCount === 0,
      feedback: cd.feedback ? (FEEDBACK[cd.feedback] || String(cd.feedback).replace(/_/g, ' ')) : '', comment: cd.comment ? String(cd.comment).slice(0, 300) : ''
    });
  }
  // Answers given through the "what can we do better?" page fill in a reason Stripe does not have (its
  // update can fail; this table is what was actually received).
  try {
    const ids = out.items.length ? found.map(f => f.sub.id) : [];
    if (ids.length) {
      await ensureCancelFeedbackTable(q);
      const fb = await q`SELECT sub_id, feedback, comment FROM cancel_feedback WHERE sub_id = ANY(${ids})`;
      const by = {}; fb.forEach(f => { by[f.sub_id] = f; });
      found.forEach((f, i) => {
        const a = by[f.sub.id], it = out.items[i];
        if (!a || !it) return;
        if (!it.feedback && a.feedback) it.feedback = FEEDBACK[a.feedback] || String(a.feedback).replace(/_/g, ' ');
        if (a.comment && !String(it.comment || '').includes(String(a.comment).slice(0, 40))) it.comment = [it.comment, String(a.comment).slice(0, 300)].filter(Boolean).join(' / ');
      });
    }
  } catch (e) {}
  // Paying customers first, then newest.
  out.items.sort((a, b) => (b.paying - a.paying) || (b.atSec - a.atSec));
  const mask = maskEmail || (e => e);
  const line = r => (firstName(r.name) ? firstName(r.name) + ' ' : '') + '(' + mask(r.email) + '): '
    + (r.paying ? 'PAYING customer, ' : r.freeCode ? 'free code, ' : r.trial ? 'on the free trial, ' : 'never paid, ')
    + (r.state === 'scheduled' ? 'cancelled on ' + r.at + ', access until ' + r.ends : 'cancelled, ended ' + (r.ends || r.at))
    + (r.plan ? ', ' + r.plan : '') + (r.paying ? ', paid ' + r.paidCount + (r.paidCount === 1 ? ' time' : ' times') + ' ($' + (r.paidCents / 100).toFixed(2) + ')' : '')
    + (r.chosen ? '' : ', card failed (not her choice)')
    + (r.feedback || r.comment ? '. Said: ' + [r.feedback, r.comment].filter(Boolean).join(', ') : '');
  const day1 = Math.floor(Date.now() / 1000) - 86400;
  out.last24h = out.items.filter(r => r.atSec >= day1).map(line);
  // Answers to "what can we do better?" given in the last day, whenever they cancelled (the link in the
  // confirmation or win-back email can be tapped days or months later). Listed so the brief adds each new
  // reason to cancel-reasons.md the same day it arrives.
  try {
    await ensureCancelFeedbackTable(q);
    const fb = await q`SELECT sub_id, email, feedback, comment FROM cancel_feedback WHERE updated_at > now() - interval '24 hours' ORDER BY updated_at DESC LIMIT 50`;
    for (const f of fb) {
      const em = String(f.email || '').toLowerCase();
      const nm = firstName(names[em] || '');
      out.last24h.push((nm ? nm + ' ' : '') + '(' + mask(em) + '): answered "what can we do better?" after cancelling. Said: '
        + [f.feedback ? (FEEDBACK[f.feedback] || String(f.feedback).replace(/_/g, ' ')) : '', f.comment ? String(f.comment).slice(0, 300) : ''].filter(Boolean).join(', '));
    }
  } catch (e) {}
  out.lines = out.items.map(line);
  const paying24 = out.items.filter(r => r.atSec >= day1 && r.paying).length;
  const payingN = out.items.filter(r => r.paying).length;
  out.summary = (out.last24h.length ? out.last24h.length + ' cancelled in the last 24 hours' + (paying24 ? ' (' + paying24 + ' paying)' : '') + '. ' : 'Nobody cancelled in the last 24 hours. ')
    + out.items.length + ' in the last ' + d + ' days, ' + payingN + ' of them paying customers.';
  return out;
}

export async function ensureCancelTable(q) {
  await q`CREATE TABLE IF NOT EXISTS cancel_confirmations (sub_id TEXT PRIMARY KEY, email TEXT, state TEXT, sent_at TIMESTAMPTZ DEFAULT now())`;
}

export function confirmationEmail({ name, state, endsSec, trial, subId }) {
  const hi = firstName(name) ? 'Hi ' + firstName(name) + ',' : 'Hi,';
  const until = prettyDay(endsSec);
  const access = state === 'scheduled' && until
    ? (trial ? 'Your free trial ends on ' + until + ', and you will not be charged.' : 'You can keep using SlickChart until ' + until + '. Nothing more will be charged.')
    : 'Your plan has ended. Nothing more will be charged.';
  // Ashley, 2026-11-19: "make sure to track reasons people cancel though and address those issues right
  // away. in the cancellation emails alwasy tell them that we addressed the issues, and tell them they
  // are always welcome baack." This email goes out the moment she cancels, before anything can be fixed,
  // so it says what is true then: her reasons are read and worked on right away. A personal reply later
  // says which fix went in (reply-agent.md, cancel rule).
  const back = (state === 'scheduled'
    ? 'Changed your mind? Go to Settings, then Security & billing, and tap Keep my subscription. '
    : '') + 'You are always welcome back. Just sign in at slickchart.app.';
  const fixes = 'I read every reason people share when they cancel, and I work on fixing it right away.';
  // Ashley, 2026-11-19: every cancel area thanks them for their time and support and says their feedback
  // helps her grow and learn. The same line as the app's _CANCEL_THANKS.
  const thanks = 'Thank you so much for your time and support. SlickChart is a brand new app, and I am a self-taught esthetician building it, so any and all feedback helps me grow and learn.';
  // Ashley 2026-12-11: friendly, "always looking to improve ... would love to know what we can do better".
  const links = reasonLinks(subId);
  const ask = links.text
    ? IMPROVE_LINE + ' What made you want to cancel? Tap the one that fits best:'
    : IMPROVE_LINE + ' Would you be willing to reply and tell me what made you want to cancel?';
  const shots = links.text
    ? 'Or just reply to this email. Screenshots of anything that did not work help a lot, if you have them.'
    : 'Screenshots of anything that did not work help a lot, if you have them.';
  const before = ['Your SlickChart cancellation is confirmed.', access, 'Your clients, notes and photos stay saved in your account.', thanks, ask];
  const after = [shots, fixes, back, 'Ashley'];
  const esc = _escH;
  const P = p => '<p style="margin:0 0 14px;">' + esc(p) + '</p>';
  return {
    subject: 'Your SlickChart cancellation is confirmed',
    text: [hi].concat(before, links.text ? [links.text] : [], after).join('\n\n'),
    html: '<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;padding:8px;font-size:16px;line-height:1.6;color:#222;">'
      + [hi].concat(before).map(P).join('') + links.html + after.map(P).join('') + '</div>'
  };
}

// From the webhook (customer.subscription.updated / .deleted). Once per cancellation: a claim row per
// subscription, released again if she takes the cancellation back, so a second cancel later is confirmed
// too. A failed card (not her choice) gets no "your cancellation is confirmed". Never throws.
export async function sendCancelConfirmation(q, sub, email, opts) {
  try {
    if (!sub || !sub.id) return null;
    await ensureCancelTable(q);
    const state = cancelState(sub);
    if (!state) {
      // Back to a live plan ("Keep my subscription"): forget the earlier confirmation.
      if (sub.status === 'active' || sub.status === 'trialing') await q`DELETE FROM cancel_confirmations WHERE sub_id = ${sub.id}`;
      return null;
    }
    if (!chosen(sub)) return null;
    // Another live subscription on the same email (a duplicate signup being tidied up): she is not leaving.
    if (opts && opts.stillLive) return null;
    const em = String(email || '').trim().toLowerCase();
    if (!em) return null;
    // 'scheduled' then 'ended' is the same cancellation: one email.
    const claim = await q`INSERT INTO cancel_confirmations (sub_id, email, state) VALUES (${sub.id}, ${em}, ${state}) ON CONFLICT (sub_id) DO NOTHING RETURNING sub_id`;
    if (!claim.length) return null;
    let name = '';
    try { const p = await q`SELECT name FROM providers WHERE lower(email) = ${em}`; name = (p[0] && p[0].name) || ''; } catch (e) {}
    const paidTrial = sub.status === 'trialing';
    const m = confirmationEmail({ name, state, endsSec: endsAt(sub), trial: paidTrial, subId: sub.id });
    try { await sendEmail({ to: em, subject: m.subject, text: m.text, html: m.html }); }
    catch (e) {
      // Let the next event try again rather than recording an email that never left.
      await q`DELETE FROM cancel_confirmations WHERE sub_id = ${sub.id}`;
      throw e;
    }
    return { sent: true, state };
  } catch (e) { console.error('[cancellations] confirmation failed:', e && e.message || e); return null; }
}

// ─── "What can we do better?" answers ───────────────────────────────────────────────────────────────
// One row per cancelled subscription, the latest answer wins and words add up. Written only by
// /api/cancel-feedback after the signed link checks out, so a row can only ever be about the one
// subscription the email was sent about.
export async function ensureCancelFeedbackTable(q) {
  await q`CREATE TABLE IF NOT EXISTS cancel_feedback (sub_id TEXT PRIMARY KEY, email TEXT, feedback TEXT, comment TEXT,
    created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now())`;
}

// Never throws. { ok: true } once the answer is saved on our side; Stripe gets it too when it accepts it.
export async function recordCancelFeedback(q, subId, code, words) {
  try {
    const id = String(subId || '');
    if (!/^sub_[A-Za-z0-9]{6,80}$/.test(id)) return { ok: false, error: 'bad' };
    const fb = REASON_CODES.includes(code) ? code : '';
    const said = String(words || '').replace(/\s+/g, ' ').trim().slice(0, 800);
    if (!fb && !said) return { ok: false, error: 'empty' };
    const got = await stripeApi('GET', '/subscriptions/' + encodeURIComponent(id), { 'expand[]': 'customer' });
    if (!got.ok || !got.data || got.data.id !== id) return { ok: false, error: 'notfound' };
    const sub = got.data;
    const email = String((sub.customer && sub.customer.email) || '').toLowerCase() || null;
    await ensureCancelFeedbackTable(q);
    await q`INSERT INTO cancel_feedback (sub_id, email, feedback, comment) VALUES (${id}, ${email}, ${fb || null}, ${said || null})
      ON CONFLICT (sub_id) DO UPDATE SET feedback = COALESCE(EXCLUDED.feedback, cancel_feedback.feedback),
        comment = CASE WHEN EXCLUDED.comment IS NULL THEN cancel_feedback.comment
          WHEN cancel_feedback.comment IS NULL THEN EXCLUDED.comment
          ELSE left(cancel_feedback.comment || ' / ' || EXCLUDED.comment, 2000) END,
        email = COALESCE(EXCLUDED.email, cancel_feedback.email), updated_at = now()`;
    // On the subscription too, where Stripe's own cancel screen puts its answer: the trial report and the
    // daily cancel list read it from there. Stripe lets a cancelled subscription change its
    // cancellation_details and metadata. Her earlier words on Stripe's screen are kept, ours are added.
    const cd = sub.cancellation_details || {};
    const prev = String(cd.comment || '');
    const comment = said ? (prev && !prev.includes(said.slice(0, 40)) ? (prev + ' / ' + said) : said).slice(0, 5000) : '';
    const params = { 'metadata[sc_reason_at]': String(Math.floor(Date.now() / 1000)) };
    if (fb) params['cancellation_details[feedback]'] = fb;
    if (comment) params['cancellation_details[comment]'] = comment;
    const up = await stripeApi('POST', '/subscriptions/' + encodeURIComponent(id), params);
    if (!up.ok) console.error('[cancellations] saving the reason on Stripe failed (kept on our side):', up.error);
    return { ok: true, stripe: !!up.ok, email };
  } catch (e) { console.error('[cancellations] recordCancelFeedback failed:', e && e.message || e); return { ok: false, error: 'failed' }; }
}

// Stripe's own cancel screen asks "why" too, but was set up with only 4 choices (too expensive, switched,
// not using it, other), so "hard to use" or "something didn't work" had nowhere to go. Called when someone
// opens the cancel screen from the app: if the portal's reason list is short, it is widened to the same 8
// as the email links, once (after that the GET sees all 8 and does nothing). Best-effort and quick: a
// failure, or Stripe being slow, never holds up her cancel. Touches only SlickChart's own portal settings.
let _portalReasonsOk = false;
export async function ensurePortalReasons() {
  if (_portalReasonsOk) return { ok: true, changed: false };
  try {
    const timeout = new Promise(r => setTimeout(() => r({ ok: false, error: 'slow' }), 2500));
    const work = (async () => {
      const list = await stripeApi('GET', '/billing_portal/configurations', { is_default: 'true', limit: 1 });
      const cfg = list.ok && list.data && list.data.data && list.data.data[0];
      if (!cfg) return { ok: false, error: 'no portal' };
      const sc = (cfg.features && cfg.features.subscription_cancel) || {};
      const have = (sc.cancellation_reason && sc.cancellation_reason.options) || [];
      if (!sc.enabled || (sc.cancellation_reason && sc.cancellation_reason.enabled && REASON_CODES.every(c => have.includes(c)))) { _portalReasonsOk = true; return { ok: true, changed: false }; }
      const params = { 'features[subscription_cancel][cancellation_reason][enabled]': 'true' };
      REASON_CODES.forEach((c, i) => { params['features[subscription_cancel][cancellation_reason][options][' + i + ']'] = c; });
      const up = await stripeApi('POST', '/billing_portal/configurations/' + encodeURIComponent(cfg.id), params);
      if (up.ok) _portalReasonsOk = true; else console.error('[cancellations] widening the portal reasons failed:', up.error);
      return { ok: !!up.ok, changed: !!up.ok };
    })();
    return await Promise.race([work, timeout]);
  } catch (e) { return { ok: false, error: 'failed' }; }
}
