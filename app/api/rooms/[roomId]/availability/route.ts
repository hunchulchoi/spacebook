import { NextResponse } from "next/server";
import { createDb } from "@/db";
import {
  BOOKING_HORIZON_DAYS,
  bookingWindow,
  listRoomBookings,
} from "@/lib/availability";

export const dynamic = "force-dynamic";

/**
 * GET /api/rooms/:roomId/availability — live booking-horizon window used
 * by the booking step's in-place availability refresh (no page reload).
 * ?days=N bounds the horizon (1..BOOKING_HORIZON_DAYS).
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  const { roomId } = await params;
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      roomId,
    )
  ) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const daysParam = Number(new URL(req.url).searchParams.get("days"));
  const days =
    Number.isInteger(daysParam) && daysParam >= 1
      ? Math.min(daysParam, BOOKING_HORIZON_DAYS)
      : BOOKING_HORIZON_DAYS;
  const { dayStarts, from, to } = bookingWindow(new Date(), days);
  const rows = await listRoomBookings(createDb(), roomId, from, to);
  return NextResponse.json(
    {
      serverNow: new Date().toISOString(),
      dayStarts,
      bookings: rows.map((b) => ({
        start: b.start.toISOString(),
        end: b.end.toISOString(),
        status: b.status,
      })),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
