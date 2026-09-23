import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, and, inArray } from "drizzle-orm";
import * as schema from "../db/schema";
import { PRACTICE_ROOMS, isKnownDemoPhoto, practiceRoomValues, publicPracticePhotoBase, selectExistingPracticeRoom } from "../lib/practice-rooms";

process.loadEnvFile?.();

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const client = postgres(url, { prepare: false });
const db = drizzle(client, { schema });

const BRANCH_NAME = "강남점";
const SEED_PHONE = "010-0000-0000";

async function main() {
  let [branch] = await db
    .select()
    .from(schema.branches)
    .where(inArray(schema.branches.name, [BRANCH_NAME, "spacebook-seed-gangnam"]))
    .orderBy(schema.branches.createdAt);

  const existingRooms = branch
    ? await db.select().from(schema.rooms).where(eq(schema.rooms.branchId, branch.id))
    : [];
  if (
    existingRooms.length > 0 &&
    !existingRooms.some((room) => isKnownDemoPhoto(`${branch!.name}/${room.name}`, room.photoUrl))
  ) {
    throw new Error("existing branch has no recognized demo rooms; refusing to seed over operator data");
  }

  if (!branch) {
    [branch] = await db
      .insert(schema.branches)
      .values({
        name: BRANCH_NAME,
        address: "서울 강남구 테헤란로 1",
        phone: "02-000-0000",
        latitude: 37.497952,
        longitude: 127.027619,
      })
      .returning();
    console.log("branch created:", branch.id);
  } else {
    if (branch.name !== BRANCH_NAME || !branch.latitude || !branch.longitude) {
      const [updated] = await db
        .update(schema.branches)
        .set({
          name: BRANCH_NAME,
          address: "서울 강남구 테헤란로 1",
          latitude: 37.497952,
          longitude: 127.027619,
        })
        .where(eq(schema.branches.id, branch.id))
        .returning();
      branch = updated;
      console.log("branch updated with Korean name and coords:", branch.id);
    } else {
      console.log("branch exists:", branch.id);
    }
  }

  const seededRooms = new Map<string, typeof schema.rooms.$inferSelect>();
  const photoBase = publicPracticePhotoBase({
    S3_PUBLIC_URL: process.env.S3_PUBLIC_URL,
    MINIO_PUBLIC_URL: process.env.MINIO_PUBLIC_URL,
    MINIO_BUCKET: process.env.MINIO_BUCKET,
    S3_BUCKET: process.env.S3_BUCKET,
  });
  for (const room of PRACTICE_ROOMS) {
    const spec = practiceRoomValues(room, photoBase);
    const found = selectExistingPracticeRoom(branch.name, existingRooms, room);
    if (!found) {
      const [created] = await db
        .insert(schema.rooms)
        .values({ branchId: branch.id, ...spec })
        .returning();
      seededRooms.set(room.discipline, created);
      console.log("room created:", created.id);
    } else {
      await db
        .update(schema.rooms)
        .set({ name: spec.name, photoUrl: spec.photoUrl, photoUrls: spec.photoUrls, amenities: spec.amenities })
        .where(eq(schema.rooms.id, found.id));
      seededRooms.set(room.discipline, {
        ...found,
        name: spec.name,
        photoUrl: spec.photoUrl,
        photoUrls: spec.photoUrls,
        amenities: spec.amenities,
      });
      console.log("room specs synced:", found.id);
    }
  }
  const roomA = seededRooms.get("dance");
  const roomB = seededRooms.get("acting");
  if (!roomA || !roomB) throw new Error("room seed failed");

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

  // Sample bookings today + tomorrow (KST business hours), per-booking idempotent.
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 3600_000);
  const todayUtcMidnight = Date.UTC(
    kst.getUTCFullYear(),
    kst.getUTCMonth(),
    kst.getUTCDate(),
  );
  const kstAt = (dayOffset: number, h: number) =>
    new Date(todayUtcMidnight + (dayOffset * 24 + h - 9) * 3600_000);

  const wanted = [
    // today — visible on the grid's default day=0 view
    { roomId: roomA.id, start: kstAt(0, 10), end: kstAt(0, 12), partySize: 4, totalPrice: roomA.hourlyPrice * 2 },
    { roomId: roomB.id, start: kstAt(0, 15), end: kstAt(0, 17), partySize: 6, totalPrice: roomB.hourlyPrice * 2 },
    // tomorrow
    { roomId: roomA.id, start: kstAt(1, 10), end: kstAt(1, 12), partySize: 4, totalPrice: roomA.hourlyPrice * 2 },
    { roomId: roomA.id, start: kstAt(1, 14), end: kstAt(1, 16), partySize: 2, totalPrice: roomA.hourlyPrice * 2 },
    { roomId: roomB.id, start: kstAt(1, 11), end: kstAt(1, 13), partySize: 8, totalPrice: roomB.hourlyPrice * 2 },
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
