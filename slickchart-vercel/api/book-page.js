// PUBLIC: serves slickchart.app/book/<slug> — a branded page where anyone can book with a specific
// provider. No login: the people using it are usually not clients yet, which is the point. It is the
// link a provider puts on her website and in her Instagram bio.
//
// Mirrors api/consult-page.js in shape and styling deliberately — same slug system, same brand
// lookup, same no-login shell — so the two public pages look like one product.
import { dbEnabled } from '../lib/db.js';
import { getProviderBySlug } from '../lib/consult.js';
import { readBrand, brandVars, brandRowHtml, BRAND_CSS, esc, jsonForScript } from '../lib/public-brand.js';
import { getBookingConfig, getServices, getHours, openDayKeys, toMins, DAY_KEYS, serviceMins, serviceDeposit, providerTz, followUpsFor, followUpOnly, addOnsFor } from '../lib/booking.js';

// JSON.stringify escapes quotes but NOT `<`, so a business name containing `</script>` would break
// out of the inline script. Escape the terminator so provider-controlled text can never inject.
function jsStr(s) { return JSON.stringify(String(s == null ? '' : s)).replace(/</g, '\\u003c').replace(/>/g, '\\u003e'); }
export function pretty(t) { const m = toMins(t); if (m == null) return ''; const h = Math.floor(m / 60), mi = m % 60; const ap = h < 12 ? 'am' : 'pm'; let hh = h % 12; if (hh === 0) hh = 12; return hh + (mi ? ':' + String(mi).padStart(2, '0') : '') + ap; }

