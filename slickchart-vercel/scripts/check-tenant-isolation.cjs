#!/usr/bin/env node
// CLAUDE.md §0.1 — every data read/write is scoped to the AUTHENTICATED caller.
//
// A shared Square token once let one provider's operations land in another provider's directory.
// The rule that prevents a repeat is mechanical: identity comes from the verified session token
// (providerFromReq / verifyToken / isSessionValid), never from a provider_id / owner / email / id
// in the request body or query string — those are attacker-controlled.
//
// This flags two shapes:
//   A. an owner-ish identity read straight out of req.body / req.query, and
//   B. a SQL statement against a per-provider table with no owner/provider column in its WHERE.
//
// A finding is not automatically a bug — some endpoints legitimately take an id that is then
// checked against the token. Each one needs a human decision, recorded in ALLOW below WITH a reason.
const fs=require('fs'),path=require('path');
const ROOT=path.join(__dirname,'..','api');

// Reviewed and safe. Key is "<file>:<why>".
const ALLOW={
  // Public, unauthenticated by design; scoped by a slug/token that IS the credential.
  'book.js':'public booking page, scoped by slug',
  'client-page.js':'serves the client PWA shell, no provider data',
  'client-link.js':'passwordless: generic response, never reveals whether an email exists',
  'client-code.js':'passwordless: same',
  'build-id.js':'returns the build string only',
  'cloud-status.js':'returns whether sync is enabled',
  // Login-email change. Its only owner-less statements are "is this address already some account's
  // login" (the same uniqueness check signup makes); no row is returned, the request answers the same
  // either way, and every read or write of an account is by the session's id or the one-time token's.
  'change-email.js':'uniqueness check on providers.email only; account resolved from session id / one-time token',
  // Owner-only tools. Both verify the session token, check the session is still valid, and gate on
  // FOUNDER_EMAILS using the TOKEN'S email. The email in the request is the subject being looked
  // up, never the authorizer — which is exactly what §0.5 requires. Re-read them if either changes.
  'admin/kv-health.js':'founder-gated via the verified token email; query email is the lookup subject',
  'admin/provider-lookup.js':'founder-gated via the verified token email; email is the lookup subject',
  // Read-only incident audit (2026-12-17 wrong-studio reminder). Gated by the founder's Monitor key
  // (monitorKeyOk), takes no identity from the request, returns names and masked addresses only.
  'admin/reminder-audit.js':'founder Monitor-key gated, read-only cross-account audit of sent reminders',
  'admin/sample-cleanup-backup.js':'founder Monitor-key gated; copies each affected account\'s libraries into kv_history inside the database, one account at a time, changes no provider data',
  // Same gate again, and the only one of the three that WRITES. Every statement in it is scoped to
  // the owner resolved from that email (`provider_id=${owner}` / `owner=${owner}`), the restore only
  // clears deleted_at on a row that is already tombstoned AND still carries a name (so a client's
  // own erasure is never undone), and the export is per-id and never part of the diagnosis.
  //
  // RE-READ 2026-10-13: it now also HARD-DELETES client rows (purgeClasses) and re-inserts them
  // (restorePurgedAll) — the only hard delete of a provider's clients anywhere in the app. Both
  // were read again for §0.1 and the scoping holds: classifyJunk selects only
  // `WHERE provider_id=${owner}`, so every id it can produce is already this provider's; the
  // request names CLASSES and never ids, so a crafted body cannot widen what is taken; the
  // DELETEs and the re-INSERT all carry `provider_id=${owner}`; and the copy taken first is
  // written to kv_history under this owner. Re-read it again if it changes — it can hand a
  // provider's client records to whoever passes the founder gate, and now delete them.
  'admin/client-recover.js':'founder-gated via the verified token email; email is the lookup subject, every query scoped to that provider',
  // Same gate. It reads a SECOND database (a point-in-time branch, from RECOVERY_DATABASE_URL —
  // an env var, never a request field) but resolves the provider id on the LIVE database first and
  // uses that id to read the branch, so a stale branch can never decide whose history is written.
  // It writes only to kv_history, never to live kv. Re-read it if it changes.
  'admin/recover-import.js':'founder-gated; provider id resolved live then used to read the backup branch; writes history only',
  // Passwordless reset: the email IS the input by nature. Non-enumerable — always 200, rate-limited
  // per email, and a request for an unknown address behaves identically to a known one (§0.4).
  'request-reset.js':'passwordless reset; always returns 200 and is rate-limited, so it reveals nothing',
  // Found 2026-10-15 once check B started reading `q` statements. Each is account-level by nature:
  // sign-in and sign-up look an account up by the email being signed in with; the Stripe webhook is
  // HMAC-verified and resolves the paying email; the rest are founder-gated aggregates over all
  // accounts (counts, the exposure scan) that never hand one account's rows to another.
  // The daily health sweep. Gated like new-providers/app-launches (the owner's revocable Monitor key
  // or a founder session, both checked before any query). It reads ACROSS accounts on purpose — it is
  // the one place that can see a shared Square merchant or a provider stuck at sign-in — and returns
  // only counts and masked emails, never a client's name, contact, note or message. Re-read it if it
  // changes.
  // The hourly provider-activity watch (2026-11-19): same gate as health-sweep (verified founder token
  // or the owner's revocable Monitor key), read-only, cross-account BY DESIGN because it watches every
  // provider for trouble. It reads logs, device reports, sign-in/sign-up failures and whether
  // sc_onboarded EXISTS, never a kv value; masked emails, counts and the app's own scrubbed messages only.
  'admin/activity-watch.js':'founder/Monitor-key gated cross-account activity watch; masked emails and counts only, no kv values',
  'admin/health-sweep.js':'founder/Monitor-key gated cross-account sweep; counts and masked emails only',
  'admin/capacity.js':'founder/Monitor-key gated, read-only capacity report (2026-11-18): sizes and counts per table and per account, masked emails only, never a stored value',
  'admin/dedupe-kv.js':'Monitor-key gated founder clean-up (2026-11-18): removes only byte-identical repeat rows from top-level lists, each earlier copy kept in kv_history; reads providers for masked emails only',
  'login.js':'looks up the account by the email being signed in with; generic failure, rate-limited',
  'signup.js':'checks the email is free and creates the account; count is for a launch cap',
  'stripe-webhook.js':'signature-verified webhook; resolves the paying email to its account',
  'cron-orphan-checkout.js':'cron-secret gated; finds paid emails with no account to send the finish-signup nudge',
  'admin-stats.js':'founder-gated aggregate counts across accounts',
  'admin/exposure.js':'founder-gated cross-account exposure scan (the point of the tool)',
  'admin/square-create-log.js':'founder-gated; maps provider ids to emails for the log view',
  'admin/stale-subs.js':'founder-gated subscription report',
  'admin/orphans.js':'founder-gated (verified token email) paid-but-no-account list; Monitor key reads masked emails only and can never write; its only write is the founder_settings row',
  // Read-only, monitor-key or founder session. Lists accounts made in the last N days, then reads each
  // one's own rows by its id (sessions, kv key NAMES and sizes, device reports, launch logs). Never values,
  // never client data, emails masked. Re-read it if it changes.
  'admin/new-providers.js':'founder/monitor-gated new-account health; per-account reads keyed by that account id, names and counts only',
  'admin/test-push.js':'founder-gated; resolves the founder\'s own account by email to test push',
};
const PER_PROVIDER=/\b(from|into|update|delete\s+from)\s+(clients|kv|client_events|square_connections|providers|course_versions)\b/i;
const OWNERISH=/req\.(body|query)\s*\.\s*(provider_?id|owner|email|uid|user_?id|account)\b|(?:const|let|var)\s*\{[^}]*\b(provider_?id|owner)\b[^}]*\}\s*=\s*req\.(body|query)/;

