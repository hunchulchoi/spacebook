import { eq } from "drizzle-orm";
import { schema, type Db } from "@/db";

export type AdminSlotResult =
  | { ok: true; bookingId: string }
  | { ok: false; code: "conflict" | "invalid" };

function pgCode(e: unknown): string | undefined {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code ?? err?.cause?.code;
}

/** Admin "block" slot — no customer, no payment. Overlap → conflict. */
export async function blockSlot(
  db: Db,
  input: {
    roomId: string;
    startAt: Date;
    endAt: Date;
  },
): Promise<AdminSlotResult> {
  if (input.endAt.getTime() <= input.startAt.getTime()) {
    return { ok: false, code: "invalid" };
  }
  const [room] = await db
    .select({ branchId: schema.rooms.branchId })
    .from(schema.rooms)
    .where(eq(schema.rooms.id, input.roomId))
    .limit(1);
  if (!room) return { ok: false, code: "invalid" };

  try {
    const [row] = await db
      .insert(schema.slotBookings)
      .values({
        branchId: room.branchId,
        roomId: input.roomId,
        startAt: input.startAt,
        endAt: input.endAt,
        status: "blocked",
      })
      .returning({ id: schema.slotBookings.id });
    return { ok: true, bookingId: row.id };
  } catch (e) {
    if (pgCode(e) === "23P01") return { ok: false, code: "conflict" };
    throw e;
  }
}
