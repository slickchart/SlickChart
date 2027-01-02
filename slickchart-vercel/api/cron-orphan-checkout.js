// Scheduled PAID-BUT-NO-ACCOUNT rescue — invoked by Vercel Cron (see vercel.json).
//
// Paying and creating the account are two separate steps: Stripe checkout writes a `subscriptions`
// row, and the person then has to come back and create a provider account with the SAME email. If
// they don't finish that second step, they are charged and have no way in, and NOTHING anywhere
// notices. The only signal is the customer emailing to say their password doesn't work — which is
// exactly how this was found (a provider paid, never got the welcome email, and couldn't log in;
// the welcome email only exists inside signup, so its absence meant signup never ran).
//
// Two steps, each claimed once in nurture_sends:
//   1. After GRACE_HOURS  — email THEM a "finish setting up your account" nudge.
//   2. After ESCALATE_HOURS — tell Ashley, so a real person can reach out before they give up.
//
// Deliberately conservative about who counts as stranded:
//   • Only rows with a real stripe_subscription_id. A Build Your Own App roadmap sale used to write
//     a subscriptions row with NO subscription id, and those buyers must never be told to finish
//     setting up a SlickChart account they never bought.
//   • Only active/trialing.
//   • Never anyone who unsubscribed, and never a founder address.
import { dbEnabled, sql, ensureProvidersTable } from '../lib/db.js';
import { sendEmail, trustedOrigin } from '../lib/email.js';
import { ensureNurtureTables } from '../lib/nurture.js';
import { pushFounders } from '../lib/fcm.js';
import { withCronRun } from '../lib/cron-runs.js';
import { getFounderSettings } from '../lib/founder-settings.js';
import { setupEmailLink, setupEmailHtml, setupEmailText } from '../lib/setup-email.js';
import { looksLikeSamePerson } from '../lib/signup-rescue.js';
import { liveSubForEmail } from '../lib/stripe-subs.js';
import { runTrialReminders } from '../lib/trial-followup.js';

// Ashley 2026-11-23: "only send that email if they truly are still stuck. i dont want them getting an
// email they dont need if they already got in". So before a reminder or the catch-up goes, ask Stripe
// itself: the subscription must still be live (not cancelled), and nobody with the same name as the
// payer may already have a working account (paid under one address, signed up under another). Any
// doubt, or Stripe not answering, means no email.
async function trulyStuck(q, email) {
  try {
    const sub = await liveSubForEmail(email);
    if (!sub) return { stuck: false, why: 'no live subscription in Stripe' };
    const key = process.env.STRIPE_SECRET_KEY || '';
    let name = '';
    if (key && sub.customer) {
      const r = await fetch('https://api.stripe.com/v1/customers/' + encodeURIComponent(typeof sub.customer === 'string' ? sub.customer : sub.customer.id), { headers: { Authorization: 'Bearer ' + key } });
      if (!r.ok) return { stuck: false, why: 'Stripe did not answer' };
      const c = await r.json();
      name = String((c && (c.individual_name || c.name)) || '').trim().toLowerCase().replace(/\s+/g, ' ');
    }
    if (name.length >= 3) {
      const same = await q`SELECT 1 FROM providers WHERE NOT coalesce(needs_setup, false) AND lower(email) <> ${email}
        AND regexp_replace(lower(trim(coalesce(name, ''))), '[[:space:]]+', ' ', 'g') = ${name} LIMIT 1`;
      if (same.length) return { stuck: false, why: 'an account with the same name is already in use' };
    }
    return { stuck: true };
  } catch (e) { return { stuck: false, why: 'check failed' }; }
}

// How long to wait before the email, and before telling Ashley, are HER settings (Admin tools ->
// Paid but no account; lib/founder-settings.js). Defaults 3 h (long enough that nobody mid-signup is
// emailed) and 48 h (it needs a person, not another automated email).

