import { describe, it, expect } from "vitest";
import { validateCheckout, normalizePhone } from "@/lib/checkout";
import { randomUUID } from "crypto";

const valid = {
  roomId: randomUUID(),
  startAt: "2030-06-01T10:00:00+09:00",
  endAt: "2030-06-01T12:00:00+09:00",
  partySize: 3,
  name: "홍길동",
  phone: "010-1234-5678",
  idempotencyKey: randomUUID(),
};

describe("validateCheckout", () => {
  it("accepts valid input", () => {
    expect(validateCheckout(valid)).toBeNull();
  });

  it("rejects short name", () => {
    expect(validateCheckout({ ...valid, name: "김" })?.name).toBeTruthy();
    expect(validateCheckout({ ...valid, name: " " })?.name).toBeTruthy();
  });

  it("rejects bad phone", () => {
    expect(validateCheckout({ ...valid, phone: "1234" })?.phone).toBeTruthy();
    expect(
      validateCheckout({ ...valid, phone: "abc-defg-hijk" })?.phone,
    ).toBeTruthy();
  });

  it("accepts phone without dashes", () => {
    expect(validateCheckout({ ...valid, phone: "01012345678" })).toBeNull();
  });

  it("rejects end <= start", () => {
    expect(
      validateCheckout({ ...valid, endAt: valid.startAt })?.time,
    ).toBeTruthy();
  });

  it("rejects non-integer / out-of-range party", () => {
    expect(validateCheckout({ ...valid, partySize: 0 })?.party).toBeTruthy();
    expect(validateCheckout({ ...valid, partySize: 1.5 })?.party).toBeTruthy();
    expect(validateCheckout({ ...valid, partySize: 101 })?.party).toBeTruthy();
  });

  it("rejects non-uuid roomId", () => {
    expect(validateCheckout({ ...valid, roomId: "abc" })?.request).toBeTruthy();
  });

  it("rejects missing/invalid idempotencyKey", () => {
    expect(
      validateCheckout({ ...valid, idempotencyKey: "" })?.idempotency,
    ).toBeTruthy();
    expect(
      validateCheckout({ ...valid, idempotencyKey: "not-a-uuid" })
        ?.idempotency,
    ).toBeTruthy();
  });

  it("rejects past start time", () => {
    const res = validateCheckout({
      ...valid,
      startAt: "2000-01-01T10:00:00+09:00",
      endAt: "2000-01-01T12:00:00+09:00",
    });
    expect(res?.time).toBeTruthy();
  });

  it("rejects non-30-min-aligned times", () => {
    const res = validateCheckout({
      ...valid,
      startAt: "2030-06-01T10:15:00+09:00",
    });
    expect(res?.time).toBeTruthy();
  });

  it("rejects hourly bookings under 2 hours", () => {
    const res = validateCheckout({
      ...valid,
      endAt: "2030-06-01T11:00:00+09:00",
    });
    expect(res?.time).toBe("최소 2시간부터 예약할 수 있습니다");
    // packages are exempt — fixed interval is validated elsewhere
    expect(
      validateCheckout({
        ...valid,
        mode: "day",
        endAt: "2030-06-01T11:00:00+09:00",
      })?.time,
    ).toBeUndefined();
  });

  it("minHoursMs override lowers the floor (admin path)", () => {
    expect(
      validateCheckout(
        { ...valid, endAt: "2030-06-01T11:00:00+09:00" },
        { minHoursMs: 3600_000 },
      ),
    ).toBeNull();
  });

  it("rejects duration over 24h", () => {
    const res = validateCheckout({
      ...valid,
      endAt: "2030-06-03T10:00:00+09:00",
    });
    expect(res?.time).toBeTruthy();
  });
});

describe("normalizePhone", () => {
  it("strips non-digits", () => {
    expect(normalizePhone("010-1234-5678")).toBe("01012345678");
    expect(normalizePhone("010 1234 5678")).toBe("01012345678");
  });
});