const files=[];
(function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){
  const f=path.join(d,e.name);
  if(e.isDirectory())walk(f); else if(e.name.endsWith('.js'))files.push(f);
}})(ROOT);

const findings=[];
for(const f of files){
  const rel=path.relative(ROOT,f);
  if(ALLOW[rel]||ALLOW[path.basename(f)])continue;
  const src=fs.readFileSync(f,'utf8');
  const lines=src.split('\n');
  lines.forEach((ln,i)=>{
    if(ln.trim().startsWith('//')||ln.trim().startsWith('*'))return;
    if(OWNERISH.test(ln))findings.push({rel,line:i+1,kind:'identity from the request',text:ln.trim().slice(0,110)});
  });
  // SQL against a per-provider table with no owner column anywhere in the statement.
  // Every endpoint here writes its SQL with a tag named `q` (const q = sql()). This regex used to match
  // only `sql`/`query`, so this check had never inspected a single real statement (2026-10-15 sweep).
  const sqlRe=/(?:\bq|\bsql\(\)|\bsql|\bquery)\s*`([^`]*)`/gs;let m;
  while((m=sqlRe.exec(src))){
    const q=m[1];
    if(!PER_PROVIDER.test(q))continue;
    if(/\b(owner|provider_id|provider)\b/i.test(q))continue;
    // The account row itself, looked up by the id the token carries.
    if(/\bproviders\b[\s\S]*\bwhere\s+id\s*=/i.test(q))continue;
    if(/create\s+table|alter\s+table|information_schema/i.test(q))continue;
    const line=src.slice(0,m.index).split('\n').length;
    findings.push({rel,line,kind:'SQL with no owner in it',text:q.replace(/\s+/g,' ').trim().slice(0,110)});
  }
}
if(findings.length){
  console.error('check-tenant-isolation: '+findings.length+' place(s) need a look (CLAUDE.md §0.1).\n');
  findings.forEach(x=>console.error('  '+x.rel+':'+x.line+'  ['+x.kind+']\n      '+x.text));
  console.error('\nEach is either a real leak or a reviewed exception — fix it, or add the file to ALLOW with a reason.');
  process.exit(1);
}
console.log('tenant-isolation: clean ('+files.length+' endpoint files, '+Object.keys(ALLOW).length+' reviewed exceptions)');
