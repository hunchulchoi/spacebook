import { describe, it, expect } from "vitest";
import {
  feeBreakdown,
  CLEANING_FEE_KRW,
  SERVICE_FEE_RATE,
  LONG_STAY_MIN_HOURS,
  LONG_STAY_DISCOUNT_RATE,
} from "@/lib/pricing";

describe("feeBreakdown", () => {
  it("computes subtotal from duration × hourlyPrice (30-min units)", () => {
    const b = feeBreakdown({ hours: 1.5, hourlyPrice: 10000, partySize: 2 });
    expect(b.subtotal).toBe(15000);
  });

  it("adds a flat cleaning fee and 5% service fee", () => {
    const b = feeBreakdown({ hours: 2, hourlyPrice: 10000, partySize: 4 });
    expect(b.subtotal).toBe(20000);
    expect(b.cleaningFee).toBe(CLEANING_FEE_KRW);
    expect(b.serviceFee).toBe(Math.round(20000 * SERVICE_FEE_RATE));
    expect(b.discount).toBe(0);
    expect(b.total).toBe(20000 + b.cleaningFee + b.serviceFee);
  });

  it("applies the long-stay discount at exactly the threshold", () => {
    const below = feeBreakdown({
      hours: LONG_STAY_MIN_HOURS - 0.5,
      hourlyPrice: 10000,
      partySize: 1,
    });
    const at = feeBreakdown({
      hours: LONG_STAY_MIN_HOURS,
      hourlyPrice: 10000,
      partySize: 1,
    });
    expect(below.discount).toBe(0);
    expect(at.discount).toBe(
      Math.round(at.subtotal * LONG_STAY_DISCOUNT_RATE),
    );
    expect(at.total).toBe(
      at.subtotal - at.discount + at.cleaningFee + at.serviceFee,
    );
  });

  it("per-person share = total ÷ headcount, rounded to the nearest 원", () => {
    // total 20750 / 3명 = 6916.67 → 6917
    const b = feeBreakdown({ hours: 1.5, hourlyPrice: 10000, partySize: 3 });
    expect(b.perPerson).toBe(Math.round(b.total / 3));
  });

  it("partySize 1 → perPerson equals total", () => {
    const b = feeBreakdown({ hours: 1, hourlyPrice: 8000, partySize: 1 });
    expect(b.perPerson).toBe(b.total);
  });

  it("zero hours → zero subtotal but fees still apply", () => {
    const b = feeBreakdown({ hours: 0, hourlyPrice: 10000, partySize: 2 });
    expect(b.subtotal).toBe(0);
    expect(b.serviceFee).toBe(0);
    expect(b.discount).toBe(0);
    expect(b.total).toBe(CLEANING_FEE_KRW);
  });
});
