#!/usr/bin/env node
// CLAUDE.md §0.6: a synced key that ACCUMULATES data must merge on pull, never plain-overwrite.
// Cloud.pull() overwrites by default, so a stale device can wipe newer data from another one.
//
// Keys that already merge (sc_clients, sc_forms, sc_courses, sc_resources, sc_msgstore, …) are
// found automatically from the dispatch in pull(). This check's job is to stop a NEW accumulating
// list quietly joining the plain-overwrite path. It does not fail on the ones already known and
// recorded below — those are SESSION-HANDOFF thread 16 — only on ones nobody has decided about.
const fs=require('fs'),path=require('path');
const s=fs.readFileSync(path.join(__dirname,'..','slickchart.html'),'utf8');

// Keys the pull explicitly handles (merge, tombstone union, sticky-true, stamped, special-cased).
const merged=new Set();
const _a=s.indexOf('const setFromServer=');
// pushAllLocal() is referenced earlier in the file too, so search forward from setFromServer.
const _b=s.indexOf('pushAllLocal()',_a);
if(_a<0||_b<0){console.error('check-merge-coverage: could not locate Cloud.pull() dispatch');process.exit(2);}
const pull=s.slice(_a,_b);
[...pull.matchAll(/k\s*===\s*['"](sc_[a-z0-9_]+)['"]/g)].forEach(m=>merged.add(m[1]));
// Keys that never leave the device are not this check's business.
const skip=new RegExp("const _SYNC_SKIP=\\{([^}]*)\\}").exec(s);
if(skip)[...skip[1].matchAll(/(sc_[a-z0-9_]+)\s*:/g)].forEach(x=>merged.add(x[1]));
const pre=/const _SYNC_SKIP_PREFIX=\[([^\]]*)\]/.exec(s);
const skipPrefixes=pre?[...pre[1].matchAll(/['"]([^'"]+)['"]/g)].map(x=>x[1]):[];
// _MAP_LIB_TOMB is _LIB_TOMB's shape one level in: { profKey: [records] }, routed to
// _mergeAuthoredMap. A registry this check does not read is a registry it cannot credit, and the
// key would report as unmerged while being perfectly merged.
['_TOMB_OBJ','_TOMB_ARR','_STICKY_TRUE','_CLIENT_MAP_KEYS','_LIB_TOMB','_MAP_LIB_TOMB'].forEach(n=>{
  const m=new RegExp('const '+n+'=\\{([^}]*)\\}').exec(s);
  if(m)[...m[1].matchAll(/(sc_[a-z0-9_]+)\s*:/g)].forEach(x=>merged.add(x[1]));
});

// Synced keys whose stored value is JSON — i.e. a list or a record that accumulates. Two writer
// shapes exist in this file: a direct setItem(k, JSON.stringify(x)), and the wrapped
// (function(_v){ localStorage.setItem(k,_v); _pushKeyNow(k,_v); })(JSON.stringify(x)) form. Scan by
// line so neither shape is missed — a key this check does not SEE is a key it cannot protect.
// The stringify is not always on the SAME line as the write. _markPhotoBackedUp builds `v` on one
// line and writes it on the next, so a same-line scan could not see sc_photo_backed at all — a
// synced, append-only id list riding the plain overwrite, invisible to this check. Look at a small
// window around each write instead.
const accum=new Set();
const lines=s.split('\n');
lines.forEach(function(line,i){
  const near=lines.slice(Math.max(0,i-3),i+2).join('\n');
  if(near.indexOf('JSON.stringify(')<0)return;
  [...line.matchAll(/setItem\(\s*['"](sc_[a-z0-9_]+)['"]/g)].forEach(m=>accum.add(m[1]));
  [...line.matchAll(/_pushKeyNow\(\s*['"](sc_[a-z0-9_]+)['"]/g)].forEach(m=>accum.add(m[1]));
});

// Already known and accepted as riding the plain overwrite. Each one is real work (a per-item merge
// needs a delete record too, or a union would resurrect deleted rows) and is tracked as thread 16.
// DO NOT add to this list to silence the check — that is the whole point of it.
// sc_client_recs, sc_client_homecare, sc_session_summaries, sc_rec_reasons, sc_body_maps and the
// sc_workspace blob came OFF this list on 2026-09-29: they are per-client maps and now merge by
// client (_mergeClientMap / _mergeWorkspace, registered in _CLIENT_MAP_KEYS). A second provider lost
// several clients' notes, summaries and product plans to exactly this gap.
const KNOWN=new Set([
  // One small record of what the 2026-12-18 sample-data cleanup did on the last device that ran it
  // ({at, clients, products, ...} counts). Not a collection; last write wins is the right answer.
  'sc_sample_healed',
  // ONE scalar for the account ('off' | 'notify' | 'auto'), not a collection — last-write-wins is
  // the right answer and there is nothing to union. Surfaced when this check's window widened.
  'sc_deposit_mode',
  'sc_notif_settings','sc_amazon_assoc',
  'sc_note_fmt','sc_square_catalog',
  'sc_provider_note_drafts','sc_deleted_clients','sc_shop_catalog','sc_affiliate_custom',
  // Reviewed and correct as plain-overwrite — ONE record for the account, so last-write-wins is
  // the right behaviour and a merge would add risk without adding safety:
  'sc_captured_photos',      // the crash-safety copy that lives OUTSIDE IndexedDB (CLAUDE.md §3)
  'sc_calendar_feed',        // one feed token, not a list
  'sc_booking_page',         // one booking-page config
  'sc_checkin_cfg',          // one pre-visit check-in config
  'sc_appt_reminders',       // one appointment-reminder schedule (lib/appt-reminders.js)
  'sc_login_email',          // one email
  'sc_professions',          // one selection
  'sc_totp_enabled',         // one flag
  'sc_wsname',               // one workspace name
  'sc_room_state_',          // per-room device state, not synced provider data
  // Reviewed and ACCUMULATING — these can lose data if a stale device pulls. Tracked as thread 16.
  // (sc_manual_appts was the sharpest of them and now MERGES — _mergeAppts + sc_deleted_appts.)
  // sc_pro_vc_invites came OFF this list on 2026-10-08: it is a per-client map and now merges by
  // client with the newest-stamped entry winning (_CLIENT_MAP_KEYS + _CLIENT_MAP_OBJ), because it
  // carries the follow-up date the provider set and a stale device could erase her reminder.
  // 2026-10-08 thread-16 pass — five keys came OFF this list and now merge:
  //   sc_deposit_handled, sc_summary_guide_optout  -> _TOMB_OBJ  (records of something already done)
  //   sc_deleted_sq, sc_imported_products          -> _TOMB_ARR  (append-only id lists)
  //   sc_service_menu                              -> _LIB_TOMB  (authored, has ids and a delete path)
  // Each was an overwrite that UNDID an action rather than merely losing data.
  // 2026-10-08, the last four. Each needed its own shape, which is why they were left until now:
  //   sc_routines       -> _mergeAuthoredMap + sc_deleted_routines  ({profKey:[records]})
  //   sc_sent_routines  -> _mergeSentRoutines                       ({profKey:{clientId:rec}})
  //   sc_summary_drafts -> _mergeSummaryDrafts                      (two per-client maps + stamps)
  //   sc_suggested_forms-> _mergeStamped                            (a selection set; unticking is
  //                        a real removal, so a union would re-tick what she unticked — §0.8)
  ]);

const unreviewed=[...accum].filter(k=>!merged.has(k)&&!KNOWN.has(k)
  &&!skipPrefixes.some(p=>k.indexOf(p)===0)).sort();
const stillOpen=[...accum].filter(k=>!merged.has(k)&&KNOWN.has(k)).sort();

if(unreviewed.length){
  console.error('check-merge-coverage: NEW synced key(s) that accumulate data but plain-overwrite on pull.');
  console.error('A stale device can wipe newer data from another one (CLAUDE.md §0.6).\n');
  unreviewed.forEach(k=>console.error('  '+k));
  console.error('\nGive each a merge in Cloud.pull(), or record the decision in KNOWN with a reason.');
  process.exit(1);
}
console.log('merge-coverage: clean ('+merged.size+' keys merge on pull; '+stillOpen.length+' known unmerged, tracked as thread 16)');
// --list prints the ones still riding the plain overwrite. They are the shortlist for the next
// pass; a provider already lost client records to this class of bug, so keep the list visible
// rather than buried in a Set literal.
if(process.argv.indexOf('--list')>=0&&stillOpen.length){
  console.log('\nstill plain-overwrite:');
  stillOpen.forEach(k=>console.log('  '+k));
}
