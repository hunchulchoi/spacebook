import { NextResponse } from "next/server";
import { createDb } from "@/db";
import { bookingWindow, listRoomBookings } from "@/lib/availability";

export const dynamic = "force-dynamic";

/**
 * GET /api/rooms/:roomId/availability — live two-day booking window used
 * by the booking step's in-place availability refresh (no page reload).
 */
export async function GET(
  _req: Request,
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
  const { dayStarts, from, to } = bookingWindow();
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
