import { and, desc, eq, gt, ilike, lt, or, sql, type SQL } from "drizzle-orm";
import { schema, type Db } from "@/db";
import { BOOKING_STATUSES, type BookingStatus } from "@/db/schema";

/** Row shape shared by the admin table and the CSV export. */
export interface BookingRow {
  id: string;
  roomName: string;
  branchName: string;
  startAt: Date;
  endAt: Date;
  guestName: string | null;
  status: BookingStatus;
  totalPrice: number;
}

export interface BookingFilters {
  branchId?: string;
  status?: BookingStatus;
  /** inclusive KST dates, YYYY-MM-DD */
  from?: string;
  to?: string;
  /** free-text search: guest / room / branch name or booking-id prefix */
  q?: string;
}

import { BOOKING_STATUS_LABEL, formatKst } from "@/lib/booking-labels";
import { formatBranchKoreanName } from "@/lib/branches";
export { BOOKING_STATUS_LABEL, formatKst };

/** Table page size; export streams the full filtered set instead. */
export const BOOKINGS_PAGE_SIZE = 100;
export const BOOKINGS_EXPORT_LIMIT = 50_000;

const KST = 9 * 3600_000;
const DAY = 24 * 3600_000;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const Q_MAX_LEN = 100;

/**
 * `%term%` ILIKE pattern with `\`, `%`, `_` escaped so user input
 * stays literal under Postgres' default backslash escape.
 */
export function ilikePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** UTC ms of KST midnight for a YYYY-MM-DD string (validated input). */
export function kstDayStartMs(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return Date.UTC(y, m - 1, d) - KST;
}

function isValidYmd(ymd: string): boolean {
  const m = DATE_RE.exec(ymd);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === mo - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Normalizes raw search params into filters. Unknown status / non-uuid
 * branch / invalid dates are dropped; an inverted from>to range is swapped
 * so a hand-edited URL still yields a sane list.
 */
export function parseBookingFilters(
  sp: Record<string, string | string[] | undefined>,
): BookingFilters {
  const first = (v: string | string[] | undefined) =>
    typeof v === "string" ? v : undefined;

  const status = first(sp.status);
  const branch = first(sp.branch);
  const q = first(sp.q)?.trim();
  let from = first(sp.from);
  let to = first(sp.to);

  if (from && !isValidYmd(from)) from = undefined;
  if (to && !isValidYmd(to)) to = undefined;
  if (from && to && from > to) [from, to] = [to, from];

  return {
    branchId: branch && UUID_RE.test(branch) ? branch : undefined,
    status: (BOOKING_STATUSES as readonly string[]).includes(status ?? "")
      ? (status as BookingStatus)
      : undefined,
    from,
    to,
    q: q && q.length <= Q_MAX_LEN ? q : undefined,
  };
}

/**
 * Joined booking list — newest start first, `id` tiebreak so the
 * table and a separate CSV export query return identical ordering.
 */
export async function fetchBookingRows(
  db: Db,
  filters: BookingFilters,
  opts: { limit?: number; offset?: number } = {},
): Promise<BookingRow[]> {
  const where: SQL[] = [];
  if (filters.branchId) {
    where.push(eq(schema.slotBookings.branchId, filters.branchId));
  }
  if (filters.status) {
    where.push(eq(schema.slotBookings.status, filters.status));
  }
  // Overlap semantics: a booking that crosses KST midnight still belongs
  // to the filtered day it occupies (e.g. 23:00→02:00 shows on both days).
  if (filters.from) {
    where.push(
      gt(schema.slotBookings.endAt, new Date(kstDayStartMs(filters.from))),
    );
  }
  if (filters.to) {
    // inclusive: starts strictly before the next KST midnight
    where.push(
      lt(
        schema.slotBookings.startAt,
        new Date(kstDayStartMs(filters.to) + DAY),
      ),
    );
  }
  // Any-column match: the id cast lets admins paste the 8-char prefix
  // the grid displays. `%`/`_` in q are literal (see ilikePattern).
  if (filters.q) {
    const p = ilikePattern(filters.q);
    where.push(
      or(
        ilike(schema.rooms.name, p),
        ilike(schema.branches.name, p),
        ilike(schema.customers.name, p),
        sql`${schema.slotBookings.id}::text ilike ${p}`,
      )!,
    );
  }

  const rows = await db
    .select({
      id: schema.slotBookings.id,
      roomName: schema.rooms.name,
      branchName: schema.branches.name,
      startAt: schema.slotBookings.startAt,
      endAt: schema.slotBookings.endAt,
      guestName: schema.customers.name,
      status: schema.slotBookings.status,
      totalPrice: schema.slotBookings.totalPrice,
    })
    .from(schema.slotBookings)
    .innerJoin(
      schema.rooms,
      eq(schema.slotBookings.roomId, schema.rooms.id),
    )
    .innerJoin(
      schema.branches,
      eq(schema.slotBookings.branchId, schema.branches.id),
    )
    .leftJoin(
      schema.customers,
      eq(schema.slotBookings.customerId, schema.customers.id),
    )
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(schema.slotBookings.startAt), desc(schema.slotBookings.id))
    .limit(opts.limit ?? BOOKINGS_EXPORT_LIMIT)
    .offset(opts.offset ?? 0);

  return rows.map((r) => ({ ...r, status: r.status as BookingStatus }));
}

/**
 * RFC 4180 escaping plus a spreadsheet formula-injection guard:
 * = + - @ as the first non-blank character gets a ' prefix so
 * opened files can't run formulas (\t/space/CR prefixes included).
 */
export function csvCell(v: string | number | null | undefined): string {
  if (v == null) return "";
  let s = String(v);
  if (/^[\s\x00-\x1f]*[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const CSV_HEADER = "id,room,start,end,guest,status,amount";

/**
 * CSV of the same rows the table shows — columns per issue spec.
 * `room` carries "[branch] room" so same-named rooms across branches
 * stay distinguishable; `status` uses the same Korean label the UI shows.
 */
export function bookingsToCsv(rows: BookingRow[]): string {
  const lines = rows.map((r) =>
    [
      r.id,
      `[${formatBranchKoreanName(r.branchName)}] ${r.roomName}`,
      formatKst(r.startAt),
      formatKst(r.endAt),
      r.guestName,
      BOOKING_STATUS_LABEL[r.status],
      r.totalPrice,
    ]
      .map(csvCell)
      .join(","),
  );
  return [CSV_HEADER, ...lines].join("\r\n") + "\r\n";
}

export function csvFilename(now = new Date()): string {
  const k = new Date(now.getTime() + KST);
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp = `${k.getUTCFullYear()}${p(k.getUTCMonth() + 1)}${p(k.getUTCDate())}`;
  return `spacebook-bookings-${stamp}.csv`;
}
