// The end of a subscription's current billing period, in Unix seconds (0 if unknown).
// Stripe removed current_period_end from the Subscription object in API 2025-03-31.basil and moved it
// to each subscription item ("current_period_start and current_period_end fields are no longer
// available on the subscription resource ... access the subscription item's billing periods directly
// using items.data.current_period_end", docs.stripe.com/changelog/basil/2025-03-31/
// deprecate-subscription-current-period-start-and-end). Our events arrive as 2026-06-24.dahlia, so
// sub.current_period_end is always undefined. Read the old field first (older API versions), then the
// items. With several items the subscription's period ends at the earliest item end (Stripe's
// mixed-interval docs), so take the minimum.
export function subPeriodEnd(sub) {
  if (!sub) return 0;
  if (sub.current_period_end) return Number(sub.current_period_end) || 0;
  const items = (sub.items && Array.isArray(sub.items.data)) ? sub.items.data : [];
  const ends = items.map(i => Number(i && i.current_period_end) || 0).filter(n => n > 0);
  return ends.length ? Math.min(...ends) : 0;
}
