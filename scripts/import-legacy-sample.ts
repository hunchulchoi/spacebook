/**
 * Legacy-ledger sample import (M6 PoC).
 *
 * Reads fixtures/legacy-ledger.csv and inserts bookings so the
 * /admin/migration report has a realistic dataset to reconcile.
 * To simulate an imperfect migration it injects deterministic defects:
 *   - ids ending in "7" are skipped entirely   -> missingInNew
 *   - ids ending in "5" are imported at 90% of the ledger amount
 *                                                -> missing + extra pair
 * Everything else imports faithfully. Idempotent per (room, start, end).
 *
 * Run: npm run db:import-legacy
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, and } from "drizzle-orm";
import * as schema from "../db/schema";
import { parseLedgerCsv } from "../lib/migration-report";

process.loadEnvFile?.();

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const client = postgres(url, { prepare: false });
const db = drizzle(client, { schema });

const photoBase =
  (process.env.S3_PUBLIC_URL ?? "https://s3.devfor.link").replace(/\/+$/, "") +
  "/" +
  (process.env.MINIO_BUCKET ?? process.env.S3_BUCKET ?? "spacebook");

interface RoomMeta {
  capacity: number;
  sizeM2: number;
  hourlyPrice: number;
  photoUrl: string;
  amenities: string[];
}

const ROOM_METAS: Record<string, RoomMeta> = {
  "spacebook-seed-gangnam/A룸": {
    capacity: 6,
    sizeM2: 22,
    hourlyPrice: 15000,
    photoUrl: `${photoBase}/rooms/meeting-room-a.jpg`,
    amenities: ["wifi", "projector", "whiteboard"],
  },
  "spacebook-seed-gangnam/B룸": {
    capacity: 10,
    sizeM2: 45,
    hourlyPrice: 25000,
    photoUrl: `${photoBase}/rooms/seminar-room-b.jpg`,
    amenities: ["wifi", "tv", "speaker", "coffee"],
  },
  "legacy-jamsil/A룸": {
    capacity: 4,
    sizeM2: 18,
    hourlyPrice: 10000,
    photoUrl: `${photoBase}/rooms/focus-room.jpg`,
    amenities: ["wifi", "whiteboard", "coffee"],
  },
  "legacy-jamsil/B룸": {
    capacity: 8,
    sizeM2: 36,
    hourlyPrice: 18000,
    photoUrl: `${photoBase}/rooms/seminar-room-b.jpg`,
    amenities: ["wifi", "projector", "speaker"],
  },
  "legacy-hongdae/회의실1": {
    capacity: 6,
    sizeM2: 28,
    hourlyPrice: 12000,
    photoUrl: `${photoBase}/rooms/studio-room.jpg`,
    amenities: ["wifi", "speaker", "coffee"],
  },
  "legacy-hongdae/회의실2": {
    capacity: 8,
    sizeM2: 38,
    hourlyPrice: 20000,
    photoUrl: `${photoBase}/rooms/meeting-room-a.jpg`,
    amenities: ["wifi", "projector", "whiteboard", "tv"],
  },
};

async function main() {
  const text = readFileSync(
    path.join(process.cwd(), "fixtures", "legacy-ledger.csv"),
    "utf-8",
  );
  const { rows, errors } = parseLedgerCsv(text);
  if (errors.length) console.warn("parse errors:", errors);
  console.log(`legacy rows: ${rows.length}`);

  const branchCache = new Map<string, string>();
  const roomCache = new Map<string, string>();
  const customerCache = new Map<string, string>();

  const branchId = async (name: string) => {
    if (!branchCache.has(name)) {
      const [b] = await db
        .insert(schema.branches)
        .values({ name, address: "레거시 이관", phone: "02-000-0000" })
        .onConflictDoNothing()
        .returning();
      if (b) branchCache.set(name, b.id);
      else {
        const [found] = await db
          .select()
          .from(schema.branches)
          .where(eq(schema.branches.name, name));
        branchCache.set(name, found.id);
      }
    }
    return branchCache.get(name)!;
  };

  const roomId = async (bId: string, bName: string, room: string) => {
    const key = `${bName}/${room}`;
    const explicitMeta = ROOM_METAS[key];
    if (!roomCache.has(key)) {
      const [found] = await db
        .select()
        .from(schema.rooms)
        .where(and(eq(schema.rooms.branchId, bId), eq(schema.rooms.name, room)));
      if (found) {
        // Backfill only when metadata is missing to protect existing operator data
        if (explicitMeta && (found.sizeM2 <= 0 || !found.photoUrl)) {
          await db
            .update(schema.rooms)
            .set({
              sizeM2: found.sizeM2 > 0 ? found.sizeM2 : explicitMeta.sizeM2,
              photoUrl: found.photoUrl ?? explicitMeta.photoUrl,
              amenities: found.amenities.length > 0 ? found.amenities : explicitMeta.amenities,
              capacity: found.capacity > 0 ? found.capacity : explicitMeta.capacity,
            })
            .where(eq(schema.rooms.id, found.id));
        }
        roomCache.set(key, found.id);
      } else {
        const initialMeta = explicitMeta ?? {
          capacity: 4,
          sizeM2: 20,
          hourlyPrice: 10000,
          photoUrl: `${photoBase}/rooms/meeting-room-a.jpg`,
          amenities: ["wifi"],
        };
        const [created] = await db
          .insert(schema.rooms)
          .values({
            branchId: bId,
            name: room,
            ...initialMeta,
          })
          .returning();
        roomCache.set(key, created.id);
      }
    }
    return roomCache.get(key)!;
  };

  let inserted = 0;
  let skippedDefect = 0;
  let altered = 0;
  let existing = 0;

  for (const [i, l] of rows.entries()) {
    if (l.legacyId.endsWith("7")) {
      skippedDefect++;
      continue;
    }
    const bId = await branchId(l.branch);
    const rId = await roomId(bId, l.branch, l.room);

    const phone = `010-9${String(i % 9000 + 1000)}`;
    if (!customerCache.has(l.guest)) {
      const [found] = await db
        .select()
        .from(schema.customers)
        .where(eq(schema.customers.phone, phone));
      if (found) customerCache.set(l.guest, found.id);
      else {
        const [c] = await db
          .insert(schema.customers)
          .values({ name: l.guest, phone })
          .returning();
        customerCache.set(l.guest, c.id);
      }
    }

    const amount = l.legacyId.endsWith("5")
      ? Math.floor(l.amount * 0.9) // injected defect: wrong amount
      : l.amount;
    if (amount !== l.amount) altered++;

    const dup = await db
      .select({ id: schema.slotBookings.id })
      .from(schema.slotBookings)
      .where(
        and(
          eq(schema.slotBookings.roomId, rId),
          eq(schema.slotBookings.startAt, l.start),
          eq(schema.slotBookings.endAt, l.end),
        ),
      );
    if (dup.length) {
      existing++;
      continue;
    }

    await db.insert(schema.slotBookings).values({
      branchId: bId,
      roomId: rId,
      customerId: customerCache.get(l.guest)!,
      startAt: l.start,
      endAt: l.end,
      partySize: 2,
      status: "confirmed",
      totalPrice: amount,
    });
    inserted++;
  }

  console.log(
    `inserted=${inserted} existing=${existing} ` +
      `defects: skipped=${skippedDefect} altered=${altered}`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => client.end());
