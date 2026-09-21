import { eq, ne, and, lt, gt } from "drizzle-orm";
import { schema, type Db } from "@/db";
import { feeBreakdown } from "@/lib/pricing";
import { lockRoom, findBufferConflict } from "@/lib/buffer";

export type MoveResult =
  | { ok: true; bookingId: string; totalPrice: number }
  | { ok: false; code: "conflict" | "invalid" | "not_found" };

function pgCode(e: unknown): string | undefined {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code ?? err?.cause?.code;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Move/resize a booking inside a transaction.
 * - validates room + 30-min alignment + ≤24h
 * - pre-checks overlap excluding self (friendly "conflict" result);
 *   the exclusion constraint is still the hard gate under races
 * - recomputes totalPrice from the room's hourlyPrice
 * - stamps updatedAt/updatedBy audit fields
 */
export async function moveBooking(
  db: Db,
  input: {
    bookingId: string;
    startAt: Date;
    endAt: Date;
    actor?: string;
  },
): Promise<MoveResult> {
  const s = input.startAt.getTime();
  const e = input.endAt.getTime();
  if (
    !UUID_RE.test(input.bookingId) ||
    e <= s ||
    s % (30 * 60_000) !== 0 ||
    e % (30 * 60_000) !== 0 ||
    e - s > 24 * 3600_000
  ) {
    return { ok: false, code: "invalid" };
  }

  try {
    return await db.transaction(async (tx) => {
      // advisory lock before the row lock — same order as writers that
      // know the room upfront (create/block), otherwise a concurrent
      // inserter waiting on this row's exclusion range while holding the
      // advisory lock deadlocks (40P01).
      const [pre] = await tx
        .select({ roomId: schema.slotBookings.roomId })
        .from(schema.slotBookings)
        .where(eq(schema.slotBookings.id, input.bookingId))
        .limit(1);
      if (!pre) return { ok: false, code: "not_found" };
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

      const [room] = await tx
        .select({
          hourlyPrice: schema.rooms.hourlyPrice,
          extraPersonFeeHourly: schema.rooms.extraPersonFeeHourly,
          capacity: schema.rooms.capacity,
          bufferMinutes: schema.rooms.bufferMinutes,
          openHour: schema.branches.openHour,
          closeHour: schema.branches.closeHour,
        })
        .from(schema.rooms)
        .innerJoin(
          schema.branches,
          eq(schema.rooms.branchId, schema.branches.id),
        )
        .where(eq(schema.rooms.id, bk.roomId));
      if (!room) return { ok: false, code: "not_found" };

      // target must fit inside the branch's business hours (KST day of
      // start). Overnight bookings legitimately run past close into the
      // next morning — allow an end up to next-day open hour.
      const KST = 9 * 3600_000;
      const DAY = 24 * 3600_000;
      const kstDayUtc = Math.floor((s + KST) / DAY) * DAY - KST;
      const endCap =
        e > kstDayUtc + DAY
          ? kstDayUtc + (24 + room.openHour) * 3600_000
          : kstDayUtc + room.closeHour * 3600_000;
      if (s < kstDayUtc + room.openHour * 3600_000 || e > endCap) {
        return { ok: false, code: "invalid" };
      }

      const overlap = await tx
        .select({ id: schema.slotBookings.id })
        .from(schema.slotBookings)
        .where(
          and(
            eq(schema.slotBookings.roomId, bk.roomId),
            ne(schema.slotBookings.id, bk.id),
            lt(schema.slotBookings.startAt, input.endAt),
            gt(schema.slotBookings.endAt, input.startAt),
            ne(schema.slotBookings.status, "cancelled"),
          ),
        )
        .limit(1);
      if (overlap.length > 0) return { ok: false, code: "conflict" };

      // cleaning buffer — the moved booking must keep bufferMinutes of
      // clearance from adjacent live bookings (skip for block rows,
      // which carry no buffer semantics)
      if (
        bk.status !== "blocked" &&
        room.bufferMinutes > 0 &&
        (await findBufferConflict(
          tx,
          bk.roomId,
          s,
          e,
          room.bufferMinutes,
          bk.id,
        ))
      ) {
        return { ok: false, code: "conflict" };
      }

      // Same fee model as checkout — stored totalPrice is the paid
      // total. Admin moves always reprice hourly: a moved/resize
      // package no longer matches its fixed interval, so the flat
      // rate cannot hold. The admin confirm dialog warns about this.
      const totalPrice =
        bk.status === "blocked"
          ? 0
          : feeBreakdown({
              hours: (e - s) / 3600_000,
              hourlyPrice: room.hourlyPrice,
              partySize: bk.partySize,
              capacity: room.capacity,
              extraFeePerHour: room.extraPersonFeeHourly,
            }).total;

      await tx
        .update(schema.slotBookings)
        .set({
          startAt: input.startAt,
          endAt: input.endAt,
          totalPrice,
          updatedAt: new Date(),
          updatedBy: input.actor ?? "admin",
        })
        .where(eq(schema.slotBookings.id, bk.id));

      // 출입 패스 재스케줄 — 새 시작 −30분. 이미 발송된 패스는 pending으로
      // 되돌려 새 시간대 안내가 다시 발송되게 한다 (PIN은 bookingId 유도라
      // 변하지 않지만 메시지의 시간 정보가 바뀌므로 재발송이 맞다).
      await tx
        .update(schema.accessPasses)
        .set({
          scheduledAt: new Date(s - 30 * 60_000),
          status: "pending",
          sentAt: null,
          updatedBy: input.actor ?? "admin",
        })
        .where(eq(schema.accessPasses.bookingId, bk.id));

      return { ok: true, bookingId: bk.id, totalPrice };
    });
  } catch (err) {
    if (pgCode(err) === "23P01") return { ok: false, code: "conflict" };
    throw err;
  }
}
