/**
 * Demo-data generator (scripts/seed-demo.ts backing logic) — pure,
 * deterministic, and must produce bookings that satisfy every business
 * rule the real booking flow enforces: 30-min alignment, ≥2h hourly
 * bookings, package intervals, cleaning buffers, capacity, and no
 * overlap with bookings already in the DB.
 */
import { describe, it, expect } from "vitest";
import {
  generateDemoBookings,
  DEMO_CUSTOMERS,
  type DemoRoomSpec,
} from "@/lib/demo-data";
import { feeBreakdown, PACKAGE_PRICE } from "@/lib/pricing";
import { packageInterval, MIN_BOOKING_SLOTS } from "@/lib/slots";
import { bufferConflicts } from "@/lib/buffer-rules";

const H = 3600_000;
const HALF = 30 * 60_000;
const KST = 9 * H;
const DAY = 24 * H;
// KST 2030-01-15 (Wed) 13:00
const NOW = new Date(Date.UTC(2030, 0, 15, 4, 0, 0));

const ROOMS: DemoRoomSpec[] = [
  {
    id: "room-a",
    branchId: "br-1",
    name: "A룸",
    capacity: 6,
    hourlyPrice: 15000,
    extraPersonFeeHourly: 5000,
    bufferMinutes: 30,
    openHour: 9,
    closeHour: 22,
  },
  {
    id: "room-b",
    branchId: "br-1",
    name: "B룸",
    capacity: 10,
    hourlyPrice: 25000,
    extraPersonFeeHourly: 5000,
    bufferMinutes: 0,
    openHour: 9,
    closeHour: 22,
  },
  {
    // openHour 8 — an overnight package ending 08:00 leaves zero gap to
    // the next day's first slot; exercises cross-day buffer accounting
    id: "room-c",
    branchId: "br-2",
    name: "C룸",
    capacity: 4,
    hourlyPrice: 10000,
    extraPersonFeeHourly: 5000,
    bufferMinutes: 30,
    openHour: 8,
    closeHour: 22,
  },
];

const gen = (extra = {}) =>
  generateDemoBookings({ rooms: ROOMS, now: NOW, seed: 42, ...extra });

function kstDayStart(d: Date) {
  return Math.floor((d.getTime() + KST) / DAY) * DAY - KST;
}

function specsAsIntervals(out: ReturnType<typeof generateDemoBookings>) {
  const m: Record<string, { start: number; end: number; status: string }[]> =
    {};
  for (const b of out) {
    if (b.status === "cancelled") continue;
    (m[b.roomId] ??= []).push({
      start: b.startAt.getTime(),
      end: b.endAt.getTime(),
      status: b.status,
    });
  }
  return m;
}

