import { describe, it, expect, beforeAll, afterAll } from "vitest";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import * as schema from "@/db/schema";
import { createBooking } from "@/lib/create-booking";

process.loadEnvFile?.();

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

run("createBooking (DB)", () => {
  const client = postgres(url!, { prepare: false });
  const db = drizzle(client, { schema });

  let branchId: string;
  let roomId: string;

  const input = (over: Record<string, unknown> = {}) => ({
    roomId,
    startAt: "2031-03-01T10:00:00+09:00",
    endAt: "2031-03-01T12:00:00+09:00",
    partySize: 2,
    name: "테스트예약",
    phone: "010-5555-0001",
    idempotencyKey: randomUUID(),
    ...over,
  });

  beforeAll(async () => {
    const [b] = await db
      .insert(schema.branches)
      .values({ name: "test-branch-checkout" })
      .returning();
    branchId = b.id;
    const [r] = await db
      .insert(schema.rooms)
      .values({ branchId, name: "room-checkout", capacity: 4, hourlyPrice: 10000 })
      .returning();
    roomId = r.id;
  });

  afterAll(async () => {
    await db.delete(schema.branches).where(eq(schema.branches.id, branchId));
    await client.end();
  });

  it("creates a confirmed booking and returns its id", async () => {
    const res = await createBooking(db, input());
    expect(res.ok).toBe(true);
    if (res.ok) {
      const [row] = await db
        .select({ status: schema.slotBookings.status })
        .from(schema.slotBookings)
        .where(eq(schema.slotBookings.id, res.bookingId));
      expect(row.status).toBe("confirmed");
    }
  });

  it("is idempotent: same key returns the same booking id", async () => {
    const key = randomUUID();
    const a = await createBooking(
      db,
      input({
        startAt: "2031-03-02T10:00:00+09:00",
        endAt: "2031-03-02T11:00:00+09:00",
        idempotencyKey: key,
      }),
    );
    const b = await createBooking(
      db,
      input({
        startAt: "2031-03-02T10:00:00+09:00",
        endAt: "2031-03-02T11:00:00+09:00",
        idempotencyKey: key,
      }),
    );
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(a.bookingId).toBe(b.bookingId);
  });

  it("conflict: overlapping insert returns code conflict, no throw", async () => {
    // self-contained: seed its own booking, then overlap it
    const first = await createBooking(
      db,
      input({
        startAt: "2031-03-10T10:00:00+09:00",
        endAt: "2031-03-10T12:00:00+09:00",
      }),
    );
    expect(first.ok).toBe(true);
    const res = await createBooking(
      db,
      input({
        startAt: "2031-03-10T11:00:00+09:00",
        endAt: "2031-03-10T13:00:00+09:00",
      }),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("conflict");
  });

  it("concurrent double-submit with same key yields one booking", async () => {
    const key = randomUUID();
    const args = input({
      startAt: "2031-03-11T10:00:00+09:00",
      endAt: "2031-03-11T11:00:00+09:00",
      idempotencyKey: key,
    });
    const [a, b] = await Promise.all([
      createBooking(db, args),
      createBooking(db, args),
    ]);
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(a.bookingId).toBe(b.bookingId);
  });

  it("rejects party size over room capacity", async () => {
    const res = await createBooking(db, input({ partySize: 99 }));
    expect(res.ok).toBe(false);
    if (!res.ok && res.code === "invalid") expect(res.errors.party).toBeTruthy();
  });

  it("rejects invalid input without touching the DB", async () => {
    const res = await createBooking(db, input({ phone: "nope" }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("invalid");
  });

  it("rejects unknown room id", async () => {
    const res = await createBooking(db, input({ roomId: randomUUID() }));
    expect(res.ok).toBe(false);
    if (!res.ok && res.code === "invalid") expect(res.errors.time).toBeTruthy();
  });

  it("stores total price = subtotal + fees (lib/pricing model)", async () => {
    const res = await createBooking(
      db,
      input({
        startAt: "2031-03-03T10:00:00+09:00",
        endAt: "2031-03-03T11:30:00+09:00",
      }),
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      const [row] = await db
        .select({ totalPrice: schema.slotBookings.totalPrice })
        .from(schema.slotBookings)
        .where(eq(schema.slotBookings.id, res.bookingId));
      // 1.5h × 10000 = 15000 + 청소비 5000 + 수수료 750 → 20750
      expect(row.totalPrice).toBe(20750);
    }
  });
});
