// Ashley, 2026-12-13: "Every single form should be editable for providers" / "Every single form
// should have actions to edit in any type of question format." Haili asked to type in a drink that
// is not on the list. Covers, in the real pages:
//  PROVIDER  check-in: every question has a format picker (the form builder's 9), choices / items
//            boxes, Save cleans them, Preview draws each format, drink + snack write-in switches,
//            an old question with no type stays Yes / No, the bundle hide switches write-ins off.
//            consult: editing a SAVED type opens with its questions (it opened empty and Save wiped
//            them), each question has a format, move / remove keep format with its question, Save
//            keeps askQuestions plain strings with askTypes beside them, the invite carries both.
//  CLIENT    check-in: each format draws, records and is sent as a readable row; a ticked
//            contraindication is flagged; drink and snack "Something else" send the typed text; an
//            untyped question is still Yes / No.
//            consult: each format draws, records, and is sent as {q,a}; a photo question's photo goes
//            with the photos; an old invite (strings only) is still text boxes.
// Run: node scratchpad/test-any-format-questions.mjs   (static server on :8899 from slickchart-vercel/)
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import { mockApi, clientRecord, BASE } from './sweep2-client-lib.mjs';
const ENGINE = process.env.SC_ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const launchOpts = process.env.SC_ENGINE === 'webkit' ? {} : { executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' };
const res = []; const check = (n, p, d) => { res.push(!!p); console.log((p ? '  ok   ' : '  FAIL ') + n + (d !== undefined && !p ? '  :: ' + (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 500) : '')); };
const b = await ENGINE.launch(launchOpts);
const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

// ───────────────────────── PROVIDER ─────────────────────────
{
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const kv = { sc_hide_sample: '1', sc_professions: JSON.stringify(['esty']) }; const pushed = [];
  await p.addInitScript(() => { localStorage.setItem('sc_token', 'TESTTOKEN'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_hide_sample', '1'); localStorage.setItem('sc_cloud_seeded', '1'); localStorage.setItem('sc_professions', JSON.stringify(['esty'])); });
  await p.route('**/api/**', r => { const u = r.request().url(); const ok = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.includes('cloud-status')) return ok({ enabled: true });
    if (u.includes('/api/store') && r.request().method() === 'GET') return ok({ data: kv });
    if (u.includes('/api/store')) { try { pushed.push(r.request().postData() || ''); } catch (e) {} }
    return ok({ ok: true, clients: [], events: [] }); });
  await p.goto('http://localhost:8899/slickchart.html');
  await p.waitForFunction(() => typeof Cloud !== 'undefined' && Cloud._pulledOnce && !Cloud._booting, null, { timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(1200);
  // an old saved question with no type, plus drinks/snacks on
  await p.evaluate(() => { checkinCfg.skinQ = [{ id: 'sq1', label: 'Any skin changes since your last visit?', on: true }, { id: 'sq2', label: 'Which areas bother you?', on: true }]; checkinCfg.snacksOn = true; checkinCfg.chairComfortOn = true; nav('checkin-settings'); });
  await p.waitForTimeout(300);
  const sel = await p.evaluate(() => [...document.querySelectorAll('select[data-ci-type]')].map(s => ({ v: s.value, n: s.options.length })));
  check('every check-in question has a format picker with all 9 formats, an untyped one reads Yes / No', sel.length === 2 && sel.every(s => s.n === 9) && sel[0].v === 'Yes / No', sel);
  await p.selectOption('select[data-ci-type="1"]', 'Multiple choice'); await p.waitForTimeout(150);
  check('choosing Multiple choice opens the choices box', await p.locator('textarea[data-ci-list="options"]').count() === 1);
  await p.fill('textarea[data-ci-list="options"]', 'Forehead\n\n  Cheeks \nChin\n');
  // add a third question as Contraindications and a fourth as Date
  await p.getByRole('button', { name: '+ Add question' }).click(); await p.keyboard.type('Anything here apply?');
  await p.selectOption('select[data-ci-type="2"]', 'Contraindications'); await p.waitForTimeout(150);
  await p.fill('textarea[data-ci-list="items"]', 'Pregnant\nOn Accutane');
  await p.getByRole('button', { name: '+ Add question' }).click(); await p.keyboard.type('Date of your last peel');
  await p.selectOption('select[data-ci-type="3"]', 'Date'); await p.waitForTimeout(150);
  const wi = await p.evaluate(() => [...document.querySelectorAll('button[aria-label^="Toggle write-in"]')].map(x => x.getAttribute('aria-label')));
  check('drinks, snacks and music each have "Let clients write in their own"', ['Toggle write-in drink option', 'Toggle write-in snack option', 'Toggle write-in music option'].every(x => wi.includes(x)), wi);
  await p.click('button[aria-label="Toggle write-in snack option"]'); await p.waitForTimeout(100);
  check('the snack write-in switches off and stays off', await p.evaluate(() => checkinCfg.snacksCustom === false && checkinCfg.drinksCustom !== false));
  await p.click('button[aria-label="Toggle write-in snack option"]');
  await p.evaluate(() => saveCheckinCfg()); await p.waitForTimeout(400);
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('sc_checkin_cfg')).skinQ);
  check('Save keeps each format with its choices cleaned (blank lines dropped, spaces trimmed)',
    !saved[0].type && saved[1].type === 'Multiple choice' && JSON.stringify(saved[1].options) === '["Forehead","Cheeks","Chin"]' && saved[2].type === 'Contraindications' && JSON.stringify(saved[2].items) === '["Pregnant","On Accutane"]' && saved[3].type === 'Date', saved);
  check('the saved check-in goes to the account', pushed.some(x => /sc_checkin_cfg/.test(x) && /Contraindications/.test(x)));
  await p.selectOption('select[data-ci-type="1"]', 'Yes / No'); await p.waitForTimeout(100);
  check('switching back to Yes / No removes the type (reads as before)', await p.evaluate(() => !('type' in checkinCfg.skinQ[1])));
  await p.selectOption('select[data-ci-type="1"]', 'Multiple choice'); await p.waitForTimeout(100);
  check('and switching again keeps her choices', await p.evaluate(() => JSON.stringify(checkinCfg.skinQ[1].options) === '["Forehead","Cheeks","Chin"]'));
  await p.evaluate(() => nav('checkin-preview')); await p.waitForTimeout(300);
  const pv = await p.evaluate(() => ({ yn: document.querySelectorAll('.scf-yn').length, ck: document.querySelectorAll('.scf-ck').length, date: !!document.querySelector('input[type=date]'), writeIns: [...document.querySelectorAll('.scf-opt')].filter(x => /Something else/.test(x.textContent)).length, txt: document.getElementById('S').innerText, ov: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
  check('Preview draws each format: Yes / No, ticks, contraindications, date', pv.ck === 5 && pv.date && /Which areas bother you/.test(pv.txt) && /On Accutane/.test(pv.txt), pv);
  check('Preview shows "Something else" on drinks, snacks and music', pv.writeIns === 3, pv.writeIns);
  check('no sideways scroll (check-in)', pv.ov === 0, pv.ov);
  // bundle hide turns the drink/snack write-ins off too (provider side)
  const hid = await p.evaluate(() => { const o = _ciCfgForClient({ checkinHide: ['drinks'] }, Object.assign({}, checkinCfg, { drinksCustom: true })); return { d: o.drinksCustom, s: o.snacksCustom, dr: o.drinks.length }; });
  check('a package that hides drinks also hides the drink and snack write-ins', hid.d === false && hid.s === false && hid.dr === 0, hid);

  // ── consult types ──
  const cv = await p.evaluate(() => {
    // a type she saved earlier, strings only (what every build wrote before formats)
    vcTypes.length = 0; vcTypes.push({ id: 'vct_old', title: 'Brow consult', kind: 'skin', icon: 'ti-camera', photoLabels: ['Front'], askQuestions: ['What bothers you most?', 'Any allergies?'], _ts: 1 });
    _vcEditType('', 'vct_old');
    const rows = [...document.querySelectorAll('#vc-type-editor textarea')].map(t => t.value);
    const sels = [...document.querySelectorAll('#vc-type-editor select[data-vc-type]')].map(s => s.value);
    return { rows, sels };
  });
  check('editing a SAVED consult type opens with her questions (it opened empty and Save wiped them)', cv.rows[0] === 'What bothers you most?' && cv.rows[1] === 'Any allergies?', cv);
  check('each consult question has a format picker, defaulting to free text', cv.sels.length === 2 && cv.sels.every(v => v === 'Long text'), cv.sels);
  await p.selectOption('#vc-type-editor select[data-vc-type="1"]', 'Single select'); await p.waitForTimeout(100);
  await p.fill('#vc-type-editor textarea[data-vc-list="options"]', 'Yes, to latex\nNo\n');
  await p.evaluate(() => _vcTypeAddAsk('')); await p.waitForTimeout(100);
  await p.evaluate(() => { _vcTypeSetAsk(2, 'Sign to agree'); }); await p.selectOption('#vc-type-editor select[data-vc-type="2"]', 'Signature'); await p.waitForTimeout(100);
  await p.evaluate(() => _vcTypeAddAsk('')); await p.evaluate(() => _vcTypeSetAsk(3, 'A photo of the spot')); await p.selectOption('#vc-type-editor select[data-vc-type="3"]', 'Photo upload');
  await p.evaluate(() => _vcTypeAddAsk('')); // left blank: dropped on save with its format
  await p.evaluate(() => _vcTypeMoveAsk('', 1, -1)); await p.waitForTimeout(100);   // Any allergies? to the top
  const mv = await p.evaluate(() => ({ q: _vcTypeDraft.askQuestions.slice(0, 2), t: _vcTypeDraft.askTypes.slice(0, 2).map(x => x && x.type) }));
  check('moving a question moves its format with it', mv.q[0] === 'Any allergies?' && mv.t[0] === 'Single select' && mv.t[1] === null, mv);
  await p.evaluate(() => _vcTypeSave('')); await p.waitForTimeout(200);
  const st = await p.evaluate(() => vcTypes.find(t => t.id === 'vct_old'));
  check('Save keeps askQuestions as plain strings, so older builds still read them', Array.isArray(st.askQuestions) && st.askQuestions.every(x => typeof x === 'string') && st.askQuestions.length === 4, st.askQuestions);
  check('askTypes sits beside them, index for index, choices cleaned, blank row gone',
    st.askTypes.length === 4 && st.askTypes[0].type === 'Single select' && JSON.stringify(st.askTypes[0].options) === '["Yes, to latex","No"]' && st.askTypes[1] === null && st.askTypes[2].type === 'Signature' && st.askTypes[3].type === 'Photo upload', st.askTypes);
  const re = await p.evaluate(() => { _vcEditType('', 'vct_old'); const s = [...document.querySelectorAll('#vc-type-editor select[data-vc-type]')].map(x => x.value); document.getElementById('vc-type-editor').remove(); _vcTypeDraft = null; return s; });
  check('reopening it shows the formats she chose', JSON.stringify(re) === '["Single select","Long text","Signature","Photo upload"]', re);
  const prof = await p.evaluate(() => { const t = vcTypes.find(t => t.id === 'vct_old'); const pr = _vcTypeProfile(t); return { q: pr.askQuestions, t: pr.askTypes.map(x => x && x.type) }; });
  check('the consult she sends carries the questions and their formats', prof.q.length === 4 && prof.t[0] === 'Single select', prof);
  // a built-in type with no formats at all still works and saves without askTypes
  const bi = await p.evaluate(() => { const t = _vcAllTypes().find(x => x._builtin); _vcEditType('', t.id); const n = _vcTypeDraft.askQuestions.length; _vcTypeDraft.title = 'My skin'; _vcTypeSave(''); const s = vcTypes.find(x => x.title === 'My skin'); return { n, has: !!s, at: s && s.askTypes }; });
  check('a type with no formats saves exactly as before (no askTypes)', bi.has && bi.at === undefined, bi);
  check('no page errors (provider)', !errs.length, errs.join(' | '));
  await p.close();
}

// ───────────────────────── CLIENT CHECK-IN ─────────────────────────
const cfg = { skinQ: [
  { id: 's1', label: 'New medications since your last visit?', on: true },
  { id: 's2', label: 'Your goal', on: true, type: 'Short text' },
  { id: 's3', label: 'Anything else about your skin?', on: true, type: 'Long text' },
  { id: 's4', label: 'Which areas?', on: true, type: 'Multiple choice', options: ['Forehead', 'Cheeks', 'Chin'] },
  { id: 's5', label: 'Pressure', on: true, type: 'Single select', options: ['Light', 'Firm'] },
  { id: 's6', label: 'Last peel', on: true, type: 'Date' },
  { id: 's7', label: 'Do any of these apply?', on: true, type: 'Contraindications', items: ['Pregnant', 'On Accutane'] },
  { id: 's8', label: 'I agree to today\'s plan', on: true, type: 'Signature' },
  { id: 's9', label: 'A photo of your skin today', on: true, type: 'Photo upload' }],
  drinks: [{ emoji: '💧', label: 'Water', sub: 'Cold' }], snacksOn: true, snacks: ['🍫 Dark chocolate'], music: [{ emoji: '🎷', label: 'Jazz' }], extraNotes: true };
{
  const page = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  const log = await mockApi(page, { records: { TOK: clientRecord('c1', 'Cara Client', { checkinReqAt: Date.now(), checkinCfg: cfg }) } });
  await page.addInitScript(c => { localStorage.setItem('sc_client_checkin_cfg', JSON.stringify(c)); }, cfg);
  await page.goto(BASE + '?c=TOK', { waitUntil: 'load' }); await page.waitForTimeout(1500);
  await page.evaluate(() => nav('checkin')); await page.waitForTimeout(300);
  const d = await page.evaluate(() => ({ yn: document.querySelectorAll('.scf-yn').length, txt: document.querySelectorAll('input.scf-in[type=text]').length, ta: document.querySelectorAll('textarea.scf-in').length, ck: document.querySelectorAll('.scf-ck input').length, date: document.querySelectorAll('input[type=date]').length, sig: document.querySelectorAll('.scf-sig').length, up: document.querySelectorAll('button[onclick^="ciAddPhoto(\'s9\'"]').length, ov: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
  check('client: each format draws (Yes/No, text, long text, ticks, date, signature, photo)', d.yn === 1 && d.txt === 2 && d.ta === 1 && d.ck === 5 && d.date === 1 && d.sig === 1 && d.up === 1 && d.ov === 0, d);
  await page.evaluate(() => { checkinAnswers.s1 = 'no'; });
  await page.fill('input.scf-in[aria-label="Your goal"]', 'Less redness');
  await page.fill('textarea.scf-in[aria-label="Anything else about your skin?"]', 'Dry in winter');
  await page.check('.scf-ck:has-text("Cheeks") input'); await page.check('.scf-ck:has-text("Chin") input');
  await page.evaluate(() => { const b = [...document.querySelectorAll('.scf-opt')].find(x => x.textContent.trim() === 'Firm'); b.click(); }); await page.waitForTimeout(100);
  await page.fill('input[type=date]', '2026-11-30');
  await page.check('.scf-ck:has-text("On Accutane") input');
  await page.fill('input.scf-sig', 'Cara Client');
  await page.evaluate(i => { checkinAnswers.s9Photos = [i]; _ciRerender(); }, IMG); await page.waitForTimeout(100);
  const pressed = await page.evaluate(() => ({ firm: checkinAnswers.s5, kept: checkinAnswers.s2, multi: checkinAnswers.s4 }));
  check('client: answers survive a re-draw (single pick, typed text, ticks)', pressed.firm === 'Firm' && pressed.kept === 'Less redness' && JSON.stringify(pressed.multi) === '["Cheeks","Chin"]', pressed);
  // comfort: drink + snack write-ins
  await page.evaluate(() => { checkinStep = 1; _renderCheckinStep(); }); await page.waitForTimeout(200);
  const so = await page.evaluate(() => [...document.querySelectorAll('.scf-opt')].filter(x => /Something else/.test(x.textContent)).length);
  check('client: drink, snack and music each offer "Something else…"', so === 3, so);
  await page.evaluate(() => { checkinAnswers.drink = -1; checkinAnswers.drinkCustom = 'Sparkling water'; checkinAnswers.snack = -1; checkinAnswers.snackCustom = 'Almonds'; _ciRerender(); });
  check('client: picking Something else opens a box to type in', await page.evaluate(() => document.querySelectorAll('input[aria-label="Custom request"]').length === 2));
  const flagPanel = await page.evaluate(() => { checkinStep = _ciSteps().length - 1; _renderCheckinStep(); const p = document.querySelector('.scf-panel'); return p ? p.textContent : ''; });
  check('client: a ticked contraindication shows in "What you flagged"', /Do any of these apply/.test(flagPanel) && /On Accutane/.test(flagPanel), flagPanel);
  await page.evaluate(() => submitCheckin()); await page.waitForTimeout(2500);
  const sent = log.filter(e => e.path === '/api/client-submit' && /checkin/.test(e.body)); const pay = sent.length ? JSON.parse(sent[sent.length - 1].body).payload : null;
  const rows = {}; (pay ? pay.groups : []).forEach(g => g.rows.forEach(r => { rows[r.label] = r; }));
  check('client: sent rows read as words for her',
    rows['Your goal'] && rows['Your goal'].value === 'Less redness' && rows['Which areas?'].value === 'Cheeks, Chin' && rows['Pressure'].value === 'Firm' && rows['Last peel'].value === '2026-11-30' && rows["I agree to today's plan"].value === 'Signed: Cara Client' && rows['A photo of your skin today'].value === '1 photo attached' && rows['New medications since your last visit?'].value === 'No changes', rows);
  check('client: the contraindication row is flagged and in the flag list', rows['Do any of these apply?'] && rows['Do any of these apply?'].flagged === true && pay.flagged.some(f => /On Accutane/.test(f)), pay && pay.flagged);
  check('client: the photo question\'s photo is sent with the check-in photos', pay && pay.photos.includes(IMG));
  check('client: drink and snack write-ins send what she typed', rows['Your drink'] && rows['Your drink'].value === 'Sparkling water' && rows['Snack'].value === 'Almonds', [rows['Your drink'], rows['Snack']]);
  check('no page errors (client check-in)', !errs.length, errs.join(' | '));
  await page.close();
}

// ───────────────────────── CLIENT CONSULT ─────────────────────────
async function consult(inv) {
  const page = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  const subs = [];
  await mockApi(page, { records: { TOK: clientRecord('c1', 'Cara Client', { vcInvite: inv }) }, handler: (req, p, t, J) => { if (p === '/api/client-submit') { const j = JSON.parse(req.postData() || '{}'); subs.push(j); return J({ ok: true, id: 'ev' + subs.length }); } return null; } });
  await page.goto(BASE + '?c=TOK', { waitUntil: 'load' }); await page.waitForFunction(() => typeof client !== 'undefined' && client._real, null, { timeout: 15000 }); await page.waitForTimeout(1200);
  await page.evaluate(() => nav('virtual-submit')); await page.waitForTimeout(300);
  return { page, errs, subs };
}
{
  const INV = { kind: 'product', title: 'Product consult', invitedAt: 777, photoLabels: [], routine: false,
    askQuestions: ['Any allergies?', 'What do you use now?', 'Sign to agree', 'A photo of the spot', 'Which areas?', 'Your budget', 'Last facial', 'Do any apply?'],
    askTypes: [{ type: 'Single select', options: ['Yes', 'No'] }, null, { type: 'Signature' }, { type: 'Photo upload' }, { type: 'Multiple choice', options: ['Face', 'Neck'] }, { type: 'Short text' }, { type: 'Date' }, { type: 'Contraindications', items: ['Pregnant', 'Retinol'] }] };
  const { page, errs, subs } = await consult(INV);
  const d = await page.evaluate(() => ({ picks: [...document.querySelectorAll('#S button[onclick^="_vcPickAnswer(0"]')].length, ta: !!document.getElementById('vc-ask-1') && document.getElementById('vc-ask-1').tagName, sig: document.getElementById('vc-ask-2') && document.getElementById('vc-ask-2').placeholder, photo: !!document.querySelector('#S button[onclick="_vcAskPhotoAdd(3)"]'), ticks: document.querySelectorAll('#S input[onchange^="_vcToggleAnswer(4"]').length, date: document.getElementById('vc-ask-6') && document.getElementById('vc-ask-6').type, contra: document.querySelectorAll('#S input[onchange^="_vcToggleAnswer(7"]').length, ov: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
  check('consult: each format draws', d.picks === 2 && d.ta === 'TEXTAREA' && d.sig === 'Type your full name' && d.photo && d.ticks === 2 && d.date === 'date' && d.contra === 2 && d.ov === 0, d);
  await page.click('#S button[onclick^="_vcPickAnswer(0,\'No\'"]'); await page.waitForTimeout(150);
  check('consult: a pick shows pressed after the re-draw', await page.evaluate(() => document.querySelector('#S button[onclick^="_vcPickAnswer(0,\'No\'"]').getAttribute('aria-pressed') === 'true'));
  await page.fill('#vc-ask-1', 'CeraVe cleanser');
  await page.fill('#vc-ask-2', 'Cara Client');
  await page.check('#S input[onchange^="_vcToggleAnswer(4,\'Neck\'"]');
  await page.fill('#vc-ask-5', '$80');
  await page.fill('#vc-ask-6', '2026-10-01');
  await page.check('#S input[onchange^="_vcToggleAnswer(7,\'Retinol\'"]');
  await page.evaluate(i => { _vcSubmitState.askPhotos = { 3: i }; persistVcDraft(); renderVirtualSubmit(); }, IMG); await page.waitForTimeout(150);
  check('consult: answers and the photo survive a re-draw', await page.evaluate(() => document.getElementById('vc-ask-1').value === 'CeraVe cleanser' && !!document.querySelector('#S img[alt="Your photo"]')));
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => typeof client !== 'undefined' && client._real, null, { timeout: 15000 }); await page.waitForTimeout(1200);
  await page.evaluate(() => nav('virtual-submit')); await page.waitForTimeout(300);
  check('consult: the draft (ticks, picks, photo) survives closing the app', await page.evaluate(() => JSON.stringify(_vcSubmitState.answers[4]) === '["Neck"]' && _vcSubmitState.answers[0] === 'No' && !!(_vcSubmitState.askPhotos || {})[3]));
  await page.evaluate(() => { const b = document.getElementById('vc-submit-btn'); if (b && !b.disabled) b.click(); else if (typeof submitVirtualConsult === 'function') submitVirtualConsult(); });
  await page.waitForTimeout(3000);
  const sub = subs.find(s => s.kind === 'vc_submit'); const ans = {}; ((sub && sub.payload.answers) || []).forEach(x => { ans[x.q] = x.a; });
  check('consult: sent as readable {q,a} pairs', ans['Any allergies?'] === 'No' && ans['What do you use now?'] === 'CeraVe cleanser' && ans['Sign to agree'] === 'Signed: Cara Client' && ans['Which areas?'] === 'Neck' && ans['Your budget'] === '$80' && ans['Last facial'] === '2026-10-01' && ans['Do any apply?'] === 'Flagged: Retinol' && /Photo attached/.test(ans['A photo of the spot'] || ''), ans);
  check('consult: the photo question\'s photo goes with the photos, named by its question', sub && (sub.payload.photos || []).some(p => p.label === 'A photo of the spot' && p.src === IMG), sub && sub.payload.photos);
  check('no page errors (consult)', !errs.length, errs.join(' | '));
  await page.close();
}
{
  // an invite from a build before formats: strings only
  const { page, errs, subs } = await consult({ kind: 'product', title: 'Product consult', invitedAt: 778, photoLabels: [], routine: false, askQuestions: ['What do you use now?', 'Budget?'] });
  const n = await page.evaluate(() => [document.getElementById('vc-ask-0'), document.getElementById('vc-ask-1')].map(x => x && x.tagName));
  check('consult: an old invite (no formats) is still two text boxes', JSON.stringify(n) === '["TEXTAREA","TEXTAREA"]', n);
  await page.fill('#vc-ask-1', 'Under $100');
  await page.evaluate(() => { const b = document.getElementById('vc-submit-btn'); if (b) b.click(); }); await page.waitForTimeout(3000);
  const sub = subs.find(s => s.kind === 'vc_submit');
  check('consult: and sends the same {q,a} it always did', sub && JSON.stringify(sub.payload.answers) === '[{"q":"Budget?","a":"Under $100"}]', sub && sub.payload.answers);
  check('no page errors (old consult)', !errs.length, errs.join(' | '));
  await page.close();
}
await b.close();
const f = res.filter(x => !x).length; console.log('\n' + (res.length - f) + ' passed, ' + f + ' failed'); process.exit(f ? 1 : 0);
