import { NextResponse } from "next/server";
import { and, eq, gt, inArray, lt, ne } from "drizzle-orm";
import { createDb, schema } from "@/db";
import { assignBranchSlugs } from "@/lib/branches";
import {
  hasFreeRunMs,
  parseKstDayStartMs,
  roomDayWindowMs,
  roomMatchesFilters,
  type SearchBooking,
} from "@/lib/room-search";

export const dynamic = "force-dynamic";

/**
 * GET /api/rooms/search?q=&type=&party=&date=
 * Cross-branch room search for the header search bar.
 *   q     — room name substring (optional)
 *   type  — room category key (optional)
 *   party — minimum capacity (optional)
 *   date  — YYYY-MM-DD (KST); when given, each row carries `available`
 *           = the room still has a ≥2h free run that day.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.trim() || undefined;
  const type = url.searchParams.get("type") || undefined;
  const partyRaw = url.searchParams.get("party");
  const dateRaw = url.searchParams.get("date");

  const minCapacity =
    partyRaw && Number.isFinite(Number(partyRaw)) && Number(partyRaw) > 0
      ? Number(partyRaw)
      : undefined;

  let dayStart: number | null = null;
  if (dateRaw) {
    dayStart = parseKstDayStartMs(dateRaw);
    if (dayStart === null) {
      return NextResponse.json({ error: "invalid date" }, { status: 400 });
    }
  }

  const db = createDb();
  const rows = await db
    .select({
      id: schema.rooms.id,
      name: schema.rooms.name,
      type: schema.rooms.type,
      capacity: schema.rooms.capacity,
      sizeM2: schema.rooms.sizeM2,
      hourlyPrice: schema.rooms.hourlyPrice,
      photoUrl: schema.rooms.photoUrl,
      amenities: schema.rooms.amenities,
      bufferMinutes: schema.rooms.bufferMinutes,
      branchId: schema.branches.id,
      branchName: schema.branches.name,
      openHour: schema.branches.openHour,
      closeHour: schema.branches.closeHour,
    })
    .from(schema.rooms)
    .innerJoin(schema.branches, eq(schema.rooms.branchId, schema.branches.id));

  const matched = rows.filter((r) =>
    roomMatchesFilters(r, { q, type, minCapacity }),
  );

  // Branch slugs are assigned over the full branch list so a slug is
  // stable regardless of which subset the filters return.
  const allBranches = await db
    .select({ id: schema.branches.id, name: schema.branches.name })
    .from(schema.branches);
  const slugs = assignBranchSlugs(allBranches);

  // Availability for the requested date: one grouped bookings query.
  const bookingsByRoom = new Map<string, SearchBooking[]>();
  if (dayStart !== null && matched.length > 0) {
    const windows = matched.map((r) =>
      roomDayWindowMs(dayStart, r.openHour, r.closeHour),
    );
    const minFrom = new Date(Math.min(...windows.map((w) => w.from)));
    const maxTo = new Date(Math.max(...windows.map((w) => w.to)));
    const bookings = await db
      .select({
        roomId: schema.slotBookings.roomId,
        start: schema.slotBookings.startAt,
        end: schema.slotBookings.endAt,
        status: schema.slotBookings.status,
      })
      .from(schema.slotBookings)
      .where(
        and(
          inArray(
            schema.slotBookings.roomId,
            matched.map((r) => r.id),
          ),
          lt(schema.slotBookings.startAt, maxTo),
          gt(schema.slotBookings.endAt, minFrom),
          ne(schema.slotBookings.status, "cancelled"),
        ),
      );
    for (const b of bookings) {
      const list = bookingsByRoom.get(b.roomId) ?? [];
      list.push({
        start: b.start.getTime(),
        end: b.end.getTime(),
        status: b.status,
      });
      bookingsByRoom.set(b.roomId, list);
    }
  }

  return NextResponse.json(
    {
      rooms: matched.map((r) => ({
        id: r.id,
        name: r.name,
        type: r.type,
        capacity: r.capacity,
        sizeM2: r.sizeM2,
        hourlyPrice: r.hourlyPrice,
        photoUrl: r.photoUrl,
        amenities: r.amenities,
        branchName: r.branchName,
        branchSlug: slugs.get(r.branchId) ?? null,
        available:
          dayStart === null
            ? null
            : hasFreeRunMs(
                roomDayWindowMs(dayStart, r.openHour, r.closeHour),
                bookingsByRoom.get(r.id) ?? [],
                r.bufferMinutes,
              ),
      })),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
