import { eq } from "drizzle-orm";
import { schema, type Db } from "@/db";
import { lockRoom } from "@/lib/buffer";

export type AdminSlotResult =
  | { ok: true; bookingId: string }
  | { ok: false; code: "conflict" | "invalid" };

function pgCode(e: unknown): string | undefined {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code ?? err?.cause?.code;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Admin "block" slot — no customer, no payment. Overlap → conflict. */
export async function blockSlot(
  db: Db,
  input: {
    roomId: string;
    startAt: Date;
    endAt: Date;
  },
): Promise<AdminSlotResult> {
  const s = input.startAt.getTime();
  const e = input.endAt.getTime();
  if (
    !UUID_RE.test(input.roomId) ||
    e <= s ||
    // 30-min aligned, ≤24h, not fully in the past (same rule as checkout)
    s % (30 * 60_000) !== 0 ||
    e % (30 * 60_000) !== 0 ||
    e - s > 24 * 3600_000 ||
    e <= Date.now()
  ) {
    return { ok: false, code: "invalid" };
  }
  const [room] = await db
    .select({ branchId: schema.rooms.branchId })
    .from(schema.rooms)
    .where(eq(schema.rooms.id, input.roomId))
    .limit(1);
  if (!room) return { ok: false, code: "invalid" };

  try {
    // serialize with emergencyBlock/createBooking so a concurrent block
    // can't slip into a gap after it was computed
    return await db.transaction(async (tx) => {
      await lockRoom(tx, input.roomId);
      const [row] = await tx
        .insert(schema.slotBookings)
        .values({
          branchId: room.branchId,
          roomId: input.roomId,
          startAt: input.startAt,
          endAt: input.endAt,
          status: "blocked",
        })
        .returning({ id: schema.slotBookings.id });
      return { ok: true, bookingId: row.id } as const;
    });
  } catch (e) {
    if (pgCode(e) === "23P01") return { ok: false, code: "conflict" };
    throw e;
  }
}
