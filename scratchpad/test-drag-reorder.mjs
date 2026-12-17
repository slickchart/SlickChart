// Drag to reorder everywhere (Ashley, 2026-12-17: "for all areas that have things in an order
// (website, homecare, etc.) I would like to make those 'drag to order' style instead of the up/down
// arrows"). Drives the real grip with a mouse, a finger (Chromium touch) and the keyboard on every
// ordered list, and checks the SAVED order, not just the screen.
//   (cd slickchart-vercel && python3 -m http.server 8899) & node scratchpad/test-drag-reorder.mjs
//   bash scratchpad/run-in-safari.sh scratchpad/test-drag-reorder.mjs
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const PORT = process.env.PORT || 8899; const ENGINE = process.env.ENGINE || 'chromium';
const results = []; const check = (n, p, d) => { results.push({ n, pass: !!p, d: d || '' }); };
const kv = { sc_hide_sample: '1', sc_onboarded: '1', sc_clients: JSON.stringify({ c1: { name: 'Bonnie Vale' } }) };
const launchOpts = ENGINE === 'webkit' ? {} : { executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' };
const b = await pw[ENGINE].launch(launchOpts);
const W = Number(process.env.WIDTH || 390);
const ctx = await b.newContext({ viewport: { width: W, height: 844 }, serviceWorkers: 'block', hasTouch: ENGINE === 'chromium' });
const p = await ctx.newPage(); p.on('console', m => { if (/\[sort\]|DBGP/.test(m.text())) console.log(m.text()); }); const errs = []; p.on('pageerror', e => { errs.push(e.message); console.log('PAGEERROR', e.message); });
await p.addInitScript(() => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); localStorage.setItem('sc_token', 'TESTTOKEN'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_hide_sample', '1'); });
await p.route('**/api/**', async r => { const u = r.request().url(); const m = r.request().method();
  if (u.includes('cloud-status')) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"enabled":true}' });
  if (u.includes('/api/store') && m === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { ...kv } }) });
  if (u.includes('/api/store') && m !== 'GET') { try { const j = JSON.parse(r.request().postData() || '{}'); Object.assign(kv, j.items || (j.key ? { [j.key]: j.value } : {})); } catch (e) {} return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); }
  return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"data":{},"clients":[],"events":[]}' }); });
await p.goto('http://localhost:' + PORT + '/slickchart.html');
await p.waitForFunction(() => typeof Cloud !== 'undefined' && Cloud._pulledOnce, null, { timeout: 30000 });
await p.waitForTimeout(800);
const sleep = ms => p.waitForTimeout(ms);

