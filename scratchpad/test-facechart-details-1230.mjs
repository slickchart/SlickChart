// 2026-12-30 Jaimie: face chart marks record treatment details (units, depth/setting, formula, passes),
// with an injector's total, carried into the note line, the saved visit and "Start from last visit".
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
    Object.keys(CL).forEach(k=>delete CL[k]);CL.f1={id:'f1',name:'Fay Ito'};sessionSummaries.f1=[];
    providerNoteDrafts.f1={date:'2026-12-30',ts:Date.now()};
    _openFaceChart('f1');await w(200);
    o.types=['Injection point','Microneedling','Peel applied'].every(t=>document.getElementById('fc-body').innerText.includes(t));
    _fcSetType('inject');
    _fcDraft.marks.push({x:.4,y:.25,type:'inject',area:'Forehead',note:''},{x:.6,y:.25,type:'inject',area:'Forehead',note:''},{x:.5,y:.55,type:'acne',area:'Left cheek',note:''});_fcRender();await w(100);
    o.dtBoxes=document.querySelectorAll('[data-fc-dt]').length;   // open by default for the two injection marks only
    o.addBtn=[...document.querySelectorAll('#fc-body button')].some(b=>/Treatment details/.test(b.textContent));
    const box=i=>document.querySelectorAll('[data-fc-dt="'+i+'"] input');
    const set=(el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));};
    set(box(0)[0],'Botox');set(box(0)[1],'4 units');set(box(1)[0],'Botox');set(box(1)[1],'6');
    _fcRender();await w(50);
    o.total=document.getElementById('fc-body').innerText.match(/Total:\s*(\d+) units/);o.total=o.total&&o.total[1];
    o.ovf=(()=>{const c=document.querySelector('#face-chart-ov > div');return c.scrollWidth>c.clientWidth+1;})();
    _faceChartSave();await w(100);
    const fc=providerNoteDrafts.f1.faceChart;o.saved=fc&&fc.marks.map(m=>m.dt?m.dt.prod+'/'+m.dt.amt:'-').join(',');
    o.noOpenFlag=fc&&fc.marks.every(m=>!('_dtOpen' in m));
    o.line=_faceChartText(fc.marks);
    o.block=(()=>{const d=document.createElement('div');d.innerHTML=_faceChartBlock({faceChart:fc});return d.innerText;})();
    sessionSummaries.f1=[{date:'2026-12-01',faceChart:JSON.parse(JSON.stringify(fc))}];
    providerNoteDrafts.f1={date:'2026-12-30',ts:Date.now()};
    _openFaceChart('f1');await w(100);_fcCopyLast();await w(50);
    o.carried=_fcDraft.marks[0].dt&&_fcDraft.marks[0].dt.amt;
    _fcDraft.marks[0].dt.amt='5 units';
    o.oldKept=sessionSummaries.f1[0].faceChart.marks[0].dt.amt;
    _fcClose();
    // photo markup
    const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    capturedPhotos.f1=[{url:png,ts:111,phase:'before',angle:'Front'}];
    const photoBefore=JSON.stringify(capturedPhotos.f1);
    providerNoteDrafts.f1={date:'2026-12-30',ts:Date.now()};
    _openFaceChart('f1');await w(100);
    const usebtn=[...document.querySelectorAll('#fc-body button')].find(b=>/Use a photo/.test(b.textContent));o.useBtn=!!usebtn;usebtn.click();await w(100);
    o.thumbs=document.querySelectorAll('[data-fc-photo]').length;o.newBtn=!!document.querySelector('#fc-body input[type=file]');
    document.querySelector('[data-fc-photo]').click();await w(100);
    o.img=!!document.querySelector('#fc-svg image');o.drawingGone=!document.querySelector('#fc-svg ellipse');
    const svg=document.getElementById('fc-svg');const rc=svg.getBoundingClientRect();
    svg.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:rc.left+rc.width/2,clientY:rc.top+rc.height/2}));await w(80);
    o.markArea=_fcDraft.marks[0]&&_fcDraft.marks[0].area;
    _fcDraft.marks[0].area='Under eye';_faceChartSave();await w(80);
    const fc2=providerNoteDrafts.f1.faceChart;o.bg=fc2.bg&&fc2.bg.k;o.photoSame=JSON.stringify(capturedPhotos.f1)===photoBefore;
    o.field=!!document.createElement('div');
    o.blockImg=(()=>{const d=document.createElement('div');d.innerHTML=_faceChartBlock({faceChart:fc2});return !!d.querySelector('image');})();
    o.draftSmall=JSON.stringify(fc2).length<400;
    _openFaceChart('f1');await w(80);o.reopenImg=!!document.querySelector('#fc-svg image');
    [...document.querySelectorAll('#fc-body button')].find(b=>/Use the face drawing/.test(b.textContent)).click();await w(80);
    o.backToDrawing=!!document.querySelector('#fc-svg ellipse')&&!document.querySelector('#fc-svg image');
    _fcClose();
    return o;});
  ok(r.types, width+': Injection point, Microneedling and Peel applied are mark types');
  ok(r.dtBoxes===2&&r.addBtn, width+': details open on treatment marks, "+ Treatment details" on the others');
  ok(r.total==='10', width+': injector total adds the units (got '+r.total+')');
  ok(r.saved==='Botox/4 units,Botox/6,-'&&r.noOpenFlag, width+': details saved on each mark ('+r.saved+')');
  ok(/Forehead, Injection point \[Botox, 4 units\]/.test(r.line)&&/Total 10 units/.test(r.line), width+': note line carries the details: '+r.line);
  ok(/Botox, 4 units/.test(r.block)&&/Total:\s*10 units/.test(r.block), width+': saved visit shows details and total');
  ok(r.carried==='4 units'&&r.oldKept==='4 units', width+': Start from last visit brings details forward and leaves the old visit as it was');
  ok(!r.ovf, width+': no sideways overflow in the chart');
  ok(r.useBtn&&r.thumbs===1&&r.newBtn, width+': Use a photo shows her photos and a New photo button');
  ok(r.img&&r.drawingGone, width+': the chart sits on the photo');
  ok(r.markArea==='', width+': a mark on a photo leaves the area for her to name');
  ok(r.bg==='ts:111'&&r.photoSame, width+': the chart remembers the photo and the photo itself is unchanged');
  ok(r.blockImg&&r.draftSmall, width+': saved visit shows the photo with marks, and the note keeps only a reference');
  ok(r.reopenImg&&r.backToDrawing, width+': reopening keeps the photo; Use the face drawing goes back');
  ok(!errs.length, width+': no page errors '+errs.join('|'));
}
await b.close();console.log(fail?fail+' FAILED':'ALL PASS');process.exit(fail?1:0);