export function shell(inner, o) {
  o = o || {};
  const accent = o.accent || '#2BC7AC';
  const vars = o.vars || ('--accent:' + accent + ';--accent2:' + accent + ';--accent-ink:#ffffff;');
  const title = esc(o.title || 'Book an appointment');
  const ogDesc = esc(o.ogDesc || 'Book an appointment.');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<meta name="theme-color" content="${esc(accent)}">
<meta name="robots" content="noindex">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${ogDesc}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${ogDesc}">
<style>
*{box-sizing:border-box;margin:0;padding:0;}
:root{${vars}}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f5f0eb;color:#1a1a1a;display:flex;justify-content:center;min-height:100vh;}
.wrap{width:100%;max-width:460px;padding:28px 22px 56px;}
h1{font-size:23px;font-weight:700;line-height:1.25;margin-bottom:8px;}
.sub{font-size:14px;color:#6b5d52;line-height:1.6;margin-bottom:22px;}
label{display:block;font-size:12px;font-weight:600;color:#5a4a3a;margin:0 0 6px;}
.f{width:100%;background:#fff;border:1.5px solid #e8ddd3;border-radius:12px;padding:13px 14px;font-size:16px;color:#1a1a1a;font-family:inherit;margin-bottom:16px;outline:none;}
.f:focus{border-color:var(--accent);}
textarea.f{height:90px;resize:none;line-height:1.5;}
.btn{width:100%;background:linear-gradient(135deg,var(--accent),var(--accent2));color:var(--accent-ink);border:none;border-radius:12px;padding:15px;font-size:16px;font-weight:700;cursor:pointer;font-family:inherit;}
.btn:disabled{opacity:.55;cursor:default;}
.err{background:#fdecec;border:1px solid #f3c6c6;color:#a33;border-radius:10px;padding:10px 13px;font-size:13px;margin-bottom:16px;display:none;}
.hours{background:#fff;border:1.5px solid #e8ddd3;border-radius:12px;padding:12px 14px;margin-bottom:20px;font-size:13px;color:#6b5d52;line-height:1.7;}
.hours b{color:#1a1a1a;font-weight:600;}
.slots{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px;min-height:20px;}
.slot{border:1.5px solid #e8ddd3;background:#fff;border-radius:999px;padding:9px 15px;font-size:15px;cursor:pointer;font-family:inherit;color:#1a1a1a;}
.slot[aria-pressed="true"]{background:var(--accent);border-color:var(--accent);color:var(--accent-ink);font-weight:700;}
.muted{font-size:13px;color:#8a7a6c;line-height:1.6;margin-bottom:16px;}
.share{display:block;width:100%;margin-top:14px;background:transparent;border:1.5px solid #e8ddd3;color:#5a4a3a;border-radius:12px;padding:12px;font-size:15px;font-weight:600;cursor:pointer;font-family:inherit;}
.foot{margin-top:26px;text-align:center;font-size:11px;color:#6b5d52;line-height:1.6;}
.done{text-align:center;padding:40px 10px;}
.done .ic{width:64px;height:64px;border-radius:18px;background:linear-gradient(135deg,var(--accent),var(--accent2));color:var(--accent-ink);display:flex;align-items:center;justify-content:center;font-size:32px;margin:0 auto 18px;}
.done h2{font-size:21px;font-weight:700;margin-bottom:8px;}
.done p{font-size:14px;color:#6b5d52;line-height:1.6;}
@media (prefers-color-scheme:dark){body{background:#141210;color:#f0ebe4;}.share{border-color:#332e28;color:#e8ddd3;}.f,.hours,.slot{background:#1e1b18;border-color:#332e28;color:#f0ebe4;}.sub,.done p,.foot,.hours,.muted{color:#b3a596;}.hours b{color:#f0ebe4;}.err{background:#2a1414;border-color:#5a2a2a;color:#e8a0a0;}.addcard{background:#1e1b18 !important;}.addrow{border-color:#332e28 !important;}}
${BRAND_CSS}</style></head><body><div class="wrap">${inner}</div></body></html>`;
}

function notActive() {
  return shell(`<div class="done"><div class="ic" style="background:#c9bdb0;">🔗</div><h2>Booking link not active</h2><p>This booking link isn’t set up (yet), or the address is mistyped. Please double-check the link and try again.</p></div>`, { title: 'Booking' });
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  const slug = String((req.query && req.query.slug) || '').toLowerCase();
  if (!dbEnabled() || !slug) { res.status(404).send(notActive()); return; }

  let prov = null;
  try {
    prov = await getProviderBySlug(slug);
    if (!prov) { res.status(404).send(notActive()); return; }
    const brand = await readBrand(prov.id, prov.name);

    const cfg = await getBookingConfig(prov.id);

    // Her full page (2026-12-15). When she has switched it on, the same link she already shares opens
    // her page; its Book buttons come back here with ?book=1 for the booking form. ?preview=<key> lets
    // HER see it before it is on (the key is signed for her provider id only, lib/site.js).
    const q = req.query || {};
    if (!q.book) {
      // Loaded only here, so a failure in the page code can never take the booking form down with it.
      let page = null;
      // /book/<slug>/<service> (2026-12-17): one service's own page. Only ever HER service, found in her
      // own menu by its address part; anything else goes back to her page.
      const sp = /^[a-z0-9-]{1,60}$/.test(String(q.sp || '')) ? String(q.sp) : '';
      try { const m = await import('../lib/site-render.js'); page = await m.sitePageFor(req, prov, brand, cfg, slug, String(q.preview || ''), sp); } catch (e) { page = null; try { console.error('[book-page] site', e && e.message); } catch (_) {} }
      if (q.sp && (!page || page.missing)) {
        const back = '/book/' + encodeURIComponent(slug) + (page && page.preview && q.preview ? '?preview=' + encodeURIComponent(String(q.preview)) : '');
        res.setHeader('Location', back); res.status(page ? 301 : 302).send(''); return;
      }
      if (page) {
        if (page.preview) res.setHeader('X-Robots-Tag', 'noindex');
        else res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=600');
        res.status(200).send(page.html);
        return;
      }
    }
    if (!cfg.on) { res.status(404).send(notActive()); return; }
    // She books through her own Square page: her link forwards there. getBookingConfig has already
    // restricted it to Square's hosts, so this can never point anywhere else.
    if (cfg.squareUrl) { res.setHeader('Location', cfg.squareUrl); res.status(302).send(''); return; }
    const hours = await getHours(prov.id);
    if (!hours) { res.status(404).send(notActive()); return; }
    const services = await getServices(prov.id, cfg);
    const openDays = openDayKeys(hours);
    // Card on the page (2026-12-16): the deposit is paid, and/or the card saved, BEFORE the booking is
    // made. Only when her Square can take it; otherwise the page works as before (pay link after).
    let PAY = null;
    if (cfg.cardOnFile || services.some(sv => serviceDeposit(sv, cfg) > 0)) {
      try { const pc = await (await import('../lib/booking-pay.js')).bookingPayConfig(prov.id); if (pc) PAY = Object.assign(pc, { card: !!cfg.cardOnFile, policy: cfg.cardPolicy || '' }); } catch (e) { PAY = null; }
    }
    // Her time zone, so a client somewhere else is told the times are hers (2026-11-20 sweep: a client in
    // another zone saw "10:00 AM" with nothing saying whose 10 o'clock). Only from what her app saved; no
    // Square call here. Unknown = no note, as before.
    let tz = '';
    try { tz = (await providerTz(prov.id, null)) || ''; } catch (e) { tz = ''; }

    const accent = brand.accent;
    const bizName = brand.name || 'Book an appointment';
    const DAY_LABEL = { sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday' };
    const hoursHtml = DAY_KEYS.filter(d => hours[d] && hours[d].open)
      .map(d => `<div><b>${DAY_LABEL[d]}</b> · ${esc(pretty(hours[d].start))} – ${esc(pretty(hours[d].end))}</div>`).join('') || '<div>Hours on request</div>';

    const inner = `
  ${brandRowHtml(Object.assign({}, brand, { name: bizName }))}
  <div id="form">
    <h1>Book an appointment</h1>
    <p class="sub">${cfg.mode === 'instant'
      ? 'Pick a time that works and it’s yours — you’ll get a confirmation by email.'
      : 'Pick a day and time that suits you. ' + esc(bizName) + ' will confirm, or suggest another time if that one’s taken.'}${cfg.note ? ' ' + esc(cfg.note) : ''}</p>
    <div class="err" id="err"></div>
    <div id="who">
    <label for="f-name">Your name</label><input class="f" id="f-name" autocomplete="name">
    <label for="f-email">Email</label><input class="f" id="f-email" type="email" autocomplete="email" inputmode="email">
    <label for="f-phone">Phone${cfg.requirePhone ? '' : ' (optional)'}</label><input class="f" id="f-phone" type="tel" autocomplete="tel" inputmode="tel">
    <label for="f-svc">What for</label>
    <select class="f" id="f-svc" onchange="onSvc();if(!FUP)openAdds();">${services.map(sv => {
      const mins = serviceMins(sv, cfg), dep = serviceDeposit(sv, cfg);
      const bits = [mins + ' min']; if (dep > 0) bits.push('$' + dep + ' deposit');
      return `<option value="${esc(sv.name)}"${followUpOnly(cfg, sv.name) && !services.every(x => followUpOnly(cfg, x.name)) ? ' data-fuonly="1"' : ''}>${esc(sv.name)} \u00b7 ${esc(bits.join(' \u00b7 '))}</option>`;
    }).join('')}</select>
    <div id="svcdesc" class="muted" style="display:none;margin:-8px 0 14px;line-height:1.5;white-space:pre-line;"></div>
    <div id="addline" class="muted" style="display:none;margin:-8px 0 14px;line-height:1.5;"></div>
    </div>
    <div id="addsheet" role="dialog" aria-modal="true" aria-labelledby="addsheet-h" style="display:none;position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.45);align-items:flex-end;justify-content:center;">
      <div class="addcard" style="background:#fff;width:100%;max-width:480px;max-height:85vh;overflow:auto;border-radius:18px 18px 0 0;padding:22px 20px 24px;box-sizing:border-box;">
        <h2 id="addsheet-h" style="margin:0 0 4px;font-size:20px;">Add to your visit?</h2>
        <p class="muted" id="addsheet-sub" style="margin:0 0 14px;line-height:1.5;"></p>
        <div id="addsheet-list"></div>
        <button class="btn" id="addsheet-ok" type="button" style="margin-top:14px;">Continue</button>
        <button class="share" id="addsheet-no" type="button" style="margin-top:10px;">No thanks</button>
      </div>
    </div>
    <div id="depnote" class="muted" style="display:none;margin:-8px 0 14px;"></div>
    <label for="f-date">Day</label><input class="f" id="f-date" type="date">
    <div id="timewrap">
      <label for="f-time">Time</label>
      <div id="tznote" class="muted" style="display:none;margin:-4px 0 10px;line-height:1.5;"></div>
      <div class="slots" id="slots"></div>
      <input class="f" id="f-time" type="time" style="display:none;">
    </div>
    <div class="hours"><div style="margin-bottom:5px;"><b>Hours</b></div>${hoursHtml}</div>
    <label for="f-note">Anything to share before your visit (optional)</label>
    <textarea class="f" id="f-note" placeholder="First time, something you're working on, a question…"></textarea>
    <div id="paybox" style="display:none;">
      <label>Card</label>
      <div id="card-box" style="min-height:56px;"></div>
      <div id="cardmsg" class="muted" style="margin:-4px 0 12px;">Your card goes straight to Square. This page never sees the number.</div>
      ${PAY && PAY.card ? `<label style="display:flex;gap:10px;align-items:flex-start;font-weight:500;font-size:14px;line-height:1.5;color:inherit;margin:0 0 16px;cursor:pointer;"><input type="checkbox" id="f-consent" style="width:20px;height:20px;flex-shrink:0;margin-top:1px;accent-color:var(--accent);"><span>Save my card on file with ${esc(bizName)} through Square.${PAY.policy ? ' ' + esc(PAY.policy) : ''}</span></label>` : ''}
    </div>
    <button class="btn" id="go" type="button">Request this time</button>
    <button class="share" id="fu-skip" type="button" style="display:none;margin-top:12px;">Skip for now, I’ll book my follow-ups later</button>
  </div>
  <button class="share" type="button" onclick="shareBook()">Send this page to a friend</button>
  <div class="foot">Powered by SlickChart · Your details are shared only with ${esc(bizName)}.</div>`;

    const boot = `<script>
var SLUG=${jsStr(slug)}, MODE=${jsStr(cfg.mode)}, BIZ=${jsStr(bizName)}, OPEN=${jsonForScript(openDays)},
    PAY=${jsonForScript(PAY)},
    TZ=${jsStr(tz)}, HORIZON=${cfg.horizonDays}, LEAD=${Math.max(0, parseInt(cfg.leadHours, 10) || 0)}, ACCENT=${jsStr(accent)}, DONEIC='\\u2713';
// name → {mins, deposit}, so the page can say what each one costs in time and money up front.
var SVC=${jsonForScript(services.reduce((m, sv) => { m[sv.name] = { mins: serviceMins(sv, cfg), dep: serviceDeposit(sv, cfg), desc: String(sv.desc || '').slice(0, 600), fu: followUpsFor(cfg, sv.name), adds: addOnsFor(cfg, sv.name) }; return m; }, {}))};
// A friend passes the page on (2026-11-16 feedback: "a friend can share the link to invite another
// person"). The address is the public booking page itself, nothing about the person who booked.
function shareBook(){
  var u=location.origin+'/book/'+encodeURIComponent(SLUG), t='Book with '+BIZ;
  try{ if(navigator.share){ navigator.share({title:t,url:u}).catch(function(){}); return; } }catch(e){}
  var said=function(){ var bs=document.querySelectorAll('.share'); for(var i=0;i<bs.length;i++)bs[i].textContent='Link copied. Paste it in a text to your friend.'; };
  try{ navigator.clipboard.writeText(u).then(said,function(){ prompt('Copy this link for your friend:', u); }); return; }catch(e){}
  prompt('Copy this link for your friend:', u);
}
var DKEY=['sun','mon','tue','wed','thu','fri','sat'];
var picked='', slotsFor='';
function $(id){return document.getElementById(id);}
// Anything that came back over the wire gets escaped before it touches innerHTML.
function eh(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function show(m){var e=$('err');e.textContent=m;e.style.display=m?'block':'none';if(m)window.scrollTo({top:0,behavior:'smooth'});}
function iso(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
// First day she is actually open, so the date field never opens on a day that cannot be booked.
// A day that ends before her notice window does is skipped too (a 12-hour notice at 11am rules out today).
function tooSoon(d){var e=new Date(d);e.setHours(23,59,0,0);return e.getTime()<Date.now()+LEAD*3600000;}
function firstOpen(){var d=new Date();d.setHours(12,0,0,0);for(var i=0;i<=HORIZON;i++){if(OPEN.indexOf(DKEY[d.getDay()])>=0&&!tooSoon(d))return iso(d);d.setDate(d.getDate()+1);}return iso(new Date());}
function firstOpenIn(a,b){var d=new Date(a+'T12:00:00');var end=new Date(b+'T12:00:00');while(d<=end){if(OPEN.indexOf(DKEY[d.getDay()])>=0&&!tooSoon(d))return iso(d);d.setDate(d.getDate()+1);}return a;}
function addDays(v,n){var d=new Date(v+'T12:00:00');d.setDate(d.getDate()+n);return iso(d);}
function nice(v){try{return new Date(v+'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});}catch(e){return v;}}
// Follow-up visits (2026-12-08). After a service with follow-ups is booked, the same form asks for each
// one in turn, limited to the window she set after the visit before it. Each is an ordinary booking.
var FUP=null, DONE=[];
function depNow(){var s=SVC[$('f-svc').value]||{};return (PAY&&s.dep>0)?s.dep:0;}
function money(n){n=Math.round((+n||0)*100)/100;return '$'+(n%1?n.toFixed(2):String(n));}
function btnText(){var d=depNow();if(d)return 'Pay '+money(d)+' deposit and '+(MODE==='instant'?'book':'request');return (MODE==='instant'?'Book this ':'Request this ')+(FUP?'follow-up':'time');}
// CARD ON THE PAGE (2026-12-16). Square's own card box (Web Payments SDK): the number is typed into
// Square's frame and we only ever get a one-time token. Loaded only when this booking needs a card.
function needPay(){return !!(PAY&&(PAY.card||depNow()>0));}
var CARDP=null;
function initCard(){
  if(CARDP)return CARDP;
  CARDP=new Promise(function(ok,bad){
    if(window.Square)return ok();
    var sc=document.createElement('script');
    sc.src=PAY.env==='production'?'https://web.squarecdn.com/v1/square.js':'https://sandbox.web.squarecdn.com/v1/square.js';
    sc.onload=function(){ok();}; sc.onerror=function(){bad(new Error('load'));};
    document.head.appendChild(sc);
  }).then(function(){return window.Square.payments(PAY.appId,PAY.locationId);})
    .then(function(p){return p.card();})
    .then(function(c){return c.attach('#card-box').then(function(){return c;});})
    .catch(function(e){CARDP=null;var m=$('cardmsg');if(m)m.textContent='The card box did not load. Please check your connection and refresh the page.';throw e;});
  return CARDP;
}
function payUI(){var n=needPay();$('paybox').style.display=n?'':'none';if(n)initCard().catch(function(){});$('go').textContent=btnText();}
function fuWin(){return FUP?{a:addDays(FUP.prev,FUP.minW*7),b:addDays(FUP.prev,FUP.maxW*7)}:null;}
// Follow-up-only services are taken out of the main list on load and put back for their follow-up step.
var FUONLY={};
(function(){var o=document.querySelectorAll('#f-svc option[data-fuonly]');for(var i=0;i<o.length;i++){FUONLY[o[i].value]=o[i];o[i].parentNode.removeChild(o[i]);}})();
function followStep(){
  var w=fuWin(), k=FUP.i+1;
  if(FUONLY[FUP.svc]&&!FUONLY[FUP.svc].parentNode)$('f-svc').appendChild(FUONLY[FUP.svc]);
  $('who').style.display='none'; $('fu-skip').style.display='';
  $('f-svc').value=FUP.svc; ADDS=[];
  document.querySelector('#form h1').textContent='Pick your follow-up visit'+(FUP.n>1?(' '+k+' of '+FUP.n):'');
  var wk=FUP.minW===FUP.maxW?(FUP.minW+' week'+(FUP.minW===1?'':'s')):(FUP.minW+' to '+FUP.maxW+' weeks');
  document.querySelector('#form .sub').textContent=(DONE.length===1?(DONE[0].confirmed?'You\u2019re booked for ':'Your request for ')+DONE[0].when+(DONE[0].confirmed?'. ':' is sent. '):'Got it. ')+'Now pick a day between '+nice(w.a)+' and '+nice(w.b)+' ('+wk+' after your visit on '+nice(FUP.prev)+').';
  var el=$('f-date'); el.min=w.a; el.max=w.b; el.value=firstOpenIn(w.a,w.b);
  $('f-note').value=''; $('go').disabled=false; $('go').textContent=btnText();
  onSvc(); window.scrollTo(0,0);
}
function finish(skipped){
  var allOk=DONE.every(function(d){return d.confirmed;});
  var rows=DONE.map(function(d){
    var durl=String(d.depositUrl||''); if(durl.slice(0,8)!=='https://')durl='';
    return '<div style="text-align:left;border-top:1px solid rgba(0,0,0,.08);padding:12px 0;"><b>'+eh(d.when)+'</b><br><span class="muted">'+eh(d.svc)+(d.confirmed?' \u00b7 booked':' \u00b7 waiting for '+eh(BIZ)+' to confirm')+'</span>'
      +(durl?'<p style="font-size:14px;color:#6b5d52;line-height:1.6;margin:10px 0 10px;">'+eh(d.depositLabel||'A deposit is needed to hold this appointment.')+'</p><a class="btn" style="display:block;text-decoration:none;text-align:center;" href="'+eh(durl)+'">Pay the deposit</a>':'')
      +(!durl&&d.paid?'<br><span class="muted">'+eh(d.paid)+'</span>':'')+'</div>';
  }).join('');
  var one=DONE.length===1, d0=DONE[0];
  var msg=one
    ? (d0.confirmed?'Your appointment is set for <b>'+eh(d0.when)+'</b>. Check your email for the details.'
        :eh(BIZ)+' will confirm <b>'+eh(d0.when)+'</b>, or suggest another time if that one\u2019s taken. Watch your email.')
    : (allOk?'All your visits are set. Check your email for the details.':eh(BIZ)+' will confirm each visit, or suggest another time if one is taken. Watch your email.');
  var later=skipped?'<p style="margin-top:14px;">You can book your follow-up visits any time on this same page.</p>':'';
  var dep='';
  if(one){var durl=String(d0.depositUrl||''); if(durl.slice(0,8)!=='https://')durl='';
    dep=durl?('<div style="margin-top:20px;"><p style="font-size:14px;color:#6b5d52;line-height:1.6;margin-bottom:12px;">'+eh(d0.depositLabel||'A deposit is needed to hold this appointment.')+'</p><a class="btn" style="display:block;text-decoration:none;text-align:center;" href="'+eh(durl)+'">Pay the deposit</a></div>'):'';
    if(!durl&&d0.paid)dep+='<p id="paidline" style="margin-top:14px;">'+eh(d0.paid)+'</p>';}
  var cl='';DONE.forEach(function(d){if(d.cardLine)cl=d.cardLine;});
  var cardHtml=cl?'<p id="cardline" style="margin-top:14px;">'+eh(cl)+'</p>':'';
  document.querySelector('.wrap').innerHTML='<div class="done"><div class="ic">'+DONEIC+'</div><h2>'
    +(allOk?'You\u2019re booked':'Request sent')+'</h2><p>'+msg+'</p>'+(one?dep:'<div style="margin-top:16px;">'+rows+'</div>')+cardHtml+later
    +'<button class="share" type="button" onclick="shareBook()" style="margin-top:22px;">Know someone who would love '+eh(BIZ)+'? Send them this page</button></div>';
  window.scrollTo(0,0);
}
function leadText(){if(!LEAD)return '';var n=(LEAD>=24&&LEAD%24===0)?(LEAD/24)+(LEAD===24?' day':' days'):LEAD+(LEAD===1?' hour':' hours');return 'Appointments need '+n+' of notice.';}
// Only when the visitor's clock reads differently from hers right now: then say whose time it is.
function tzNote(){
  var el=$('tznote'); if(!el||!TZ)return;
  try{
    var o={month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',hour12:false};
    var now=new Date(), mine=now.toLocaleString('en-US',o), hers=now.toLocaleString('en-US',Object.assign({timeZone:TZ},o));
    if(mine===hers)return;
    var nm='';
    try{nm=(new Intl.DateTimeFormat('en-US',{timeZone:TZ,timeZoneName:'longGeneric'}).formatToParts(now).filter(function(p){return p.type==='timeZoneName';})[0]||{}).value||'';}catch(e){}
    if(!nm){try{nm=(new Intl.DateTimeFormat('en-US',{timeZone:TZ,timeZoneName:'long'}).formatToParts(now).filter(function(p){return p.type==='timeZoneName';})[0]||{}).value||'';}catch(e){}}
    var at=now.toLocaleTimeString('en-US',{timeZone:TZ,hour:'numeric',minute:'2-digit'});
    var who=(BIZ&&BIZ!=='Book an appointment')?(', '+BIZ+'\\u2019s time zone'):'';
    el.textContent='Times are in '+(nm||TZ.replace(/_/g,' '))+who+'. It\\u2019s '+at+' there now.';
    el.style.display='';
  }catch(e){}
}
function setupDate(){
  tzNote();
  var el=$('f-date'); var t=new Date(); t.setHours(12,0,0,0);
  el.min=iso(t); var max=new Date(t); max.setDate(max.getDate()+HORIZON); el.max=iso(max);
  el.value=firstOpen(); el.addEventListener('change',onDate); onDate();
}
// Add-ons (2026-12-15, Christa: add-on pop-ups for each treatment). When a service with add-ons is picked,
// a sheet asks "Add to your visit?". Picks make the visit longer (open times change) and go with the booking.
var ADDS=[], ASKED={}, AFTER=null;
function money(n){n=+n||0;return '$'+(Math.round(n*100)%100?n.toFixed(2):String(Math.round(n)));}
function addMins(){var s=SVC[$('f-svc').value]||{},t=0;(s.adds||[]).forEach(function(a){if(ADDS.indexOf(a.name)>=0)t+=(+a.mins||0);});return t;}
function addLine(){
  var el=$('addline'),s=SVC[$('f-svc').value]||{},list=s.adds||[];
  if(!el)return;
  if(!list.length||FUP){el.style.display='none';return;}
  var got=list.filter(function(a){return ADDS.indexOf(a.name)>=0;});
  el.innerHTML=(got.length?'Added: '+eh(got.map(function(a){return a.name;}).join(', '))+'. ':'')+'<a href="#" id="addline-a" style="color:inherit;font-weight:600;">'+(got.length?'Change add-ons':'See add-ons for this visit')+'</a>';
  el.style.display='';
  $('addline-a').onclick=function(e){e.preventDefault();openAdds();};
}
function openAdds(after){
  var s=SVC[$('f-svc').value]||{},list=s.adds||[];
  if(!list.length){if(after)after();return;}
  ASKED[$('f-svc').value]=1; AFTER=after||null;
  $('addsheet-sub').textContent='Optional extras for your '+$('f-svc').value+'.';
  $('addsheet-list').innerHTML=list.map(function(a,i){
    var bits=[];if(a.price>0)bits.push('+'+money(a.price));bits.push(a.mins>0?('+'+a.mins+' min'):'no extra time');
    return '<label class="addrow" style="display:flex;gap:12px;align-items:center;padding:12px 4px;border-top:1px solid rgba(0,0,0,.08);cursor:pointer;font-size:16px;margin:0;">'
      +'<input type="checkbox" data-i="'+i+'"'+(ADDS.indexOf(a.name)>=0?' checked':'')+' style="width:22px;height:22px;flex-shrink:0;">'
      +'<span style="flex:1;min-width:0;">'+eh(a.name)+'<br><span class="muted" style="font-size:14px;">'+eh(bits.join(' \u00b7 '))+'</span></span></label>';
  }).join('');
  var sh=$('addsheet');sh.style.display='flex';
  setTimeout(function(){var c=sh.querySelector('input');if(c)c.focus();},50);
}
function closeAdds(keep){
  var s=SVC[$('f-svc').value]||{},list=s.adds||[],before=addMins();
  if(keep){ADDS=[];Array.prototype.forEach.call($('addsheet-list').querySelectorAll('input:checked'),function(c){var a=list[+c.getAttribute('data-i')];if(a)ADDS.push(a.name);});}
  else ADDS=[];
  $('addsheet').style.display='none';
  addLine();
  var a=AFTER;AFTER=null;
  if(addMins()!==before&&MODE==='instant'){var was=picked;onDate();if(a)AFTER_SLOTS={want:was,go:a};return;}
  if(a)a();
}
var AFTER_SLOTS=null;
$('addsheet-ok').addEventListener('click',function(){closeAdds(true);});
$('addsheet-no').addEventListener('click',function(){closeAdds(false);});
$('addsheet').addEventListener('click',function(e){if(e.target===$('addsheet'))closeAdds(true);});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&$('addsheet').style.display==='flex')closeAdds(true);});
// A different service can be a different length, so the open times change with it.
function onSvc(){
  ADDS=[]; addLine();
  var s=SVC[$('f-svc').value]||{};
  var ds=$('svcdesc'); if(ds){ ds.textContent=s.desc||''; ds.style.display=s.desc?'':'none'; }
  var d=$('depnote');
  if(d){ d.style.display=(s.dep>0)?'':'none';
    if(s.dep>0)d.textContent=PAY?('This one needs a '+money(s.dep)+' deposit, paid with your card to hold your time.'+(MODE==='instant'?'':' If '+BIZ+' can\\u2019t fit you in, it is refunded.')):('This one needs a $'+s.dep+' deposit. You\\u2019ll get a link to pay it as soon as you book.'); }
  payUI();
  onDate();
}
function onDate(){
  var v=$('f-date').value; picked='';
  var d=v?new Date(v+'T12:00:00'):null;
  if(!d||isNaN(d)||OPEN.indexOf(DKEY[d.getDay()])<0){ $('slots').innerHTML='<div class="muted">They\\u2019re closed that day \\u2014 please pick another.</div>'; $('f-time').style.display='none'; return; }
  var fw=fuWin(); if(fw&&(v<fw.a||v>fw.b)){ $('slots').innerHTML='<div class="muted">Please pick a day between '+nice(fw.a)+' and '+nice(fw.b)+'.</div>'; $('f-time').style.display='none'; return; }
  if(tooSoon(d)){ $('slots').innerHTML='<div class="muted">That day is too soon. '+leadText()+' Please pick a later day.</div>'; $('f-time').style.display='none'; return; }
  if(MODE==='instant')loadSlots(v); else freeTime();
}
// Request mode: any time inside her hours, she decides.
function freeTime(){ var lt=leadText(); $('slots').innerHTML=lt?'<div class="muted">'+lt+'</div>':''; var t=$('f-time'); t.style.display=''; }
function loadSlots(v){
  slotsFor=v+'|'+$('f-svc').value+'|'+ADDS.join('|');
  $('f-time').style.display='none';
  $('slots').innerHTML='<div class="muted">Finding open times\\u2026</div>';
  fetch('/api/book-slots?slug='+encodeURIComponent(SLUG)+'&date='+encodeURIComponent(v)+'&service='+encodeURIComponent($('f-svc').value)+(ADDS.length?'&adds='+encodeURIComponent(ADDS.join('|')):''))
    .then(function(r){if(!r.ok)throw new Error('slots '+r.status);return r.json();}).then(function(j){
      if(slotsFor!==v+'|'+$('f-svc').value+'|'+ADDS.join('|'))return;   // a later day or service was picked while this was in flight
      // The server could not see the whole calendar, so it will not promise a slot is free.
      // Fall back to asking, rather than offering a time that might already be taken.
      if(j&&j.unknown){ askInstead(); return; }
      var s=(j&&j.slots)||[];
      var aw=AFTER_SLOTS; AFTER_SLOTS=null;
      if(!s.length){ $('slots').innerHTML='<div class="muted">Nothing open that day \\u2014 try another.</div>'; if(aw)show('With your add-ons the visit is longer, and that day has no time left. Please pick another day.'); return; }
      $('slots').innerHTML=s.map(function(t){return '<button type="button" class="slot" aria-pressed="false" data-t="'+t.replace(/"/g,'')+'">'+t+'</button>';}).join('');
      Array.prototype.forEach.call($('slots').querySelectorAll('.slot'),function(b){
        b.addEventListener('click',function(){
          picked=b.getAttribute('data-t');
          Array.prototype.forEach.call($('slots').querySelectorAll('.slot'),function(x){x.setAttribute('aria-pressed',x===b?'true':'false');});
        });
      });
      // The time they had picked still fits with the add-ons: keep it and carry on booking.
      if(aw&&aw.want&&s.indexOf(aw.want)>=0){ var bt=$('slots').querySelector('.slot[data-t="'+aw.want.replace(/"/g,'')+'"]'); if(bt)bt.click(); aw.go(); }
      else if(aw&&aw.want){ show('With your add-ons the visit is longer, so that time no longer fits. Please pick another time.'); }
    }).catch(function(){ if(slotsFor===v+'|'+$('f-svc').value+'|'+ADDS.join('|')){AFTER_SLOTS=null;askInstead();} });
}
// The open times could not be read (offline, or the server failed). Never say "nothing open":
// she would lose the booking. Let them ask for a time inside her hours instead, and she confirms.
function askInstead(){ MODE='request'; $('go').textContent=btnText(); freeTime(); }
function timeValue(){
  if(MODE==='instant')return picked;
  var v=$('f-time').value; if(!v)return '';
  var p=v.split(':'),h=parseInt(p[0],10),mi=p[1]; var ap=h<12?'AM':'PM',hh=h%12; if(hh===0)hh=12;
  return hh+':'+mi+' '+ap;
}
$('go').addEventListener('click',function(){
  // The pop-up shows once per service before booking, if they have not seen it yet.
  var sv0=SVC[$('f-svc').value]||{};
  if(!FUP&&sv0.adds&&sv0.adds.length&&!ASKED[$('f-svc').value]){ openAdds(function(){ $('go').click(); }); return; }
  show('');
  var name=$('f-name').value.trim(), email=$('f-email').value.trim(), phone=$('f-phone').value.trim();
  if(!name)return show('Please add your name.');
  if(!email||email.indexOf('@')<0)return show('Please add a valid email.');
  ${cfg.requirePhone ? "if(!phone)return show('Please add a phone number.');" : ''}
  var t=timeValue();
  if(!$('f-date').value||!t)return show(MODE==='instant'?'Please pick a time.':'Please pick a day and time.');
  var cons=$('f-consent');
  if(needPay()&&PAY.card&&cons&&!cons.checked)return show('Please tick the box to save your card on file.');
  var b=$('go'); b.disabled=true; b.textContent=needPay()?'Checking your card\\u2026':'Sending\\u2026';
  if(!needPay())return send(name,email,phone,t,null);
  var dep=depNow(), parts=name.split(/\\s+/);
  var vd={intent:dep>0?(PAY.card?'CHARGE_AND_STORE':'CHARGE'):'STORE',customerInitiated:true,sellerKeyedIn:false,
    billingContact:{givenName:parts[0]||'',familyName:parts.slice(1).join(' '),email:email,phone:phone}};
  if(dep>0){vd.amount=(Math.round(dep*100)/100).toFixed(2);vd.currencyCode=PAY.currency||'USD';}
  initCard().then(function(c){return c.tokenize(vd);}).then(function(r){
    if(!r||r.status!=='OK'||!r.token){
      var m=(r&&r.errors&&r.errors[0]&&r.errors[0].message)||'Please check your card details.';
      b.disabled=false; b.textContent=btnText(); return show(m);
    }
    var cd=(r.details&&r.details.card)||{};
    send(name,email,phone,t,{token:r.token,info:{last4:cd.last4||'',expMonth:cd.expMonth||0,expYear:cd.expYear||0}});
  },function(){ b.disabled=false; b.textContent=btnText(); show('Your card could not be checked. Please try again.'); });
});
function send(name,email,phone,t,card){
  var b=$('go'); b.textContent=card&&depNow()?'Paying\\u2026':'Sending\\u2026';
  var svcNow=$('f-svc').value, dayNow=$('f-date').value, note=$('f-note').value.trim();
  if(FUP)note=('Follow-up '+(FUP.i+1)+' of '+FUP.n+' after '+FUP.first+' on '+nice(FUP.start)+'.'+(note?' '+note:''));
  var cons=$('f-consent');
  fetch('/api/book-request',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({slug:SLUG,name:name,email:email,phone:phone,service:svcNow,
      date:dayNow,time:t,note:note,adds:FUP?[]:ADDS.slice(),
      cardToken:card?card.token:undefined,cardInfo:card?card.info:undefined,cardConsent:!!(cons&&cons.checked)})})
    .then(function(r){return r.json().then(function(j){return {ok:r.ok,j:j||{}};},function(){return {ok:false,j:{}};});})
    .then(function(x){
      if(!x.ok||!x.j.ok){
        b.disabled=false; b.textContent=btnText();
        if(x.j&&x.j.code==='taken'&&MODE==='instant'){ show(x.j.error); loadSlots($('f-date').value); return; }
        return show((x.j&&x.j.error)||'Something went wrong. Please try again.');
      }
      DONE.push({when:x.j.when,confirmed:!!x.j.confirmed,depositUrl:x.j.depositUrl,depositLabel:x.j.depositLabel,paid:x.j.depositPaid>0?x.j.depositLabel:'',cardLine:x.j.cardLine||'',svc:svcNow+(!FUP&&ADDS.length?' + '+ADDS.join(', '):'')});
      var sv=SVC[svcNow]||{};
      if(!FUP&&sv.fu&&SVC[sv.fu.svc])FUP={svc:sv.fu.svc,n:sv.fu.n,minW:sv.fu.minW,maxW:sv.fu.maxW,i:0,prev:dayNow,start:dayNow,first:svcNow};
      else if(FUP){FUP.i++;FUP.prev=dayNow;}
      if(FUP&&FUP.i<FUP.n)return followStep();
      finish(false);
    })
    .catch(function(){ b.disabled=false; b.textContent=btnText(); show('Couldn\\u2019t reach the server. Please try again.'); });
}
if(MODE==='instant')$('go').textContent='Book this time';
$('fu-skip').addEventListener('click',function(){ finish(true); });
// A Book button on one service of her page opens the form on that service.
try{var _ps=new URLSearchParams(location.search).get('svc');if(_ps){var _so=$('f-svc').options;for(var _i=0;_i<_so.length;_i++){if(_so[_i].value===_ps){$('f-svc').value=_ps;break;}}}}catch(e){}
setupDate();
onSvc();
</script>`;

    res.status(200).send(shell(inner + boot, {
      accent, vars: brandVars(brand), title: 'Book with ' + bizName,
      ogDesc: (cfg.mode === 'instant' ? 'Pick a time and book instantly.' : 'Request an appointment.') + ' ' + bizName
    }));
  } catch (e) {
    console.error('[book-page] failed:', e && e.stack || e);
    res.status(500).send(notActive());
  }
}

