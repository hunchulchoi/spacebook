import { feeBreakdown, type PriceMode } from "@/lib/pricing";
import { packageInterval } from "@/lib/slots";
import { bufferConflicts, type IntervalStatus } from "@/lib/buffer-rules";
import type { BookingStatus } from "@/db/schema";

/**
 * Demo-data generator backing `scripts/seed-demo.ts` — pure and
 * deterministic (seeded RNG) so tests are stable and reseeds reproduce.
 * Produces ~one month of bookings that satisfy every rule the real
 * booking flow enforces: 30-min alignment, ≥2h hourly bookings, fixed
 * package intervals, cleaning buffers, capacity, and no overlap with
 * bookings already in the DB (passed via `existing`).
 */

const H = 3600_000;
const HALF = 30 * 60_000;
const KST = 9 * H;
const DAY = 24 * H;

export interface DemoRoomSpec {
  id: string;
  branchId: string;
  name: string;
  capacity: number;
  hourlyPrice: number;
  extraPersonFeeHourly: number;
  bufferMinutes: number;
  openHour: number;
  closeHour: number;
}

export interface DemoBookingSpec {
  roomId: string;
  branchId: string;
  /** index into DEMO_CUSTOMERS — null for blocked rows */
  customerIndex: number | null;
  startAt: Date;
  endAt: Date;
  partySize: number;
  status: BookingStatus;
  totalPrice: number;
  mode: PriceMode;
  blockReason?: string;
  blockBatchId?: string;
  refundRate?: number;
  refundAmount?: number;
  idempotencyKey: string;
}

/** Deterministic guest pool — phones chosen to avoid colliding with real data. */
export const DEMO_CUSTOMERS = [
  { name: "김민준", phone: "010-5500-0001" },
  { name: "이서연", phone: "010-5500-0002" },
  { name: "박지훈", phone: "010-5500-0003" },
  { name: "최수아", phone: "010-5500-0004" },
  { name: "정도현", phone: "010-5500-0005" },
  { name: "강하늘", phone: "010-5500-0006" },
  { name: "윤채원", phone: "010-5500-0007" },
  { name: "신재민", phone: "010-5500-0008" },
  { name: "한지우", phone: "010-5500-0009" },
  { name: "오세진", phone: "010-5500-0010" },
  { name: "임태양", phone: "010-5500-0011" },
  { name: "송유진", phone: "010-5500-0012" },
  { name: "권민석", phone: "010-5500-0013" },
  { name: "배수빈", phone: "010-5500-0014" },
  { name: "문예린", phone: "010-5500-0015" },
  { name: "홍길동", phone: "010-5500-0016" },
] as const;

const BLOCK_REASONS = [
  "에어컨 점검",
  "방역 소독",
  "냉난방 설비 공사",
  "비상 점검",
  "내부 행사",
];

/** mulberry32 — small fast seeded PRNG. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function kstDayStart(ms: number): number {
  return Math.floor((ms + KST) / DAY) * DAY - KST;
}

function kstWeekday(dayStartUtcMs: number): number {
  // day of week for the KST civil day starting at this UTC instant
  return new Date(dayStartUtcMs + KST).getUTCDay();
}

function pseudoUuid(rand: () => number): string {
  const hex = (n: number) =>
    Math.floor(rand() * 16 ** n)
      .toString(16)
      .padStart(n, "0");
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${hex(4)}-${hex(12)}`;
}

/** FNV-1a — derive a stable 32-bit seed from a string key. */
function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** `${roomId}:${kstDayStartMs}` — the skip/grouping unit for seed runs. */
export function demoDayKey(roomId: string, startMs: number): string {
  return `${roomId}:${kstDayStart(startMs)}`;
}

