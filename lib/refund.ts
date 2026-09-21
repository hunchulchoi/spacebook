const DAY_MS = 24 * 3600_000;
const KST_MS = 9 * 3600_000;

/** calendar day (KST) containing the given instant */
function kstDay(ms: number): number {
  return Math.floor((ms + KST_MS) / DAY_MS);
}

/**
 * Refund policy (docs/07): calendar-day based —
 * 100% until D-8 (KST), 50% until D-3, 0% from D-2 through after start.
 * Time-of-day never flips the tier; only the KST date difference matters.
 */
export function refundRate(startAtMs: number, nowMs: number): 100 | 50 | 0 {
  const dDiff = kstDay(startAtMs) - kstDay(nowMs);
  if (dDiff >= 8) return 100;
  if (dDiff >= 3) return 50;
  return 0;
}

export function refundAmount(
  totalPrice: number,
  startAtMs: number,
  nowMs: number,
): number {
  return Math.round((totalPrice * refundRate(startAtMs, nowMs)) / 100);
}
