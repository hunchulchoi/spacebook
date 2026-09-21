import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, and } from "drizzle-orm";
import * as schema from "../db/schema";

process.loadEnvFile?.();

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const client = postgres(url, { prepare: false });
const db = drizzle(client, { schema });

const BRANCH_NAME = "spacebook-seed-gangnam";
const SEED_PHONE = "010-0000-0000";

async function main() {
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

  let [customer] = await db
    .select()
    .from(schema.customers)
    .where(eq(schema.customers.phone, SEED_PHONE));
  if (!customer) {
    [customer] = await db
      .insert(schema.customers)
      .values({ name: "시드 고객", phone: SEED_PHONE })
      .returning();
    console.log("customer created:", customer.id);
  }

  // Sample bookings tomorrow (UTC+9 business hours), per-booking idempotent.
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 3600_000);
  const tomorrowUtcMidnight = Date.UTC(
    kst.getUTCFullYear(),
    kst.getUTCMonth(),
    kst.getUTCDate() + 1,
  );
  const kstAt = (h: number) =>
    new Date(tomorrowUtcMidnight + (h - 9) * 3600_000);

  const wanted = [
    { roomId: roomA.id, start: kstAt(10), end: kstAt(12), partySize: 4, totalPrice: 30000 },
    { roomId: roomA.id, start: kstAt(14), end: kstAt(16), partySize: 2, totalPrice: 30000 },
    { roomId: roomB.id, start: kstAt(11), end: kstAt(13), partySize: 8, totalPrice: 50000 },
  ];

  for (const w of wanted) {
    const existing = await db
      .select({ id: schema.slotBookings.id })
      .from(schema.slotBookings)
      .where(
        and(
          eq(schema.slotBookings.roomId, w.roomId),
          eq(schema.slotBookings.startAt, w.start),
          eq(schema.slotBookings.endAt, w.end),
        ),
      );
    if (existing.length > 0) continue;
    await db.insert(schema.slotBookings).values({
      branchId: branch.id,
      roomId: w.roomId,
      customerId: customer.id,
      startAt: w.start,
      endAt: w.end,
      partySize: w.partySize,
      totalPrice: w.totalPrice,
    });
    console.log("booking created:", w.start.toISOString());
  }

  console.log("seed done");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => client.end());
