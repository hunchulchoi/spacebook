"use client";

import { useState } from "react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ChevronsUpDown, Search } from "lucide-react";
import type { BookingStatus } from "@/db/schema";
import { BOOKING_STATUS_LABEL } from "@/lib/booking-labels";
import { formatBranchKoreanName } from "@/lib/branches";

export interface AdminBookingRow {
  id: string;
  roomName: string;
  branchName: string;
  /** pre-formatted KST `YYYY-MM-DD HH:mm` */
  start: string;
  end: string;
  guest: string | null;
  status: BookingStatus;
  amount: number;
}

const STATUS_BADGE_CLS: Record<BookingStatus, string> = {
  confirmed: "border-slot-booked-border bg-slot-booked-bg text-slot-booked-ink",
  in_use: "border-slot-inuse-border bg-slot-inuse-bg text-slot-inuse-ink",
  cancelled: "border-border bg-canvas text-muted",
  blocked: "border-slot-blocked-bg bg-slot-blocked-bg text-slot-blocked-ink",
};

const TH =
  "px-3 py-2 text-left text-[12px] font-medium text-muted whitespace-nowrap";
const TD = "px-3 py-2.5 text-[13px] text-ink whitespace-nowrap";

const col = createColumnHelper<AdminBookingRow>();

const columns = [
  col.accessor("id", {
    header: "예약 ID",
    cell: (c) => (
      <span
        className="font-mono text-[12px] text-muted"
        title={c.getValue()}
      >
        {c.getValue().slice(0, 8)}
      </span>
    ),
    enableSorting: false,
  }),
  col.accessor("branchName", {
    header: "지점",
    cell: (c) => formatBranchKoreanName(c.getValue()),
  }),
  col.accessor("roomName", { header: "룸" }),
  col.accessor("start", {
    header: "시작",
    cell: (c) => <span className="font-mono text-[12px]">{c.getValue()}</span>,
  }),
  col.accessor("end", {
    header: "종료",
    cell: (c) => <span className="font-mono text-[12px]">{c.getValue()}</span>,
  }),
  col.accessor("guest", {
    header: "예약자",
    cell: (c) => c.getValue() ?? "—",
  }),
  col.accessor("status", {
    header: "상태",
    cell: (c) => (
      <span
        className={`inline-block rounded-chip border px-2 py-0.5 text-[12px] font-medium ${STATUS_BADGE_CLS[c.getValue()]}`}
      >
        {BOOKING_STATUS_LABEL[c.getValue()]}
      </span>
    ),
  }),
  col.accessor("amount", {
    header: "금액",
    cell: (c) => (
      <span className="tabular-nums">
        {c.getValue().toLocaleString("ko-KR")}원
      </span>
    ),
    meta: { align: "right" },
  }),
];

/**
 * Server-side search state — when provided, the grid header shows a
 * GET form that re-queries /admin/bookings carrying every active
 * filter along as hidden inputs (so searching never drops them).
 */
export interface AdminBookingsSearch {
  q?: string;
  params?: Record<string, string | undefined>;
}

export function AdminBookingsTable({
  rows,
  search,
}: {
  rows: AdminBookingRow[];
  search?: AdminBookingsSearch;
}) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const table = useReactTable({
    data: rows,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const clearHref = (() => {
    if (!search?.q) return "";
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(search.params ?? {})) {
      if (v) p.set(k, v);
    }
    const s = p.toString();
    return `/admin/bookings${s ? `?${s}` : ""}`;
  })();

  return (
    <div className="overflow-x-auto rounded-card border border-border bg-surface shadow-card">
      {search && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2.5">
          <form
            method="get"
            action="/admin/bookings"
            role="search"
            className="flex items-center gap-2"
          >
            {Object.entries(search.params ?? {}).map(([k, v]) =>
              v ? (
                <input key={k} type="hidden" name={k} value={v} />
              ) : null,
            )}
            <input
              type="search"
              name="q"
              defaultValue={search.q}
              placeholder="예약자 · 룸 · 지점 · 예약 ID 검색"
              aria-label="예약 검색"
              className="w-64 rounded-control border border-border bg-surface px-3 py-1.5 text-[13px] text-ink placeholder:text-muted"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-1.5 text-[13px] font-medium text-ink hover:bg-canvas"
            >
              <Search className="h-3.5 w-3.5" aria-hidden />
              검색
            </button>
          </form>
          {search.q && (
            <a
              href={clearHref}
              className="rounded-control px-2 py-1.5 text-[13px] text-muted hover:text-ink"
            >
              검색 해제
            </a>
          )}
        </div>
      )}
      <table className="w-full border-collapse">
        <caption className="sr-only">예약 목록 테이블</caption>
        <thead>
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id} className="border-b border-border">
              {hg.headers.map((h) => {
                const sorted = h.column.getIsSorted();
                const right =
                  (h.column.columnDef.meta as { align?: string } | undefined)
                    ?.align === "right";
                return (
                  <th
                    key={h.id}
                    scope="col"
                    aria-sort={
                      sorted === "asc"
                        ? "ascending"
                        : sorted === "desc"
                          ? "descending"
                          : undefined
                    }
                    className={`${TH} ${right ? "text-right" : ""}`}
                  >
                    {h.column.getCanSort() ? (
                      <button
                        type="button"
                        onClick={h.column.getToggleSortingHandler()}
                        className={`inline-flex items-center gap-1 ${right ? "flex-row-reverse" : ""} font-medium text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent`}
                      >
                        {flexRender(h.column.columnDef.header, h.getContext())}
                        {sorted === "asc" ? (
                          <ArrowUp className="h-3 w-3" aria-hidden />
                        ) : sorted === "desc" ? (
                          <ArrowDown className="h-3 w-3" aria-hidden />
                        ) : (
                          <ChevronsUpDown
                            className="h-3 w-3 opacity-40"
                            aria-hidden
                          />
                        )}
                      </button>
                    ) : (
                      flexRender(h.column.columnDef.header, h.getContext())
                    )}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.length === 0 && (
            <tr>
              <td
                colSpan={columns.length}
                className="px-3 py-10 text-center text-[13px] text-muted"
              >
                조건에 맞는 예약이 없습니다
              </td>
            </tr>
          )}
          {table.getRowModel().rows.map((r) => (
            <tr
              key={r.id}
              className="border-b border-border last:border-0 hover:bg-canvas"
            >
              {r.getVisibleCells().map((c) => {
                const right =
                  (c.column.columnDef.meta as { align?: string } | undefined)
                    ?.align === "right";
                return (
                  <td
                    key={c.id}
                    className={`${TD} ${right ? "text-right" : ""}`}
                  >
                    {flexRender(c.column.columnDef.cell, c.getContext())}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
