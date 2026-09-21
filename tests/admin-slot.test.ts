import { describe, it, expect, beforeAll, afterAll } from "vitest";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import * as schema from "@/db/schema";
import { blockSlot } from "@/lib/admin-slot";

process.loadEnvFile?.();

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

// future window so "past" guard never trips
const S = "2031-06-01T10:00:00+09:00";
const E = "2031-06-01T11:00:00+09:00";

run("blockSlot (DB)", () => {
  const client = postgres(url!, { prepare: false });
  const db = drizzle(client, { schema });

  let branchId: string;
  let roomId: string;

  beforeAll(async () => {
    const [b] = await db
      .insert(schema.branches)
      .values({ name: "test-branch-block" })
      .returning();
    branchId = b.id;
    const [r] = await db
      .insert(schema.rooms)
      .values({ branchId, name: "room-block" })
      .returning();
    roomId = r.id;
  });

  afterAll(async () => {
    await db.delete(schema.branches).where(eq(schema.branches.id, branchId));
    await client.end();
  });

  it("creates a blocked slot", async () => {
    const res = await blockSlot(db, {
      roomId,
      startAt: new Date(S),
      endAt: new Date(E),
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      const [row] = await db
        .select({ status: schema.slotBookings.status })
        .from(schema.slotBookings)
        .where(eq(schema.slotBookings.id, res.bookingId));
      expect(row.status).toBe("blocked");
    }
  });

  it("overlap → conflict, no throw", async () => {
    const res = await blockSlot(db, {
      roomId,
      startAt: new Date("2031-06-01T10:30:00+09:00"),
      endAt: new Date("2031-06-01T11:30:00+09:00"),
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("conflict");
  });

  it("rejects non-uuid room", async () => {
    const res = await blockSlot(db, {
      roomId: "abc",
      startAt: new Date(S),
      endAt: new Date(E),
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("invalid");
  });

  it("rejects non-aligned / reversed / fully-past ranges", async () => {
    for (const [s, e] of [
      ["2031-06-02T10:15:00+09:00", "2031-06-02T11:00:00+09:00"],
      ["2031-06-02T12:00:00+09:00", "2031-06-02T11:00:00+09:00"],
      ["2000-01-01T10:00:00+09:00", "2000-01-01T11:00:00+09:00"],
    ]) {
      const res = await blockSlot(db, {
        roomId,
        startAt: new Date(s),
        endAt: new Date(e),
      });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.code).toBe("invalid");
    }
  });

  it("rejects unknown room", async () => {
    const res = await blockSlot(db, {
      roomId: randomUUID(),
      startAt: new Date(S),
      endAt: new Date(E),
    });
    expect(res.ok).toBe(false);
  });
});
