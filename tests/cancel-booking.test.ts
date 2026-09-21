import { describe, it, expect, beforeAll, afterAll } from "vitest";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import * as schema from "@/db/schema";
import { cancelBooking } from "@/lib/cancel-booking";
import { createBooking } from "@/lib/create-booking";

process.loadEnvFile?.();

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

run("cancelBooking (DB)", () => {
  const client = postgres(url!, { prepare: false });
  const db = drizzle(client, { schema });

  let branchId: string;
  let roomId: string;

  beforeAll(async () => {
    const [b] = await db
      .insert(schema.branches)
      .values({ name: "test-branch-cancel" })
      .returning();
    branchId = b.id;
    const [r] = await db
      .insert(schema.rooms)
      .values({ branchId, name: "room-cancel", hourlyPrice: 10000 })
      .returning();
    roomId = r.id;
  });

  afterAll(async () => {
    await db.delete(schema.branches).where(eq(schema.branches.id, branchId));
    await client.end();
  });

  // realistic total: 2h × 10,000 rental + 30,000 refundable deposit
  const seed = async (s: string, e: string, status = "confirmed") =>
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
          totalPrice: 50000,
        })
        .returning()
    )[0];

  it("cancels a confirmed booking, stamps audit, returns refund info", async () => {
    const bk = await seed("2031-07-10T10:00:00+09:00", "2031-07-10T12:00:00+09:00");
    const res = await cancelBooking(db, { bookingId: bk.id, actor: "admin-t" });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.refundRate).toBe(100); // far future
      expect(res.refundAmount).toBe(50000); // rental 20000 + deposit 30000
      const [row] = await db
        .select()
        .from(schema.slotBookings)
        .where(eq(schema.slotBookings.id, bk.id));
      expect(row.status).toBe("cancelled");
      expect(row.updatedBy).toBe("admin-t");
      expect(row.updatedAt).not.toBeNull();
      expect(row.refundRate).toBe(100); // tier persisted
      expect(row.refundAmount).toBe(50000);
    }
  });

  it("applies the 50% tier at D-3..D-7 and persists it", async () => {
    // start is 5 KST days after the fixed "now"
    const now = new Date("2031-07-14T12:00:00+09:00");
    const bk = await seed("2031-07-19T10:00:00+09:00", "2031-07-19T12:00:00+09:00");
    const res = await cancelBooking(db, { bookingId: bk.id, now });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.refundRate).toBe(50);
      // rental 20000 × 50% + deposit 30000 in full
      expect(res.refundAmount).toBe(40000);
      const [row] = await db
        .select()
        .from(schema.slotBookings)
        .where(eq(schema.slotBookings.id, bk.id));
      expect(row.refundRate).toBe(50);
    }
  });

  it("rejects already-ended bookings", async () => {
    const bk = await seed("2031-07-15T10:00:00+09:00", "2031-07-15T11:00:00+09:00");
    const res = await cancelBooking(db, {
      bookingId: bk.id,
      now: new Date("2031-07-15T12:00:00+09:00"), // after end
    });
    expect(res).toEqual({ ok: false, code: "ended" });
    const [row] = await db
      .select()
      .from(schema.slotBookings)
      .where(eq(schema.slotBookings.id, bk.id));
    expect(row.status).toBe("confirmed"); // untouched
  });

  it("cancels an in_use booking (ongoing, 0% tier)", async () => {
    const bk = await seed("2031-07-16T10:00:00+09:00", "2031-07-16T12:00:00+09:00", "in_use");
    const res = await cancelBooking(db, {
      bookingId: bk.id,
      now: new Date("2031-07-16T10:30:00+09:00"),
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.refundRate).toBe(0);
      // 0% tier still returns the refundable deposit
      expect(res.refundAmount).toBe(30000);
    }
  });

  it("concurrent cancels: exactly one succeeds", async () => {
    const bk = await seed("2031-07-17T10:00:00+09:00", "2031-07-17T11:00:00+09:00");
    const [r1, r2] = await Promise.all([
      cancelBooking(db, { bookingId: bk.id }),
      cancelBooking(db, { bookingId: bk.id }),
    ]);
    expect([r1.ok, r2.ok].filter(Boolean)).toHaveLength(1);
  });

  it("cancelled slot is free for a new booking (exclusion released)", async () => {
    const bk = await seed("2031-07-11T10:00:00+09:00", "2031-07-11T12:00:00+09:00");
    await cancelBooking(db, { bookingId: bk.id });
    const res = await createBooking(db, {
      roomId,
      name: "재예약",
      phone: "010-9999-8888",
      startAt: "2031-07-11T10:00:00+09:00",
      endAt: "2031-07-11T12:00:00+09:00",
      partySize: 2,
      idempotencyKey: randomUUID(),
    });
    expect(res.ok).toBe(true);
  });

  it("releases blocked slots too (status -> cancelled)", async () => {
    const bk = await seed("2031-07-12T10:00:00+09:00", "2031-07-12T11:00:00+09:00", "blocked");
    const res = await cancelBooking(db, { bookingId: bk.id });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.refundAmount).toBe(0);
  });

  it("already-cancelled and unknown ids are not_found", async () => {
    const bk = await seed("2031-07-13T10:00:00+09:00", "2031-07-13T11:00:00+09:00", "cancelled");
    expect(await cancelBooking(db, { bookingId: bk.id })).toEqual({
      ok: false,
      code: "not_found",
    });
    expect(await cancelBooking(db, { bookingId: randomUUID() })).toEqual({
      ok: false,
      code: "not_found",
    });
    expect(await cancelBooking(db, { bookingId: "nope" })).toEqual({
      ok: false,
      code: "invalid",
    });
  });
});
