# Safety Board backlog (ranked; at most 3 Now)

## Now
1. **Read the first live `demo-residue` result** and list every account still holding sample data, by
   library. Healing it changes live data: one question to Ashley with the list. (2026-12-18)
2. **Client-message dry run tool:** one read-only founder endpoint that composes what each
   client-facing sender (appointment reminders, check-in nudges, review requests, booking emails) would
   send for every real account in the next 48 hours, masked, and flags empty or sample fields. Gate
   question B4 then has a button. (2026-12-18)
3. **Sample-data heal on read for client-facing libraries** (products/affiliate links, shop bundles,
   forms) the way `lib/biz-info.js` does for business details, if the residue check finds any there.

## Next
- Audit every place the app SHOWS a client something (client app, booking page, public provider page)
  for the same sample values, not only what is sent.
- Review admin/founder endpoints for unmasked client details (seat 3).

## Later
- Monthly standards refresh (first Monday).
