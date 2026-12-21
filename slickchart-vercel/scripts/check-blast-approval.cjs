#!/usr/bin/env node
// CI: an email to many providers can only be sent from the phone-approval page (Ashley 2026-12-21,
// after a scheduled Claude run emailed 59 providers without her OK: "never do that again").
//
// The bulk senders (emailBlast, emailAnnouncementToProviders in lib/announce-email.js) may be CALLED
// only by api/admin/provider-email-approve.js, which needs the one-time link that reaches her phone
// app alone (lib/blast-approval.js). Any other caller, anywhere in api/ or lib/, fails the build.
// Also checks the approval code is never handed back by the endpoints that create it.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const SENDERS = ['emailBlast', 'emailAnnouncementToProviders'];
const ALLOWED = new Set(['api/admin/provider-email-approve.js']);
const DEFINED_IN = 'lib/announce-email.js';
const bad = [];
function walk(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) { if (f.name !== 'node_modules') walk(p); }
    else if (/\.(m?js|cjs)$/.test(f.name)) check(p);
  }
}
function check(p) {
  const rel = path.relative(root, p).split(path.sep).join('/');
  const src = fs.readFileSync(p, 'utf8').replace(/\/\/[^\n]*/g, '');
  for (const fn of SENDERS) {
    const calls = src.match(new RegExp('\\b' + fn + '\\s*\\(', 'g')) || [];
    const defs = src.match(new RegExp('function\\s+' + fn + '\\s*\\(', 'g')) || [];
    const n = calls.length - (rel === DEFINED_IN ? defs.length : 0);
    if (n > 0 && !ALLOWED.has(rel)) bad.push(rel + ' calls ' + fn + '() — bulk provider email must go through lib/blast-approval.js (phone approval)');
  }
  if (/pushApprovalToPhone\s*\(/.test(src) && /json\([^)]*\bcode\b/.test(src) && rel !== 'lib/blast-approval.js') bad.push(rel + ' may return the approval code in a response');
}
walk(path.join(root, 'api'));
walk(path.join(root, 'lib'));
const ap = fs.readFileSync(path.join(root, 'lib/blast-approval.js'), 'utf8');
if (/webPush|sendPush\(|sendEmail\(|console\.(log|error)\([^)]*code/.test(ap)) bad.push('lib/blast-approval.js must reach her phone app only (no web push, no email, no logging the code)');
if (bad.length) { console.error('check-blast-approval: FAILED\n  ' + bad.join('\n  ')); process.exit(1); }
console.log('check-blast-approval: clean (bulk provider email only from the phone-approval page)');
