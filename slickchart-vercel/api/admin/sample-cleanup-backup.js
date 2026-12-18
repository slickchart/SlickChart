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
    // ?detail=<last 4 of an account id>: why that account still holds sample data — which client-list
    // entries carry a sample address and what shape they have (sample people are invented, so nothing
    // real is shown), plus the flags the app's cleanup reads. Read-only.
    const det = String((req.query && req.query.detail) || '');
    if (det && req.method === 'GET') {
      let o = [...owners].find(x => String(x).endsWith(det));
      if (!o && /^[a-z0-9._-]{3}$/i.test(det)) {   // or the first 3 letters of her email, as the sweep shows it
        const pr = await q`SELECT id FROM providers WHERE id = ANY(${[...owners]}) AND lower(email) LIKE ${det.toLowerCase() + '%'}`;
        if (pr.length === 1) o = pr[0].id;
      }
      if (!o) { res.status(404).json({ error: 'no such account in the list' }); return; }
      const ents = await q`SELECT e.key AS id, left(e.value::text, 300) AS v, jsonb_typeof(e.value) AS t
        FROM kv, jsonb_each(CASE WHEN jsonb_typeof(kv.v::jsonb) = 'object' THEN kv.v::jsonb ELSE '{}'::jsonb END) e
        WHERE kv.owner = ${o} AND kv.k = 'sc_clients' AND e.value::text ILIKE ANY(${pats}::text[])`;
      const flags = await q`SELECT k, v, updated_at FROM kv WHERE owner = ${o}
        AND k IN ('sc_hide_sample','sc_sample_healed','sc_deleted_clients','sc_undeleted_clients','sc_wsname')`;
      const clMeta = await q`SELECT updated_at, length(v) AS bytes FROM kv WHERE owner = ${o} AND k = 'sc_clients'`;
      const bz = await q`SELECT left(v, 400) AS v, updated_at FROM kv WHERE owner = ${o} AND k = 'sc_bizinfo'`;
      const tbl = await q`SELECT id, left(email, 3) AS e3, deleted_at FROM clients WHERE provider_id = ${o}
        AND lower(email) IN ('maya.r@example.com','sophie.t@example.com','priya.p@example.com','maya@email.com')`;
      res.status(200).json({ account: tail(o), clientsKv: clMeta[0] || null, clientEntries: ents, flags: flags.map(f => ({ k: f.k, updated: f.updated_at, v: /deleted_clients/.test(f.k) ? (String(f.v).match(/"(maya|sophie|priya)":\s*-?\d+/g) || []).join(' ') : String(f.v).slice(0, 200) })), bizinfo: bz[0] || null, table: tbl });
      return;
    }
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
