import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, eq, gt, inArray, lt } from "drizzle-orm";
import * as schema from "../db/schema";
import {
  DEMO_CUSTOMERS,
  demoDayKey,
  generateDemoBookings,
  type DemoRoomSpec,
} from "../lib/demo-data";
import type { IntervalStatus } from "../lib/buffer-rules";

/**
 * Seeds ~1 month of demo bookings (14 days back + 16 ahead) across every
 * room, plus a fixed pool of demo customers. Idempotent at the room-day
 * level — days that already contain `demo:`-keyed rows are skipped, and
 * each booking also carries `demo:{roomId}:{startIso}` as
 * idempotency_key, so re-runs are a no-op once seeded.
 *
 *   npm run db:seed-demo            # seed=20260922, ±14/+16 days
 *   DEMO_SEED=7 npm run db:seed-demo
 */

process.loadEnvFile?.();

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const client = postgres(url, { prepare: false });
const db = drizzle(client, { schema });

const KST = 9 * 3600_000;
const DAY = 24 * 3600_000;
const PAST_DAYS = 14;
const FUTURE_DAYS = 16;

async function main() {
  const roomRows = await db
    .select({
      id: schema.rooms.id,
      branchId: schema.rooms.branchId,
      name: schema.rooms.name,
      capacity: schema.rooms.capacity,
      hourlyPrice: schema.rooms.hourlyPrice,
      extraPersonFeeHourly: schema.rooms.extraPersonFeeHourly,
      bufferMinutes: schema.rooms.bufferMinutes,
      openHour: schema.branches.openHour,
      closeHour: schema.branches.closeHour,
      branchName: schema.branches.name,
    })
    .from(schema.rooms)
    .innerJoin(schema.branches, eq(schema.rooms.branchId, schema.branches.id))
    // stable order → same seed reproduces the same layout per room
    .orderBy(schema.rooms.id);
  if (roomRows.length === 0) {
    console.log("no rooms — run npm run db:seed first");
    return;
  }

  const now = new Date();
  const kstDay0 =
    Math.floor((now.getTime() + KST) / DAY) * DAY - KST - PAST_DAYS * DAY;
  const from = new Date(kstDay0);
  const to = new Date(kstDay0 + (PAST_DAYS + FUTURE_DAYS + 1) * DAY);

  const existingRows = await db
    .select({
      roomId: schema.slotBookings.roomId,
      start: schema.slotBookings.startAt,
      end: schema.slotBookings.endAt,
      status: schema.slotBookings.status,
      idempotencyKey: schema.slotBookings.idempotencyKey,
    })
    .from(schema.slotBookings)
    .where(
      and(
        lt(schema.slotBookings.startAt, to),
        gt(schema.slotBookings.endAt, from),
      ),
    );

  const existing: Record<string, IntervalStatus[]> = {};
  const skipDays = new Set<string>();
  for (const r of existingRows) {
    if (r.status !== "cancelled") {
      (existing[r.roomId] ??= []).push({
        start: r.start.getTime(),
        end: r.end.getTime(),
        status: r.status,
      });
    }
    // room-days already carrying demo rows are skipped on re-runs
    if (r.idempotencyKey?.startsWith("demo:")) {
      skipDays.add(demoDayKey(r.roomId, r.start.getTime()));
    }
  }

  const rooms: DemoRoomSpec[] = roomRows.map((r) => ({
    id: r.id,
    branchId: r.branchId,
    name: r.name,
    capacity: r.capacity,
    hourlyPrice: r.hourlyPrice,
    extraPersonFeeHourly: r.extraPersonFeeHourly,
    bufferMinutes: r.bufferMinutes,
    openHour: r.openHour,
    closeHour: r.closeHour,
  }));

  const specs = generateDemoBookings({
    rooms,
    existing,
    skipDays,
    now,
    pastDays: PAST_DAYS,
    futureDays: FUTURE_DAYS,
    seed: Number.isFinite(Number(process.env.DEMO_SEED))
      ? Number(process.env.DEMO_SEED)
      : undefined,
  });
  console.log(`generated ${specs.length} booking specs`);

  // demo customers — upsert by phone
  await db
    .insert(schema.customers)
    .values(DEMO_CUSTOMERS.map((c) => ({ name: c.name, phone: c.phone })))
    .onConflictDoNothing();
  const custRows = await db
    .select({ id: schema.customers.id, phone: schema.customers.phone })
    .from(schema.customers)
    .where(
      inArray(
        schema.customers.phone,
        DEMO_CUSTOMERS.map((c) => c.phone),
      ),
    );
  const customerId = new Map(custRows.map((c) => [c.phone, c.id]));

  let inserted = 0;
  let skipped = 0;
  let failedDays = 0;
  // one transaction per room-day — a crash/conflict leaves the day fully
  // absent (retryable) rather than partially seeded but skipped forever
  const byDay = new Map<string, typeof specs>();
  for (const b of specs) {
    const key = demoDayKey(b.roomId, b.startAt.getTime());
    const list = byDay.get(key) ?? [];
    list.push(b);
    byDay.set(key, list);
  }
  for (const [dayKey, daySpecs] of byDay) {
    const rows = daySpecs.map((b) => {
      const phone =
        b.customerIndex === null
          ? null
          : DEMO_CUSTOMERS[b.customerIndex].phone;
      const cid = phone === null ? null : customerId.get(phone);
      if (phone !== null && !cid) {
        throw new Error(`demo customer missing after upsert: ${phone}`);
      }
      return {
        branchId: b.branchId,
        roomId: b.roomId,
        customerId: cid ?? null,
        startAt: b.startAt,
        endAt: b.endAt,
        partySize: b.partySize,
        status: b.status,
        totalPrice: b.totalPrice,
        idempotencyKey: b.idempotencyKey,
        blockReason: b.blockReason ?? null,
        blockBatchId: b.blockBatchId ?? null,
        refundRate: b.refundRate ?? null,
        refundAmount: b.refundAmount ?? null,
        updatedBy: "seed-demo",
      };
    });
    try {
      const res = await db.transaction(async (tx) =>
        tx
          .insert(schema.slotBookings)
          .values(rows)
          .onConflictDoNothing()
          .returning({ id: schema.slotBookings.id }),
      );
      inserted += res.length;
      skipped += rows.length - res.length;
    } catch (e) {
      failedDays++;
      console.warn(`room-day ${dayKey} failed:`, (e as Error).message);
    }
  }

  const byStatus = specs.reduce<Record<string, number>>((acc, b) => {
    acc[b.status] = (acc[b.status] ?? 0) + 1;
    return acc;
  }, {});
  console.log("demo seed done:", {
    inserted,
    skipped,
    failedDays,
    customers: customerId.size,
    byStatus,
    range: `${from.toISOString().slice(0, 10)} → ${to.toISOString().slice(0, 10)}`,
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => client.end());
