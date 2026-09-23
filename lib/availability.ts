import { and, eq, gt, lt, ne } from "drizzle-orm";
import { schema, type Db } from "@/db";
import { type RoomAvailability } from "@/components/room-card";

const KST = 9 * 3600_000;

/** KST-midnight (as UTC ms) for today and tomorrow. */
export function kstDayStarts(now = new Date()): [number, number] {
  const kstNow = new Date(now.getTime() + KST);
  const today =
    Date.UTC(
      kstNow.getUTCFullYear(),
      kstNow.getUTCMonth(),
      kstNow.getUTCDate(),
    ) - KST;
  return [today, today + 24 * 3600_000];
}

/** Two-day booking window (tomorrow tail covers the overnight package). */
export function bookingWindow(now = new Date()): {
  dayStarts: [number, number];
  from: Date;
  to: Date;
} {
  const [d0, d1] = kstDayStarts(now);
  return {
    dayStarts: [d0, d1],
    from: new Date(d0),
    to: new Date(d1 + 32 * 3600_000),
  };
}

/** Active (non-cancelled) bookings overlapping [from, to) for one room. */
export function listRoomBookings(db: Db, roomId: string, from: Date, to: Date) {
  return db
    .select({
      start: schema.slotBookings.startAt,
      end: schema.slotBookings.endAt,
      status: schema.slotBookings.status,
    })
    .from(schema.slotBookings)
    .where(
      and(
        eq(schema.slotBookings.roomId, roomId),
        lt(schema.slotBookings.startAt, to),
        gt(schema.slotBookings.endAt, from),
        ne(schema.slotBookings.status, "cancelled"),
      ),
    );
}

/** Room list badge availability from bookings overlapping "now". */
export function availabilityOf(
  statuses: { status: string }[],
): RoomAvailability {
  if (statuses.some((b) => b.status === "blocked")) return "blocked";
  if (statuses.some((b) => b.status === "in_use")) return "in_use";
  if (statuses.some((b) => b.status === "confirmed")) return "booked";
  return "available";
}
