// Device reports (2026-10-17). Each signed-in device sends a small health report about ITSELF when the
// app opens: build, kind of app, whether its own storage works, and COUNTS of what it holds (summaries,
// clients, homecare, logo yes/no). No names, no notes, no client data. One row per provider per
// device, overwritten each time, read only by the founder recovery screen. Ashley asked for this so a
// provider who is already helping is never asked to run a diagnostic by hand.
import { sql } from './db.js';

let _ready = false;
export async function ensureDeviceReportsTable() {
  if (_ready) return;
  const q = sql();
  await q`CREATE TABLE IF NOT EXISTS device_reports (
    provider_id text NOT NULL,
    device_key text NOT NULL,
    report jsonb NOT NULL,
    updated_at timestamptz DEFAULT now(),
    PRIMARY KEY (provider_id, device_key)
  )`;
  _ready = true;
}

// Only these fields, only these shapes. Anything else is dropped, so a report can never carry text.
const NUM = ['typingUnsaved', 'typingUnsavedChars', 'summaryClients', 'summaryEntries', 'summariesOpen', 'homecareClients', 'clientsSaved', 'clientsOpen', 'storageKB', 'unsent', 'unsentStale', 'memOnly', 'dupesMerged', 'dupesLeft', 'evPollStatus', 'evPollFails', 'evPollOkAgoMin', 'setupCore', 'setupCoreOf', 'diskFreeMB', 'diskQuotaMB', 'summaryFirstAt'];
const BOOL = ['logo', 'idbWorks', 'idbOff', 'standalone', 'native'];
// clientsGone: the last few clients this device took off her list and why, as ids (never names).
// idbWhy/idbOff/diskFreeMB/diskQuotaMB: why the phone's big-item storage failed and how full it is. The app
// sent these from 2026-11 but they were not on this list, so every storage alert said nothing about why
// (found 2026-12-08). memKeys: the NAMES of saved items a full phone holds only in memory, a client id masked.
// pushPerm/pushPost/pushEnds: whether the phone is linked for alerts; pushEnds is the LAST 6 characters
// of its push address only, enough to match it against native_push_tokens, never the address itself.
const STR = { build: 24, kind: 24, platform: 24, offloaded: 300, reloadFails: 300, email: 120, clientsGone: 1200, pushPerm: 16, pushPost: 120, pushEnds: 6, dupesWhy: 200, idbWhy: 140, memKeys: 260 };
// Setup checklist step ids (2026-12-09): lowercase words and commas only, so it can never carry text.
const IDS = { setupDone: 160, setupNext: 24 };
export function cleanReport(r) {
  const out = {};
  if (!r || typeof r !== 'object') return out;
  for (const k of Object.keys(IDS)) if (typeof r[k] === 'string') out[k] = r[k].toLowerCase().replace(/[^a-z,]/g, '').slice(0, IDS[k]);
  for (const k of NUM) { const n = Number(r[k]); if (Number.isFinite(n) && n >= 0 && n < (k === 'summaryFirstAt' ? 1e14 : 1e9)) out[k] = Math.round(n); }
  for (const k of BOOL) if (typeof r[k] === 'boolean') out[k] = r[k];
  for (const k of Object.keys(STR)) if (typeof r[k] === 'string') out[k] = r[k].slice(0, STR[k]);
  return out;
}

export async function saveDeviceReport(providerId, deviceKey, report) {
  await ensureDeviceReportsTable();
  const q = sql();
  const r = JSON.stringify(cleanReport(report));
  await q`INSERT INTO device_reports (provider_id, device_key, report, updated_at)
          VALUES (${providerId}, ${deviceKey}, ${r}::jsonb, now())
          ON CONFLICT (provider_id, device_key) DO UPDATE SET report = EXCLUDED.report, updated_at = now()`;
}

export async function listDeviceReports(providerId) {
  await ensureDeviceReportsTable();
  const q = sql();
  return await q`SELECT device_key, report, updated_at FROM device_reports
                 WHERE provider_id = ${providerId} ORDER BY updated_at DESC LIMIT 12`;
}
