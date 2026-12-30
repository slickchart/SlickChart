// 2026-12-30 Jaimie: fill-in practitioner records on the chart (skin analysis, treatment record,
// incident report; lash & brow record), checkboxes / pick-one / 0-3 scales, dated per visit, and
// "Start from last visit" copies the earlier record without changing it.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const eng=process.env.SC_ENGINE==='webkit'?pw.webkit:pw.chromium;
const b=await eng.launch(process.env.SC_ENGINE==='webkit'?{}:{executablePath:'/opt/pw-browsers/chromium'});
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
for(const width of [390,1280]){
  const p=await (await b.newContext({viewport:{width,height:900}})).newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
  await p.goto('http://localhost:8899/slickchart.html');await p.waitForTimeout(2500);
  const r=await p.evaluate(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));const o={};
    try{document.getElementById('login-screen').remove();}catch(e){}
    selectedProfessions=['esty','lash'];applyProfessionConfig();
    o.have=['skinAnalysis','treatmentLog','incidentReport','lbServiceRecord'].filter(k=>noteTemplates[k]);
    Object.keys(CL).forEach(k=>delete CL[k]);CL.p1={id:'p1',name:'Pia Ross'};sessionSummaries.p1=[];delete providerNoteDrafts.p1;
    activeNoteTemplate='skinAnalysis';nav('write-note','p1');await w(300);
    o.noCopy=!document.body.innerText.includes('Start from last visit');
    const btn=(sec,txt)=>[...document.querySelectorAll('[data-wn-struct="'+sec+'"] button')].find(b=>b.textContent.trim()===txt||b.getAttribute('aria-label')===txt);
    btn('sa1','Intake reviewed').click();await w(30);btn('sa1','Before photos taken').click();await w(30);
    btn('sa2','III').click();await w(30);btn('sa2','IV').click();await w(30);
    btn('sa5','Dehydration 2').click();await w(30);btn('sa5','Oil production 1').click();await w(30);btn('sa5','Oil production 1').click();await w(30);btn('sa5','Pigmentation · PIH, melasma, sun 3').click();await w(30);
    document.getElementById('wn-sec-sa8').value='Glycolic 30%, 1 layer';
    o.pressed=btn('sa2','IV').getAttribute('aria-pressed');
    _snapshotWriteNoteNow('p1');await w(50);
    o.vals=['sa1','sa2','sa5','sa8'].map(k=>providerNoteDrafts.p1.sections[k]);
    o.ovf=document.getElementById('S').scrollWidth>document.getElementById('S').clientWidth+1;
    // reload screen: state reads back
    nav('write-note','p1');await w(200);o.readBack=btn('sa2','IV').getAttribute('aria-pressed')+','+btn('sa5','Dehydration 2').getAttribute('aria-pressed');
    const res=_commitWriteNote?_commitWriteNote('p1'):null;await w(100);
    o.saved=(sessionSummaries.p1[0]&&sessionSummaries.p1[0].providerNotes)||null;
    // next visit
    delete providerNoteDrafts.p1;providerNoteDrafts.p1={date:'2027-01-20',ts:Date.now()};
    nav('write-note','p1');await w(200);
    const cb=[...document.querySelectorAll('button')].find(b=>/Start from last visit/.test(b.textContent));o.copyBtn=!!cb;
    cb&&cb.click();await w(300);
    o.copied=['sa2','sa5','sa8'].map(k=>(document.getElementById('wn-sec-'+k)||{}).value);
    btn('sa2','V').click();await w(30);_snapshotWriteNoteNow('p1');
    o.oldStill=sessionSummaries.p1.find(h=>h.providerNotes).providerNotes.sections.find(x=>x.label==='Fitzpatrick').text;
    o.btnGone=!document.body.innerText.includes('Start from last visit');
    activeNoteTemplate='incidentReport';delete providerNoteDrafts.p1;nav('write-note','p1');await w(200);
    o.incident=!!document.querySelector('[data-wn-struct="ir3"]')&&!!document.querySelector('[data-wn-struct="ir6"]');
    activeNoteTemplate='lbServiceRecord';nav('write-note','p1');await w(200);
    o.lb=!!document.querySelector('[data-wn-struct="lsr1"]');
    selectedProfessions=['hair'];applyProfessionConfig();
    o.hairNo=!noteTemplates.skinAnalysis&&!noteTemplates.lbServiceRecord;
    return o;});
  ok(r.have.length===4, width+': the four records are note formats for an esthetician + lash artist ('+r.have+')');
  ok(r.noCopy, width+': no "Start from last visit" when there is no earlier record');
  ok(r.vals[0]==='Intake reviewed; Before photos taken', width+': checkboxes save as text: '+r.vals[0]);
  ok(r.vals[1]==='IV'&&r.pressed==='true', width+': pick-one keeps one: '+r.vals[1]);
  ok(r.vals[2]==='Dehydration 2; Pigmentation · PIH, melasma, sun 3', width+': 0-3 scale saves and a second tap clears: '+r.vals[2]);
  ok(r.vals[3]==='Glycolic 30%, 1 layer', width+': free text still saves');
  ok(r.readBack==='true,true', width+': reopening shows what was picked');
  ok(r.saved&&r.saved.format==='Skin analysis & treatment plan'&&r.saved.sections.some(x=>x.label==='Assessment'&&/Dehydration 2/.test(x.text)), width+': saved on the dated visit');
  ok(r.copyBtn&&r.copied[0]==='IV'&&/Dehydration 2/.test(r.copied[1])&&r.copied[2]==='Glycolic 30%, 1 layer', width+': Start from last visit copies the record: '+r.copied.join(' | '));
  ok(r.oldStill==='IV'&&r.btnGone, width+': changing today leaves the earlier visit as it was');
  ok(r.incident&&r.lb, width+': incident report and lash & brow record have their tick boxes');
  ok(r.hairNo, width+': not offered to a hair stylist');
  ok(!r.ovf, width+': no sideways overflow');
  ok(!errs.length, width+': no page errors '+errs.join('|'));
}
await b.close();console.log(fail?fail+' FAILED':'ALL PASS');process.exit(fail?1:0);
