export interface BookingSnap {
  id: string;
  status: string;
  startMs: number;
  endMs: number;
  roomName: string;
  customerName?: string | null;
}

export type BookingEvent = {
  type: "new" | "cancelled" | "changed" | "removed";
  booking: BookingSnap;
};

/**
 * Diff two booking snapshots (by id+status) into notification events.
 * `prev === null` (first load) yields nothing — seeding, not notifying.
 */
export function diffBookings(
  prev: BookingSnap[] | null,
  next: BookingSnap[],
): BookingEvent[] {
  if (prev === null) return [];
  const prevById = new Map(prev.map((b) => [b.id, b]));
  const nextIds = new Set(next.map((b) => b.id));
  const events: BookingEvent[] = [];
  for (const b of next) {
    const old = prevById.get(b.id);
    if (!old) events.push({ type: "new", booking: b });
    else if (b.status === "cancelled" && old.status !== "cancelled")
      events.push({ type: "cancelled", booking: b });
    else if (
      old.status !== b.status ||
      old.startMs !== b.startMs ||
      old.endMs !== b.endMs
    )
      events.push({ type: "changed", booking: b });
  }
  for (const b of prev) {
    if (!nextIds.has(b.id)) events.push({ type: "removed", booking: b });
  }
  return events;
}

export function eventMessage(e: BookingEvent): string {
  const who = e.booking.customerName
    ? `${e.booking.customerName} · `
    : "";
  switch (e.type) {
    case "new":
      return `새 예약: ${who}${e.booking.roomName}`;
    case "cancelled":
      return `예약 취소: ${who}${e.booking.roomName}`;
    case "changed":
      return `예약 변경: ${who}${e.booking.roomName}`;
    case "removed":
      return `예약 사라짐: ${who}${e.booking.roomName}`;
  }
}

/** CustomEvent name — notification click focuses a booking in the grid. */
export const FOCUS_BOOKING_EVENT = "spacebook:focus-booking";

/** OS notification via the Notification API. No-op without permission. */
export function osNotify(title: string, bookingId: string) {
  if (
    typeof window === "undefined" ||
    typeof Notification === "undefined" ||
    Notification.permission !== "granted"
  ) {
    return;
  }
  const n = new Notification(title, { tag: `booking-${bookingId}` });
  n.onclick = () => {
    window.focus();
    window.dispatchEvent(
      new CustomEvent(FOCUS_BOOKING_EVENT, { detail: bookingId }),
    );
  };
}
