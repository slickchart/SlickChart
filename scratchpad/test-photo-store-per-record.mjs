// Session photos are stored ONE IndexedDB record per photo (2026-12-18). The single 'captured_photos'
// value grew with every photo of every client, and iOS aborted the write on a busy phone. Covers: the
// old single value is read and moved; a save writes only the changed photo; a removed photo's record goes;
// a reload reads the same set back; a photo that fails to store is never listed as saved and the old
// value keeps it; per-owner copies; delete; and a real boot reading an old single value.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
const E = process.env.PW_ENGINE || 'chromium'; const PORT = process.env.PORT || 8899;
const b = E === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch();
const ctx = await b.newContext({ serviceWorkers: 'block' }); const p = await ctx.newPage();
let fail = 0; const check = (n, ok, d) => { if (!ok) fail++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  ' + (d || ''))); };
await p.addInitScript(() => { if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1'); localStorage.setItem('sc_onboarded', '1'); localStorage.setItem('sc_hide_sample', '1'); });
await p.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"enabled":false,"data":{},"clients":[],"events":[]}' }));
await p.goto('http://localhost:' + PORT + '/slickchart.html'); await p.waitForTimeout(7000);
// An OLD single value, as every phone has today, read by the app's own photo loader.
await p.evaluate(() => new Promise(res => { const rq = indexedDB.open('slickchart', 1); rq.onsuccess = () => { const t = rq.result.transaction('kv', 'readwrite'); t.objectStore('kv').put({ cOld: [{ pid: 'ph_old1', url: 'data:image/jpeg;base64,' + 'A'.repeat(30000), phase: 'before', ts: 1 }, { pid: 'ph_old2', url: 'data:image/jpeg;base64,' + 'B'.repeat(30000), phase: 'after', ts: 2 }] }, 'captured_photos'); t.oncomplete = () => { res(); }; }; }));
const raw = () => p.evaluate(() => new Promise(res => { const rq = indexedDB.open('slickchart', 1); rq.onsuccess = () => { const st = rq.result.transaction('kv', 'readonly').objectStore('kv'); const k = st.getAllKeys(); k.onsuccess = () => { const keys = k.result.map(String).filter(x => x.indexOf('captured_photos') === 0); const m = st.get('captured_photos#m'); m.onsuccess = () => { const l = st.get('captured_photos'); l.onsuccess = () => res({ keys, man: m.result || null, legacy: !!l.result }); }; }; }; }));
// Boot read the old value, and the app kept the photos.
const boot = await p.evaluate(async () => { await _initCapturedPhotos(); return { n: (capturedPhotos.cOld || []).length }; });
check('boot: photos from the old single value are in the app', boot.n === 2, JSON.stringify(boot));
await p.evaluate(() => persistCapturedPhotos());
await p.waitForTimeout(500);
let r = await raw();
check('moved: one record per photo and a list', r.keys.filter(k => k.indexOf('captured_photos#r#') === 0).length === 2 && r.man && r.man.c && r.man.c.cOld.length === 2, JSON.stringify(r));
check('moved: the old single value is removed', !r.legacy, JSON.stringify(r));
// Only the changed photo is written.
const puts = await p.evaluate(async () => {
  const orig = IDBObjectStore.prototype.put; const seen = [];
  IDBObjectStore.prototype.put = function (v, k) { seen.push(String(k)); return orig.call(this, v, k); };
  capturedPhotos.cOld.push({ pid: 'ph_new1', url: 'data:image/jpeg;base64,' + 'C'.repeat(30000), phase: 'before', ts: 3 });
  await persistCapturedPhotos(); IDBObjectStore.prototype.put = orig; return seen;
});
check('a new photo writes only itself and the list', puts.filter(k => k.indexOf('#r#') > 0).length === 1 && puts.some(k => /ph_new1$/.test(k)), JSON.stringify(puts));
// Remove one in memory and save: its record goes.
await p.evaluate(async () => { capturedPhotos.cOld = capturedPhotos.cOld.filter(x => x.pid !== 'ph_old1'); await persistCapturedPhotos(); });
r = await raw();
check('a removed photo\'s record is deleted', !r.keys.some(k => /ph_old1$/.test(k)) && r.man.c.cOld.length === 2, JSON.stringify(r.keys));
// Reading back gives the same set, in order.
const back = await p.evaluate(async () => { const v = await _idb.get('captured_photos'); return (v.cOld || []).map(x => x.pid + ':' + x.url.length); });
check('read back equals what was saved', JSON.stringify(back) === JSON.stringify(['ph_old2:30023', 'ph_new1:30023']), JSON.stringify(back));
// A photo that cannot be stored is never listed as saved; the call reports failure.
const f = await p.evaluate(async () => {
  const orig = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (v, k) { if (/ph_bad$/.test(String(k))) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' }); return orig.call(this, v, k); };
  const ok = await _idb.set('captured_photos', { cOld: capturedPhotos.cOld.concat([{ pid: 'ph_bad', url: 'x', ts: 9 }]) });
  IDBObjectStore.prototype.put = orig; return ok;
});
r = await raw();
check('a photo that fails to store: save reports false', f === false, String(f));
check('a photo that fails to store is not listed', !JSON.stringify(r.man).includes('ph_bad') && r.man.c.cOld.length === 2, JSON.stringify(r.man));
// Old value kept while a photo has not moved, and reads add it back.
await p.evaluate(() => new Promise(res => { const rq = indexedDB.open('slickchart', 1); rq.onsuccess = () => { const t = rq.result.transaction('kv', 'readwrite'); t.objectStore('kv').put({ cX: [{ pid: 'ph_l1', url: 'L', ts: 1 }, { pid: 'ph_l2', url: 'M', ts: 2 }] }, 'captured_photos__acctZ'); t.oncomplete = res; }; }));
const part = await p.evaluate(async () => {
  const orig = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (v, k) { if (/ph_l2$/.test(String(k))) throw new Error('quota'); return orig.call(this, v, k); };
  const v = await _idb.get('captured_photos__acctZ'); const ok = await _idb.set('captured_photos__acctZ', v);
  IDBObjectStore.prototype.put = orig;
  const again = await _idb.get('captured_photos__acctZ');
  const ok2 = await _idb.set('captured_photos__acctZ', again); const fin = await _idb.get('captured_photos__acctZ');
  const keys = (await _idb.keys()).map(String).filter(k => k.indexOf('captured_photos__acctZ') === 0);
  return { ok, again: (again.cX || []).map(x => x.pid), ok2, fin: (fin.cX || []).map(x => x.pid), keys };
});
check('partly moved: read still returns the photo left in the old value', part.ok === false && JSON.stringify(part.again.sort()) === '["ph_l1","ph_l2"]', JSON.stringify(part));
check('partly moved: next save finishes the move and removes the old value', part.ok2 === true && part.fin.length === 2 && !part.keys.includes('captured_photos__acctZ'), JSON.stringify(part));
// Per-owner copies are separate from the live set.
const sep = await p.evaluate(async () => { const a = await _idb.get('captured_photos'); return Object.keys(a); });
check('per-owner copy does not leak into the live set', !sep.includes('cX'), JSON.stringify(sep));
// Delete removes every record of that set only.
const del = await p.evaluate(async () => { await _idb.del('captured_photos__acctZ'); const keys = (await _idb.keys()).map(String); return { z: keys.filter(k => k.indexOf('captured_photos__acctZ') === 0), live: keys.filter(k => k.indexOf('captured_photos#') === 0).length }; });
check('delete removes that set and leaves the live one', del.z.length === 0 && del.live === 3, JSON.stringify(del));
// Saving the same thing twice writes no photo.
const idem = await p.evaluate(async () => { const orig = IDBObjectStore.prototype.put; let n = 0; IDBObjectStore.prototype.put = function (v, k) { if (String(k).includes('#r#')) n++; return orig.call(this, v, k); }; await persistCapturedPhotos(); await persistCapturedPhotos(); IDBObjectStore.prototype.put = orig; return n; });
check('saving with no change writes no photo', idem === 0, String(idem));
// An older build (a rollback) writes the old single value again: its newer photo is not hidden.
const roll = await p.evaluate(async () => { await new Promise(res => { const rq = indexedDB.open('slickchart', 1); rq.onsuccess = () => { const t = rq.result.transaction('kv', 'readwrite'); t.objectStore('kv').put({ cOld: [{ pid: 'ph_roll', url: 'R', ts: 5 }] }, 'captured_photos'); t.oncomplete = res; }; }); const v = await _idb.get('captured_photos'); const r = (v.cOld || []).map(x => x.pid).sort(); capturedPhotos.cOld.push({ pid: 'ph_roll', url: 'R', ts: 5 }); await persistCapturedPhotos(); const k = (await _idb.keys()).map(String); return { r, legacy: k.includes('captured_photos') }; });
check('a value an older build wrote is read too, then moved', JSON.stringify(roll.r) === '["ph_new1","ph_old2","ph_roll"]' && !roll.legacy, JSON.stringify(roll));
await p.evaluate(async () => { capturedPhotos.cOld = capturedPhotos.cOld.filter(x => x.pid !== 'ph_roll'); await persistCapturedPhotos(); });
// A reload reads the set back into the app.
await p.reload(); await p.waitForTimeout(7000);
const after = await p.evaluate(async () => { await _initCapturedPhotos(); return (capturedPhotos.cOld || []).map(x => x.pid).sort(); });
check('after reload the app has the photos', JSON.stringify(after) === '["ph_new1","ph_old2"]', JSON.stringify(after));
await b.close();
console.log(fail ? fail + ' FAILED (' + E + ')' : 'all passed (' + E + ')'); process.exit(fail ? 1 : 0);
