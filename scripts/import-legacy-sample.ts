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

const ROOM_RATES: Record<string, number> = {
  "spacebook-seed-gangnam/A룸": 15000,
  "spacebook-seed-gangnam/B룸": 25000,
  "legacy-jamsil/A룸": 10000,
  "legacy-jamsil/B룸": 18000,
  "legacy-hongdae/회의실1": 12000,
  "legacy-hongdae/회의실2": 20000,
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
    if (!roomCache.has(key)) {
      const [found] = await db
        .select()
        .from(schema.rooms)
        .where(and(eq(schema.rooms.branchId, bId), eq(schema.rooms.name, room)));
      if (found) {
        roomCache.set(key, found.id);
      } else {
        const [created] = await db
          .insert(schema.rooms)
          .values({
            branchId: bId,
            name: room,
            hourlyPrice: ROOM_RATES[key] ?? 10000,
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
