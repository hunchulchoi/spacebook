import { createHmac, timingSafeEqual } from "crypto";
import { eq } from "drizzle-orm";
import { schema, type Db } from "@/db";
import { lockRoom, findBufferConflict } from "@/lib/buffer";
import { extensionFee } from "@/lib/pricing";
import { extensionEndCapMs } from "@/lib/slots";

export { extensionFee } from "@/lib/pricing";
export { extensionEndCapMs } from "@/lib/slots";

export const EXTEND_MS = 3600_000;
export const EXTEND_TOKEN_TTL_MS = 10 * 60_000;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ExtendCode =
  | "invalid"
  | "not_found"
  | "not_active"
  | "ended"
  | "closed"
  | "conflict"
  | "stale";

export interface ExtendInfo {
  ok: true;
  /** ISO string — 현재 종료 시각(expectedEndAt 멱등 가드용) */
  endAt: string;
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
 * Signed, short-lived extension capability minted by the confirm page.
 * Binds bookingId + the previewed endAt + fee, so a bare booking UUID
 * can't drive a financial mutation and a replayed token fails the
 * expectedEndAt check once the extension lands.
 */
// dev fallback mirrors lookup.ts's hashCode — required in production
function tokenSecret(): string {
  const secret =
    process.env.EXTEND_TOKEN_SECRET ?? process.env.LOOKUP_CODE_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("EXTEND_TOKEN_SECRET is not set");
    }
    return "spacebook-extend-dev-secret";
  }
  return secret;
}

export function signExtendToken(
  bookingId: string,
  endAtIso: string,
  fee: number,
  expMs: number,
): string {
  const payload = `${bookingId}|${endAtIso}|${fee}|${expMs}`;
  const sig = createHmac("sha256", tokenSecret())
    .update(payload)
    .digest("hex");
  return `${expMs}.${sig}`;
}

export function verifyExtendToken(
  bookingId: string,
  endAtIso: string,
  fee: number,
  token: string,
  now: Date = new Date(),
): boolean {
  if (typeof token !== "string") return false;
  const dot = token.indexOf(".");
  const expMs = Number(token.slice(0, dot));
  if (!Number.isFinite(expMs) || expMs < now.getTime()) return false;
  const expected = signExtendToken(bookingId, endAtIso, fee, expMs);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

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
      openHour: schema.branches.openHour,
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
  if (
    newEndMs >
    extensionEndCapMs(
      bk.startAt.getTime(),
      endMs,
      bk.openHour,
      bk.closeHour,
    )
  ) {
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
    endAt: bk.endAt.toISOString(),
    newEnd: new Date(newEndMs).toISOString(),
    fee: extensionFee(bk),
    bufferMin: bk.bufferMinutes,
  };
}

/**
 * Atomically extend a booking by exactly 1h (issue #25).
 *
 * Lock order: room advisory lock BEFORE the row lock — the same order
 * used by every writer that knows the room upfront (create/block), so
 * a concurrent inserter waiting on this row's exclusion range can never
 * hold the advisory lock we need (no 40P01 cycle). The advisory key
 * comes from an unlocked roomId read; room_id is never updated by any
 * writer, and we re-verify it post-lock anyway.
 *
 * `expectedEndAt` makes the operation idempotent: a queued second
 * submission still carrying the pre-extension end is rejected as
 * "stale" instead of stacking +2h.
 */
export async function extendBooking(
  db: Db,
  input: {
    bookingId: string;
    /** ISO — 미리보기에 표시된 현재 종료 시각 (멱등 가드) */
    expectedEndAt?: string;
    /** 미리보기에 표시된 연장료 — 가격 변동 시 stale로 거절 */
    expectedFee?: number;
    actor?: string;
    now?: Date;
  },
): Promise<ExtendResult> {
  if (!UUID_RE.test(input.bookingId)) return { ok: false, code: "invalid" };
  const now = input.now ?? new Date();
  const expectedEndMs = input.expectedEndAt
    ? Date.parse(input.expectedEndAt)
    : null;
  if (
    input.expectedEndAt !== undefined &&
    (expectedEndMs === null || !Number.isFinite(expectedEndMs))
  ) {
    return { ok: false, code: "invalid" };
  }

  try {
    return await db.transaction(async (tx) => {
      // advisory lock must precede row locks — see fn docstring
      const [pre] = await tx
        .select({ roomId: schema.slotBookings.roomId })
        .from(schema.slotBookings)
        .where(eq(schema.slotBookings.id, input.bookingId))
        .limit(1);
      if (!pre) return { ok: false, code: "not_found" as const };
      await lockRoom(tx, pre.roomId);

      const [bk] = await tx
        .select()
        .from(schema.slotBookings)
        .where(eq(schema.slotBookings.id, input.bookingId))
        .for("update")
        .limit(1);
      if (!bk) return { ok: false, code: "not_found" as const };
      if (bk.roomId !== pre.roomId) {
        // defensive — no writer moves rooms today, but if one ever does
        // we'd be holding the wrong room's advisory lock
        return { ok: false, code: "conflict" as const };
      }
      if (bk.status !== "confirmed" && bk.status !== "in_use") {
        return { ok: false, code: "not_active" as const };
      }

      const endMs = bk.endAt.getTime();
      if (expectedEndMs !== null && endMs !== expectedEndMs) {
        return { ok: false, code: "stale" as const };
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
        .where(eq(schema.rooms.id, bk.roomId))
        .limit(1);
      if (!room) return { ok: false, code: "not_found" as const };

      if (endMs <= now.getTime()) return { ok: false, code: "ended" as const };

      const newEndMs = endMs + EXTEND_MS;
      if (
        newEndMs >
        extensionEndCapMs(
          bk.startAt.getTime(),
          endMs,
          room.openHour,
          room.closeHour,
        )
      ) {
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
      if (input.expectedFee !== undefined && input.expectedFee !== fee) {
        // 미리보기와 다른 금액을 조용히 청구하지 않는다
        return { ok: false, code: "stale" as const };
      }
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
        endAt: bk.endAt.toISOString(),
        newEnd: new Date(newEndMs).toISOString(),
        fee,
        bufferMin: room.bufferMinutes,
        totalPrice,
      };
    });
  } catch (e) {
    // drizzle wraps driver errors — the PostgresError lives on .cause
    const err = e as { code?: string; cause?: { code?: string } };
    const code = err.code ?? err.cause?.code;
    // non-cooperating writer trips the exclusion constraint; a residual
    // deadlock is also a transient, retryable conflict
    if (code === "23P01" || code === "40P01") {
      return { ok: false, code: "conflict" };
    }
    throw e;
  }
}
