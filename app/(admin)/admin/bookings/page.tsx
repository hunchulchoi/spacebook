import { createDb, schema } from "@/db";
import {
  parseBookingFilters,
  fetchBookingRows,
  formatKst,
  BOOKINGS_LIMIT,
} from "@/lib/admin-bookings";
import { AdminBookingsTable } from "@/components/admin-bookings-table";
import { BOOKING_STATUSES, type BookingStatus } from "@/db/schema";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<BookingStatus, string> = {
  confirmed: "예약 확정",
  in_use: "이용 중",
  cancelled: "취소됨",
  blocked: "차단됨",
};

export default async function AdminBookingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const db = createDb();
  const branches = await db.select().from(schema.branches);
  const filters = parseBookingFilters(sp);
  const rows = await fetchBookingRows(db, filters);

  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged: Record<string, string | undefined> = {
      branch: filters.branchId,
      status: filters.status,
      from: filters.from,
      to: filters.to,
      ...over,
    };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `?${s}` : "";
  };

  const chip = (active: boolean) =>
    `shrink-0 rounded-chip border px-3 py-2 text-[13px] font-medium ${
      active
        ? "border-accent bg-accent-soft text-accent"
        : "border-border bg-surface text-muted"
    }`;

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-[22px] font-semibold text-ink">예약 목록</h1>
        <a
          href={`/admin/bookings/export${qs({})}`}
          className="rounded-control bg-accent px-4 py-2 text-[13px] font-medium text-surface hover:bg-accent-hover"
        >
          CSV 다운로드
        </a>
      </div>

      {branches.length > 1 && (
        <div className="mb-3 flex gap-2 overflow-x-auto" aria-label="지점 필터">
          <a
            href={`/admin/bookings${qs({ branch: undefined })}`}
            aria-current={!filters.branchId ? "true" : undefined}
            className={chip(!filters.branchId)}
          >
            전체 지점
          </a>
          {branches.map((b) => (
            <a
              key={b.id}
              href={`/admin/bookings${qs({ branch: b.id })}`}
              aria-current={b.id === filters.branchId ? "true" : undefined}
              className={chip(b.id === filters.branchId)}
            >
              {b.name}
            </a>
          ))}
        </div>
      )}

      <div className="mb-3 flex gap-2 overflow-x-auto" aria-label="상태 필터">
        <a
          href={`/admin/bookings${qs({ status: undefined })}`}
          aria-current={!filters.status ? "true" : undefined}
          className={chip(!filters.status)}
        >
          전체 상태
        </a>
        {BOOKING_STATUSES.map((s) => (
          <a
            key={s}
            href={`/admin/bookings${qs({ status: s })}`}
            aria-current={s === filters.status ? "true" : undefined}
            className={chip(s === filters.status)}
          >
            {STATUS_LABEL[s]}
          </a>
        ))}
      </div>

      <form
        method="get"
        action="/admin/bookings"
        className="mb-4 flex flex-wrap items-end gap-2 rounded-card border border-border bg-surface p-3 shadow-card"
      >
        {filters.branchId && (
          <input type="hidden" name="branch" value={filters.branchId} />
        )}
        {filters.status && (
          <input type="hidden" name="status" value={filters.status} />
        )}
        <label className="flex flex-col gap-1 text-[12px] font-medium text-muted">
          시작일
          <input
            type="date"
            name="from"
            defaultValue={filters.from}
            className="rounded-control border border-border bg-surface px-3 py-2 text-[13px] text-ink"
          />
        </label>
        <label className="flex flex-col gap-1 text-[12px] font-medium text-muted">
          종료일
          <input
            type="date"
            name="to"
            defaultValue={filters.to}
            className="rounded-control border border-border bg-surface px-3 py-2 text-[13px] text-ink"
          />
        </label>
        <button
          type="submit"
          className="rounded-control border border-border bg-surface px-4 py-2 text-[13px] font-medium text-ink hover:bg-canvas"
        >
          적용
        </button>
        {(filters.from || filters.to) && (
          <a
            href={`/admin/bookings${qs({ from: undefined, to: undefined })}`}
            className="rounded-control px-3 py-2 text-[13px] text-muted hover:text-ink"
          >
            날짜 초기화
          </a>
        )}
      </form>

      <AdminBookingsTable
        rows={rows.map((r) => ({
          id: r.id,
          roomName: r.roomName,
          branchName: r.branchName,
          start: formatKst(r.startAt),
          end: formatKst(r.endAt),
          guest: r.guestName,
          status: r.status,
          amount: r.totalPrice,
        }))}
      />
      <p className="mt-2 text-[12px] text-muted">
        {rows.length}건{rows.length >= BOOKINGS_LIMIT ? ` (최대 ${BOOKINGS_LIMIT}건)` : ""}
        {" · CSV는 현재 필터와 동일한 목록을 내려받습니다"}
      </p>
    </div>
  );
}
