const KST = 9 * 3600_000;
const H = 3600_000;

/** Room categories — seeded from PracticeRoom.discipline. */
export const ROOM_TYPES = [
  "dance",
  "acting",
  "musical",
  "vocal",
  "instrument",
  "etc",
] as const;
export type RoomType = (typeof ROOM_TYPES)[number];

const TYPE_LABEL: Record<RoomType, string> = {
  dance: "댄스",
  acting: "연기",
  musical: "뮤지컬",
  vocal: "보컬",
  instrument: "악기",
  etc: "기타",
};

export function roomTypeLabel(type: string): string {
  return TYPE_LABEL[type as RoomType] ?? TYPE_LABEL.etc;
}

/** "YYYY-MM-DD" → UTC ms of KST midnight that day; null when invalid. */
export function parseKstDayStartMs(dateStr: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d) - KST;
  const back = new Date(ms + KST);
  if (
    back.getUTCFullYear() !== y ||
    back.getUTCMonth() !== mo - 1 ||
    back.getUTCDate() !== d
  ) {
    return null;
  }
  return ms;
}

/**
 * A room's bookable window on a KST day. closeHour <= openHour means the
 * venue runs past midnight (e.g. 09:00→익일 08:00).
 */
export function roomDayWindowMs(
  dayStartMs: number,
  openHour: number,
  closeHour: number,
): { from: number; to: number } {
  const span = closeHour > openHour ? closeHour - openHour : 24 - openHour + closeHour;
  return { from: dayStartMs + openHour * H, to: dayStartMs + openHour * H + span * H };
}

export interface SearchBooking {
  start: number;
  end: number;
  status: string;
}

/**
 * Does the window still contain a contiguous free run of at least
 * `minMs` (default 2h, the minimum booking length)? Real bookings hold
 * `bufferMin` of cleaning clearance on both sides; blocks pad nothing
 * (same rule as the booking step). Cancelled rows are ignored.
 */
export function hasFreeRunMs(
  window: { from: number; to: number },
  bookings: SearchBooking[],
  bufferMin: number,
  minMs = 2 * H,
): boolean {
  const busy = bookings
    .filter((b) => b.status !== "cancelled")
    .map((b) => {
      const pad = (b.status === "blocked" ? 0 : bufferMin) * 60_000;
      return { start: b.start - pad, end: b.end + pad };
    })
    .filter((b) => b.start < window.to && window.from < b.end)
    .sort((a, b) => a.start - b.start);

  let cursor = window.from;
  for (const b of busy) {
    if (b.start > cursor && b.start - cursor >= minMs) return true;
    if (b.end > cursor) cursor = b.end;
  }
  return window.to - cursor >= minMs;
}

/** ≥`minMs` contiguous free run left in the room's remaining window
 *  today — the room list badge uses this so "예약 완료" only shows when
 *  nothing bookable is left (issue #50). */
export function remainingFreeRunMs({
  dayStartMs,
  openHour,
  closeHour,
  nowMs,
  bookings,
  bufferMin,
  minMs = 2 * H,
}: {
  dayStartMs: number;
  openHour: number;
  closeHour: number;
  nowMs: number;
  bookings: SearchBooking[];
  bufferMin: number;
  minMs?: number;
}): boolean {
  const win = roomDayWindowMs(dayStartMs, openHour, closeHour);
  return hasFreeRunMs(
    { from: Math.max(win.from, nowMs), to: win.to },
    bookings,
    bufferMin,
    minMs,
  );
}

/** Client-visible filters shared by the search route and its tests. */
export interface RoomFilters {
  q?: string;
  type?: string;
  minCapacity?: number;
}

export function roomMatchesFilters(
  room: { name: string; type: string; capacity: number },
  filters: RoomFilters,
): boolean {
  if (
    filters.type &&
    filters.type !== room.type
  ) {
    return false;
  }
  if (
    filters.minCapacity !== undefined &&
    room.capacity < filters.minCapacity
  ) {
    return false;
  }
  const q = filters.q?.trim().toLowerCase();
  if (q && !room.name.toLowerCase().includes(q)) return false;
  return true;
}
