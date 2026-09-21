import { describe, it, expect, beforeAll, afterAll } from "vitest";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import * as schema from "@/db/schema";

process.loadEnvFile?.();

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

run("slot_bookings exclusion constraint (DB)", () => {
  const client = postgres(url!, { prepare: false });
  const db = drizzle(client, { schema });

  let branchId: string;
  let roomA: string;
  let roomB: string;

  beforeAll(async () => {
    const [b] = await db
      .insert(schema.branches)
      .values({ name: "test-branch-collision" })
      .returning();
    branchId = b.id;
    const rs = await db
      .insert(schema.rooms)
      .values([
        { branchId, name: "room-a" },
        { branchId, name: "room-b" },
      ])
      .returning();
    roomA = rs[0].id;
    roomB = rs[1].id;
  });

  afterAll(async () => {
    await db.delete(schema.branches).where(eq(schema.branches.id, branchId));
    await client.end();
  });

  const booking = (roomId: string, start: string, end: string, status = "confirmed") => ({
    branchId,
    roomId,
    startAt: new Date(start),
    endAt: new Date(end),
    status,
  });

  it("rejects overlapping booking on same room", async () => {
    await db
      .insert(schema.slotBookings)
      .values(booking(roomA, "2030-01-01T10:00:00Z", "2030-01-01T12:00:00Z"));

    await expect(
      db
        .insert(schema.slotBookings)
        .values(booking(roomA, "2030-01-01T11:00:00Z", "2030-01-01T13:00:00Z")),
    ).rejects.toThrow();
  });

  it("allows adjacent (non-overlapping) booking on same room", async () => {
    const rows = await db
      .insert(schema.slotBookings)
      .values(booking(roomA, "2030-01-01T12:00:00Z", "2030-01-01T14:00:00Z"))
      .returning();
    expect(rows).toHaveLength(1);
  });

  it("allows same time on different room", async () => {
    const rows = await db
      .insert(schema.slotBookings)
      .values(booking(roomB, "2030-01-01T10:00:00Z", "2030-01-01T12:00:00Z"))
      .returning();
    expect(rows).toHaveLength(1);
  });

  it("allows overlap when status is cancelled", async () => {
    const rows = await db
      .insert(schema.slotBookings)
      .values(
        booking(roomA, "2030-01-01T10:30:00Z", "2030-01-01T11:30:00Z", "cancelled"),
      )
      .returning();
    expect(rows).toHaveLength(1);
  });

  it("rejects overlap when status is in_use", async () => {
    await expect(
      db
        .insert(schema.slotBookings)
        .values(
          booking(roomA, "2030-01-01T10:30:00Z", "2030-01-01T11:30:00Z", "in_use"),
        ),
    ).rejects.toThrow();
  });

  it("rejects zero-length booking (end_at <= start_at)", async () => {
    await expect(
      db
        .insert(schema.slotBookings)
        .values(booking(roomB, "2030-01-02T10:00:00Z", "2030-01-02T10:00:00Z")),
    ).rejects.toThrow();
  });

  it("rejects unknown status value", async () => {
    await expect(
      db
        .insert(schema.slotBookings)
        .values(
          booking(roomB, "2030-01-02T10:00:00Z", "2030-01-02T11:00:00Z", "bogus"),
        ),
    ).rejects.toThrow();
  });

  it("rejects overlap when status is blocked", async () => {
    await expect(
      db
        .insert(schema.slotBookings)
        .values(
          booking(roomA, "2030-01-01T10:30:00Z", "2030-01-01T11:30:00Z", "blocked"),
        ),
    ).rejects.toThrow();
  });

  it("rejects booking whose branch does not match room's branch", async () => {
    const [other] = await db
      .insert(schema.branches)
      .values({ name: "test-branch-other" })
      .returning();
    await expect(
      db.insert(schema.slotBookings).values({
        ...booking(roomA, "2030-01-02T10:00:00Z", "2030-01-02T11:00:00Z"),
        branchId: other.id,
      }),
    ).rejects.toThrow();
    await db.delete(schema.branches).where(eq(schema.branches.id, other.id));
  });
});
