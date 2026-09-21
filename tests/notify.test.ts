import { describe, it, expect } from "vitest";
import { Dedupe } from "@/lib/dedupe";
import { diffBookings, type BookingSnap } from "@/lib/notify";

const B = (
  id: string,
  status = "confirmed",
  startMs = 0,
  endMs = 1800_000,
): BookingSnap => ({
  id,
  status,
  startMs,
  endMs,
  roomName: "A룸",
  customerName: "홍길동",
});

describe("Dedupe (60s window)", () => {
  it("first occurrence passes, repeat within 60s suppressed", () => {
    const d = new Dedupe(60_000);
    expect(d.check("a", 1_000_000)).toBe(true);
    expect(d.check("a", 1_030_000)).toBe(false);
    expect(d.check("a", 1_059_999)).toBe(false);
    expect(d.check("a", 1_060_000)).toBe(true); // window elapsed
  });

  it("different keys are independent", () => {
    const d = new Dedupe(60_000);
    expect(d.check("a")).toBe(true);
    expect(d.check("b")).toBe(true);
  });
});

describe("diffBookings", () => {
  it("new booking → 'new' event", () => {
    const ev = diffBookings([B("1")], [B("1"), B("2")]);
    expect(ev).toEqual([
      { type: "new", booking: B("2") },
    ]);
  });

  it("status change to cancelled → 'cancelled' event", () => {
    const ev = diffBookings(
      [B("1", "confirmed")],
      [B("1", "cancelled")],
    );
    expect(ev).toEqual([{ type: "cancelled", booking: B("1", "cancelled") }]);
  });

  it("confirmed -> in_use → 'changed' event", () => {
    const ev = diffBookings([B("1")], [B("1", "in_use")]);
    expect(ev).toEqual([{ type: "changed", booking: B("1", "in_use") }]);
  });

  it("time move/resize (startMs/endMs change) → 'changed' event", () => {
    const ev = diffBookings(
      [B("1", "confirmed", 0, 1800_000)],
      [B("1", "confirmed", 3600_000, 5400_000)],
    );
    expect(ev).toEqual([
      { type: "changed", booking: B("1", "confirmed", 3600_000, 5400_000) },
    ]);
  });

  it("cancelled takes precedence over time diff", () => {
    const ev = diffBookings(
      [B("1", "confirmed", 0, 1800_000)],
      [B("1", "cancelled", 3600_000, 5400_000)],
    );
    expect(ev[0].type).toBe("cancelled");
  });

  it("no diff → no events; first snapshot never notifies", () => {
    expect(diffBookings([B("1")], [B("1")])).toEqual([]);
    expect(diffBookings(null, [B("1")])).toEqual([]);
  });

  it("booking disappearing → 'removed' event", () => {
    const ev = diffBookings([B("1"), B("2")], [B("1")]);
    expect(ev).toEqual([{ type: "removed", booking: B("2") }]);
  });
});