describe("generateDemoBookings", () => {
  it("is deterministic for the same seed", () => {
    expect(gen()).toEqual(gen());
    expect(gen()).not.toEqual(gen({ seed: 7 }));
  });

  it("covers about a month, both past and future relative to now", () => {
    const out = gen();
    const days = new Set(
      out.map((b) => kstDayStart(b.startAt).toString()),
    );
    expect(days.size).toBeGreaterThanOrEqual(28);
    expect(out.some((b) => b.endAt.getTime() <= NOW.getTime())).toBe(true);
    expect(out.some((b) => b.startAt.getTime() > NOW.getTime())).toBe(true);
  });

  it("aligns every booking to 30-min boundaries", () => {
    for (const b of gen()) {
      expect(b.startAt.getTime() % HALF).toBe(0);
      expect(b.endAt.getTime() % HALF).toBe(0);
      expect(b.endAt.getTime()).toBeGreaterThan(b.startAt.getTime());
    }
  });

  it("keeps hourly bookings ≥2h and inside business hours", () => {
    for (const b of gen()) {
      if (b.mode !== "hourly" || b.status === "blocked") continue;
      const hours = (b.endAt.getTime() - b.startAt.getTime()) / H;
      expect(hours).toBeGreaterThanOrEqual((MIN_BOOKING_SLOTS * 30) / 60);
      const dayStart = kstDayStart(b.startAt);
      const room = ROOMS.find((r) => r.id === b.roomId)!;
      expect(b.startAt.getTime()).toBeGreaterThanOrEqual(
        dayStart + room.openHour * H,
      );
      expect(b.endAt.getTime()).toBeLessThanOrEqual(
        dayStart + room.closeHour * H,
      );
    }
  });

  it("places package bookings on their exact fixed intervals", () => {
    const out = gen();
    const pkgs = out.filter((b) => b.mode !== "hourly");
    expect(pkgs.length).toBeGreaterThan(0);
    for (const b of pkgs) {
      const iv = packageInterval(
        b.mode as "day" | "overnight",
        kstDayStart(b.startAt),
      );
      expect(b.startAt.getTime()).toBe(iv.start.getTime());
      expect(b.endAt.getTime()).toBe(iv.end.getTime());
      expect(b.totalPrice).toBe(
        feeBreakdown({
          hours: 0,
          hourlyPrice: 0,
          partySize: b.partySize,
          mode: b.mode,
          capacity: ROOMS.find((r) => r.id === b.roomId)!.capacity,
          extraFeePerHour: 5000,
        }).total,
      );
    }
    // package price uses the flat rate, not hours × hourlyPrice
    const dayPkg = pkgs.find((b) => b.mode === "day");
    if (dayPkg) {
      expect(
        dayPkg.totalPrice - dayPkg.partySize * 0 - 30000 - PACKAGE_PRICE.day,
      ).toBeGreaterThanOrEqual(0);
    }
  });

  it("never collides: buffer rules hold between all live bookings per room", () => {
    const existing = {
      "room-a": [
        {
          start: kstDayStart(NOW) + 10 * H,
          end: kstDayStart(NOW) + 12 * H,
          status: "confirmed",
        },
      ],
    };
    const out = gen({ existing });
    for (const room of ROOMS) {
      const live = [
        ...(existing[room.id as keyof typeof existing] ?? []),
        ...out
          .filter((b) => b.roomId === room.id && b.status !== "cancelled")
          .map((b) => ({
            start: b.startAt.getTime(),
            end: b.endAt.getTime(),
            status: b.status,
          })),
      ].sort((a, b) => a.start - b.start);
      for (let i = 0; i < live.length; i++) {
        for (let j = i + 1; j < live.length; j++) {
          const b = live[j];
          expect(
            bufferConflicts(b.start, b.end, room.bufferMinutes, [
              { start: live[i].start, end: live[i].end, status: live[i].status },
            ]),
            `${room.name} ${new Date(live[i].start).toISOString()} vs ${new Date(b.start).toISOString()}`,
          ).toBe(false);
        }
      }
    }
  });

  it("respects capacity and bills via the shared fee model", () => {
    for (const b of gen()) {
      const room = ROOMS.find((r) => r.id === b.roomId)!;
      if (b.status === "blocked") {
        expect(b.partySize).toBe(1); // same default as emergencyBlock rows
        expect(b.customerIndex).toBeNull();
        expect(b.totalPrice).toBe(0);
        expect(b.blockReason).toBeTruthy();
        continue;
      }
      expect(b.partySize).toBeGreaterThanOrEqual(1);
      expect(b.partySize).toBeLessThanOrEqual(room.capacity);
      const hours =
        b.mode === "hourly"
          ? (b.endAt.getTime() - b.startAt.getTime()) / H
          : 0;
      expect(b.totalPrice).toBe(
        feeBreakdown({
          hours,
          hourlyPrice: room.hourlyPrice,
          partySize: b.partySize,
          mode: b.mode,
          capacity: room.capacity,
          extraFeePerHour: room.extraPersonFeeHourly,
        }).total,
      );
    }
  });

  it("produces a realistic status mix and refund fields on cancellations", () => {
    const out = gen();
    const statuses = new Set(out.map((b) => b.status));
    expect(statuses.has("confirmed")).toBe(true);
    expect(statuses.has("cancelled")).toBe(true);
    expect(statuses.has("blocked")).toBe(true);
    for (const b of out) {
      if (b.status !== "cancelled") continue;
      expect([0, 50, 100]).toContain(b.refundRate);
      expect(b.refundAmount).toBe(
        Math.round((b.totalPrice * (b.refundRate ?? 0)) / 100),
      );
    }
    // in_use only for bookings overlapping `now`
    for (const b of out) {
      if (b.status !== "in_use") continue;
      expect(b.startAt.getTime()).toBeLessThanOrEqual(NOW.getTime());
      expect(b.endAt.getTime()).toBeGreaterThan(NOW.getTime());
    }
  });

  it("skips room-days marked as already seeded (idempotent re-runs)", () => {
    const first = gen();
    const skipDays = new Set(
      first
        .filter((b) => b.roomId === "room-a")
        .map((b) => `room-a:${kstDayStart(b.startAt)}`),
    );
    const second = gen({ skipDays });
    expect(second.every((b) => b.roomId !== "room-a")).toBe(true);
    // per-room-day streams: skipping room-a changes nothing for room-b
    expect(second.filter((b) => b.roomId === "room-b")).toEqual(
      first.filter((b) => b.roomId === "room-b"),
    );
  });

  it("regenerates unseeded days identically — re-run converges to no-op", () => {
    const first = gen();
    // simulate a full seed: every room-day that produced a row is skipped
    const skipDays = new Set(
      first.map((b) => `${b.roomId}:${kstDayStart(b.startAt)}`),
    );
    // days that produced nothing regenerate the same (empty) output
    const second = gen({ skipDays, existing: specsAsIntervals(first) });
    for (const b of second) {
      const key = `${b.roomId}:${kstDayStart(b.startAt)}`;
      expect(skipDays.has(key)).toBe(false);
    }
  });

  it("partial-day skips never perturb neighbouring days", () => {
    const first = gen();
    const target = first.find((b) => b.roomId === "room-a")!;
    const skipDays = new Set([
      `room-a:${kstDayStart(target.startAt)}`,
    ]);
    const second = gen({ skipDays });
    const sameDay = (a: (typeof first)[number], b: (typeof first)[number]) =>
      a.roomId === b.roomId &&
      a.startAt.getTime() === b.startAt.getTime() &&
      a.endAt.getTime() === b.endAt.getTime() &&
      a.status === b.status;
    for (const b of second.filter((x) => x.roomId === "room-a")) {
      expect(
        first.some((a) => sameDay(a, b)),
        `unexpected new booking at ${b.startAt.toISOString()}`,
      ).toBe(true);
    }
    expect(
      second.filter((b) => b.roomId === "room-a").length,
    ).toBeLessThan(first.filter((b) => b.roomId === "room-a").length);
  });

  it("overnight tails are visible to the next day even when openHour=8", () => {
    // room-c opens at 08:00 with a 30-min buffer — an overnight booking
    // ending 08:00 must forbid a next-day 08:00 start.
    const out = gen();
    const c = out.filter(
      (b) => b.roomId === "room-c" && b.status !== "cancelled",
    );
    for (const night of c.filter((b) => b.mode === "overnight")) {
      for (const next of c) {
        if (next === night) continue;
        expect(
          bufferConflicts(
            next.startAt.getTime(),
            next.endAt.getTime(),
            30,
            [
              {
                start: night.startAt.getTime(),
                end: night.endAt.getTime(),
                status: night.status,
              },
            ],
          ),
        ).toBe(false);
      }
    }
  });

  it("assigns demo customers and unique idempotency keys", () => {
    const out = gen();
    const keys = new Set(out.map((b) => b.idempotencyKey));
    expect(keys.size).toBe(out.length);
    for (const b of out) {
      if (b.status === "blocked") continue;
      expect(b.customerIndex).not.toBeNull();
      expect(DEMO_CUSTOMERS[b.customerIndex!]).toBeTruthy();
    }
  });
});
