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
    expect(validateCheckout({ ...valid, roomId: "abc" })?.time).toBeTruthy();
  });
});

describe("normalizePhone", () => {
  it("strips non-digits", () => {
    expect(normalizePhone("010-1234-5678")).toBe("01012345678");
    expect(normalizePhone("010 1234 5678")).toBe("01012345678");
  });
});