function authorized(req) {
  const secret = process.env.CRON_SECRET || '';
  if (!secret) return false;                                   // fail closed — never publicly invokable
  const h = req.headers['authorization'] || '';
  if (h === 'Bearer ' + secret) return true;                   // Vercel Cron sends this
  if ((req.query && req.query.key) === secret) return true;    // manual test trigger
  return false;
}

function founderEmails() {
  return String(process.env.FOUNDER_EMAILS || process.env.OWNER_EMAIL || process.env.FOUNDER_NOTIFY_EMAIL || 'botanicalaestheticsbyashley@gmail.com')
    .toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
}
function escHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function rescueHtml(link) {
  return `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:0 auto;padding:12px;color:#1a2a28;">
    <div style="font-size:21px;font-weight:700;margin-bottom:10px;">One quick step left</div>
    <p style="font-size:15px;line-height:1.7;margin:0 0 14px;">Your SlickChart subscription is active. Thank you! But your account was never made, so there is nothing to log in to yet. That is on me, not you.</p>
    <p style="font-size:15px;line-height:1.7;margin:0 0 14px;">It takes about a minute:</p>
    <p style="margin:0 0 20px;"><a href="${link}" style="display:inline-block;background:#2bc7ac;color:#04231d;text-decoration:none;font-weight:700;font-size:15px;padding:13px 20px;border-radius:999px;">Create your account</a></p>
    <p style="font-size:15px;line-height:1.7;margin:0 0 14px;"><strong>Use this same email address</strong> when you sign up, so it connects to the subscription you already paid for. You will not be charged again.</p>
    <p style="font-size:15px;line-height:1.7;margin:0 0 14px;">If anything at all goes wrong, just reply to this email and I will sort it out myself.</p>
    <p style="font-size:15px;line-height:1.7;margin:22px 0 0;">Ashley<br><span style="color:#7a8a88;font-size:13px;">SlickChart</span></p>
  </div>`;
}
function rescueText(link) {
  return `One quick step left.

Your SlickChart subscription is active. Thank you! But your account was never made, so there is nothing to log in to yet. That is on me, not you.

Create your account (about a minute): ${link}

Use this SAME email address when you sign up, so it connects to the subscription you already paid for. You will not be charged again.

If anything goes wrong, just reply to this email and I will sort it out myself.

Ashley
SlickChart
`;
}

