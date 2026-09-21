import { eq } from "drizzle-orm";
import { schema, type Db } from "@/db";
import { feeBreakdown, matchesPackageInterval } from "@/lib/pricing";
import { ensureAccessPass } from "@/lib/access-pass";
import { lockRoom, findBufferConflict } from "@/lib/buffer";
import type { PackageKey } from "@/lib/slots";
import {
  validateCheckout,
  normalizePhone,
  type CheckoutInput,
  type CheckoutErrors,
  type CheckoutOpts,
} from "@/lib/checkout";

export type CreateBookingResult =
  | { ok: true; bookingId: string }
  | { ok: false; code: "conflict" }
  | { ok: false; code: "invalid"; errors: CheckoutErrors }
  | { ok: false; code: "error"; message: string };

function pgError(e: unknown): { code?: string; constraint?: string } {
  const err = e as {
    code?: string;
    constraint_name?: string;
    cause?: { code?: string; constraint_name?: string };
  };
  // drizzle wraps driver errors — the PostgresError lives on .cause
  return {
    code: err?.code ?? err?.cause?.code,
    constraint: err?.constraint_name ?? err?.cause?.constraint_name,
  };
}

/**
 * Mock-pay checkout: validates input, reuses/creates the customer by phone,
 * then inserts a confirmed booking inside one transaction.
 * - Overlap → { code: "conflict" } (caller shows toast, stays on step)
 * - Duplicate idempotencyKey → returns the existing booking (idempotent)
 */
export async function createBooking(
  db: Db,
  input: CheckoutInput,
  opts: CheckoutOpts = {},
): Promise<CreateBookingResult> {
  const errors = validateCheckout(input, opts);
  if (errors) return { ok: false, code: "invalid", errors };

  const room = await db
    .select({
      id: schema.rooms.id,
      branchId: schema.rooms.branchId,
      capacity: schema.rooms.capacity,
      hourlyPrice: schema.rooms.hourlyPrice,
      extraPersonFeeHourly: schema.rooms.extraPersonFeeHourly,
      bufferMinutes: schema.rooms.bufferMinutes,
    })
    .from(schema.rooms)
    .where(eq(schema.rooms.id, input.roomId))
    .limit(1);
  if (room.length === 0) {
    return {
      ok: false,
      code: "invalid",
      errors: { time: "존재하지 않는 룸입니다" },
    };
  }
  const { branchId, capacity, hourlyPrice, extraPersonFeeHourly, bufferMinutes } =
    room[0];
  if (input.partySize > capacity) {
    return {
      ok: false,
      code: "invalid",
      errors: { party: `최대 ${capacity}명까지 가능합니다` },
    };
  }

  const start = new Date(input.startAt);
  const end = new Date(input.endAt);
  const mode = input.mode ?? "hourly";

  // Package price applies only to the exact fixed interval — a client
  // can't claim day/overnight pricing for arbitrary ranges.
  if (
    (mode === "day" || mode === "overnight") &&
    !matchesPackageInterval(mode as PackageKey, start, end)
  ) {
    return {
      ok: false,
      code: "invalid",
      errors: { time: "패키지 시간대가 올바르지 않습니다" },
    };
  }

  const hours = (end.getTime() - start.getTime()) / 3600_000;
  // totalPrice = what the guest actually pays (rental + extra-person
  // + deposit), identical to the checkout breakdown — lib/pricing.ts.
  const totalPrice = feeBreakdown({
    hours,
    hourlyPrice,
    partySize: input.partySize,
    mode: mode as "hourly" | PackageKey,
    capacity,
    extraFeePerHour: extraPersonFeeHourly,
  }).total;
  const phone = normalizePhone(input.phone);
  const name = input.name.trim();

  try {
    return await db.transaction(async (tx) => {
      // per-room write lock: serializes create/move/emergency-block so
      // the app-level buffer check below can't race another insert
      await lockRoom(tx, input.roomId);

      // idempotent replay first: same key returns the original booking
      // without creating an orphan customer
      const replay = await tx
        .select({ id: schema.slotBookings.id })
        .from(schema.slotBookings)
        .where(eq(schema.slotBookings.idempotencyKey, input.idempotencyKey))
        .limit(1);
      if (replay[0]) return { ok: true, bookingId: replay[0].id };

      // cleaning buffer — a live booking holds the room for
      // bufferMinutes after checkout (issue #24). Re-read under the
      // lock: the outer select could be stale if an admin changed the
      // buffer between validation and this transaction.
      const [freshRoom] = await tx
        .select({ bufferMinutes: schema.rooms.bufferMinutes })
        .from(schema.rooms)
        .where(eq(schema.rooms.id, input.roomId))
        .limit(1);
      const bufferMin = freshRoom?.bufferMinutes ?? bufferMinutes;
      if (
        bufferMin > 0 &&
        (await findBufferConflict(
          tx,
          input.roomId,
          start.getTime(),
          end.getTime(),
          bufferMin,
        ))
      ) {
        return { ok: false, code: "conflict" };
      }

      // upsert customer by unique phone — onConflictDoUpdate takes a row
      // lock, so concurrent same-phone checkouts serialize here instead of
      // racing an insert + invisible-row refetch
      const customerId = (
        await tx
          .insert(schema.customers)
          .values({ name, phone })
          .onConflictDoUpdate({
            target: schema.customers.phone,
            set: { name },
          })
          .returning({ id: schema.customers.id })
      )[0].id;

      const inserted = await tx
        .insert(schema.slotBookings)
        .values({
          branchId,
          roomId: input.roomId,
          customerId,
          startAt: start,
          endAt: end,
          partySize: input.partySize,
          status: "confirmed",
          totalPrice,
          idempotencyKey: input.idempotencyKey,
        })
        .returning({ id: schema.slotBookings.id });
      // 출입 패스 예약 — 도어락 PIN은 입실 30분 전 발송 (issue #21)
      await ensureAccessPass(tx, { id: inserted[0].id, startAt: start });
      return { ok: true, bookingId: inserted[0].id };
    });
  } catch (e) {
    const pg = pgError(e);
    // raced double-submit — depending on commit timing the loser can see
    // either the unique idempotency violation or the exclusion overlap;
    // if a row already exists for this key, it was the winner
    if (pg.code === "23505" || pg.code === "23P01") {
      const winner = await db
        .select({ id: schema.slotBookings.id })
        .from(schema.slotBookings)
        .where(eq(schema.slotBookings.idempotencyKey, input.idempotencyKey))
        .limit(1);
      if (winner[0]) return { ok: true, bookingId: winner[0].id };
      if (pg.code === "23P01") return { ok: false, code: "conflict" };
    }
    return {
      ok: false,
      code: "error",
      message: "예약 처리 중 오류가 발생했습니다",
    };
  }
}
