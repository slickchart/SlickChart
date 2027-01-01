#!/usr/bin/env node
// CI: the client list sent as a small change (lib/kv-delta.js, 2026-12-31). The app's copy of the rebuild
// (_applyKvPatch / _fnv32 in slickchart.html) must give byte-for-byte what the server's does, and every patch
// the server would send must rebuild the stored text exactly. Random client lists and edits: change, add,
// remove, reorder, unicode, numbers, nested lists, integer-like ids, "__proto__".
const fs = require('fs'), path = require('path');
(async () => {
  const lib = await import(path.join(__dirname, '..', 'lib', 'kv-delta.js'));
  const html = fs.readFileSync(path.join(__dirname, '..', 'slickchart.html'), 'utf8');
  const grab = (name) => { const i = html.indexOf('function ' + name + '('); if (i < 0) throw new Error(name + ' missing from slickchart.html'); let d = 0, j = html.indexOf('{', i);
    for (; j < html.length; j++) { if (html[j] === '{') d++; else if (html[j] === '}') { d--; if (!d) break; } } return html.slice(i, j + 1); };
  const app = new Function(grab('_fnv32') + '\n' + grab('_applyKvPatch') + '\nreturn {fnv:_fnv32, apply:_applyKvPatch};')();
  let bad = 0, n = 0, patched = 0; const fail = (m) => { if (bad++ < 10) console.log('FAIL ' + m); };
  let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const word = () => ['Ava', 'Zoë', 'Łucja', 'María José', '李', 'O\'Neil', 'a"b\\c', '\u2028x', '😀'][Math.floor(rnd() * 9)];
  const rec = (i) => ({ id: 'c' + i, name: word() + ' ' + i, notes: rnd() < 0.3 ? word().repeat(Math.floor(rnd() * 5)) : '', _uAt: Math.floor(rnd() * 2e12), score: rnd() < 0.2 ? rnd() * 100 : 0, visits: rnd() < 0.3 ? [{ d: '2026-12-01', tx: word() }] : [], flag: rnd() < 0.5 });
  for (let t = 0; t < 400; t++) {
    const N = 5 + Math.floor(rnd() * 80); const o = {};
    for (let i = 0; i < N; i++) { const id = rnd() < 0.1 ? String(1000 + i) : (rnd() < 0.5 ? 'sq_' : 'c_') + i; o[id] = rec(i); }
    const m = JSON.parse(JSON.stringify(o)); const ids = Object.keys(m);
    const kind = t % 6;
    if (kind <= 2) { for (let e = 0; e < 1 + Math.floor(rnd() * 3); e++) { const id = ids[Math.floor(rnd() * ids.length)]; m[id].notes += ' edit ' + word(); m[id]._uAt++; } }
    if (kind === 3) { delete m[ids[0]]; m['new_' + t] = rec(999); }
    if (kind === 4) { const r = {}; ids.slice().reverse().forEach(k => { r[k] = m[k]; }); Object.keys(m).forEach(k => delete m[k]); Object.assign(m, r); m[ids[1]].flag = !m[ids[1]].flag; }
    if (kind === 5 && t % 12 === 5) { m['__proto__x'] = rec(1); }
    const a = JSON.stringify(o), b = JSON.stringify(m); n++;
    const p = lib.makePatch(a, b);
    if (!p) continue; patched++;
    const wire = JSON.parse(JSON.stringify(p));   // what actually crosses the network
    const s1 = lib.applyPatch(a, wire), s2 = app.apply(a, wire);
    if (s1 !== b) fail('server rebuild differs (case ' + t + ')');
    if (s2 !== b) fail('app rebuild differs (case ' + t + ')');
    if (lib.fnv32(b) !== app.fnv(b)) fail('checksums differ (case ' + t + ')');
  }
  // A patch is never offered for the same text, a non-object, or a key named __proto__.
  if (lib.makePatch('{"a":1}', '{"a":1}') !== null) fail('same text made a patch');
  if (lib.makePatch('[1,2]', '[1,3]') !== null) fail('a list made a patch');
  if (lib.makePatch('{"a":1,"b":2}', '{"a":1,"b":2,"__proto__":{"x":1}}') !== null) fail('__proto__ made a patch');
  if (app.apply('{"a":1}', { set: {}, order: ['a', 'zz'] }) !== null) fail('app rebuilt a key that exists nowhere');
  console.log(n + ' random edits, ' + patched + ' sent as patches, ' + (bad ? bad + ' problem(s)' : 'all rebuilt exactly on both sides'));
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ' + (e && e.message)); process.exit(1); });
