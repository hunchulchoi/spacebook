import { describe, it, expect } from "vitest";
import {
  feeBreakdown,
  matchesPackageInterval,
  BASE_HEADCOUNT,
  DEPOSIT_KRW,
  PACKAGE_PRICE,
} from "@/lib/pricing";

const base = { hours: 3, hourlyPrice: 20000, partySize: 4 };

describe("feeBreakdown (docs/07 spec)", () => {
  it("spec example: 20,000×3h + 2 extra × 5,000×3h + 30,000 deposit = 120,000", () => {
    const b = feeBreakdown({
      hours: 3,
      hourlyPrice: 20000,
      partySize: 6,
      capacity: 8,
    });
    expect(b.rentalFee).toBe(60000);
    expect(b.extraPersonFee).toBe(30000);
    expect(b.deposit).toBe(DEPOSIT_KRW);
    expect(b.total).toBe(120000);
  });

  it("no extra fee at or under the base headcount", () => {
    const b = feeBreakdown({ ...base, partySize: BASE_HEADCOUNT });
    expect(b.extraPersonFee).toBe(0);
    expect(b.total).toBe(60000 + DEPOSIT_KRW);
  });

  it("base headcount clamps to room capacity", () => {
    // 3-person room: base = 3, so 4 guests → 1 extra
    const b = feeBreakdown({ ...base, partySize: 4, capacity: 3 });
    expect(b.extraPersonFee).toBe(1 * 3 * 5000);
  });

  it("packages charge their flat price, not duration × hourly", () => {
    const b = feeBreakdown({
      hours: 7,
      hourlyPrice: 20000, // would be 140,000 hourly
      partySize: 4,
      mode: "day",
    });
    expect(b.rentalFee).toBe(PACKAGE_PRICE.day); // 120,000
    expect(b.total).toBe(PACKAGE_PRICE.day + DEPOSIT_KRW);
  });

  it("package extra-person fee uses the fixed package duration", () => {
    const b = feeBreakdown({
      hours: 7,
      hourlyPrice: 20000,
      partySize: 6, // 2 extra
      capacity: 8,
      mode: "overnight", // 13h
    });
    expect(b.rentalFee).toBe(PACKAGE_PRICE.overnight); // 150,000
    expect(b.extraPersonFee).toBe(2 * 13 * 5000); // 130,000
  });

  it("per-person share = total ÷ headcount, rounded to the nearest 원", () => {
    const b = feeBreakdown({ hours: 1.5, hourlyPrice: 10000, partySize: 3 });
    expect(b.perPerson).toBe(Math.round(b.total / 3));
    expect(feeBreakdown({ ...base, partySize: 1 }).perPerson).toBe(
      feeBreakdown({ ...base, partySize: 1 }).total,
    );
  });

  it("extraFeePerHour honors a room-level override", () => {
    const b = feeBreakdown({
      hours: 2,
      hourlyPrice: 10000,
      partySize: 6,
      capacity: 8,
      extraFeePerHour: 8000,
    });
    expect(b.extraPersonFee).toBe(2 * 2 * 8000);
  });
});

describe("matchesPackageInterval", () => {
  // KST day 2031-05-10: day = 10:00–17:00, overnight = 19:00→익일 08:00
  const dayStart = new Date("2031-05-10T10:00:00+09:00");
  const dayEnd = new Date("2031-05-10T17:00:00+09:00");
  const onStart = new Date("2031-05-10T19:00:00+09:00");
  const onEnd = new Date("2031-05-11T08:00:00+09:00");

  it("accepts exact package intervals", () => {
    expect(matchesPackageInterval("day", dayStart, dayEnd)).toBe(true);
    expect(matchesPackageInterval("overnight", onStart, onEnd)).toBe(true);
  });

  it("rejects same-duration but shifted or hourly-shaped ranges", () => {
    expect(
      matchesPackageInterval(
        "day",
        new Date("2031-05-10T11:00:00+09:00"),
        new Date("2031-05-10T18:00:00+09:00"),
      ),
    ).toBe(false);
    expect(
      matchesPackageInterval(
        "day",
        new Date("2031-05-10T10:00:00+09:00"),
        new Date("2031-05-10T16:30:00+09:00"),
      ),
    ).toBe(false);
  });
});
