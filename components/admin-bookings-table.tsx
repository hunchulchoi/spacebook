"use client";

import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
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

/**
 * Server-side grid controls — when provided, the toolbar search form
 * and sortable header links re-query /admin/bookings carrying every
 * active filter along (so searching/sorting never drops them).
 * `params` holds the non-search filters: branch/status/from/to.
 */
export interface AdminBookingsControls {
  q?: string;
  /** active sort key; undefined = default `start` */
  sort?: string;
  /** undefined = default `desc` */
  dir?: "asc" | "desc";
  params?: Record<string, string | undefined>;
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

/** Column ids that map to a server-sortable key (matches BOOKING_SORTS). */
const SORTABLE = new Set([
  "branch",
  "room",
  "start",
  "end",
  "guest",
  "status",
  "amount",
]);
/** First-click direction per column — numeric columns sort desc first. */
const FIRST_DIR: Record<string, "asc" | "desc"> = { amount: "desc" };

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
  }),
  col.accessor("branchName", {
    id: "branch",
    header: "지점",
    cell: (c) => formatBranchKoreanName(c.getValue()),
  }),
  col.accessor("roomName", { id: "room", header: "룸" }),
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

export function AdminBookingsTable({
  rows,
  controls,
}: {
  rows: AdminBookingRow[];
  controls?: AdminBookingsControls;
}) {
  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const gridHref = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged: Record<string, string | undefined> = {
      ...(controls?.params ?? {}),
      q: controls?.q,
      sort: controls?.sort,
      dir: controls?.dir,
      ...over,
    };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return `/admin/bookings${s ? `?${s}` : ""}`;
  };

  const activeSort = controls?.sort ?? "start";
  const activeDir = controls?.dir ?? "desc";
  const sortHref = (key: string) =>
    gridHref({
      sort: key,
      dir:
        activeSort === key
          ? activeDir === "asc"
            ? "desc"
            : "asc"
          : (FIRST_DIR[key] ?? "asc"),
    });

  return (
    <div className="overflow-x-auto rounded-card border border-border bg-surface shadow-card">
      {controls && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2.5">
          {/* key remounts the form when filters change — uncontrolled
              inputs would otherwise keep stale values after a soft
              navigation like 검색/날짜 초기화 */}
          <form
            key={`${controls.q ?? ""}|${controls.params?.from ?? ""}|${controls.params?.to ?? ""}`}
            method="get"
            action="/admin/bookings"
            role="search"
            className="flex flex-wrap items-center gap-2"
          >
            {Object.entries({
              ...(controls.params ?? {}),
              sort: controls.sort,
              dir: controls.dir,
            })
              // from/to render as the visible date inputs below — never
              // duplicate them as hidden fields in the same form
              .filter(([k]) => k !== "from" && k !== "to")
              .map(([k, v]) =>
                v ? (
                  <input key={k} type="hidden" name={k} value={v} />
                ) : null,
              )}
            <input
              type="search"
              name="q"
              defaultValue={controls.q}
              placeholder="예약자 · 전화 · 룸 · 지점 · 예약 ID 검색"
              aria-label="예약 검색"
              className="w-64 rounded-control border border-border bg-surface px-3 py-1.5 text-[13px] text-ink placeholder:text-muted"
            />
            <label className="flex items-center gap-1.5 text-[12px] font-medium text-muted">
              시작일
              <input
                type="date"
                name="from"
                defaultValue={controls.params?.from}
                aria-label="시작일"
                className="rounded-control border border-border bg-surface px-2 py-1.5 text-[13px] text-ink"
              />
            </label>
            <label className="flex items-center gap-1.5 text-[12px] font-medium text-muted">
              종료일
              <input
                type="date"
                name="to"
                defaultValue={controls.params?.to}
                aria-label="종료일"
                className="rounded-control border border-border bg-surface px-2 py-1.5 text-[13px] text-ink"
              />
            </label>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-1.5 text-[13px] font-medium text-ink hover:bg-canvas"
            >
              <Search className="h-3.5 w-3.5" aria-hidden />
              검색
            </button>
          </form>
          {controls.q && (
            <a
              href={gridHref({ q: undefined })}
              className="rounded-control px-2 py-1.5 text-[13px] text-muted hover:text-ink"
            >
              검색 해제
            </a>
          )}
          {(controls.params?.from || controls.params?.to) && (
            <a
              href={gridHref({ from: undefined, to: undefined })}
              className="rounded-control px-2 py-1.5 text-[13px] text-muted hover:text-ink"
            >
              날짜 초기화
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
                const key = h.column.id;
                const sortable = Boolean(controls) && SORTABLE.has(key);
                const active = sortable && activeSort === key;
                const right =
                  (h.column.columnDef.meta as { align?: string } | undefined)
                    ?.align === "right";
                return (
                  <th
                    key={h.id}
                    scope="col"
                    aria-sort={
                      active
                        ? activeDir === "asc"
                          ? "ascending"
                          : "descending"
                        : undefined
                    }
                    className={`${TH} ${right ? "text-right" : ""}`}
                  >
                    {sortable ? (
                      <a
                        href={sortHref(key)}
                        className={`inline-flex items-center gap-1 ${right ? "flex-row-reverse" : ""} font-medium hover:text-ink focus-visible:outline-2 focus-visible:outline-accent ${
                          active ? "text-ink" : "text-muted"
                        }`}
                      >
                        {flexRender(h.column.columnDef.header, h.getContext())}
                        {active ? (
                          activeDir === "asc" ? (
                            <ArrowUp className="h-3 w-3" aria-hidden />
                          ) : (
                            <ArrowDown className="h-3 w-3" aria-hidden />
                          )
                        ) : (
                          <ChevronsUpDown
                            className="h-3 w-3 opacity-40"
                            aria-hidden
                          />
                        )}
                      </a>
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
              className="border-b border-border last:border-0 even:bg-canvas hover:bg-accent-soft"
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
