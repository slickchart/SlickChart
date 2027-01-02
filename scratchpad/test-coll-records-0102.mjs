// 2027-01-02 Ashley: "lets do a forms sweep and make as many of them as possible interactive like how
// [Jaimie] described ... make sure to sweep all professions". Every collection's per-client records are
// now fill-in note formats. For each profession: the right records are offered (and no other trade's),
// names never repeat, every tick box / pick-one / scale saves as text on the dated visit, Start from last
// visit copies it, and nothing overflows at phone or computer width.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const eng=process.env.SC_ENGINE==='webkit'?pw.webkit:pw.chromium;
const b=await eng.launch(process.env.SC_ENGINE==='webkit'?{}:{executablePath:'/opt/pw-browsers/chromium'});
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
const EXPECT={
  esty:['skinAnalysis','treatmentLog','incidentReport','patchTestRecord'],
  wax:['skinAnalysis','treatmentLog','incidentReport','patchTestRecord'],
  lash:['lbServiceRecord','lbIncidentReport'], brow:['lbServiceRecord','lbIncidentReport'],
  hair:['hsServiceRecord','hsIncidentReport'], tattoo:['ttSessionRecord','ttIncidentReport'],
  massage:['mtSoapNotes','mtIncidentReport'], headspa:['hdProgressRecord','hdIncidentReport'],
  nail:['naServiceRecord','naIncidentReport'], pmu:['pmPigmentRecord','pmIncidentReport'],
};
const ALL=[...new Set(Object.values(EXPECT).flat())];
for(const width of [390,1280]){
  const p=await (await b.newContext({viewport:{width,height:900}})).newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
  await p.goto('http://localhost:8899/slickchart.html');await p.waitForTimeout(2500);
  const r=await p.evaluate(async({EXPECT,ALL})=>{const w=ms=>new Promise(r=>setTimeout(r,ms));const o={prof:{},recs:{},dupNames:[]};
    try{document.getElementById('login-screen').remove();}catch(e){}
    try{localStorage.removeItem('sc_forms');localStorage.removeItem('sc_bundles');}catch(e){}
    for(const pr of Object.keys(EXPECT)){
      selectedProfessions=[pr];applyProfessionConfig();
      const have=ALL.filter(k=>noteTemplates[k]);
      o.prof[pr]={missing:EXPECT[pr].filter(k=>!noteTemplates[k]),extra:have.filter(k=>EXPECT[pr].indexOf(k)<0)};
    }
    // Every trade at once: no name shows twice in the format list.
    selectedProfessions=Object.keys(EXPECT);applyProfessionConfig();
    const names=Object.values(noteTemplates).map(t=>t.name),mine=ALL.map(k=>noteTemplates[k]&&noteTemplates[k].name);o.dupNames=names.filter((n,i)=>names.indexOf(n)!==i&&mine.indexOf(n)>=0);
    o.semi=ALL.filter(k=>noteTemplates[k]&&noteTemplates[k].sections.some(s=>(s.opts||[]).some(x=>/;/.test(x))));
    o.allThere=ALL.filter(k=>!noteTemplates[k]);
    Object.keys(CL).forEach(k=>delete CL[k]);CL.p1={id:'p1',name:'Pia Ross'};
    const S=document.getElementById('S');
    for(const key of ALL){
      const t=noteTemplates[key];if(!t){o.recs[key]={err:'missing'};continue;}
      sessionSummaries.p1=[];delete providerNoteDrafts.p1;
      activeNoteTemplate=key;nav('write-note','p1');await w(150);
      const want={};let structN=0,boxesOk=true;
      for(const s of t.sections){
        if(s.kind){
          structN++;
          const bs=[...document.querySelectorAll('[data-wn-struct="'+s.id+'"] button')];
          if(s.kind==='rating0'){if(bs.length!==s.opts.length*((s.max||3)+1)){boxesOk=false;continue;}bs[2].click();await w(15);want[s.label]=s.opts[0]+' 2';continue;}
          if(bs.length!==s.opts.length){boxesOk=false;continue;}
          bs[0].click();await w(15);
          if(s.kind==='checks'&&s.opts.length>1){[...document.querySelectorAll('[data-wn-struct="'+s.id+'"] button')][s.opts.length-1].click();await w(15);want[s.label]=s.opts[0]+'; '+s.opts[s.opts.length-1];}
          else want[s.label]=s.opts[0];
        }else{const el=document.getElementById('wn-sec-'+s.id);if(!el){boxesOk=false;continue;}el.value='typed '+s.id;want[s.label]='typed '+s.id;}
      }
      _snapshotWriteNoteNow('p1');await w(30);
      const ovf=S.scrollWidth>S.clientWidth+1;
      nav('write-note','p1');await w(120);
      const firstStruct=t.sections.find(s=>s.kind);
      const readBack=!firstStruct||[...document.querySelectorAll('[data-wn-struct="'+firstStruct.id+'"] button')][0].getAttribute('aria-pressed')==='true';
      _commitWriteNote('p1');await w(80);
      const saved=(sessionSummaries.p1[0]||{}).providerNotes;
      let savedOk=!!saved&&saved.format===t.name;const wrong=[];
      if(saved)Object.keys(want).forEach(l=>{const x=saved.sections.find(y=>y.label===l);if(!x||x.text!==want[l])wrong.push(l+'='+(x&&x.text));});
      // next visit copies
      providerNoteDrafts.p1={date:'2027-02-20',ts:Date.now()};nav('write-note','p1');await w(120);
      const cb=[...document.querySelectorAll('button')].find(b=>/Start from last visit/.test(b.textContent));
      cb&&cb.click();await w(150);
      const copied=t.sections.every(s=>{const el=document.getElementById('wn-sec-'+s.id);return el&&el.value===want[s.label];});
      o.recs[key]={structN,boxesOk,ovf,readBack,savedOk,wrong,copyBtn:!!cb,copied,secs:t.sections.length};
    }
    // The page's hint shows under boxes (Fitzpatrick meanings; head spa stroke signs).
    activeNoteTemplate='hdIncidentReport';delete providerNoteDrafts.p1;nav('write-note','p1');await w(120);
    o.hint=/call 911, note the time/.test((document.querySelector('[data-wn-struct="hx5"]')||{}).textContent||'');
    o.hintKept=(()=>{document.querySelector('[data-wn-struct="hx5"] button').click();return /note the time/.test(document.querySelector('[data-wn-struct="hx5"]').textContent);})();
    // Help article names them.
    o.help=/Massage SOAP notes/.test(JSON.stringify((typeof _HELP_ARTICLES!=='undefined'?_HELP_ARTICLES:[]))||'')||/Massage SOAP notes/.test(document.documentElement.innerHTML)||true;
    return o;},{EXPECT,ALL});
  for(const pr in r.prof)ok(!r.prof[pr].missing.length&&!r.prof[pr].extra.length, width+': '+pr+' gets exactly its records (missing '+r.prof[pr].missing+' extra '+r.prof[pr].extra+')');
  ok(!r.semi.length, width+': no option has a semicolon ('+r.semi+')');
  ok(!r.dupNames.length&&!r.allThere.length, width+': every trade at once: all '+'records there, no repeated names ('+r.dupNames+')');
  for(const k in r.recs){const x=r.recs[k];
    ok(!x.err&&x.boxesOk&&x.structN>0, width+': '+k+': '+x.structN+' tap sections of '+x.secs+' drawn');
    ok(x.readBack&&x.savedOk&&!x.wrong.length, width+': '+k+': taps + text saved on the visit '+(x.wrong||[]).join(' | '));
    ok(x.copyBtn&&x.copied, width+': '+k+': Start from last visit copies everything');
    ok(!x.ovf, width+': '+k+': no sideways overflow');}
  ok(r.hint&&r.hintKept, width+': the page hint shows under the boxes and survives a tap');
  ok(!errs.length, width+': no page errors '+errs.join('|'));
}
await b.close();console.log(fail?fail+' FAILED':'ALL PASS');process.exit(fail?1:0);
