import { describe, it, expect, beforeAll, afterAll } from "vitest";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, inArray } from "drizzle-orm";
import { randomUUID } from "crypto";
import * as schema from "@/db/schema";
import { createBooking } from "@/lib/create-booking";
import { moveBooking } from "@/lib/move-booking";
import {
  bufferConflicts,
  occupiedEnd,
  bufferOk,
  freeGaps,
  emergencyBlock,
  unblockBatch,
  setRoomBuffer,
} from "@/lib/buffer";

process.loadEnvFile?.();

const H = 3600_000;
const M = 60_000;

describe("occupiedEnd / bufferConflicts (pure)", () => {
  const buf = 30;

  it("extends real bookings by buffer, blocks occupy only their range", () => {
    expect(occupiedEnd(10 * H, "confirmed", buf)).toBe(10 * H + buf * M);
    expect(occupiedEnd(10 * H, "in_use", buf)).toBe(10 * H + buf * M);
    expect(occupiedEnd(10 * H, "blocked", buf)).toBe(10 * H);
  });

  it("conflicts when the gap after an existing booking is < buffer", () => {
    const ex = [{ start: 9 * H, end: 10 * H, status: "confirmed" }];
    // starts at 10:15 → 15min gap < 30 → conflict
    expect(bufferConflicts(10.25 * H, 12 * H, buf, ex)).toBe(true);
    // starts at 10:30 → exactly buffer → ok
    expect(bufferConflicts(10.5 * H, 12 * H, buf, ex)).toBe(false);
  });

  it("conflicts when the gap before an existing booking is < buffer", () => {
    const ex = [{ start: 11 * H, end: 12 * H, status: "confirmed" }];
    // ends at 10:45 → 15min before next start → conflict
    expect(bufferConflicts(9 * H, 10.75 * H, buf, ex)).toBe(true);
    // ends at 10:30 → exactly buffer → ok
    expect(bufferConflicts(9 * H, 10.5 * H, buf, ex)).toBe(false);
  });

  it("blocked rows conflict only on raw overlap", () => {
    const ex = [{ start: 9 * H, end: 10 * H, status: "blocked" }];
    // starts right at block end — no buffer for blocks
    expect(bufferConflicts(10 * H, 12 * H, buf, ex)).toBe(false);
    // new booking ending 15min before a block start is allowed
    const later = [{ start: 12 * H, end: 13 * H, status: "blocked" }];
    expect(bufferConflicts(10 * H, 11.75 * H, buf, later)).toBe(false);
  });

  it("buffer=0 falls back to raw overlap", () => {
    const ex = [{ start: 9 * H, end: 10 * H, status: "confirmed" }];
    expect(bufferConflicts(10 * H, 11 * H, 0, ex)).toBe(false);
    expect(bufferConflicts(9.5 * H, 11 * H, 0, ex)).toBe(true);
  });

  it("bufferOk accepts only 0/15/30", () => {
    expect(bufferOk(0)).toBe(true);
    expect(bufferOk(15)).toBe(true);
    expect(bufferOk(30)).toBe(true);
    expect(bufferOk(20)).toBe(false);
    expect(bufferOk("15")).toBe(false);
  });
});

describe("freeGaps (pure)", () => {
  const bookings = [
    { start: 10 * H, end: 11 * H, status: "confirmed" },
    { start: 13 * H, end: 14 * H, status: "cancelled" }, // ignored
  ];

  it("returns intervals between live bookings, snapped to 30min", () => {
    const gaps = freeGaps(9 * H, 18 * H, bookings);
    expect(gaps).toEqual([
      { start: 9 * H, end: 10 * H },
      { start: 11 * H, end: 18 * H },
    ]);
  });

  it("empty when fully occupied", () => {
    expect(
      freeGaps(10 * H, 11 * H, bookings),
    ).toEqual([]);
  });
});

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

