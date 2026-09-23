import { describe, it, expect } from "vitest";
import {
  buildSlots,
  rangesOverlap,
  selectionFromChips,
  packageInterval,
  isAvailable,
  nextChipPick,
  dragPick,
  expandToMin,
  priceForSelection,
  PACKAGES,
  type Interval,
} from "@/lib/slots";

const H = 3600_000;
const day0 = Date.UTC(2030, 0, 5, 0, 0, 0); // arbitrary UTC midnight

describe("buildSlots", () => {
  it("generates 30-min chips between open and close hour", () => {
    const slots = buildSlots({ openHour: 9, closeHour: 12, dayStartUtcMs: day0 });
    expect(slots).toHaveLength(6);
    expect(slots[0].start.getTime()).toBe(day0 + 9 * H);
    expect(slots[5].end.getTime()).toBe(day0 + 12 * H);
  });

  it("flags fully-elapsed slots as past (separate from taken)", () => {
    const slots = buildSlots({
      openHour: 9,
      closeHour: 12,
      dayStartUtcMs: day0,
      nowMs: day0 + 10.5 * H, // KST 10:30
    });
    expect(slots[0].past).toBe(true); // 09:00–09:30 elapsed
    expect(slots[2].past).toBe(true); // 10:00–10:30 ends exactly at now
    expect(slots[3].past).toBe(false); // 10:30–11:00 still bookable
    expect(slots[0].taken).toBe(true); // past still blocks selection
    expect(slots[3].taken).toBe(false);
  });

  it("leaves past=false on days without nowMs", () => {
    const slots = buildSlots({ openHour: 9, closeHour: 12, dayStartUtcMs: day0 });
    expect(slots.every((s) => s.past === false)).toBe(true);
  });

  it("marks slots overlapping existing bookings as taken", () => {
    const bookings: Interval[] = [
      { start: new Date(day0 + 10 * H), end: new Date(day0 + 11 * H) },
    ];
    const slots = buildSlots({
      openHour: 9,
      closeHour: 12,
      dayStartUtcMs: day0,
      bookings,
    });
    expect(slots[2].taken).toBe(true); // 10:00-10:30
    expect(slots[3].taken).toBe(true); // 10:30-11:00
    expect(slots[0].taken).toBe(false);
    expect(slots[4].taken).toBe(false);
  });
});

describe("rangesOverlap", () => {
  it("half-open: adjacent does not overlap, partial does", () => {
    const a = { start: 0, end: 10 };
    expect(rangesOverlap(a, { start: 10, end: 20 })).toBe(false);
    expect(rangesOverlap(a, { start: 9, end: 11 })).toBe(true);
  });
});

describe("selectionFromChips", () => {
  const slots = buildSlots({ openHour: 9, closeHour: 12, dayStartUtcMs: day0 });

  it("contiguous range merges into one interval", () => {
    const sel = selectionFromChips([slots[0], slots[1], slots[2]]);
    expect(sel).not.toBeNull();
    expect(sel!.start.getTime()).toBe(day0 + 9 * H);
    expect(sel!.end.getTime()).toBe(day0 + 10.5 * H);
  });

  it("rejects range containing a taken chip", () => {
    const s1 = { ...slots[1], taken: true };
    expect(selectionFromChips([slots[0], s1, slots[2]])).toBeNull();
  });

  it("returns null for empty selection", () => {
    expect(selectionFromChips([])).toBeNull();
  });
});

describe("PACKAGES", () => {
  it("Day = 10:00-17:00, Overnight = 19:00-next 08:00", () => {
    expect(PACKAGES.day).toEqual({ startHour: 10, endHour: 17, daySpan: 0 });
    expect(PACKAGES.overnight).toEqual({ startHour: 19, endHour: 8, daySpan: 1 });
  });
});

describe("packageInterval + isAvailable", () => {
  it("overnight spans into next day 08:00", () => {
    const iv = packageInterval("overnight", day0);
    expect(iv.start.getTime()).toBe(day0 + 19 * H);
    expect(iv.end.getTime()).toBe(day0 + 32 * H);
  });

  it("package unavailable when a booking overlaps", () => {
    const day = packageInterval("day", day0);
    const clash: Interval[] = [
      { start: new Date(day0 + 12 * H), end: new Date(day0 + 13 * H) },
    ];
    expect(isAvailable(day, clash)).toBe(false);
    expect(isAvailable(day, [])).toBe(true);
  });

  it("overnight conflicts with early-morning next-day booking", () => {
    const on = packageInterval("overnight", day0);
    const earlyNextDay: Interval[] = [
      { start: new Date(day0 + 26 * H), end: new Date(day0 + 28 * H) }, // 02:00–04:00 next day
    ];
    expect(isAvailable(on, earlyNextDay)).toBe(false);
  });
});