async function handler(req, res) {
  if (!authorized(req)) { res.status(401).json({ error: 'Unauthorized' }); return; }
  if (!dbEnabled()) { res.status(200).json({ ok: false, reason: 'db disabled' }); return; }

  const out = { stranded: 0, emailed: 0, escalated: 0 };
  try {
    await ensureProvidersTable();
    const q = sql();
    await ensureNurtureTables(q);
    const founders = founderEmails();
    const set = await getFounderSettings(q);
    const GRACE_HOURS = set.orphan_email_hours, ESCALATE_HOURS = set.orphan_alert_hours;
    out.graceHours = GRACE_HOURS; out.escalateHours = ESCALATE_HOURS;

    // Paid, real subscription, old enough to be sure they are not mid-signup, and NO provider account
    // with that email. lower() on both sides because signup stores the address lowercased.
    const rows = await q`
      SELECT s.email, s.updated_at
        FROM subscriptions s
       WHERE s.status IN ('active','trialing')
         AND s.stripe_subscription_id IS NOT NULL
         AND s.updated_at < now() - (${GRACE_HOURS} * interval '1 hour')
         AND NOT EXISTS (SELECT 1 FROM providers p WHERE lower(p.email) = lower(s.email) AND NOT coalesce(p.needs_setup, false))
       ORDER BY s.updated_at ASC
       LIMIT 50`;

    for (const r of (rows || [])) {
      const email = String(r.email || '').trim().toLowerCase();
      if (!email || founders.includes(email)) continue;
      out.stranded++;

      // Someone who asked not to be emailed stays not emailed, even for this.
      let opted = [];
      try { opted = await q`SELECT email FROM nurture_optout WHERE email = ${email}`; } catch (e) {}
      const mayEmail = !opted.length;

      // 1) Nudge them. Claimed once ever, so a later run can't re-send.
      // Only someone truly still stuck is emailed (her rule, above). Checked once per person per run,
      // and only when an email is actually due.
      let _stuck = null;
      const stuckNow = async () => (_stuck || (_stuck = await trulyStuck(q, email)));
      const dueRescue = mayEmail && !(await q`SELECT 1 FROM nurture_sends WHERE email = ${email} AND seq = 'orphan' AND step = 0`).length;
      const dueV2 = mayEmail && !(await q`SELECT 1 FROM nurture_sends WHERE email = ${email} AND seq = 'setup-v2' LIMIT 1`).length;
      if ((dueRescue || dueV2) && !(await stuckNow()).stuck) {
        out.notStuck = (out.notStuck || 0) + 1;
        console.log('[orphan-checkout] not emailing ' + email + ': ' + _stuck.why);
        continue;
      }
      if (mayEmail) {
        const claimed = (await q`INSERT INTO nurture_sends (email, seq, step) VALUES (${email}, 'orphan', 0)
          ON CONFLICT (email, seq, step) DO NOTHING RETURNING email`).length > 0;
        if (claimed) {
          // Since 2026-11-23 the reminder carries the same one-tap "Get set up" link as the first email
          // (lib/account-setup.js); the old Create-account wording only if that link could not be made.
          const L = await setupEmailLink(q, email);
          const link = L.link || (trustedOrigin() + '/slickchart?signup=1&email=' + encodeURIComponent(email));
          try {
            if (L.direct) {
              await sendEmail({ to: email, subject: 'Reminder: get set up in SlickChart',
                html: setupEmailHtml(email, link, true), text: setupEmailText(email, link, true) });
              try { await q`INSERT INTO nurture_sends (email, seq, step) VALUES (${email}, 'setup-v2', 0) ON CONFLICT (email, seq, step) DO NOTHING`; } catch (e2) {}
            } else {
              await sendEmail({ to: email, subject: 'Your SlickChart account is one step from ready',
                html: rescueHtml(link), text: rescueText(link) });
            }
            out.emailed++;
          } catch (e) {
            // Release the claim so the next run retries rather than leaving them stranded silently.
            try { await q`DELETE FROM nurture_sends WHERE email = ${email} AND seq = 'orphan' AND step = 0`; } catch (e2) {}
            console.error('[orphan-checkout] rescue email failed for ' + email + ':', (e && e.message) || e);
          }
        }
      }

      // 1b) One-time catch-up (2026-11-23) for people who paid BEFORE paying made the account: their
      //     emails said "create your account", which is where they got stuck. Each gets the new one-tap
      //     "Get set up" email once (seq 'setup-v2'; new payers have it claimed when their first email
      //     goes). Never when an account under a near-identical address is already in use: that is her
      //     real one, and this address is a typo that may belong to a stranger.
      if (mayEmail) {
        let had = [];
        try { had = await q`SELECT 1 FROM nurture_sends WHERE email = ${email} AND seq = 'setup-v2' LIMIT 1`; } catch (e) { had = [{}]; }
        if (!had.length) {
          let twin = false;
          try {
            const ready = await q`SELECT lower(email) AS e FROM providers WHERE NOT coalesce(needs_setup, false)
              AND split_part(lower(email), '@', 2) IN (${email.split('@')[1] || ''}) OR (NOT coalesce(needs_setup, false) AND split_part(lower(email), '@', 1) = ${email.split('@')[0] || ''})`;
            twin = ready.some(x => looksLikeSamePerson(x.e, email));
          } catch (e) { twin = true; }
          const claimedV2 = !twin && (await q`INSERT INTO nurture_sends (email, seq, step) VALUES (${email}, 'setup-v2', 0)
            ON CONFLICT (email, seq, step) DO NOTHING RETURNING email`).length > 0;
          if (claimedV2) {
            const L = await setupEmailLink(q, email);
            if (L.direct && L.link) {
              try {
                await sendEmail({ to: email, subject: 'Your SlickChart account is ready: get set up in one tap',
                  html: setupEmailHtml(email, L.link, true), text: setupEmailText(email, L.link, true) });
                out.caughtUp = (out.caughtUp || 0) + 1;
              } catch (e) {
                try { await q`DELETE FROM nurture_sends WHERE email = ${email} AND seq = 'setup-v2' AND step = 0`; } catch (e2) {}
              }
            } else { try { await q`DELETE FROM nurture_sends WHERE email = ${email} AND seq = 'setup-v2' AND step = 0`; } catch (e2) {} }
          } else if (twin) out.skippedTwin = (out.skippedTwin || 0) + 1;
        }
      }

      // 2) Still nothing after two days: hand it to a person, only if she has that alert on
      //    (Admin tools -> Paid but no account; off by default since 2026-11-11, her choice).
      const ageMs = Date.now() - new Date(r.updated_at).getTime();
      if (set.orphan_alert_on && ageMs >= ESCALATE_HOURS * 3600 * 1000) {
        const claimed = (await q`INSERT INTO nurture_sends (email, seq, step) VALUES (${email}, 'orphan', 1)
          ON CONFLICT (email, seq, step) DO NOTHING RETURNING email`).length > 0;
        if (claimed) {
          out.escalated++;
          const days = Math.floor(ageMs / 86400000);
          try {
            await pushFounders({
              title: '⚠️ A paying provider can’t get in',
              body: email + ' paid ' + days + ' day' + (days === 1 ? '' : 's') + ' ago and still has no account',
              url: '/slickchart', tag: 'orphan:' + email
            });
          } catch (e) {}
          try {
            await sendEmail({
              to: founders[0],
              subject: '⚠️ Paid but no account: ' + email,
              text: email + ' has an active subscription from ' + days + ' day(s) ago but never created a SlickChart account.\n\n'
                + 'They have been emailed a link to finish signing up' + (mayEmail ? '' : ' — EXCEPT they are unsubscribed, so they were NOT emailed')
                + '. If they still do not appear, reach out personally.\n',
              html: '<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:440px;margin:0 auto;padding:8px;">'
                + '<div style="font-size:20px;margin-bottom:8px;">⚠️ Paid but no account</div>'
                + '<div style="font-size:14px;color:#333;line-height:1.8;"><b>' + escHtml(email) + '</b> has an active subscription from <b>'
                + days + ' day(s)</b> ago but never created an account.<br>'
                + (mayEmail ? 'They have been emailed a link to finish signing up.' : '<b style="color:#a36">They are unsubscribed, so no email was sent.</b>')
                + '<br>If they still do not appear, reach out personally.</div></div>'
            });
          } catch (e) { console.error('[orphan-checkout] founder alert failed:', (e && e.message) || e); }
        }
      }
    }

    // The one "finish starting your free trial" reminder (lib/trial-followup.js), off until Ashley
    // switches it on. Its own try: a problem there never stops the paid-but-no-account rescue above.
    try { const tr = await runTrialReminders(q); out.trialReminders = { on: tr.on, sent: tr.sent, skipped: tr.skipped }; } catch (e) { out.trialReminders = { error: true }; }
    console.log('[orphan-checkout] stranded=' + out.stranded + ' emailed=' + out.emailed + ' escalated=' + out.escalated);
    res.status(200).json({ ok: true, ...out });
  } catch (e) {
    console.error('[orphan-checkout] failed:', (e && e.stack) || e);
    res.status(500).json({ error: 'Something went wrong.' });
  }
}

// Every run is recorded (lib/cron-runs.js) so the daily health sweep can tell a job that stopped.
export default withCronRun('cron-orphan-checkout', handler);