// The k-th grip inside the list `sel`, and the centre of its k2-th row.
const box = async (sel, k) => p.evaluate(([sel, k]) => { const l = document.querySelector(sel); if (!l) throw new Error('no list ' + sel + ' on ' + (_navCur && _navCur.screen)); const it = [...l.children].filter(c => c.hasAttribute('data-sort-item'))[k]; it.scrollIntoView({ block: 'center' }); const g = it.querySelector('[data-sort-grip]'); const gr = g.getBoundingClientRect(), r = it.getBoundingClientRect(); return { gx: gr.left + gr.width / 2, gy: gr.top + gr.height / 2, x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height, w: r.width }; }, [sel, k]);
const rowCentre = async (sel, k) => p.evaluate(([sel, k]) => { const l = document.querySelector(sel); const it = [...l.children].filter(c => c.hasAttribute('data-sort-item'))[k]; const r = it.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height, w: r.width }; }, [sel, k]);
// Drag row `from` by its grip until it sits where row `to` was, the way a person does it: move toward
// the target a little at a time, hold near the screen edge while the list scrolls, let go once it is there.
let cdp = null; if (ENGINE === 'chromium') cdp = await ctx.newCDPSession(p);
async function drag(sel, from, to, kind) {
  const a = await box(sel, from);
  await p.evaluate(([sel, from, to]) => { const l = document.querySelector(sel); const its = [...l.children].filter(c => c.hasAttribute('data-sort-item')); its.forEach(x => { x.removeAttribute('data-td'); x.removeAttribute('data-tt'); }); its[from].setAttribute('data-td', '1'); its[to].setAttribute('data-tt', '1'); }, [sel, from, to]);
  const H = await p.evaluate(() => innerHeight);
  const tp = (x, y) => [{ x, y, id: 1 }];
  const down = async (x, y) => kind === 'touch' ? cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(x, y) }) : (await p.mouse.move(x, y), p.mouse.down());
  const move = async (x, y) => kind === 'touch' ? cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(x, y) }) : p.mouse.move(x, y);
  const up = async () => kind === 'touch' ? cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) : p.mouse.up();
  let x = a.gx, y = a.gy; await down(x, y);
  for (let step = 0; step < 150; step++) {
    const st = await p.evaluate(([sel, from, to]) => { const l = document.querySelector(sel); const its = [...l.children].filter(c => c.hasAttribute('data-sort-item')); const d = its.findIndex(c => c.hasAttribute('data-td')); const t = l.querySelector(':scope > [data-tt]'); const r = t.getBoundingClientRect(); return { d, tx: r.left + r.width / 2, ty: r.top + r.height / 2, th: r.height }; }, [sel, from, to]);
    if (st.d === to && step > 2) break;
    const grid = await p.evaluate(sel => document.querySelector(sel).getAttribute('data-sort-axis') === 'xy', sel);
    const wantY = Math.max(12, Math.min(H - 12, st.ty + (grid ? 0 : (to > from ? st.th * 0.25 : -st.th * 0.25))));
    const wantX = grid ? st.tx : x;
    const dy = Math.max(-35, Math.min(35, wantY - y)), dx = Math.max(-35, Math.min(35, wantX - x));
    y += dy || (step < 2 ? (to > from ? 6 : -6) : 0); x += dx; await move(x, y); await sleep(20);
  }
  await up(); await sleep(250);
}
const mouseDrag = (sel, from, to) => drag(sel, from, to, 'mouse');
const touchDrag = (sel, from, to) => drag(sel, from, to, 'touch');
const anyDrag = ENGINE === 'chromium' ? touchDrag : mouseDrag;
async function keyMove(sel, k, key) { await p.evaluate(([sel, k]) => { const l = document.querySelector(sel); [...l.children].filter(c => c.hasAttribute('data-sort-item'))[k].querySelector('[data-sort-grip]').focus(); }, [sel, k]); await p.keyboard.press(key); await sleep(200); }
const focusedRowText = () => p.evaluate(() => { const g = document.activeElement; return g && g.hasAttribute && g.hasAttribute('data-sort-grip') ? (g.getAttribute('aria-label') || '') : 'NOT A GRIP: ' + (g && g.tagName); });

