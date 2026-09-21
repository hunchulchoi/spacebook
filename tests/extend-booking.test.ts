import { describe, it, expect, beforeAll, afterAll } from "vitest";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import * as schema from "@/db/schema";
import { createBooking } from "@/lib/create-booking";
import { extendBooking, extensionInfo } from "@/lib/extend-booking";

process.loadEnvFile?.();

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

run("extend booking +1h (DB)", () => {
  const client = postgres(url!, { prepare: false });
  const db = drizzle(client, { schema });

  let branchId: string;
  let roomId: string; // bufferMin=0, extra fee 5000/h over 4
  let bufRoomId: string; // bufferMin=30

  const input = (over: Record<string, unknown> = {}) => ({
    roomId,
    startAt: "2031-05-01T10:00:00+09:00",
    endAt: "2031-05-01T12:00:00+09:00",
    partySize: 2,
    name: "연장테스트",
    phone: "010-5555-0001",
    idempotencyKey: randomUUID(),
    ...over,
  });

  beforeAll(async () => {
    const [b] = await db
      .insert(schema.branches)
      .values({ name: "test-branch-extend", openHour: 9, closeHour: 22 })
      .returning();
    branchId = b.id;
    const [r] = await db
      .insert(schema.rooms)
      .values({
        branchId,
        name: "room-extend",
        capacity: 8,
        hourlyPrice: 10000,
        extraPersonFeeHourly: 5000,
      })
      .returning();
    roomId = r.id;
    const [r2] = await db
      .insert(schema.rooms)
      .values({
        branchId,
        name: "room-extend-buf",
        capacity: 4,
        hourlyPrice: 10000,
        bufferMinutes: 30,
      })
      .returning();
    bufRoomId = r2.id;
  });

  afterAll(async () => {
    await db.delete(schema.branches).where(eq(schema.branches.id, branchId));
    await client.end();
  });

  it("extends end by 1h, adds marginal fee, stamps audit", async () => {
    const bk = await createBooking(
      db,
      input({
        startAt: "2031-05-02T10:00:00+09:00",
        endAt: "2031-05-02T12:00:00+09:00",
        // now is inside the booking window
      }),
    );
    expect(bk.ok).toBe(true);
    if (!bk.ok) return;

    const res = await extendBooking(db, {
      bookingId: bk.bookingId,
      actor: "admin",
      now: new Date("2031-05-02T11:00:00+09:00"),
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.newEnd).toBe("2031-05-02T04:00:00.000Z"); // 13:00 KST
    expect(res.fee).toBe(10000); // 1h × 10,000, party 2 ≤ 4

    const [row] = await db
      .select()
      .from(schema.slotBookings)
      .where(eq(schema.slotBookings.id, bk.bookingId));
    expect(row.endAt.toISOString()).toBe("2031-05-02T04:00:00.000Z");
    expect(row.totalPrice).toBeGreaterThan(0);
    expect(row.updatedBy).toBe("admin");
  });

  it("includes the extra-person fee for parties over base 4", async () => {
    const bk = await createBooking(
      db,
      input({
        startAt: "2031-05-03T10:00:00+09:00",
        endAt: "2031-05-03T12:00:00+09:00",
        partySize: 6, // 2 over base → +5000/h
      }),
    );
    expect(bk.ok).toBe(true);
    if (!bk.ok) return;
    const res = await extendBooking(db, {
      bookingId: bk.bookingId,
      actor: "admin",
      now: new Date("2031-05-03T11:00:00+09:00"),
    });
    expect(res.ok && res.fee === 10000 + 2 * 5000).toBe(true);
  });

  it("conflicts when the next hour is occupied", async () => {
    await createBooking(
      db,
      input({
        startAt: "2031-05-04T11:00:00+09:00",
        endAt: "2031-05-04T13:00:00+09:00",
      }),
    );
    const bk = await createBooking(
      db,
      input({
        startAt: "2031-05-04T09:00:00+09:00",
        endAt: "2031-05-04T11:00:00+09:00",
      }),
    );
    expect(bk.ok).toBe(true);
    if (!bk.ok) return;
    const res = await extendBooking(db, {
      bookingId: bk.bookingId,
      actor: "admin",
      now: new Date("2031-05-04T10:30:00+09:00"),
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("conflict");
    // original booking untouched
    const [row] = await db
      .select()
      .from(schema.slotBookings)
      .where(eq(schema.slotBookings.id, bk.bookingId));
    expect(row.endAt.toISOString()).toBe("2031-05-04T02:00:00.000Z");
  });

  it("conflicts when the extension eats the next booking's buffer", async () => {
    // bufRoom: next booking at 14:00; extending 12:00→13:00 leaves 1h —
    // but booking end 13:00 + buffer 30 < next start 14:00? 13:30 ≤ 14:00 ok.
    // Extend to 13:30-end? Bookings end on 30-min marks; 12:00→13:00 fine.
    // Make next booking at 13:00 — extension to 13:00 leaves 0 gap < 30 buffer.
    await db.insert(schema.slotBookings).values({
      branchId,
      roomId: bufRoomId,
      startAt: new Date("2031-05-05T13:00:00+09:00"),
      endAt: new Date("2031-05-05T15:00:00+09:00"),
      status: "confirmed",
    });
    const bk = await createBooking(
      db,
      input({
        roomId: bufRoomId,
        startAt: "2031-05-05T10:00:00+09:00",
        endAt: "2031-05-05T12:00:00+09:00",
      }),
    );
    expect(bk.ok).toBe(true);
    if (!bk.ok) return;
    const res = await extendBooking(db, {
      bookingId: bk.bookingId,
      actor: "admin",
      now: new Date("2031-05-05T11:00:00+09:00"),
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("conflict");
  });

  it("rejects extension past branch close", async () => {
    const bk = await createBooking(
      db,
      input({
        startAt: "2031-05-06T19:00:00+09:00",
        endAt: "2031-05-06T21:00:00+09:00",
      }),
    );
    expect(bk.ok).toBe(true);
    if (!bk.ok) return;
    // 21:00 → 22:00 = close OK; 22:00 → 23:00 rejected
    const first = await extendBooking(db, {
      bookingId: bk.bookingId,
      actor: "admin",
      now: new Date("2031-05-06T20:00:00+09:00"),
    });
    expect(first.ok).toBe(true);
    const second = await extendBooking(db, {
      bookingId: bk.bookingId,
      actor: "admin",
      now: new Date("2031-05-06T21:00:00+09:00"),
    });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.code).toBe("closed");
  });

  it("rejects ended/cancelled bookings", async () => {
    const bk = await createBooking(
      db,
      input({
        startAt: "2031-05-07T10:00:00+09:00",
        endAt: "2031-05-07T12:00:00+09:00",
      }),
    );
    expect(bk.ok).toBe(true);
    if (!bk.ok) return;
    const res = await extendBooking(db, {
      bookingId: bk.bookingId,
      actor: "admin",
      now: new Date("2031-05-07T13:00:00+09:00"), // after end
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("ended");

    await db
      .update(schema.slotBookings)
      .set({ status: "cancelled" })
      .where(eq(schema.slotBookings.id, bk.bookingId));
    const res2 = await extensionInfo(db, bk.bookingId);
    expect(res2.ok).toBe(false);
    if (!res2.ok) expect(res2.code).toBe("not_active");
  });

  it("extensionInfo previews fee/newEnd without writing", async () => {
    const bk = await createBooking(
      db,
      input({
        startAt: "2031-05-08T10:00:00+09:00",
        endAt: "2031-05-08T12:00:00+09:00",
        partySize: 6,
      }),
    );
    expect(bk.ok).toBe(true);
    if (!bk.ok) return;
    const info = await extensionInfo(db, bk.bookingId);
    expect(info.ok).toBe(true);
    if (!info.ok) return;
    expect(info.fee).toBe(10000 + 2 * 5000);
    expect(info.bufferMin).toBe(0);
    // booking unchanged
    const [row] = await db
      .select()
      .from(schema.slotBookings)
      .where(eq(schema.slotBookings.id, bk.bookingId));
    expect(row.endAt.toISOString()).toBe("2031-05-08T03:00:00.000Z");
  });
});
