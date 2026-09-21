"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { buildDayGrid, type GridBooking, type GridCell } from "@/lib/grid";
import { AdminCreateModal } from "@/components/admin-create-modal";
import type { BookingStatus } from "@/db/schema";

const STATUS_CLS: Record<GridCell["status"], string> = {
  available:
    "border-slot-available-border bg-slot-available-bg text-slot-available-ink hover:brightness-95",
  confirmed: "border-slot-booked-border bg-slot-booked-bg text-slot-booked-ink",
  in_use: "border-slot-inuse-border bg-slot-inuse-bg text-slot-inuse-ink",
  blocked: "border-slot-blocked-bg text-slot-blocked-ink bg-slot-blocked-bg",
  cancelled: "border-border bg-canvas text-muted",
};

const STATUS_LABEL: Record<GridCell["status"], string> = {
  available: "예약 가능",
  confirmed: "예약됨",
  in_use: "이용 중",
  blocked: "차단됨",
  cancelled: "취소됨",
};

export interface AdminDayGridProps {
  branchId: string;
  rooms: { id: string; name: string; capacity: number }[];
  bookings: (Omit<GridBooking, "start" | "end"> & {
    start: string;
    end: string;
  })[];
  dayStartUtcMs: number;
  dayLabel: string;
  openHour: number;
  closeHour: number;
  prevHref: string;
  nextHref: string;
  pollMs?: number;
}

function fmtHM(ms: number): string {
  return new Intl.DateTimeFormat("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  }).format(new Date(ms));
}

function fmtMD(ms: number): string {
  return new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    timeZone: "Asia/Seoul",
  }).format(new Date(ms));
}

