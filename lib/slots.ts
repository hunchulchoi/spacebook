export interface Interval {
  start: Date;
  end: Date;
}

export interface Slot extends Interval {
  taken: boolean;
}

/** Half-open interval overlap: [a.start, a.end) ∩ [b.start, b.end) */
export function rangesOverlap(
  a: { start: number; end: number },
  b: { start: number; end: number },
): boolean {
  return a.start < b.end && b.start < a.end;
}

/** Build 30-minute chips from openHour..closeHour on a given UTC day boundary. */
export function buildSlots({
  openHour,
  closeHour,
  dayStartUtcMs,
  bookings = [],
  stepMin = 30,
}: {
  openHour: number;
  closeHour: number;
  dayStartUtcMs: number;
  bookings?: Interval[];
  stepMin?: number;
}): Slot[] {
  const step = stepMin * 60_000;
  const out: Slot[] = [];
  for (
    let t = dayStartUtcMs + openHour * 3600_000;
    t < dayStartUtcMs + closeHour * 3600_000;
    t += step
  ) {
    const end = t + step;
    out.push({
      start: new Date(t),
      end: new Date(end),
      taken: bookings.some((b) =>
        rangesOverlap(
          { start: t, end },
          { start: b.start.getTime(), end: b.end.getTime() },
        ),
      ),
    });
  }
  return out;
}

/** Merge a contiguous chip selection into one interval; null if it spans a taken chip. */
export function selectionFromChips(chips: Slot[]): Interval | null {
  if (chips.length === 0) return null;
  if (chips.some((c) => c.taken)) return null;
  const sorted = [...chips].sort(
    (a, b) => a.start.getTime() - b.start.getTime(),
  );
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].start.getTime() !== sorted[i - 1].end.getTime()) return null;
  }
  return { start: sorted[0].start, end: sorted[sorted.length - 1].end };
}

/** Fixed packages per spec: Day 10:00–17:00, Overnight 19:00→next 08:00. */
export const PACKAGES = {
  day: { startHour: 10, endHour: 17, daySpan: 0 },
  overnight: { startHour: 19, endHour: 8, daySpan: 1 },
} as const;
export type PackageKey = keyof typeof PACKAGES;

export function packageInterval(
  key: PackageKey,
  dayStartUtcMs: number,
): Interval {
  const p = PACKAGES[key];
  return {
    start: new Date(dayStartUtcMs + p.startHour * 3600_000),
    end: new Date(dayStartUtcMs + (p.daySpan * 24 + p.endHour) * 3600_000),
  };
}

/** Price = billed half-hours × (hourlyPrice / 2). */
export function priceForSelection(
  sel: Interval,
  hourlyPrice: number,
): number {
  const hours = (sel.end.getTime() - sel.start.getTime()) / 3600_000;
  return Math.round(hours * 2) * Math.round(hourlyPrice / 2);
}
