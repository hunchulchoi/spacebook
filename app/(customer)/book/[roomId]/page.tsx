import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { createDb, schema } from "@/db";
import { BookingStep } from "@/components/booking-step";
import { bookingWindow, listRoomBookings } from "@/lib/availability";

export const dynamic = "force-dynamic";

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

  const {
    dayStarts: [d0, d1],
    from,
    to,
  } = bookingWindow();

  const bookings = await listRoomBookings(db, room.id, from, to);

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