describe("nextChipPick (tap semantics)", () => {
  const slots = buildSlots({ openHour: 9, closeHour: 12, dayStartUtcMs: day0 });

  it("first tap anchors a single chip", () => {
    expect(nextChipPick([], 2, slots)).toEqual([2]);
  });

  it("tapping later extends to a contiguous range without duplicates", () => {
    // regression: concatenating prev with the range duplicated indices
    // and made selectionFromChips reject a valid 10:00→12:00 pick
    const next = nextChipPick([2], 4, slots);
    expect(next).toEqual([2, 3, 4]);
    const sel = selectionFromChips(next.map((i) => slots[i]));
    expect(sel).not.toBeNull();
    expect(sel!.start.getTime()).toBe(day0 + 10 * H);
    expect(sel!.end.getTime()).toBe(day0 + 11.5 * H);
  });

  it("tapping earlier extends backward contiguously", () => {
    expect(nextChipPick([2, 3, 4], 0, slots)).toEqual([0, 1, 2, 3, 4]);
  });

  it("edge chip tap shrinks the selection", () => {
    expect(nextChipPick([0, 1, 2], 0, slots)).toEqual([1, 2]);
    expect(nextChipPick([0, 1, 2], 2, slots)).toEqual([0, 1]);
  });

  it("tapping a picked middle chip resets to it", () => {
    expect(nextChipPick([0, 1, 2], 1, slots)).toEqual([1]);
  });

  it("extension blocked by a taken chip falls back to the tapped chip", () => {
    const withTaken = slots.map((s, i) => (i === 3 ? { ...s, taken: true } : s));
    expect(nextChipPick([0], 5, withTaken)).toEqual([5]);
    expect(nextChipPick([4, 5], 0, withTaken)).toEqual([0]);
  });
});

describe("priceForSelection", () => {
  it("hourly: hours × hourlyPrice", () => {
    const sel = {
      start: new Date(day0 + 10 * H),
      end: new Date(day0 + 13 * H),
    };
    expect(priceForSelection(sel, 15000)).toBe(45000);
  });

  it("bills per 30-min unit", () => {
    const sel = {
      start: new Date(day0 + 10 * H),
      end: new Date(day0 + 10.5 * H),
    };
    expect(priceForSelection(sel, 15000)).toBe(7500);
  });
});

describe("dragPick", () => {
  const slots = buildSlots({ openHour: 9, closeHour: 13, dayStartUtcMs: day0 });

  it("forward drag selects a contiguous range", () => {
    expect(dragPick(2, 5, slots)).toEqual([2, 3, 4, 5]);
  });

  it("backward drag selects a contiguous range", () => {
    expect(dragPick(5, 2, slots)).toEqual([2, 3, 4, 5]);
  });

  it("hover on the anchor selects just the anchor", () => {
    expect(dragPick(3, 3, slots)).toEqual([3]);
  });

  it("clamps at the first taken chip — cannot cross it", () => {
    const withTaken = slots.map((s, i) => (i === 4 ? { ...s, taken: true } : s));
    expect(dragPick(1, 7, withTaken)).toEqual([1, 2, 3]);
    expect(dragPick(7, 1, withTaken)).toEqual([5, 6, 7]);
  });

  it("returns [] when the anchor is taken or out of range", () => {
    const withTaken = slots.map((s, i) => (i === 2 ? { ...s, taken: true } : s));
    expect(dragPick(2, 5, withTaken)).toEqual([]);
    expect(dragPick(99, 5, slots)).toEqual([]);
  });
});

describe("expandToMin", () => {
  const slots = buildSlots({ openHour: 9, closeHour: 15, dayStartUtcMs: day0 });

  it("leaves a 2h+ selection untouched", () => {
    expect(expandToMin([2, 3, 4, 5], slots)).toEqual({
      picked: [2, 3, 4, 5],
      adjusted: false,
      ok: true,
    });
  });

  it("expands a single chip forward to 2h", () => {
    expect(expandToMin([3], slots)).toEqual({
      picked: [3, 4, 5, 6],
      adjusted: true,
      ok: true,
    });
  });

  it("falls back to backward expansion when forward is blocked", () => {
    const withTaken = slots.map((s, i) =>
      i === 4 || i === 5 ? { ...s, taken: true } : s,
    );
    expect(expandToMin([3], withTaken)).toEqual({
      picked: [0, 1, 2, 3],
      adjusted: true,
      ok: true,
    });
  });

  it("reports failure when 2h is impossible on both sides", () => {
    // only chips 3..5 free — 3 slots < 4 required
    const mostlyTaken = slots.map((s, i) =>
      i >= 3 && i <= 5 ? s : { ...s, taken: true },
    );
    expect(expandToMin([3, 4, 5], mostlyTaken)).toEqual({
      picked: [3, 4, 5],
      adjusted: false,
      ok: false,
    });
  });

  it("empty selection is not ok", () => {
    expect(expandToMin([], slots)).toEqual({
      picked: [],
      adjusted: false,
      ok: false,
    });
  });

  it("rejects non-contiguous or taken input", () => {
    const withTaken = slots.map((s, i) => (i === 3 ? { ...s, taken: true } : s));
    expect(expandToMin([1, 2, 3, 4, 5], withTaken).ok).toBe(false);
    expect(expandToMin([0, 2, 4, 6], slots).ok).toBe(false);
  });
});
