import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, and, gte, lt } from "drizzle-orm";
import * as schema from "../db/schema";

process.loadEnvFile?.();

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const client = postgres(url, { prepare: false });
const db = drizzle(client, { schema });

const BRANCH_NAME = "spacebook-seed-gangnam";

async function main() {
  // Idempotent seed: reuse branch if already seeded.
  let [branch] = await db
    .select()
    .from(schema.branches)
    .where(eq(schema.branches.name, BRANCH_NAME));

  if (!branch) {
    [branch] = await db
      .insert(schema.branches)
      .values({
        name: BRANCH_NAME,
        address: "서울 강남구 테헤란로 1",
        phone: "02-000-0000",
      })
      .returning();
    console.log("branch created:", branch.id);
  } else {
    console.log("branch exists:", branch.id);
  }

  const existingRooms = await db
    .select()
    .from(schema.rooms)
    .where(eq(schema.rooms.branchId, branch.id));

  let roomA = existingRooms.find((r) => r.name === "A룸");
  let roomB = existingRooms.find((r) => r.name === "B룸");

  if (!roomA) {
    [roomA] = await db
      .insert(schema.rooms)
      .values({ branchId: branch.id, name: "A룸", capacity: 6, hourlyPrice: 15000 })
      .returning();
    console.log("room created:", roomA.id);
  }
  if (!roomB) {
    [roomB] = await db
      .insert(schema.rooms)
      .values({ branchId: branch.id, name: "B룸", capacity: 10, hourlyPrice: 25000 })
      .returning();
    console.log("room created:", roomB.id);
  }

  const [customer] = await db
    .insert(schema.customers)
    .values({ name: "시드 고객", phone: "010-0000-0000" })
    .returning();

  // Sample bookings tomorrow (non-overlapping, same room allowed in sequence).
  const day = new Date();
  day.setDate(day.getDate() + 1);
  day.setHours(0, 0, 0, 0);
  const at = (h: number) => new Date(day.getTime() + h * 3600_000);

  const dayStart = at(0);
  const dayEnd = new Date(dayStart.getTime() + 24 * 3600_000);

  const existing = await db
    .select()
    .from(schema.slotBookings)
    .where(
      and(
        eq(schema.slotBookings.roomId, roomA.id),
        gte(schema.slotBookings.startAt, dayStart),
        lt(schema.slotBookings.startAt, dayEnd),
      ),
    );

  if (existing.length === 0) {
    await db.insert(schema.slotBookings).values([
      {
        branchId: branch.id,
        roomId: roomA.id,
        customerId: customer.id,
        startAt: at(10),
        endAt: at(12),
        partySize: 4,
        totalPrice: 30000,
      },
      {
        branchId: branch.id,
        roomId: roomA.id,
        customerId: customer.id,
        startAt: at(14),
        endAt: at(16),
        partySize: 2,
        totalPrice: 30000,
      },
      {
        branchId: branch.id,
        roomId: roomB.id,
        customerId: customer.id,
        startAt: at(11),
        endAt: at(13),
        partySize: 8,
        totalPrice: 50000,
      },
    ]);
    console.log("sample bookings created");
  } else {
    console.log("sample bookings exist:", existing.length);
  }

  console.log("seed done");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => client.end());