export function generateDemoBookings(opts: {
  rooms: DemoRoomSpec[];
  /** live bookings already in the DB, keyed by roomId — generated rows avoid them */
  existing?: Record<string, IntervalStatus[]>;
  /**
   * `${roomId}:${kstDayStartMs}` keys to skip entirely — the seed script
   * marks room-days that already contain demo rows, making re-runs a
   * no-op instead of topping up every remaining gap.
   */
  skipDays?: ReadonlySet<string>;
  now?: Date;
  pastDays?: number;
  futureDays?: number;
  seed?: number;
}): DemoBookingSpec[] {
  const now = (opts.now ?? new Date()).getTime();
  const pastDays = opts.pastDays ?? 14;
  const futureDays = opts.futureDays ?? 16;
  const baseSeed = opts.seed ?? 20260922;
  const out: DemoBookingSpec[] = [];

  for (const room of opts.rooms) {
    // room-wide occupancy — overnight tails (end 08:00 next KST day) stay
    // visible to the following day's placements
    const busy: IntervalStatus[] = [...(opts.existing?.[room.id] ?? [])];
    const day0 = kstDayStart(now) - pastDays * DAY;
    const days = pastDays + futureDays;

    for (let d = 0; d < days; d++) {
      const dayStart = day0 + d * DAY;
      if (opts.skipDays?.has(demoDayKey(room.id, dayStart))) continue;
      // per-room-day stream — skips/reorders never perturb other days
      const rand = mulberry32(
        baseSeed ^ hash32(`${room.id}:${dayStart}`),
      );
      const weekend = [0, 6].includes(kstWeekday(dayStart));

      const fits = (s: number, e: number) =>
        !bufferConflicts(s, e, room.bufferMinutes, busy);

      const place = (
        s: number,
        e: number,
        mode: PriceMode,
        status?: BookingStatus,
      ) => {
        let st =
          status ??
          (e <= now ? "confirmed" : s <= now ? "in_use" : "confirmed");
        const isBlock = st === "blocked";
        // blocked rows keep partySize 1 — matches emergencyBlock's default
        const partySize = isBlock
          ? 1
          : Math.min(
              room.capacity,
              1 +
                Math.floor(
                  rand() * Math.min(room.capacity, 8),
                ) +
                (rand() < 0.3 ? 1 : 0),
            );
        const hours = (e - s) / H;
        const price = isBlock
          ? 0
          : feeBreakdown({
              hours: mode === "hourly" ? hours : 0,
              hourlyPrice: room.hourlyPrice,
              partySize: Math.max(1, partySize),
              mode,
              capacity: room.capacity,
              extraFeePerHour: room.extraPersonFeeHourly,
            }).total;
        const booking: DemoBookingSpec = {
          roomId: room.id,
          branchId: room.branchId,
          customerIndex: isBlock
            ? null
            : Math.floor(rand() * DEMO_CUSTOMERS.length),
          startAt: new Date(s),
          endAt: new Date(e),
          partySize: Math.max(1, partySize),
          status: st,
          totalPrice: price,
          mode,
          idempotencyKey: `demo:${room.id}:${new Date(s).toISOString()}`,
        };
        // ~6% of confirmed guest bookings become cancellations —
        // in_use/blocked are never cancelled
        if (st === "confirmed" && rand() < 0.06) {
          st = "cancelled";
          booking.status = st;
          booking.refundRate = [0, 50, 100][Math.floor(rand() * 3)];
          booking.refundAmount = Math.round(
            (booking.totalPrice * booking.refundRate) / 100,
          );
        }
        busy.push({ start: s, end: e, status: st });
        out.push(booking);
        return booking;
      };

      // occasional package instead of hourly slots
      const roll = rand();
      let packagePlaced = false;
      if (roll < 0.08) {
        const iv = packageInterval("day", dayStart);
        const s = iv.start.getTime();
        const e = iv.end.getTime();
        if (fits(s, e)) {
          place(s, e, "day");
          packagePlaced = true;
        }
      } else if (roll < 0.12) {
        const iv = packageInterval("overnight", dayStart);
        const s = iv.start.getTime();
        const e = iv.end.getTime();
        if (fits(s, e)) {
          place(s, e, "overnight");
          packagePlaced = true;
        }
      }

      // hourly bookings — heavier on weekends
      const open = dayStart + room.openHour * H;
      const close = dayStart + room.closeHour * H;
      const r2 = rand();
      const target = packagePlaced
        ? rand() < 0.5
          ? 1
          : 0
        : weekend
          ? r2 < 0.05
            ? 0
            : r2 < 0.2
              ? 1
              : r2 < 0.55
                ? 2
                : r2 < 0.85
                  ? 3
                  : 4
          : r2 < 0.15
            ? 0
            : r2 < 0.45
              ? 1
              : r2 < 0.8
                ? 2
                : 3;

      const durations = [2, 2, 2.5, 3, 3, 4]; // hours, weighted
      let placed = 0;
      for (let attempt = 0; attempt < 24 && placed < target; attempt++) {
        const durH = durations[Math.floor(rand() * durations.length)];
        const spanSlots = (close - open) / HALF;
        const durSlots = Math.round(durH * 2);
        if (durSlots >= spanSlots) continue;
        const startSlot = Math.floor(rand() * (spanSlots - durSlots));
        const s = open + startSlot * HALF;
        const e = s + durSlots * HALF;
        if (!fits(s, e)) continue;
        place(s, e, "hourly");
        placed++;
      }

      // occasional emergency-style block in a free gap
      if (rand() < 0.05 && !packagePlaced) {
        for (let attempt = 0; attempt < 8; attempt++) {
          const durH = 1 + Math.floor(rand() * 3);
          const spanSlots = (close - open) / HALF;
          const durSlots = durH * 2;
          if (durSlots >= spanSlots) continue;
          const startSlot = Math.floor(rand() * (spanSlots - durSlots));
          const s = open + startSlot * HALF;
          const e = s + durSlots * HALF;
          if (!fits(s, e)) continue;
          const b = place(s, e, "hourly", "blocked");
          b.blockReason =
            BLOCK_REASONS[Math.floor(rand() * BLOCK_REASONS.length)];
          b.blockBatchId = pseudoUuid(rand);
          break;
        }
      }
    }
  }

  return out;
}
