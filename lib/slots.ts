const KST = 9 * 3600_000;
const DAY_MS = 24 * 3600_000;

export interface Interval {
  start: Date;
  end: Date;
}

export interface Slot extends Interval {
  taken: boolean;
  /** fully elapsed (end <= nowMs) — hidden from the chip list */
  past: boolean;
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
  nowMs,
}: {
  openHour: number;
  closeHour: number;
  dayStartUtcMs: number;
  bookings?: Interval[];
  stepMin?: number;
  /** slots ending at/before this instant are disabled (past) */
  nowMs?: number;
}): Slot[] {
  const step = stepMin * 60_000;
  const out: Slot[] = [];
  for (
    let t = dayStartUtcMs + openHour * 3600_000;
    t < dayStartUtcMs + closeHour * 3600_000;
    t += step
  ) {
    const end = t + step;
    const past = nowMs !== undefined && end <= nowMs;
    out.push({
      start: new Date(t),
      end: new Date(end),
      past,
      taken:
        past ||
        bookings.some((b) =>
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

/**
 * Chip tap semantics: first tap anchors; tapping outside the current
 * range extends to a contiguous block (only when every spanned chip is
 * free); tapping an edge chip shrinks; tapping inside resets to that
 * chip. Returns the new index list — never duplicates indices, since
 * duplicates break selectionFromChips' contiguity check.
 */
export function nextChipPick(
  picked: number[],
  i: number,
  slots: Slot[],
): number[] {
  if (picked.includes(i)) {
    if (i === Math.min(...picked) || i === Math.max(...picked)) {
      return picked.filter((x) => x !== i);
    }
    return [i];
  }
  if (picked.length === 0) return [i];
  const min = Math.min(...picked);
  const max = Math.max(...picked);
  if (i < min) {
    const range = slots.slice(i, max + 1);
    return range.every((s) => !s.taken) ? range.map((_, k) => i + k) : [i];
  }
  if (i > max) {
    const range = slots.slice(min, i + 1);
    return range.every((s) => !s.taken) ? range.map((_, k) => min + k) : [i];
  }
  return [i];
}

/** Minimum booking length per spec: 2 hours = four 30-min chips. */
export const MIN_BOOKING_SLOTS = 4;

/**
 * Drag selection: contiguous range between the anchor (pointerdown) and
 * the hovered chip. Taken chips cannot be crossed — the range clamps at
 * the first taken chip on the drag side. Returns [] when the anchor
 * itself is unavailable.
 */
export function dragPick(
  anchor: number,
  hover: number,
  slots: Slot[],
): number[] {
  if (anchor < 0 || anchor >= slots.length || slots[anchor].taken) return [];
  let end = hover;
  if (hover > anchor) {
    for (let i = anchor; i <= hover && i < slots.length; i++) {
      if (slots[i].taken) {
        end = i - 1;
        break;
      }
    }
    if (end >= slots.length) end = slots.length - 1;
  } else {
    for (let i = anchor; i >= hover && i >= 0; i--) {
      if (slots[i].taken) {
        end = i + 1;
        break;
      }
    }
    if (end < 0) end = 0;
  }
  const s = Math.min(anchor, end);
  const e = Math.max(anchor, end);
  const out: number[] = [];
  for (let i = s; i <= e; i++) out.push(i);
  return out;
}

/**
 * Auto-expand a sub-2h selection to the minimum length. Deterministic:
 * extend the end first (next valid boundary), then the start. Returns
 * `ok: false` when adjacent taken/edge chips make 2h impossible — the
 * caller keeps the raw selection and explains the failure inline.
 */
export function expandToMin(
  picked: number[],
  slots: Slot[],
  minSlots: number = MIN_BOOKING_SLOTS,
): { picked: number[]; adjusted: boolean; ok: boolean } {
  if (picked.length === 0) return { picked, adjusted: false, ok: false };
  const lo0 = Math.min(...picked);
  const hi0 = Math.max(...picked);
  // Input must be a contiguous run of untaken chips.
  for (let i = lo0; i <= hi0; i++) {
    if (slots[i].taken || !picked.includes(i))
      return { picked, adjusted: false, ok: false };
  }
  if (picked.length >= minSlots) return { picked, adjusted: false, ok: true };
  let lo = lo0;
  let hi = hi0;
  while (hi - lo + 1 < minSlots && hi + 1 < slots.length && !slots[hi + 1].taken)
    hi++;
  while (hi - lo + 1 < minSlots && lo - 1 >= 0 && !slots[lo - 1].taken) lo--;
  if (hi - lo + 1 < minSlots) return { picked, adjusted: false, ok: false };
  const next: number[] = [];
  for (let i = lo; i <= hi; i++) next.push(i);
  return { picked: next, adjusted: true, ok: true };
}

/** A selection is bookable only if it overlaps no existing booking. */
export function isAvailable(sel: Interval, bookings: Interval[]): boolean {
  const s = sel.start.getTime();
  const e = sel.end.getTime();
  return !bookings.some((b) =>
    rangesOverlap(
      { start: s, end: e },
      { start: b.start.getTime(), end: b.end.getTime() },
    ),
  );
}

/** Price = duration(h) × hourlyPrice, billed per 30-min unit. */
export function priceForSelection(
  sel: Interval,
  hourlyPrice: number,
): number {
  const hours = (sel.end.getTime() - sel.start.getTime()) / 3600_000;
  return Math.round(hours * hourlyPrice);
}

/**
 * Latest allowed end for a +1h extension (issue #25) — same rule as
 * moveBooking: the booking's KST business day is the day containing
 * `startMs`. If the current end already runs past midnight (overnight
 * package), the cap is next-day openHour; otherwise same-day closeHour.
 */
export function extensionEndCapMs(
  startMs: number,
  endMs: number,
  openHour: number,
  closeHour: number,
): number {
  const kstDayUtc = Math.floor((startMs + KST) / DAY_MS) * DAY_MS - KST;
  return endMs > kstDayUtc + DAY_MS
    ? kstDayUtc + (24 + openHour) * 3600_000
    : kstDayUtc + closeHour * 3600_000;
}
