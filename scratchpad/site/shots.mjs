import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import fs from 'fs'; import path from 'path';
const dir = path.dirname(new URL(import.meta.url).pathname);
const ids = (process.argv[2] || 'linen').split(',');
const w = parseInt(process.argv[3] || '390', 10);
const b = await pw.chromium.launch();
const p = await b.newPage({ viewport: { width: w, height: 844 } });
const map = { aaaaaa111111: 0, bbbbbb222222: 1, cccccc333333: 2, dddddd444444: 3, eeeeee555555: 4 };
await p.route('**/api/site-photo**', r => { const id = new URL(r.request().url()).searchParams.get('id'); r.fulfill({ body: fs.readFileSync(path.join(dir, 'ph' + (map[id] || 0) + '.jpg')), contentType: 'image/jpeg' }); });
await p.route('**/assets/fonts/**', r => { const f = path.join(dir, '../../slickchart-vercel', new URL(r.request().url()).pathname); r.fulfill({ body: fs.readFileSync(f), contentType: 'font/woff2' }); });
for (const id of ids) {
  const html = fs.readFileSync(path.join(dir, 'out', id + '.html'), 'utf8');
  await p.route('https://slickchart.app/book/x', r => r.fulfill({ body: html, contentType: 'text/html' }));
  await p.goto('https://slickchart.app/book/x'); await p.waitForTimeout(400);
  await p.screenshot({ path: path.join(dir, 'shot-' + id + '-' + w + '.png'), fullPage: process.argv[4] === 'full' });
  await p.unroute('https://slickchart.app/book/x');
}
await b.close();
