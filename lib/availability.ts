import { and, eq, gt, lt, ne } from "drizzle-orm";
import { schema, type Db } from "@/db";
import { type RoomAvailability } from "@/components/room-card";

const KST = 9 * 3600_000;

/** how far ahead customers can book — today through +13 days */
export const BOOKING_HORIZON_DAYS = 14;

/** KST-midnights (as UTC ms) starting today, `days` entries. */
export function kstDayStarts(now = new Date(), days = 2): number[] {
  const kstNow = new Date(now.getTime() + KST);
  const today =
    Date.UTC(
      kstNow.getUTCFullYear(),
      kstNow.getUTCMonth(),
      kstNow.getUTCDate(),
    ) - KST;
  return Array.from({ length: days }, (_, i) => today + i * 24 * 3600_000);
}

/** Booking window covering `days` days (last-day tail covers overnight). */
export function bookingWindow(
  now = new Date(),
  days = BOOKING_HORIZON_DAYS,
): {
  dayStarts: number[];
  from: Date;
  to: Date;
} {
  const ds = kstDayStarts(now, days);
  return {
    dayStarts: ds,
    from: new Date(ds[0]),
    to: new Date(ds[ds.length - 1] + 32 * 3600_000),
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

/** Room list badge availability. `statuses` are bookings overlapping
 *  "now" (blocked/in_use still win); `remainingFree` says whether a
 *  ≥2h run is left within the badge horizon (today's rest + tomorrow)
 *  — "예약 완료" only when nothing is bookable. Required arg so a
 *  missing caller can't silently pin the badge to "available". */
export function availabilityOf(
  statuses: { status: string }[],
  remainingFree: boolean,
): RoomAvailability {
  if (statuses.some((b) => b.status === "blocked")) return "blocked";
  if (statuses.some((b) => b.status === "in_use")) return "in_use";
  if (!remainingFree) return "booked";
  return "available";
}
