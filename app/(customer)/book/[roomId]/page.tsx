import { eq, and, lt, gt, ne } from "drizzle-orm";
import { notFound } from "next/navigation";
import { createDb, schema } from "@/db";
import { BookingStep } from "@/components/booking-step";

export const dynamic = "force-dynamic";

const KST = 9 * 3600_000;

/** KST-midnight (as UTC ms) for today and tomorrow. */
function kstDayStarts(now = new Date()): [number, number] {
  const kstNow = new Date(now.getTime() + KST);
  const today = Date.UTC(
    kstNow.getUTCFullYear(),
    kstNow.getUTCMonth(),
    kstNow.getUTCDate(),
  ) - KST;
  return [today, today + 24 * 3600_000];
}

export default async function RoomBookingPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      roomId,
    )
  ) {
    notFound();
  }
  const db = createDb();
  const [room] = await db
    .select()
    .from(schema.rooms)
    .where(eq(schema.rooms.id, roomId));
  if (!room) notFound();

  const [branch] = await db
    .select()
    .from(schema.branches)
    .where(eq(schema.branches.id, room.branchId));

  const [d0, d1] = kstDayStarts();
  const windowEnd = new Date(d1 + 32 * 3600_000); // overnight package tail

  const bookings = await db
    .select({
      start: schema.slotBookings.startAt,
      end: schema.slotBookings.endAt,
      status: schema.slotBookings.status,
    })
    .from(schema.slotBookings)
    .where(
      and(
        eq(schema.slotBookings.roomId, room.id),
        lt(schema.slotBookings.startAt, windowEnd),
        gt(schema.slotBookings.endAt, new Date(d0)),
        ne(schema.slotBookings.status, "cancelled"),
      ),
    );

  return (
    <BookingStep
      roomId={room.id}
      roomName={room.name}
      capacity={room.capacity}
      hourlyPrice={room.hourlyPrice}
      extraPersonFeeHourly={room.extraPersonFeeHourly}
      openHour={branch?.openHour ?? 9}
      closeHour={branch?.closeHour ?? 22}
      dayStartsUtcMs={[d0, d1]}
      bufferMinutes={room.bufferMinutes}
      bookings={bookings.map((b) => ({
        start: b.start.toISOString(),
        end: b.end.toISOString(),
        status: b.status,
      }))}
    />
  );
}
