// POST /api/admin/sample-cleanup-backup   Authorization: Monitor <key>  — FOUNDER-ONLY.
//
// Ashley, 2026-12-18, on the leftover sample data found in 26 real accounts: "Clear it all, backups
// kept". Before the provider app's cleanup (_healSampleLeftovers) runs anywhere, this keeps a copy of
// every library that cleanup can touch, for every account that holds sample data, in kv_history with
// reason 'before-sample-cleanup' (never pruned; restorable from the founder Recover clients screen
// like any earlier copy). The copy is made inside the database (INSERT ... SELECT), so no provider's
// data passes through this function. Taken once per account and key: running it again adds nothing.
// GET reports what is (or would be) backed up, writing nothing. Nothing here changes a provider's data.
import { dbEnabled, sql } from '../../lib/db.js';
import { monitorKeyOk } from '../feedback.js';
import { ensureHistoryTable } from '../../lib/kv-history.js';
import { residueLikePatterns, isResidueLogKey, SAMPLE_CLEANUP_KEYS } from '../../lib/outbound-guard.js';

const REASON = 'before-sample-cleanup';
const tail = id => '…' + String(id || '').slice(-4);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }
  if (!dbEnabled()) { res.status(503).json({ error: 'database not configured' }); return; }
  const q = sql();
  const owner = String(process.env.OWNER_EMAIL || '').trim().toLowerCase();
  let ok = false; try { ok = await monitorKeyOk(req, q, owner); } catch (e) { ok = false; }
  if (!ok) { res.status(403).json({ error: 'forbidden' }); return; }
  try {
    await ensureHistoryTable();
    const pats = residueLikePatterns();
    const hits = await q`SELECT owner, k FROM kv WHERE pg_column_size(v) < 3000000 AND v ILIKE ANY(${pats}::text[])`;
    const owners = new Set(hits.filter(r => !isResidueLogKey(r.k)).map(r => r.owner));
    let sampleClientOwners = [];
    try {
      sampleClientOwners = (await q`SELECT DISTINCT provider_id FROM clients WHERE deleted_at IS NULL
        AND lower(email) IN ('maya.r@example.com','sophie.t@example.com','priya.p@example.com','maya@email.com')`).map(r => r.provider_id);
    } catch (e) {}
    sampleClientOwners.forEach(o => owners.add(o));
    const doWrite = req.method === 'POST';
    const out = { accounts: owners.size, wrote: doWrite, perAccount: [] };
    for (const o of owners) {
      // One account at a time (CLAUDE.md §0.9). Only keys this account actually has.
      const have = (await q`SELECT k FROM kv WHERE owner = ${o} AND k = ANY(${SAMPLE_CLEANUP_KEYS})`).map(r => r.k);
      const already = new Set((await q`SELECT DISTINCT k FROM kv_history WHERE owner = ${o} AND reason = ${REASON}`).map(r => r.k));
      const todo = have.filter(k => !already.has(k));
      if (doWrite && todo.length) {
        await q`INSERT INTO kv_history (owner, k, v, bytes, items, reason)
          SELECT owner, k, v, length(v), NULL, ${REASON} FROM kv WHERE owner = ${o} AND k = ANY(${todo})`;
      }
      out.perAccount.push({ account: tail(o), keys: have.length, alreadyBackedUp: already.size, [doWrite ? 'backedUpNow' : 'wouldBackUp']: todo.length });
    }
    if (doWrite) {
      const n = await q`SELECT count(*)::int AS n, count(DISTINCT owner)::int AS a FROM kv_history WHERE reason = ${REASON}`;
      out.totalCopies = n[0].n; out.totalAccounts = n[0].a;
    }
    res.status(200).json(out);
  } catch (e) {
    console.error('[sample-cleanup-backup]', e && e.stack || e);
    res.status(500).json({ error: 'failed', detail: String(e && e.message).slice(0, 200) });
  }
}
