import { eq } from "drizzle-orm";
import { schema, type Db } from "@/db";
import { refundRate } from "@/lib/refund";
import { DEPOSIT_KRW } from "@/lib/pricing";
import { lockRoom } from "@/lib/buffer";

export type CancelResult =
  | { ok: true; bookingId: string; refundRate: number; refundAmount: number }
  | { ok: false; code: "invalid" | "not_found" | "ended" };

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Cancel a booking in a transaction: row lock, status -> cancelled
 * (which also releases the exclusion constraint so the slot is free),
 * audit fields + applied refund tier persisted. Ended bookings are
 * rejected so settlement history isn't rewritten.
 */
export async function cancelBooking(
  db: Db,
  input: { bookingId: string; actor?: string; now?: Date },
): Promise<CancelResult> {
  if (!UUID_RE.test(input.bookingId)) return { ok: false, code: "invalid" };
  const now = input.now ?? new Date();

  return db.transaction(async (tx) => {
    // advisory lock before the row lock — writers that know the room
    // upfront (create/block) take it first, so row-first ordering here
    // could cycle: our row lock vs their exclusion-check wait → 40P01.
    const [pre] = await tx
      .select({ roomId: schema.slotBookings.roomId })
      .from(schema.slotBookings)
      .where(eq(schema.slotBookings.id, input.bookingId))
      .limit(1);
    if (!pre) return { ok: false, code: "not_found" };
    // join the per-room writer queue so a cancel can't interleave with
    // emergencyBlock's gap computation or a buffered create/move
    await lockRoom(tx, pre.roomId);

    const [bk] = await tx
      .select()
      .from(schema.slotBookings)
      .where(eq(schema.slotBookings.id, input.bookingId))
      .for("update")
      .limit(1);
    if (!bk || bk.status === "cancelled") {
      return { ok: false, code: "not_found" };
    }
    if (bk.endAt.getTime() <= now.getTime()) {
      return { ok: false, code: "ended" };
    }

    // blocked slots are admin holds — never refundable
    const rate =
      bk.status === "blocked"
        ? 0
        : refundRate(bk.startAt.getTime(), now.getTime());
    // totalPrice includes the refundable deposit — the tier applies to
    // the rental portion only; the deposit is returned in full on
    // cancellation (inspection only applies to completed stays).
    const rental = Math.max(0, bk.totalPrice - DEPOSIT_KRW);
    const amount =
      bk.status === "blocked"
        ? 0
        : Math.round((rental * rate) / 100) +
          Math.min(bk.totalPrice, DEPOSIT_KRW);

    await tx
      .update(schema.slotBookings)
      .set({
        status: "cancelled",
        refundRate: rate,
        refundAmount: amount,
        updatedAt: now,
        updatedBy: input.actor ?? "admin",
      })
      .where(eq(schema.slotBookings.id, bk.id));

    return {
      ok: true,
      bookingId: bk.id,
      refundRate: rate,
      refundAmount: amount,
    };
  });
}
