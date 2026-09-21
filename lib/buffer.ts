import { randomUUID } from "crypto";
import { and, eq, gt, lt, ne, sql } from "drizzle-orm";
import { schema, type Db } from "@/db";

/** Transaction handle — same convention as lib/access-pass.ts. */
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Cleaning turnaround buffer (issue #24) — a room can require 15 or 30
 * minutes between adjacent bookings. The buffer extends the occupied
 * window of real bookings (confirmed/in_use); operator blocks occupy
 * only their own range (no cleaning needed before maintenance).
 */
export const BUFFER_CHOICES = [0, 15, 30] as const;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function bufferOk(v: unknown): v is 0 | 15 | 30 {
  return v === 0 || v === 15 || v === 30;
}

export function occupiedEnd(
  endMs: number,
  status: string,
  bufferMin: number,
): number {
  return status === "blocked" ? endMs : endMs + bufferMin * 60_000;
}

export interface IntervalStatus {
  start: number;
  end: number;
  status: string;
}

/**
 * A new booking [s, e) conflicts when it overlaps the extended occupancy
 * of any live booking: [ex.start, ex.end + buffer) — covering both "too
 * soon after" and "ends too close before" symmetrically.
 */
export function bufferConflicts(
  s: number,
  e: number,
  bufferMin: number,
  existing: IntervalStatus[],
): boolean {
  return existing.some((ex) => {
    const buf = ex.status === "blocked" ? 0 : bufferMin;
    return s < ex.end + buf * 60_000 && ex.start < e + buf * 60_000;
  });
}

/** Free intervals inside [fromMs, toMs) between live bookings. */
export function freeGaps(
  fromMs: number,
  toMs: number,
  bookings: { start: number; end: number; status: string }[],
): { start: number; end: number }[] {
  const live = bookings
    .filter((b) => b.status !== "cancelled")
    .map((b) => ({ start: b.start, end: b.end }))
    .sort((a, b) => a.start - b.start);
  const gaps: { start: number; end: number }[] = [];
  let cur = fromMs;
  for (const b of live) {
    if (b.start > cur) {
      const end = Math.min(b.start, toMs);
      if (end > cur) gaps.push({ start: cur, end });
    }
    cur = Math.max(cur, b.end);
    if (cur >= toMs) break;
  }
  if (cur < toMs) gaps.push({ start: cur, end: toMs });
  return gaps;
}

/** Serialize per-room writes so the app-level buffer check is race-free. */
export async function lockRoom(tx: Tx, roomId: string): Promise<void> {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${"room:" + roomId}))`,
  );
}

/**
 * App-level buffer check — the exclusion constraint only covers raw
 * overlap; call this under lockRoom before inserting/moving.
 */
export async function findBufferConflict(
  tx: Tx,
  roomId: string,
  startMs: number,
  endMs: number,
  bufferMin: number,
  excludeId?: string,
): Promise<boolean> {
  const pad = bufferMin * 60_000;
  const rows = await tx
    .select({
      id: schema.slotBookings.id,
      start: schema.slotBookings.startAt,
      end: schema.slotBookings.endAt,
      status: schema.slotBookings.status,
    })
    .from(schema.slotBookings)
    .where(
      and(
        eq(schema.slotBookings.roomId, roomId),
        ne(schema.slotBookings.status, "cancelled"),
        lt(schema.slotBookings.startAt, new Date(endMs + pad)),
        gt(schema.slotBookings.endAt, new Date(startMs - pad)),
        ...(excludeId ? [ne(schema.slotBookings.id, excludeId)] : []),
      ),
    );
  return bufferConflicts(
    startMs,
    endMs,
    bufferMin,
    rows.map((r) => ({
      start: r.start.getTime(),
      end: r.end.getTime(),
      status: r.status,
    })),
  );
}

export async function setRoomBuffer(
  db: Db,
  input: { roomId: string; minutes: number },
): Promise<{
  ok: boolean;
  /** adjacent live booking pairs closer than the new buffer — kept
   *  intact (AC) but reported so the operator sees the conflict */
  affected?: { start: number; end: number }[];
}> {
  if (!UUID_RE.test(input.roomId) || !bufferOk(input.minutes)) {
    return { ok: false };
  }
  const rows = await db
    .update(schema.rooms)
    .set({ bufferMinutes: input.minutes })
    .where(eq(schema.rooms.id, input.roomId))
    .returning({ id: schema.rooms.id });
  if (rows.length !== 1) return { ok: false };

  let affected: { start: number; end: number }[] | undefined;
  if (input.minutes > 0) {
    const live = await db
      .select({
        start: schema.slotBookings.startAt,
        end: schema.slotBookings.endAt,
      })
      .from(schema.slotBookings)
      .where(
        and(
          eq(schema.slotBookings.roomId, input.roomId),
          ne(schema.slotBookings.status, "cancelled"),
          ne(schema.slotBookings.status, "blocked"),
          gt(schema.slotBookings.endAt, new Date()),
        ),
      )
      .orderBy(schema.slotBookings.startAt);
    affected = [];
    for (let i = 1; i < live.length; i++) {
      const gap = live[i].start.getTime() - live[i - 1].end.getTime();
      if (gap >= 0 && gap < input.minutes * 60_000) {
        affected.push({
          start: live[i - 1].end.getTime(),
          end: live[i].start.getTime(),
        });
      }
    }
  }
  return { ok: true, affected };
}

export type EmergencyBlockResult =
  | {
      ok: true;
      /** shared id stamped on every row of this batch — undo key */
      batchId: string;
      blockedIds: string[];
      gaps: { start: number; end: number }[];
      /** live bookings inside the range that were left intact */
      kept: { start: number; end: number }[];
    }
  | { ok: false; code: "invalid" | "empty" | "conflict" };

/**
 * One-click emergency block: fills every free gap from `now` (snapped
 * down to the current 30-min slot) until today's closeHour with
 * `blocked` rows. Existing bookings are untouched — they split the
 * block into gaps. Idempotent: a retry finds no free gaps. Undo via
 * unblockBatch(blockedIds).
 */
export async function emergencyBlock(
  db: Db,
  input: {
    roomId: string;
    reason?: string;
    actor?: string;
    now?: Date;
  },
): Promise<EmergencyBlockResult> {
  if (
    !UUID_RE.test(input.roomId) ||
    (input.reason !== undefined && input.reason.length > 200)
  ) {
    return { ok: false, code: "invalid" };
  }
  const [room] = await db
    .select({
      branchId: schema.rooms.branchId,
      closeHour: schema.branches.closeHour,
    })
    .from(schema.rooms)
    .innerJoin(schema.branches, eq(schema.rooms.branchId, schema.branches.id))
    .where(eq(schema.rooms.id, input.roomId))
    .limit(1);
  if (!room) return { ok: false, code: "invalid" };

  const now = (input.now ?? new Date()).getTime();
  const KST = 9 * 3600_000;
  const DAY = 24 * 3600_000;
  const kstDayUtc = Math.floor((now + KST) / DAY) * DAY - KST;
  // snap down to the current 30-min slot — "지금부터" should include it
  const from = Math.floor(now / (30 * 60_000)) * 30 * 60_000;
  const to = kstDayUtc + room.closeHour * 3600_000;
  if (from >= to) return { ok: false, code: "empty" };

  try {
    return await db.transaction(async (tx) => {
      await lockRoom(tx, input.roomId);
      const rows = await tx
        .select({
          start: schema.slotBookings.startAt,
          end: schema.slotBookings.endAt,
          status: schema.slotBookings.status,
        })
        .from(schema.slotBookings)
        .where(
          and(
            eq(schema.slotBookings.roomId, input.roomId),
            ne(schema.slotBookings.status, "cancelled"),
            lt(schema.slotBookings.startAt, new Date(to)),
            gt(schema.slotBookings.endAt, new Date(from)),
          ),
        );
      const intervals = rows.map((r) => ({
        start: r.start.getTime(),
        end: r.end.getTime(),
        status: r.status,
      }));
      const gaps = freeGaps(from, to, intervals);
      const kept = intervals
        .filter((b) => b.status !== "blocked")
        .map((b) => ({ start: b.start, end: b.end }));

      const blockedIds: string[] = [];
      const batchId = randomUUID();
      for (const g of gaps) {
        const [row] = await tx
          .insert(schema.slotBookings)
          .values({
            branchId: room.branchId,
            roomId: input.roomId,
            startAt: new Date(g.start),
            endAt: new Date(g.end),
            status: "blocked",
            blockReason: input.reason?.trim() || "긴급 차단",
            blockBatchId: batchId,
            updatedAt: new Date(now),
            updatedBy: input.actor ?? "admin",
          })
          .returning({ id: schema.slotBookings.id });
        blockedIds.push(row.id);
      }
      return { ok: true, batchId, blockedIds, gaps, kept };
    });
  } catch (e) {
    // a writer outside the room lock (e.g. legacy blockSlot) can still
    // hit the exclusion constraint — surface as conflict, not a 500
    if ((e as { code?: string }).code === "23P01") {
      return { ok: false, code: "conflict" };
    }
    throw e;
  }
}

/**
 * Undo an emergency-block batch — cancels only `blocked` rows stamped
 * with this batchId, so unrelated manual blocks and real bookings can
 * never be released by accident. The audit trail (reason/actor/time)
 * stays on the cancelled rows.
 */
export async function unblockBatch(
  db: Db,
  input: { batchId: string; actor?: string },
): Promise<{ ok: true; count: number } | { ok: false }> {
  if (!UUID_RE.test(input.batchId)) return { ok: false };
  const rows = await db
    .update(schema.slotBookings)
    .set({
      status: "cancelled",
      updatedAt: new Date(),
      updatedBy: input.actor ?? "admin",
    })
    .where(
      and(
        eq(schema.slotBookings.blockBatchId, input.batchId),
        eq(schema.slotBookings.status, "blocked"),
      ),
    )
    .returning({ id: schema.slotBookings.id });
  if (rows.length === 0) return { ok: false };
  return { ok: true, count: rows.length };
}
