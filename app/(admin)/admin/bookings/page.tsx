import { createDb, schema } from "@/db";
import {
  parseBookingFilters,
  fetchBookingRows,
  formatKst,
  BOOKINGS_PAGE_SIZE,
  BOOKING_STATUS_LABEL,
} from "@/lib/admin-bookings";
import { AdminBookingsTable } from "@/components/admin-bookings-table";
import { formatBranchKoreanName } from "@/lib/branches";
import { BOOKING_STATUSES } from "@/db/schema";

export const dynamic = "force-dynamic";

export default async function AdminBookingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const db = createDb();
  const branches = await db.select().from(schema.branches);
  const filters = parseBookingFilters(sp);
  const page = Math.max(1, Number.parseInt(String(sp.page ?? ""), 10) || 1);
  // +1 row probes whether a next page exists without a count query
  const fetched = await fetchBookingRows(db, filters, {
    limit: BOOKINGS_PAGE_SIZE + 1,
    offset: (page - 1) * BOOKINGS_PAGE_SIZE,
  });
  const hasNext = fetched.length > BOOKINGS_PAGE_SIZE;
  const rows = fetched.slice(0, BOOKINGS_PAGE_SIZE);

  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged: Record<string, string | undefined> = {
      branch: filters.branchId,
      status: filters.status,
      from: filters.from,
      to: filters.to,
      q: filters.q,
      sort: filters.sort,
      dir: filters.dir,
      page: page > 1 ? String(page) : undefined,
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
          href={`/admin/bookings/export${qs({ page: undefined })}`}
          className="rounded-control bg-accent px-4 py-2 text-[13px] font-medium text-surface hover:bg-accent-hover"
        >
          CSV 다운로드
        </a>
      </div>

      {branches.length > 1 && (
        <div
          className="mb-3 flex gap-2 overflow-x-auto"
          role="group"
          aria-label="지점 필터"
        >
          <a
            href={`/admin/bookings${qs({ branch: undefined, page: undefined })}`}
            aria-current={!filters.branchId ? "true" : undefined}
            className={chip(!filters.branchId)}
          >
            전체 지점
          </a>
          {branches.map((b) => (
            <a
              key={b.id}
              href={`/admin/bookings${qs({ branch: b.id, page: undefined })}`}
              aria-current={b.id === filters.branchId ? "true" : undefined}
              className={chip(b.id === filters.branchId)}
            >
              {formatBranchKoreanName(b.name)}
            </a>
          ))}
        </div>
      )}

      <div
        className="mb-3 flex gap-2 overflow-x-auto"
        role="group"
        aria-label="상태 필터"
      >
        <a
          href={`/admin/bookings${qs({ status: undefined, page: undefined })}`}
          aria-current={!filters.status ? "true" : undefined}
          className={chip(!filters.status)}
        >
          전체 상태
        </a>
        {BOOKING_STATUSES.map((s) => (
          <a
            key={s}
            href={`/admin/bookings${qs({ status: s, page: undefined })}`}
            aria-current={s === filters.status ? "true" : undefined}
            className={chip(s === filters.status)}
          >
            {BOOKING_STATUS_LABEL[s]}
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
        {filters.q && <input type="hidden" name="q" value={filters.q} />}
        {filters.sort && (
          <input type="hidden" name="sort" value={filters.sort} />
        )}
        {filters.dir && <input type="hidden" name="dir" value={filters.dir} />}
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
            href={`/admin/bookings${qs({ from: undefined, to: undefined, page: undefined })}`}
            className="rounded-control px-3 py-2 text-[13px] text-muted hover:text-ink"
          >
            날짜 초기화
          </a>
        )}
      </form>

      <AdminBookingsTable
        controls={{
          q: filters.q,
          sort: filters.sort,
          dir: filters.dir,
          params: {
            branch: filters.branchId,
            status: filters.status,
            from: filters.from,
            to: filters.to,
          },
        }}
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
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-[12px] text-muted">
          {rows.length}건 표시{page > 1 ? ` · ${page}페이지` : ""}
          {" · CSV는 현재 필터의 전체 목록을 내려받습니다"}
        </p>
        <div className="flex gap-2">
          {page > 1 && (
            <a
              href={`/admin/bookings${qs({ page: String(page - 1) })}`}
              className="rounded-control border border-border bg-surface px-3 py-1.5 text-[13px] font-medium text-ink hover:bg-canvas"
            >
              이전
            </a>
          )}
          {hasNext && (
            <a
              href={`/admin/bookings${qs({ page: String(page + 1) })}`}
              className="rounded-control border border-border bg-surface px-3 py-1.5 text-[13px] font-medium text-ink hover:bg-canvas"
            >
              다음
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
