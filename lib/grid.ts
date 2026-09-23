import type { BookingStatus } from "@/db/schema";

export type CellStatus = "available" | "buffer" | "closed" | BookingStatus;

export interface GridBooking {
  id: string;
  roomId: string;
  start: Date;
  end: Date;
  status: BookingStatus;
  partySize: number;
  totalPrice: number;
  customerName?: string | null;
  /** audit trail for status='blocked' (issue #24) */
  blockReason?: string | null;
  updatedBy?: string | null;
  updatedAt?: Date | null;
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

/** Status of one cell — cancelled/unknown statuses are ignored. Cells
 *  in a booking's cleaning-buffer tail ([end, end+buffer)) show as
 *  "buffer" when no booking occupies them. */
export function cellStatus(
  cellStartMs: number,
  cellEndMs: number,
  bookings: GridBooking[],
  bufferMin = 0,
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
  if (hit) {
    return { startMs: cellStartMs, endMs: cellEndMs, status: hit.status, booking: hit };
  }
  if (bufferMin > 0) {
    const pad = bufferMin * 60_000;
    const buffered = bookings.some(
      (b) =>
        (b.status === "confirmed" || b.status === "in_use") &&
        b.end.getTime() + pad > cellStartMs &&
        b.end.getTime() <= cellEndMs,
    );
    if (buffered) {
      return { startMs: cellStartMs, endMs: cellEndMs, status: "buffer" };
    }
  }
  return { startMs: cellStartMs, endMs: cellEndMs, status: "available" };
}

export interface GridRow {
  roomId: string;
  roomName: string;
  capacity: number;
  hourlyPrice: number;
  bufferMinutes: number;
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
  rooms: {
    id: string;
    name: string;
    capacity: number;
    hourlyPrice?: number;
    bufferMinutes?: number;
    /** per-room hours override the grid-wide range — cells fully outside
     *  them render as "closed" (used by the all-branches view, where
     *  branches may open/close at different times) */
    openHour?: number;
    closeHour?: number;
  }[];
  bookings: GridBooking[];
  openHour: number;
  closeHour: number;
  dayStartUtcMs: number;
  stepMin?: number;
}): GridRow[] {
  const step = stepMin * 60_000;
  return rooms.map((room) => {
    const roomBookings = bookings.filter((b) => b.roomId === room.id);
    const bufferMin = room.bufferMinutes ?? 0;
    const roomOpen = dayStartUtcMs + (room.openHour ?? openHour) * 3600_000;
    const roomClose = dayStartUtcMs + (room.closeHour ?? closeHour) * 3600_000;
    const cells: GridCell[] = [];
    for (
      let t = dayStartUtcMs + openHour * 3600_000;
      t < dayStartUtcMs + closeHour * 3600_000;
      t += step
    ) {
      const end = Math.min(t + step, dayStartUtcMs + closeHour * 3600_000);
      const cell = cellStatus(t, end, roomBookings, bufferMin);
      cells.push(
        cell.status === "available" && (end <= roomOpen || t >= roomClose)
          ? { ...cell, status: "closed" }
          : cell,
      );
    }
    return {
      roomId: room.id,
      roomName: room.name,
      capacity: room.capacity,
      hourlyPrice: room.hourlyPrice ?? 0,
      bufferMinutes: bufferMin,
      cells,
    };
  });
}