export function AdminDayGrid(props: AdminDayGridProps) {
  const router = useRouter();
  const {
    rooms,
    bookings,
    dayStartUtcMs,
    openHour,
    closeHour,
    pollMs = 15000,
  } = props;

  const [selected, setSelected] = useState<GridBooking | null>(null);
  const [createAt, setCreateAt] = useState<{
    roomId: string;
    roomName: string;
    capacity: number;
    startMs: number;
  } | null>(null);

  // live refresh — soft re-render, no full reload
  useEffect(() => {
    const t = setInterval(() => router.refresh(), pollMs);
    return () => clearInterval(t);
  }, [pollMs, router]);

  const rows = buildDayGrid({
    rooms,
    bookings: bookings.map((b) => ({
      ...b,
      start: new Date(b.start),
      end: new Date(b.end),
    })),
    openHour,
    closeHour,
    dayStartUtcMs,
    stepMin: 30,
  });

  // 30-min column boundaries
  const colStarts: number[] = [];
  for (
    let t = dayStartUtcMs + openHour * 3600_000;
    t < dayStartUtcMs + closeHour * 3600_000;
    t += 1800_000
  ) {
    colStarts.push(t);
  }

  // esc closes any open overlay
  useEffect(() => {
    if (!selected && !createAt) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelected(null);
        setCreateAt(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, createAt]);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-[22px] font-semibold text-ink">실시간 타임그리드</h1>
        <div className="flex items-center gap-2">
          <a
            href={props.prevHref}
            className="rounded-chip border border-border px-3 py-2 text-[13px] text-ink"
            aria-label="전날"
          >
            ←
          </a>
          <span className="text-[14px] font-medium text-ink">
            {props.dayLabel}
          </span>
          <a
            href={props.nextHref}
            className="rounded-chip border border-border px-3 py-2 text-[13px] text-ink"
            aria-label="다음날"
          >
            →
          </a>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-3 text-[12px] text-muted">
        {(["available", "confirmed", "in_use", "blocked"] as const).map((s) => (
          <span key={s} className="flex items-center gap-1.5">
            <span
              className={`inline-block h-3 w-3 rounded-sm border ${STATUS_CLS[s]}`}
            />
            {STATUS_LABEL[s]}
          </span>
        ))}
      </div>

      <div className="overflow-x-auto rounded-card border border-border bg-surface">
        <table role="grid" aria-label="룸별 시간 가용 현황" className="w-full min-w-[720px] border-collapse">
          <thead>
            <tr>
              <th className="sticky left-0 bg-surface p-2 text-left text-[12px] font-medium text-muted">
                룸
              </th>
              {colStarts.map((t) => (
                <th
                  key={t}
                  className="border-l border-border p-1 text-center text-[11px] font-normal text-muted"
                >
                  {fmtHM(t)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.roomId} role="row">
                <th
                  scope="row"
                  className="sticky left-0 bg-surface p-2 text-left text-[13px] font-medium text-ink"
                >
                  {row.roomName}
                  <span className="block text-[11px] font-normal text-muted">
                    최대 {row.capacity}명
                  </span>
                </th>
                {row.cells.map((cell) => (
                  <td
                    key={cell.startMs}
                    role="gridcell"
                    className="border-l border-border p-0.5"
                  >
                    <button
                      type="button"
                      aria-label={`${row.roomName} ${fmtHM(cell.startMs)} ${STATUS_LABEL[cell.status]}`}
                      onClick={() => {
                        if (cell.booking) {
                          setCreateAt(null);
                          setSelected(cell.booking);
                        } else {
                          setSelected(null);
                          setCreateAt({
                            roomId: row.roomId,
                            roomName: row.roomName,
                            capacity: row.capacity,
                            startMs: cell.startMs,
                          });
                        }
                      }}
                      className={`h-10 w-full rounded-sm border text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-1 ${STATUS_CLS[cell.status]}`}
                    >
                      {cell.booking
                        ? cell.status === "blocked"
                          ? "차단"
                          : `${cell.booking.partySize}명`
                        : ""}
                    </button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <>
          <div
            aria-hidden
            onClick={() => setSelected(null)}
            className="fixed inset-0 z-30 bg-ink/30"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="예약 상세"
            className="fixed inset-y-0 right-0 z-40 w-full max-w-sm border-l border-border bg-surface p-5 shadow-modal"
          >
          <h2 className="text-[17px] font-semibold text-ink">예약 상세</h2>
          <dl className="mt-4 space-y-2 text-[14px]">
            <div className="flex justify-between">
              <dt className="text-muted">상태</dt>
              <dd className="font-medium text-ink">
                {STATUS_LABEL[selected.status]}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">시간</dt>
              <dd className="font-medium text-ink">
                {fmtMD(selected.start.getTime())}{" "}
                {fmtHM(selected.start.getTime())}–
                {fmtMD(selected.start.getTime()) ===
                fmtMD(selected.end.getTime())
                  ? ""
                  : `${fmtMD(selected.end.getTime())} `}
                {fmtHM(selected.end.getTime())}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">인원</dt>
              <dd className="font-medium text-ink">{selected.partySize}명</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">금액</dt>
              <dd className="font-medium text-ink">
                {selected.totalPrice.toLocaleString("ko-KR")}원
              </dd>
            </div>
            {selected.customerName && (
              <div className="flex justify-between">
                <dt className="text-muted">예약자</dt>
                <dd className="font-medium text-ink">
                  {selected.customerName}
                </dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-muted">예약 ID</dt>
              <dd className="font-mono text-[12px] text-muted">
                {selected.id.slice(0, 8)}
              </dd>
            </div>
          </dl>
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="mt-6 w-full rounded-control border border-border py-2.5 text-[14px] text-ink"
          >
            닫기
          </button>
          </aside>
        </>
      )}

      {createAt && (
        <>
          <div
            aria-hidden
            onClick={() => setCreateAt(null)}
            className="fixed inset-0 z-30 bg-ink/30"
          />
          <AdminCreateModal
          roomId={createAt.roomId}
          roomName={createAt.roomName}
          startMs={createAt.startMs}
          dayEndMs={dayStartUtcMs + closeHour * 3600_000}
          capacity={createAt.capacity}
            onClose={() => setCreateAt(null)}
          />
        </>
      )}
    </div>
  );
}

export type { GridBooking, BookingStatus };
