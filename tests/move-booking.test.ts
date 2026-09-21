import { describe, it, expect, beforeAll, afterAll } from "vitest";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import * as schema from "@/db/schema";
import { moveBooking } from "@/lib/move-booking";

process.loadEnvFile?.();

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

run("moveBooking (DB)", () => {
  const client = postgres(url!, { prepare: false });
  const db = drizzle(client, { schema });

  let branchId: string;
  let roomId: string;

  beforeAll(async () => {
    const [b] = await db
      .insert(schema.branches)
      .values({ name: "test-branch-move" })
      .returning();
    branchId = b.id;
    const [r] = await db
      .insert(schema.rooms)
      .values({ branchId, name: "room-move", hourlyPrice: 10000 })
      .returning();
    roomId = r.id;
  });

  afterAll(async () => {
    await db.delete(schema.branches).where(eq(schema.branches.id, branchId));
    await client.end();
  });

  const seedBooking = async (s: string, e: string, status = "confirmed") =>
    (
      await db
        .insert(schema.slotBookings)
        .values({
          branchId,
          roomId,
          startAt: new Date(s),
          endAt: new Date(e),
          status,
          partySize: 2,
          totalPrice: 20000,
        })
        .returning()
    )[0];

  it("moves a booking, preserves id, recalculates price, stamps audit", async () => {
    const bk = await seedBooking("2031-07-01T10:00:00+09:00", "2031-07-01T12:00:00+09:00");
    const res = await moveBooking(db, {
      bookingId: bk.id,
      startAt: new Date("2031-07-01T13:00:00+09:00"),
      endAt: new Date("2031-07-01T16:00:00+09:00"),
      actor: "admin-test",
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.bookingId).toBe(bk.id); // identity preserved
      expect(res.totalPrice).toBe(60000); // 3h×10000 + 보증금 30000
      const [row] = await db
        .select()
        .from(schema.slotBookings)
        .where(eq(schema.slotBookings.id, bk.id));
      expect(row.updatedBy).toBe("admin-test");
      expect(row.updatedAt).not.toBeNull();
      expect(row.startAt.toISOString()).toBe(
        new Date("2031-07-01T13:00:00+09:00").toISOString(),
      );
      expect(row.endAt.toISOString()).toBe(
        new Date("2031-07-01T16:00:00+09:00").toISOString(),
      );
    }
  });

  it("resize: extends end time", async () => {
    const bk = await seedBooking("2031-07-02T10:00:00+09:00", "2031-07-02T11:00:00+09:00");
    const res = await moveBooking(db, {
      bookingId: bk.id,
      startAt: new Date("2031-07-02T10:00:00+09:00"),
      endAt: new Date("2031-07-02T12:30:00+09:00"),
    });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.totalPrice).toBe(55000); // 2.5h×10000 + 보증금 30000
  });

  it("conflict: target range overlaps another booking", async () => {
    const a = await seedBooking("2031-07-03T10:00:00+09:00", "2031-07-03T12:00:00+09:00");
    await seedBooking("2031-07-03T14:00:00+09:00", "2031-07-03T16:00:00+09:00");
    const res = await moveBooking(db, {
      bookingId: a.id,
      startAt: new Date("2031-07-03T13:00:00+09:00"),
      endAt: new Date("2031-07-03T15:00:00+09:00"),
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("conflict");
  });

  it("overlap with own previous range is allowed (shrink)", async () => {
    const bk = await seedBooking("2031-07-04T10:00:00+09:00", "2031-07-04T14:00:00+09:00");
    const res = await moveBooking(db, {
      bookingId: bk.id,
      startAt: new Date("2031-07-04T10:00:00+09:00"),
      endAt: new Date("2031-07-04T11:00:00+09:00"),
    });
    expect(res.ok).toBe(true);
  });

  it("rejects cancelled booking", async () => {
    const bk = await seedBooking("2031-07-05T10:00:00+09:00", "2031-07-05T11:00:00+09:00", "cancelled");
    const res = await moveBooking(db, {
      bookingId: bk.id,
      startAt: new Date("2031-07-05T12:00:00+09:00"),
      endAt: new Date("2031-07-05T13:00:00+09:00"),
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("not_found");
  });

  it("rejects unknown id and unaligned times", async () => {
    const res1 = await moveBooking(db, {
      bookingId: randomUUID(),
      startAt: new Date("2031-07-06T10:00:00+09:00"),
      endAt: new Date("2031-07-06T11:00:00+09:00"),
    });
    expect(res1).toEqual({ ok: false, code: "not_found" });

    const bk = await seedBooking("2031-07-06T13:00:00+09:00", "2031-07-06T14:00:00+09:00");
    const res2 = await moveBooking(db, {
      bookingId: bk.id,
      startAt: new Date("2031-07-06T13:15:00+09:00"),
      endAt: new Date("2031-07-06T14:00:00+09:00"),
    });
    expect(res2).toEqual({ ok: false, code: "invalid" });
  });

  it("rejects targets outside branch business hours (9–22 KST)", async () => {
    const bk = await seedBooking("2031-07-07T10:00:00+09:00", "2031-07-07T11:00:00+09:00");
    const res = await moveBooking(db, {
      bookingId: bk.id,
      startAt: new Date("2031-07-07T21:00:00+09:00"),
      endAt: new Date("2031-07-07T23:00:00+09:00"),
    });
    expect(res).toEqual({ ok: false, code: "invalid" });
  });

  it("overnight ranges may end past close, up to next-day open", async () => {
    const bk = await seedBooking("2031-07-09T10:00:00+09:00", "2031-07-09T11:00:00+09:00");
    const ok = await moveBooking(db, {
      bookingId: bk.id,
      startAt: new Date("2031-07-09T19:00:00+09:00"),
      endAt: new Date("2031-07-10T08:00:00+09:00"), // 익일 08:00 < open 09:00
    });
    expect(ok.ok).toBe(true);

    const bk2 = await seedBooking("2031-07-09T13:00:00+09:00", "2031-07-09T14:00:00+09:00");
    const bad = await moveBooking(db, {
      bookingId: bk2.id,
      startAt: new Date("2031-07-09T19:00:00+09:00"),
      endAt: new Date("2031-07-10T10:00:00+09:00"), // past next-day open
    });
    expect(bad).toEqual({ ok: false, code: "invalid" });
  });

  it("reprice includes extra-person fee for party > base headcount", async () => {
    const [bigRoom] = await db
      .insert(schema.rooms)
      .values({ branchId, name: "room-move-big", capacity: 8, hourlyPrice: 10000 })
      .returning();
    const bk = (
      await db
        .insert(schema.slotBookings)
        .values({
          branchId,
          roomId: bigRoom.id,
          startAt: new Date("2031-07-15T10:00:00+09:00"),
          endAt: new Date("2031-07-15T11:00:00+09:00"),
          status: "confirmed",
          partySize: 6,
          totalPrice: 50000,
        })
        .returning()
    )[0];
    const res = await moveBooking(db, {
      bookingId: bk.id,
      startAt: new Date("2031-07-15T14:00:00+09:00"),
      endAt: new Date("2031-07-15T16:00:00+09:00"),
    });
    expect(res.ok).toBe(true);
    // 2h×10000 + 2명×5000×2h + 보증금 30000 = 70000
    if (res.ok) expect(res.totalPrice).toBe(70000);
  });

  it("blocked slot keeps totalPrice 0 on move", async () => {
    const bk = await seedBooking("2031-07-08T10:00:00+09:00", "2031-07-08T11:00:00+09:00", "blocked");
    const res = await moveBooking(db, {
      bookingId: bk.id,
      startAt: new Date("2031-07-08T12:00:00+09:00"),
      endAt: new Date("2031-07-08T14:00:00+09:00"),
    });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.totalPrice).toBe(0);
  });
});
