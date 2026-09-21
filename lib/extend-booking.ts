import { eq } from "drizzle-orm";
import { schema, type Db } from "@/db";
import { lockRoom, findBufferConflict } from "@/lib/buffer";
import { extensionFee } from "@/lib/pricing";

export { extensionFee } from "@/lib/pricing";

export const EXTEND_MS = 3600_000;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const KST = 9 * 3600_000;
const DAY = 24 * 3600_000;

export type ExtendCode =
  | "invalid"
  | "not_found"
  | "not_active"
  | "ended"
  | "closed"
  | "conflict";

export interface ExtendInfo {
  ok: true;
  /** ISO string */
  newEnd: string;
  /** marginal charge for the extra hour (no deposit re-charge) */
  fee: number;
  bufferMin: number;
}

export type ExtendResult =
  | (ExtendInfo & { totalPrice: number })
  | { ok: false; code: ExtendCode };

/**
 * Read-only preview for the +1h action — tells the UI the new end,
 * added fee, and whether the slot+buffer is free. extendBooking
 * re-checks everything inside the transaction.
 */
export async function extensionInfo(
  db: Db,
  bookingId: string,
  now: Date = new Date(),
): Promise<ExtendInfo | { ok: false; code: ExtendCode }> {
  if (!UUID_RE.test(bookingId)) return { ok: false, code: "invalid" };

  const [bk] = await db
    .select({
      status: schema.slotBookings.status,
      startAt: schema.slotBookings.startAt,
      endAt: schema.slotBookings.endAt,
      partySize: schema.slotBookings.partySize,
      roomId: schema.slotBookings.roomId,
      hourlyPrice: schema.rooms.hourlyPrice,
      extraPersonFeeHourly: schema.rooms.extraPersonFeeHourly,
      capacity: schema.rooms.capacity,
      bufferMinutes: schema.rooms.bufferMinutes,
      closeHour: schema.branches.closeHour,
    })
    .from(schema.slotBookings)
    .innerJoin(schema.rooms, eq(schema.slotBookings.roomId, schema.rooms.id))
    .innerJoin(
      schema.branches,
      eq(schema.slotBookings.branchId, schema.branches.id),
    )
    .where(eq(schema.slotBookings.id, bookingId))
    .limit(1);
  if (!bk) return { ok: false, code: "not_found" };
  if (bk.status !== "confirmed" && bk.status !== "in_use") {
    return { ok: false, code: "not_active" };
  }

  const endMs = bk.endAt.getTime();
  if (endMs <= now.getTime()) return { ok: false, code: "ended" };

  const newEndMs = endMs + EXTEND_MS;
  const kstDayUtc = Math.floor((endMs + KST) / DAY) * DAY - KST;
  if (newEndMs > kstDayUtc + bk.closeHour * 3600_000) {
    return { ok: false, code: "closed" };
  }

  const conflict = await findBufferConflict(
    db,
    bk.roomId,
    endMs,
    newEndMs,
    bk.bufferMinutes,
    bookingId,
  );
  if (conflict) return { ok: false, code: "conflict" };

  return {
    ok: true,
    newEnd: new Date(newEndMs).toISOString(),
    fee: extensionFee(bk),
    bufferMin: bk.bufferMinutes,
  };
}

/**
 * Atomically extend a booking by exactly 1h (issue #25): row lock +
 * per-room advisory lock, then buffer-aware conflict check on the delta
 * range [end, end+1h). On conflict the original row is untouched.
 */
export async function extendBooking(
  db: Db,
  input: { bookingId: string; actor?: string; now?: Date },
): Promise<ExtendResult> {
  if (!UUID_RE.test(input.bookingId)) return { ok: false, code: "invalid" };
  const now = input.now ?? new Date();

  try {
    return await db.transaction(async (tx) => {
      const [bk] = await tx
        .select()
        .from(schema.slotBookings)
        .where(eq(schema.slotBookings.id, input.bookingId))
        .for("update")
        .limit(1);
      if (!bk) return { ok: false, code: "not_found" as const };
      if (bk.status !== "confirmed" && bk.status !== "in_use") {
        return { ok: false, code: "not_active" as const };
      }

      // serialize with other writers before the app-level buffer check
      await lockRoom(tx, bk.roomId);

      const [room] = await tx
        .select({
          hourlyPrice: schema.rooms.hourlyPrice,
          extraPersonFeeHourly: schema.rooms.extraPersonFeeHourly,
          capacity: schema.rooms.capacity,
          bufferMinutes: schema.rooms.bufferMinutes,
          closeHour: schema.branches.closeHour,
        })
        .from(schema.rooms)
        .innerJoin(
          schema.branches,
          eq(schema.rooms.branchId, schema.branches.id),
        )
        .where(eq(schema.rooms.id, bk.roomId))
        .limit(1);
      if (!room) return { ok: false, code: "not_found" as const };

      const endMs = bk.endAt.getTime();
      if (endMs <= now.getTime()) return { ok: false, code: "ended" as const };

      const newEndMs = endMs + EXTEND_MS;
      const kstDayUtc = Math.floor((endMs + KST) / DAY) * DAY - KST;
      if (newEndMs > kstDayUtc + room.closeHour * 3600_000) {
        return { ok: false, code: "closed" as const };
      }

      if (
        await findBufferConflict(
          tx,
          bk.roomId,
          endMs,
          newEndMs,
          room.bufferMinutes,
          bk.id,
        )
      ) {
        return { ok: false, code: "conflict" as const };
      }

      const fee = extensionFee({ ...room, partySize: bk.partySize });
      const totalPrice = bk.totalPrice + fee;
      await tx
        .update(schema.slotBookings)
        .set({
          endAt: new Date(newEndMs),
          totalPrice,
          updatedAt: now,
          updatedBy: input.actor ?? "admin",
        })
        .where(eq(schema.slotBookings.id, bk.id));

      return {
        ok: true as const,
        newEnd: new Date(newEndMs).toISOString(),
        fee,
        bufferMin: room.bufferMinutes,
        totalPrice,
      };
    });
  } catch (e) {
    // non-cooperating writer could still trip the exclusion constraint
    if ((e as { code?: string }).code === "23P01") {
      return { ok: false, code: "conflict" };
    }
    throw e;
  }
}