// No arrows left anywhere in the app's ordered lists.
check('no Move up / Move down buttons left in the app', await p.evaluate(() => !/aria-label="Move (up|down|question|lesson|file|form|photo)/.test(document.documentElement.innerHTML)), '');

// ── 1. Homecare on the client's profile ──
await p.evaluate(() => { const h = getClientHomecare('c1'); h.length = 0; h.push('Cleanse', 'Tone', 'Serum', 'SPF'); nav('client', 'c1'); _setClientTab('c1', 'homecare'); });
await sleep(500);
const HC = '[data-sort="homecare"][data-sort-b="profile"]';
check('homecare: a grip on every step', await p.evaluate(s => document.querySelectorAll(s + ' [data-sort-grip]').length, HC) === 4, '');
await mouseDrag(HC, 0, 2);
check('homecare: mouse drag Cleanse below Serum', JSON.stringify(await p.evaluate(() => getClientHomecare('c1'))) === '["Tone","Serum","Cleanse","SPF"]', JSON.stringify(await p.evaluate(() => getClientHomecare('c1'))));
check('homecare: screen redrawn in the new order', JSON.stringify(await p.evaluate(s => [...document.querySelectorAll(s + ' input[aria-label^="Routine step"]')].map(i => i.value), HC)) === '["Tone","Serum","Cleanse","SPF"]', '');
if (cdp) { await touchDrag(HC, 3, 0); check('homecare: finger drag SPF to the top', JSON.stringify(await p.evaluate(() => getClientHomecare('c1'))) === '["SPF","Tone","Serum","Cleanse"]', JSON.stringify(await p.evaluate(() => getClientHomecare('c1')))); }
else await p.evaluate(() => { const h = getClientHomecare('c1'); h.splice(0, 4, 'SPF', 'Tone', 'Serum', 'Cleanse'); renderClient('c1'); });
await keyMove(HC, 1, 'ArrowDown');
check('homecare: arrow key on the grip moves Tone down one', JSON.stringify(await p.evaluate(() => getClientHomecare('c1'))) === '["SPF","Serum","Tone","Cleanse"]', JSON.stringify(await p.evaluate(() => getClientHomecare('c1'))));
check('homecare: focus stays on the moved step', /step 3/.test(await focusedRowText()), await focusedRowText());
// A tap on the grip (no movement) changes nothing.
{ const a = await box(HC, 0); await p.mouse.click(a.gx, a.gy); await sleep(150); }
check('homecare: a plain tap on the grip changes nothing', JSON.stringify(await p.evaluate(() => getClientHomecare('c1'))) === '["SPF","Serum","Tone","Cleanse"]', '');
// Escape mid-drag puts it back.
{ const a = await box(HC, 0); await p.mouse.move(a.gx, a.gy); await p.mouse.down(); await p.mouse.move(a.gx, a.gy + 60, { steps: 6 }); await p.mouse.move(a.gx, a.gy + 140, { steps: 6 }); await p.keyboard.press('Escape'); await p.mouse.up(); await sleep(200); }
check('homecare: Escape mid-drag cancels', JSON.stringify(await p.evaluate(() => getClientHomecare('c1'))) === '["SPF","Serum","Tone","Cleanse"]', JSON.stringify(await p.evaluate(() => getClientHomecare('c1'))));
check('homecare: nothing left lifted or locked after a drag', await p.evaluate(() => !document.querySelector('.sc-sort-lift') && !document.documentElement.classList.contains('sc-sorting')), '');

// ── 2. Product plan on the profile (with a switched-off ghost row in the middle) ──
const ids = await p.evaluate(() => { const act = affiliateLinks.filter(a => a.active !== false).slice(0, 3).map(a => a.id); if (act.length < 3) { for (let i = act.length; i < 3; i++) { const id = 'tp' + i; affiliateLinks.push({ id, name: 'Test product ' + i, brand: 'B', icon: '🧴', active: true }); act.push(id); } persistAffiliateLinks(); } return act; });
await sleep(1500); await p.evaluate(ids => { clientRecs.c1 = [ids[0], 'ghost-gone', ids[1], ids[2]]; _recEditCtx = 'profile'; _setClientTab('c1', 'homecare'); renderClient('c1'); }, ids);
await sleep(400);
const RC = '[data-sort="recs"]';
check('plan: grips only on real rows (ghost skipped)', await p.evaluate(s => document.querySelectorAll(s + ' [data-sort-grip]').length, RC) === 3, '');
await anyDrag(RC, 2, 0);
check('plan: last product dragged to the top, ghost untouched', JSON.stringify(await p.evaluate(() => clientRecs.c1)) === JSON.stringify([ids[2], ids[0], 'ghost-gone', ids[1]]), JSON.stringify(await p.evaluate(() => clientRecs.c1)));
await sleep(1300);
check('plan: new order saved to the account', (kv.sc_client_recs || kv.sc_workspace || '').indexOf(ids[2]) >= 0 && new RegExp(ids[2] + '.*' + ids[0]).test(kv.sc_client_recs || ''), (kv.sc_client_recs || '').slice(0, 160));

// ── 3. Homecare + plan on the session summary ──
const sumOk = await p.evaluate(() => { try { _recEditCtx = 'summary'; nav('session-summary', 'c1'); return true; } catch (e) { return String(e); } });
await sleep(500);
const HS = '[data-sort="homecare"][data-sort-b=""]';
if (await p.evaluate(s => !!document.querySelector(s), HS)) {
  await mouseDrag(HS, 3, 1);
  check('summary homecare: drag Cleanse up to second', JSON.stringify(await p.evaluate(() => getClientHomecare('c1'))) === '["SPF","Cleanse","Serum","Tone"]', JSON.stringify(await p.evaluate(() => getClientHomecare('c1'))));
} else check('summary homecare list renders', false, String(sumOk));

// ── 4. Booking services ──
await p.evaluate(() => { bookCfg.on = true; bookCfg.squareUrl = ''; bookCfg.services = [{ name: 'Facial' }, { name: 'Peel' }, { name: 'Wax' }, { name: 'Lash lift' }]; nav('booking-link'); });
await sleep(500);
const BS = '[data-sort="booksvc"]';
await anyDrag(BS, 0, 3);
check('booking: Facial dragged to the bottom', await p.evaluate(() => bookCfg.services.map(s => s.name).join(',')) === 'Peel,Wax,Lash lift,Facial', await p.evaluate(() => bookCfg.services.map(s => s.name).join(',')));
await keyMove(BS, 3, 'ArrowUp');
check('booking: arrow key moves it back up one', await p.evaluate(() => bookCfg.services.map(s => s.name).join(',')) === 'Peel,Wax,Facial,Lash lift', await p.evaluate(() => bookCfg.services.map(s => s.name).join(',')));

// ── 5. Your page: sections + portfolio grid ──
await p.evaluate(() => {
  const px = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';
  window._sitePhotoUrl = () => px; window._siteSave = () => {};
  _site = { slug: 'x', cfg: { sections: [{ id: 'about', on: true }, { id: 'menu', on: true }, { id: 'portfolio', on: true }, { id: 'reviews', on: false }], portfolio: ['p1', 'p2', 'p3', 'p4', 'p5'] }, photos: ['p1', 'p2', 'p3', 'p4', 'p5'].map(id => ({ id })), sectionLabels: { about: 'About', menu: 'Menu', portfolio: 'Portfolio', reviews: 'Reviews' }, templates: [], instagram: {} };
  nav('site-page');
});
await sleep(500);
await mouseDrag('[data-sort="sitesec"]', 2, 0);
check('your page: Portfolio section dragged to the top', await p.evaluate(() => _site.cfg.sections.map(s => s.id).join(',')) === 'portfolio,about,menu,reviews', await p.evaluate(() => _site.cfg.sections.map(s => s.id).join(',')));
check('your page: on/off kept with its section', await p.evaluate(() => _site.cfg.sections.find(s => s.id === 'reviews').on === false), '');
// grid: photo 1 dropped onto photo 5 (next row) -> after it
await mouseDrag('[data-sort="sitepf"]', 0, 4);
check('your page: photo dragged across the grid', await p.evaluate(() => _site.cfg.portfolio.join(',')) === 'p2,p3,p4,p5,p1', await p.evaluate(() => _site.cfg.portfolio.join(',')));
await anyDrag('[data-sort="sitepf"]', 4, 0);
check('your page: and back to the front', await p.evaluate(() => _site.cfg.portfolio.join(',')) === 'p1,p2,p3,p4,p5', await p.evaluate(() => _site.cfg.portfolio.join(',')));

// ── 6. Consult questions (sheet with its own scroll) ──
await p.evaluate(() => { _vcTypeDraft = null; nav('home'); });
const vcOk = await p.evaluate(() => { try { _vcEditType('', ''); return !!_vcTypeDraft; } catch (e) { return String(e); } });
if (vcOk === true) {
  await p.evaluate(() => { _vcTypeDraft.askQuestions = ['Q one', 'Q two', 'Q three']; _vcTypeDraft.askTypes = [null, { type: 'Single select', options: ['a', 'b'] }, null]; _vcTypeEditorSheet(''); });
  await sleep(300);
  await anyDrag('[data-sort="vcask"]', 1, 2);
  check('consult: question 2 dragged below 3, its answer type moves with it', await p.evaluate(() => JSON.stringify([_vcTypeDraft.askQuestions, _vcTypeDraft.askTypes.map(t => t && t.type)])) === JSON.stringify([['Q one', 'Q three', 'Q two'], [null, null, 'Single select']]), await p.evaluate(() => JSON.stringify([_vcTypeDraft.askQuestions, _vcTypeDraft.askTypes])));
  await p.evaluate(() => { let o = document.querySelector('[data-sort="vcask"]'); while (o && o.parentElement && getComputedStyle(o).position !== 'fixed') o = o.parentElement; if (o) o.remove(); _vcTypeDraft = null; });
} else check('consult editor opens', false, String(vcOk));

// ── 7. Form folders: headings, folders inside, forms inside ──
await p.evaluate(() => { const all = _ffAllForms().map(x => x.id); formFolders.length = 0; formFolders.push({ id: 'h1', name: 'Facials', pos: 1 }, { id: 'h2', name: 'Waxing', pos: 2 }, { id: 'h3', name: 'Peels', pos: 3 }, { id: 's1', name: 'New', parent: 'h1', pos: 1, formIds: all.slice(0, 3) }, { id: 's2', name: 'Returning', parent: 'h1', pos: 2 }); saveFormFolders(); nav('form-folders'); });
await sleep(400);
await mouseDrag('[data-sort="ffkids"][data-sort-a=""]', 0, 2);
check('folders: heading Facials dragged to the bottom (with its folders)', await p.evaluate(() => _ffKids('').map(f => f.name).join(',')) === 'Waxing,Peels,Facials', await p.evaluate(() => _ffKids('').map(f => f.name).join(',')));
check('folders: its folders still inside it', await p.evaluate(() => _ffKids('h1').map(f => f.name).join(',')) === 'New,Returning', '');
await anyDrag('[data-sort="ffkids"][data-sort-a="h1"]', 1, 0);
check('folders: folder inside a heading reordered', await p.evaluate(() => _ffKids('h1').map(f => f.name).join(',')) === 'Returning,New', await p.evaluate(() => _ffKids('h1').map(f => f.name).join(',')));
const before = await p.evaluate(() => formFolders.find(f => f.id === 's1').formIds.slice());
await mouseDrag('[data-sort="ffforms"][data-sort-a="s1"]', 2, 0);
check('folders: form dragged to the top of its folder', JSON.stringify(await p.evaluate(() => formFolders.find(f => f.id === 's1').formIds)) === JSON.stringify([before[2], before[0], before[1]]), JSON.stringify(await p.evaluate(() => formFolders.find(f => f.id === 's1').formIds)));

// ── 8. Form builder (order is read from the page at save) ──
await p.evaluate(() => nav('form-builder', 'new'));
await sleep(400);
await p.evaluate(() => { const l = document.getElementById('qlist'); l.innerHTML = ['A', 'B', 'C'].map((x, i) => _qRowHTML({ id: 'q' + i, label: 'Question ' + x, type: 'Short text' })).join(''); });
await anyDrag('#qlist', 0, 2);
check('form builder: question A dragged to the end', await p.evaluate(() => [...document.querySelectorAll('#qlist .qrow')].map(r => r.getAttribute('data-qid')).join(',')) === 'q1,q2,q0', await p.evaluate(() => [...document.querySelectorAll('#qlist .qrow')].map(r => r.getAttribute('data-qid')).join(',')));
check('form builder: the saved form reads the new order', await p.evaluate(() => { try { const r = _readFormBuilder('new'); const qs = (r && (r.questions || r.qs)) || []; return qs.map(q => q.id).join(','); } catch (e) { return 'ERR ' + e.message; } }) === 'q1,q2,q0', await p.evaluate(() => { try { return JSON.stringify(_readFormBuilder('new')).slice(0, 200); } catch (e) { return e.message; } }));
await keyMove('#qlist', 2, 'ArrowUp');
check('form builder: arrow key moves a question up', await p.evaluate(() => [...document.querySelectorAll('#qlist .qrow')].map(r => r.getAttribute('data-qid')).join(',')) === 'q1,q0,q2', '');

// ── 9. Course builder: lessons and files, typed text kept ──
const cbOk = await p.evaluate(() => { try { nav('course-builder', 'new'); return !!window._cbDraft; } catch (e) { return String(e); } });
await sleep(400);
if (cbOk === true) {
  await p.evaluate(() => { const d = window._cbDraft; d.lessons = [{ id: 'l1', title: 'One', files: [{ fileName: 'a.pdf' }, { fileName: 'b.pdf' }, { fileName: 'c.pdf' }] }, { id: 'l2', title: 'Two', files: [] }, { id: 'l3', title: 'Three', files: [] }]; _cbRenderLessons(); });
  await sleep(200);
  // Type into lesson one's title on screen (not saved yet), then drag lesson 3 to the top.
  await p.evaluate(() => { const d = window._cbDraft; _cbSetOpen(d.lessons[0], 0, true); _cbRenderLessons(); const t = document.querySelector('#cb-lessons .cb-lesson .cbl-title'); t.value = 'One edited'; });
  await mouseDrag('#cb-lessons', 2, 0);
  check('course: lesson Three dragged to the top', await p.evaluate(() => window._cbDraft.lessons.map(l => l.id).join(',')) === 'l3,l1,l2', await p.evaluate(() => window._cbDraft.lessons.map(l => l.id).join(',')));
  check('course: text typed before the drag stayed on its lesson', await p.evaluate(() => { const l = window._cbDraft.lessons.find(x => x.id === 'l1'); const t = document.querySelector('#cb-lessons .cbl-title'); return l.title === 'One edited'; }) === true, await p.evaluate(() => window._cbDraft.lessons.map(l => l.title).join('|')));
  const L1 = await p.evaluate(() => { const i = window._cbDraft.lessons.findIndex(l => l.id === 'l1'); _cbSetOpen(window._cbDraft.lessons[i], i, true); _cbRenderLessons(); return i; });
  await sleep(200);
  const FS = `[data-sort="cbfiles"][data-sort-a="${L1}"]`;
  if (await p.evaluate(s => document.querySelectorAll(s + ' > .cbf-row').length, FS) === 3) {
    await anyDrag(FS, 0, 2);
    check('course: file a.pdf dragged last in its lesson', await p.evaluate(i => window._cbDraft.lessons[i].files.map(f => f.fileName).join(','), L1) === 'b.pdf,c.pdf,a.pdf', await p.evaluate(i => window._cbDraft.lessons[i].files.map(f => f.fileName).join(','), L1));
    check('course: dragging a file did not move a lesson', await p.evaluate(() => window._cbDraft.lessons.map(l => l.id).join(',')) === 'l3,l1,l2', '');
  } else check('course: lesson one shows its 3 files', false, await p.evaluate(s => document.querySelector(s) ? document.querySelector(s).innerHTML.slice(0, 200) : 'no list', FS));
} else check('course builder opens', false, String(cbOk));

check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
const bad = results.filter(r => !r.pass);
for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.n + (r.pass ? '' : '  ' + r.d));
console.log(`${ENGINE} ${W}px: ${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
