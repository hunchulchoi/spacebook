import { describe, it, expect } from "vitest";
import {
  BOOKING_HORIZON_DAYS,
  bookingWindow,
  kstDayStarts,
} from "@/lib/availability";

const H = 3600_000;
const DAY = 24 * H;
// KST 2030-01-06 05:00 → day0 = KST midnight 2030-01-06
const now = new Date("2030-01-05T20:00:00Z");
const d0 = Date.UTC(2030, 0, 5, 15, 0, 0);

describe("bookingWindow", () => {
  it("covers the full booking horizon — not just today/tomorrow", () => {
    const { dayStarts, from, to } = bookingWindow(now);
    expect(dayStarts).toHaveLength(BOOKING_HORIZON_DAYS);
    expect(dayStarts[0]).toBe(d0);
    for (let i = 1; i < dayStarts.length; i++) {
      expect(dayStarts[i] - dayStarts[i - 1]).toBe(DAY);
    }
    expect(from.getTime()).toBe(d0);
    // last day + overnight package tail (익일 08:00)
    expect(to.getTime()).toBe(dayStarts.at(-1)! + 32 * H);
  });

  it("honours an explicit day count", () => {
    const { dayStarts, to } = bookingWindow(now, 3);
    expect(dayStarts).toHaveLength(3);
    expect(to.getTime()).toBe(dayStarts[2] + 32 * H);
  });
});

describe("kstDayStarts", () => {
  it("returns consecutive KST midnights", () => {
    const ds = kstDayStarts(now, 4);
    expect(ds).toHaveLength(4);
    expect(ds[0]).toBe(d0);
    expect(ds[3]).toBe(d0 + 3 * DAY);
  });
});
