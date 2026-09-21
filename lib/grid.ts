import type { BookingStatus } from "@/db/schema";

export type CellStatus = "available" | BookingStatus;

export interface GridBooking {
  id: string;
  roomId: string;
  start: Date;
  end: Date;
  status: BookingStatus;
  partySize: number;
  totalPrice: number;
  customerName?: string | null;
}

export interface GridCell {
  startMs: number;
  endMs: number;
  status: CellStatus;
  booking?: GridBooking;
}

/** display priority when multiple bookings overlap one cell —
 *  same order as the room-list availability badge */
const PRIORITY: BookingStatus[] = ["blocked", "in_use", "confirmed"];

/** Status of one cell — cancelled/unknown statuses are ignored. */
export function cellStatus(
  cellStartMs: number,
  cellEndMs: number,
  bookings: GridBooking[],
): GridCell {
  const hit = bookings
    .filter(
      (b) =>
        PRIORITY.includes(b.status) &&
        b.start.getTime() < cellEndMs &&
        b.end.getTime() > cellStartMs,
    )
    .sort(
      (a, b) => PRIORITY.indexOf(a.status) - PRIORITY.indexOf(b.status),
    )[0];
  return {
    startMs: cellStartMs,
    endMs: cellEndMs,
    status: hit?.status ?? "available",
    booking: hit,
  };
}

export interface GridRow {
  roomId: string;
  roomName: string;
  capacity: number;
  hourlyPrice: number;
  cells: GridCell[];
}

/** Rooms × hour grid for one KST day. */
export function buildDayGrid({
  rooms,
  bookings,
  openHour,
  closeHour,
  dayStartUtcMs,
  stepMin = 60,
}: {
  rooms: { id: string; name: string; capacity: number; hourlyPrice?: number }[];
  bookings: GridBooking[];
  openHour: number;
  closeHour: number;
  dayStartUtcMs: number;
  stepMin?: number;
}): GridRow[] {
  const step = stepMin * 60_000;
  return rooms.map((room) => {
    const roomBookings = bookings.filter((b) => b.roomId === room.id);
    const cells: GridCell[] = [];
    for (
      let t = dayStartUtcMs + openHour * 3600_000;
      t < dayStartUtcMs + closeHour * 3600_000;
      t += step
    ) {
      cells.push(cellStatus(t, Math.min(t + step, dayStartUtcMs + closeHour * 3600_000), roomBookings));
    }
    return {
      roomId: room.id,
      roomName: room.name,
      capacity: room.capacity,
      hourlyPrice: room.hourlyPrice ?? 0,
      cells,
    };
  });
}
