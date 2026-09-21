/**
 * Pure cleaning-buffer rules (issue #24/25) — client-safe, no DB deps.
 * lib/buffer.ts re-exports these and adds the DB-bound operations.
 */
export const BUFFER_CHOICES = [0, 15, 30] as const;

export function bufferOk(v: unknown): v is 0 | 15 | 30 {
  return v === 0 || v === 15 || v === 30;
}

export function occupiedEnd(
  endMs: number,
  status: string,
  bufferMin: number,
): number {
  return status === "blocked" ? endMs : endMs + bufferMin * 60_000;
}

export interface IntervalStatus {
  start: number;
  end: number;
  status: string;
}

/**
 * A new booking [s, e) conflicts when it overlaps the extended occupancy
 * of any live booking: [ex.start, ex.end + buffer) — covering both "too
 * soon after" and "ends too close before" symmetrically.
 */
export function bufferConflicts(
  s: number,
  e: number,
  bufferMin: number,
  existing: IntervalStatus[],
): boolean {
  return existing.some((ex) => {
    const buf = ex.status === "blocked" ? 0 : bufferMin;
    return s < ex.end + buf * 60_000 && ex.start < e + buf * 60_000;
  });
}

/** Free intervals inside [fromMs, toMs) between live bookings. */
export function freeGaps(
  fromMs: number,
  toMs: number,
  bookings: { start: number; end: number; status: string }[],
): { start: number; end: number }[] {
  const live = bookings
    .filter((b) => b.status !== "cancelled")
    .map((b) => ({ start: b.start, end: b.end }))
    .sort((a, b) => a.start - b.start);
  const gaps: { start: number; end: number }[] = [];
  let cur = fromMs;
  for (const b of live) {
    if (b.start > cur) {
      const end = Math.min(b.start, toMs);
      if (end > cur) gaps.push({ start: cur, end });
    }
    cur = Math.max(cur, b.end);
    if (cur >= toMs) break;
  }
  if (cur < toMs) gaps.push({ start: cur, end: toMs });
  return gaps;
}