run("buffer + emergency block (DB)", () => {
  const client = postgres(url!, { prepare: false });
  const db = drizzle(client, { schema });

  let branchId: string;
  let roomId: string; // bufferMin=30
  let plainRoomId: string; // bufferMin=0

  const input = (over: Record<string, unknown> = {}) => ({
    roomId,
    startAt: "2031-04-01T10:00:00+09:00",
    endAt: "2031-04-01T12:00:00+09:00",
    partySize: 2,
    name: "버퍼테스트",
    phone: "010-7777-0001",
    idempotencyKey: randomUUID(),
    ...over,
  });

  beforeAll(async () => {
    const [b] = await db
      .insert(schema.branches)
      .values({ name: "test-branch-buffer", openHour: 9, closeHour: 22 })
      .returning();
    branchId = b.id;
    const [r] = await db
      .insert(schema.rooms)
      .values({
        branchId,
        name: "room-buffer30",
        capacity: 4,
        hourlyPrice: 10000,
        bufferMinutes: 30,
      })
      .returning();
    roomId = r.id;
    const [r2] = await db
      .insert(schema.rooms)
      .values({
        branchId,
        name: "room-buffer0",
        capacity: 4,
        hourlyPrice: 10000,
      })
      .returning();
    plainRoomId = r2.id;
  });

  afterAll(async () => {
    await db.delete(schema.branches).where(eq(schema.branches.id, branchId));
    await client.end();
  });

  it("rejects a booking starting inside the previous booking's buffer", async () => {
    const first = await createBooking(db, input());
    expect(first.ok).toBe(true); // 10:00–12:00, buffer till 12:30
    const res = await createBooking(
      db,
      input({
        startAt: "2031-04-01T12:00:00+09:00",
        endAt: "2031-04-01T14:00:00+09:00",
      }),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("conflict");
  });

  it("accepts a booking starting exactly at end+buffer", async () => {
    const res = await createBooking(
      db,
      input({
        startAt: "2031-04-01T12:30:00+09:00",
        endAt: "2031-04-01T14:30:00+09:00",
      }),
    );
    expect(res.ok).toBe(true);
  });

  it("accepts a booking ending exactly buffer minutes before the next", async () => {
    const first = await createBooking(
      db,
      input({
        startAt: "2031-04-02T10:00:00+09:00",
        endAt: "2031-04-02T12:00:00+09:00",
      }),
    );
    expect(first.ok).toBe(true);
    // ends 09:30 → exactly 30min before the 10:00 start → allowed
    const tight = await createBooking(
      db,
      input({
        startAt: "2031-04-02T07:30:00+09:00",
        endAt: "2031-04-02T09:30:00+09:00",
      }),
    );
    expect(tight.ok).toBe(true);
  });

  it("buffer=0 room allows back-to-back bookings", async () => {
    const a = await createBooking(
      db,
      input({
        roomId: plainRoomId,
        startAt: "2031-04-01T10:00:00+09:00",
        endAt: "2031-04-01T12:00:00+09:00",
      }),
    );
    const b = await createBooking(
      db,
      input({
        roomId: plainRoomId,
        startAt: "2031-04-01T12:00:00+09:00",
        endAt: "2031-04-01T14:00:00+09:00",
      }),
    );
    expect(a.ok && b.ok).toBe(true);
  });

  it("setRoomBuffer validates choices", async () => {
    expect((await setRoomBuffer(db, { roomId, minutes: 20 })).ok).toBe(false);
    expect((await setRoomBuffer(db, { roomId, minutes: 15 })).ok).toBe(true);
    const [r] = await db
      .select({ bufferMinutes: schema.rooms.bufferMinutes })
      .from(schema.rooms)
      .where(eq(schema.rooms.id, roomId));
    expect(r.bufferMinutes).toBe(15);
    await setRoomBuffer(db, { roomId, minutes: 30 });
  });

  it("moveBooking into a buffer zone conflicts", async () => {
    const res = await createBooking(
      db,
      input({
        startAt: "2031-04-03T14:00:00+09:00",
        endAt: "2031-04-03T16:00:00+09:00",
      }),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const moved = await moveBooking(db, {
      bookingId: res.bookingId,
      // move into the buffer zone after the 04-01 10:00–12:00 booking
      // (ends before the next booking at 12:30 — buffer-only conflict)
      startAt: new Date("2031-04-01T12:00:00+09:00"),
      endAt: new Date("2031-04-01T12:30:00+09:00"),
      actor: "test",
    });
    expect(moved.ok).toBe(false);
    if (!moved.ok) expect(moved.code).toBe("conflict");
  });

  it("emergencyBlock fills free gaps, keeps bookings, audits reason", async () => {
    // fresh room for a clean range
    const [r] = await db
      .insert(schema.rooms)
      .values({ branchId, name: "room-emg", capacity: 4, hourlyPrice: 1 })
      .returning();
    // existing booking 12:00–14:00 KST on 2031-04-10
    const keeper = await createBooking(
      db,
      input({
        roomId: r.id,
        startAt: "2031-04-10T12:00:00+09:00",
        endAt: "2031-04-10T14:00:00+09:00",
      }),
    );
    expect(keeper.ok).toBe(true);

    const res = await emergencyBlock(db, {
      roomId: r.id,
      reason: "에어컨 고장",
      actor: "admin",
      // 10:15 KST → snaps down to the current slot: range starts 10:00
      now: new Date("2031-04-10T10:15:00+09:00"),
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.gaps).toEqual([
      {
        start: new Date("2031-04-10T10:00:00+09:00").getTime(),
        end: new Date("2031-04-10T12:00:00+09:00").getTime(),
      },
      {
        start: new Date("2031-04-10T14:00:00+09:00").getTime(),
        end: new Date("2031-04-10T22:00:00+09:00").getTime(),
      },
    ]);
    expect(res.kept.length).toBe(1);
    expect(res.blockedIds.length).toBe(2);

    const rows = await db
      .select()
      .from(schema.slotBookings)
      .where(inArray(schema.slotBookings.id, res.blockedIds));
    for (const row of rows) {
      expect(row.status).toBe("blocked");
      expect(row.blockReason).toBe("에어컨 고장");
      expect(row.updatedBy).toBe("admin");
    }

    // existing booking untouched
    const [kept] = await db
      .select()
      .from(schema.slotBookings)
      .where(eq(schema.slotBookings.id, keeper.ok ? keeper.bookingId : ""));
    expect(kept.status).toBe("confirmed");

    // re-run is idempotent — no free gaps left
    const again = await emergencyBlock(db, {
      roomId: r.id,
      reason: "retry",
      actor: "admin",
      now: new Date("2031-04-10T10:15:00+09:00"),
    });
    expect(again.ok && again.gaps.length === 0).toBe(true);

    // undo is scoped to the batch id, not caller-supplied row ids
    expect(res.batchId).toBeTruthy();
    const undo = await unblockBatch(db, {
      batchId: res.batchId,
      actor: "admin",
    });
    expect(undo.ok).toBe(true);
    if (undo.ok) expect(undo.count).toBe(2);
    const after = await db
      .select()
      .from(schema.slotBookings)
      .where(inArray(schema.slotBookings.id, res.blockedIds));
    expect(after.every((r2) => r2.status === "cancelled")).toBe(true);
  });

  it("emergencyBlock rejects invalid input", async () => {
    expect(
      (await emergencyBlock(db, { roomId: "nope", actor: "a" })).ok,
    ).toBe(false);
  });

  it("unblockBatch refuses malformed/unknown batch ids", async () => {
    // malformed uuid → rejected before touching the DB
    expect(
      (await unblockBatch(db, { batchId: "not-a-uuid" })).ok,
    ).toBe(false);
    // well-formed but no rows carry this batch → ok:false, nothing touched
    const res = await unblockBatch(db, { batchId: randomUUID() });
    expect(res.ok).toBe(false);
  });

  it("setRoomBuffer reports existing bookings that violate the new buffer", async () => {
    const [r] = await db
      .insert(schema.rooms)
      .values({ branchId, name: "room-affected", capacity: 4, hourlyPrice: 1 })
      .returning();
    // two bookings 15min apart — direct inserts, since the 30-min grid
    // can't produce sub-30 gaps via the booking flow (defensive check)
    for (const [s, e] of [
      ["2031-04-12T10:00:00+09:00", "2031-04-12T12:00:00+09:00"],
      ["2031-04-12T12:15:00+09:00", "2031-04-12T14:00:00+09:00"],
    ]) {
      await db.insert(schema.slotBookings).values({
        branchId,
        roomId: r.id,
        startAt: new Date(s),
        endAt: new Date(e),
        status: "confirmed",
      });
    }
    const res = await setRoomBuffer(db, { roomId: r.id, minutes: 30 });
    expect(res.ok).toBe(true);
    // historical bookings stay put but the gap is reported
    expect(res.affected).toEqual([
      {
        start: new Date("2031-04-12T12:00:00+09:00").getTime(),
        end: new Date("2031-04-12T12:15:00+09:00").getTime(),
      },
    ]);
  });

  it("setRoomBuffer fails for a nonexistent room", async () => {
    const res = await setRoomBuffer(db, {
      roomId: "00000000-0000-4000-8000-000000000000",
      minutes: 15,
    });
    expect(res.ok).toBe(false);
  });
});
