// Every look, with its own accent AND with pale/dark brand colours: all text colours the page uses
// must read at 4.5:1 on the page background and the card surface (board review 2026-12-17).
import { TEMPLATES } from '../../slickchart-vercel/lib/site-templates.js';
import { contrast, readableOn, buttonColors } from '../../slickchart-vercel/lib/site-page.js';
let fails = 0;
const brands = [null, '#2bc7ac', '#f5e6c8', '#fff4f8', '#111111', '#7a5cff', '#ffd400'];
for (const t of TEMPLATES) for (const b of brands) {
  const acc = b || t.accent;
  const btn = buttonColors(acc), tx = readableOn(acc, [t.bg, t.surface], t.dark, 4.5), mu = readableOn(t.muted, [t.bg, t.surface], t.dark, 4.5);
  const checks = [['ink/bg', contrast(t.ink, t.bg)], ['ink/surf', contrast(t.ink, t.surface)], ['muted/bg', contrast(mu, t.bg)], ['muted/surf', contrast(mu, t.surface)], ['accentText/bg', contrast(tx, t.bg)], ['accentText/surf', contrast(tx, t.surface)], ['button', contrast(btn.ink, btn.bg)]];
  for (const [k, v] of checks) if (v < 4.5) { fails++; console.log('FAIL', t.id, b || '(own)', k, v.toFixed(2)); }
}
console.log(fails ? fails + ' failures' : 'PASS all 15 looks x 7 colours: every text pair >= 4.5:1');
process.exit(fails ? 1 : 0);
