// GET /api/admin/site-audit   Authorization: Monitor <key>   — FOUNDER-ONLY, READ-ONLY.
//
// Written 2026-12-18 after Ashley found her own website had NO Book button and 48 products nobody could
// buy, after a board review that only ever looked at made-up sample providers. This is the real-account
// dry run the Safety Board's gate asks for (CLAUDE.md §0c.2): for every account that has set up its
// website, the way a visitor books and how many of its products a visitor can actually buy, as numbers.
// Run it before any change to the website ships, and read `problems` first.
//
// Reads ONE account at a time (CLAUDE.md §0.9). Gated by the founder's revocable Monitor key
// (api/feedback.js monitorKeyOk), never a request field. Nothing here writes or sends. No client data:
// only the account's own settings, counted.
import { dbEnabled, sql, getKVValue } from '../../lib/db.js';
import { monitorKeyOk } from '../feedback.js';
import { getSiteConfig } from '../../lib/site.js';
import { getSlugForProvider } from '../../lib/consult.js';
import { getBookingConfig, getHours } from '../../lib/booking.js';
import { readBizInfo } from '../../lib/biz-info.js';
import { bookPath, shopItems, siteMenu, buyWays } from '../../lib/site-render.js';

const lc = (s) => String(s || '').trim().toLowerCase();

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!dbEnabled()) { res.status(503).json({ error: 'database not configured' }); return; }
  const q = sql();
  let ok = false; try { ok = await monitorKeyOk(req, q, lc(process.env.OWNER_EMAIL)); } catch (e) { ok = false; }
  if (!ok) { res.status(403).json({ error: 'forbidden' }); return; }
  let ids = [];
  try { ids = (await q`SELECT provider_id, published FROM provider_sites ORDER BY updated_at DESC LIMIT 500`) || []; } catch (e) { ids = []; }
  const accounts = [], problems = [];
  for (const row of ids) {
    const id = String(row.provider_id || '');
    try {
      const [site, slug, bc, hrs, biz] = await Promise.all([getSiteConfig(id), getSlugForProvider(id).catch(() => ''), getBookingConfig(id),
        getHours(id).catch(() => null), readBizInfo(id, getKVValue).catch(() => ({}))]);
      const bp = bookPath(slug || 'x', bc, hrs, site, biz);
      const shopOn = (site.sections || []).some(s => s.id === 'shop' && s.on);
      let amzStore = '';
      try { const a = JSON.parse(await getKVValue(id, 'sc_amazon_assoc') || 'null'); amzStore = a && a.store ? String(a.store) : ''; } catch (e) { amzStore = ''; }
      const prods = shopOn ? shopItems(await getKVValue(id, 'sc_shop_catalog').catch(() => null)) : [];
      const ctx = { bookHow: bp.how, bookHref: bp.href, amzStore, phone: site.showPhone ? biz.phone : '', email: site.showEmail ? biz.email : '' };
      const noWay = prods.filter(p => !buyWays(p, ctx).length).length;
      const menu = await siteMenu(id, bc, true).catch(() => null);
      const a = { id: id.slice(-4), name: String((biz && biz.name) || '').slice(0, 60), live: !!site.on, book: bp.how,
        services: Array.isArray(menu) ? menu.length : null, servicesFrom: menu && menu.from || '', products: prods.length, productsNoWayToBuy: noWay };
      accounts.push(a);
      if (a.book === 'none') problems.push(`${a.name || a.id}: no way to book from the website${a.live ? ' (LIVE)' : ''}`);
      if (noWay) problems.push(`${a.name || a.id}: ${noWay} of ${prods.length} products have no way to buy`);
      if (a.services === 0) problems.push(`${a.name || a.id}: no services on the website`);
    } catch (e) { accounts.push({ id: id.slice(-4), error: String(e && e.message || e).slice(0, 120) }); }
  }
  res.status(200).json({ ok: true, checked: accounts.length, problems, accounts });
}
