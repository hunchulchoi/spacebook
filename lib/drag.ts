export const CELL_MS = 30 * 60_000;

export interface DragInterval {
  startMs: number;
  endMs: number;
}

/**
 * A booking occupying a single cell can only be moved — there is no
 * trailing cell to grab for resize. Longer bookings resize when the
 * pointer starts on the booking's last cell, otherwise they move.
 */
export function dragModeForCell(
  cell: { startMs: number; endMs: number },
  booking: DragInterval,
): "move" | "resize" {
  if (booking.endMs - booking.startMs <= CELL_MS) return "move";
  return cell.endMs >= booking.endMs ? "resize" : "move";
}

/** Clamp a moved interval inside business hours; null if it cannot fit. */
export function clampMove(
  hoverMs: number,
  durationMs: number,
  openMs: number,
  closeMs: number,
): [number, number] | null {
  if (durationMs > closeMs - openMs) return null;
  const s = Math.min(Math.max(hoverMs, openMs), closeMs - durationMs);
  return [s, s + durationMs];
}

/** Clamp a resize so the end stays ≥ start+cell and ≤ close. */
export function clampResize(
  startMs: number,
  hoverMs: number,
  closeMs: number,
): [number, number] | null {
  const e = Math.min(Math.max(hoverMs + CELL_MS, startMs + CELL_MS), closeMs);
  return e <= startMs ? null : [startMs, e];
}

/** True when [startMs,endMs) overlaps another booking in the same room. */
export function overlapsAny(
  startMs: number,
  endMs: number,
  self: { id: string; roomId: string },
  bookings: { id: string; roomId: string; startMs: number; endMs: number; status: string }[],
): boolean {
  return bookings.some(
    (b) =>
      b.id !== self.id &&
      b.roomId === self.roomId &&
      b.status !== "cancelled" &&
      b.startMs < endMs &&
      b.endMs > startMs,
  );
}
