"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buildDayGrid, type GridBooking, type GridCell } from "@/lib/grid";
import {
  dragModeForCell,
  clampMove,
  clampResize,
  overlapsAny,
} from "@/lib/drag";
import { AdminCreateModal } from "@/components/admin-create-modal";
import { EmergencyBlockModal } from "@/components/admin-emergency-block";
import { RefundGauge } from "@/components/refund-gauge";
import { pushToast } from "@/lib/toast-store";
import { Dedupe } from "@/lib/dedupe";
import {
  diffBookings,
  eventMessage,
  osNotify,
  FOCUS_BOOKING_EVENT,
} from "@/lib/notify";
import { refundRate } from "@/lib/refund";
import {
  feeBreakdown,
  matchesPackageInterval,
  extensionFee,
  DEPOSIT_KRW,
} from "@/lib/pricing";
import { extensionEndCapMs } from "@/lib/slots";
import { bufferConflicts } from "@/lib/buffer-rules";
import {
  moveBookingAction,
  cancelBookingAction,
  extendBookingAction,
  setRoomBufferAction,
} from "@/app/(admin)/admin/grid/actions";
import type { BookingStatus } from "@/db/schema";

const STATUS_CLS: Record<GridCell["status"], string> = {
  available:
    "border-slot-available-border bg-slot-available-bg text-slot-available-ink hover:brightness-95",
  confirmed: "border-slot-booked-border bg-slot-booked-bg text-slot-booked-ink",
  in_use: "border-slot-inuse-border bg-slot-inuse-bg text-slot-inuse-ink",
  blocked: "border-slot-blocked-bg text-slot-blocked-ink bg-slot-blocked-bg",
  buffer: "border-dashed border-slot-buffer-ink bg-slot-buffer-bg text-slot-buffer-ink",
  cancelled: "border-border bg-canvas text-muted",
  closed: "border-border bg-canvas text-muted",
};

const STATUS_LABEL: Record<GridCell["status"], string> = {
  available: "예약 가능",
  confirmed: "예약됨",
  in_use: "이용 중",
  blocked: "차단됨",
  buffer: "청소 버퍼",
  cancelled: "취소됨",
  closed: "영업 외",
};

export interface AdminDayGridProps {
  branchId: string;
  rooms: {
    id: string;
    name: string;
    capacity: number;
    hourlyPrice: number;
    extraPersonFeeHourly?: number;
    bufferMinutes?: number;
    /** per-room hours (all-branches view) — narrower than the grid's
     *  openHour..closeHour range renders those cells as "closed" */
    openHour?: number;
    closeHour?: number;
  }[];
  bookings: (Omit<GridBooking, "start" | "end" | "updatedAt"> & {
    start: string;
    end: string;
    updatedAt?: string | null;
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

interface DragState {
  booking: GridBooking;
  mode: "move" | "resize";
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
  const [drag, setDragState] = useState<DragState | null>(null);
  const [hoverMs, setHoverMsState] = useState<number | null>(null);
  /** hover/focus tooltip — fixed-position card anchored to the cell.
   *  stores the cell's identity (roomId+startMs), not the cell object:
   *  a poll refresh rebuilds `rows`, and the tooltip re-derives live
   *  data instead of showing a stale snapshot */
  const [tip, setTip] = useState<{
    roomId: string;
    startMs: number;
    x: number;
    top: number;
    bottom: number;
  } | null>(null);
  // pending pointer-down that hasn't moved past the drag threshold yet
  const pendingRef = useRef<{
    booking: GridBooking;
    mode: "move" | "resize";
    x: number;
    y: number;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const dragRef = useRef<DragState | null>(null);
  const hoverRef = useRef<number | null>(null);
  const setDrag = (d: DragState | null) => {
    dragRef.current = d;
    setDragState(d);
  };
  const setHoverMs = (ms: number | null) => {
    hoverRef.current = ms;
    setHoverMsState(ms);
  };
  const [confirmMove, setConfirmMove] = useState<{
    booking: GridBooking;
    startMs: number;
    endMs: number;
    hourlyPrice: number;
    capacity?: number;
    extraFeePerHour?: number;
  } | null>(null);
  const [cancelTarget, setCancelTarget] = useState<GridBooking | null>(null);
  const [extendTarget, setExtendTarget] = useState<{
    booking: GridBooking;
    newEndMs: number;
    fee: number;
    bufferMin: number;
  } | null>(null);
  const [extendError, setExtendError] = useState<string | null>(null);
  const [emgRoom, setEmgRoom] = useState<{
    roomId: string;
    roomName: string;
  } | null>(null);
  const [notifPerm, setNotifPerm] = useState<string>("unsupported");
  const [permRequested, setPermRequested] = useState(false);
  const [pending, startTransition] = useTransition();
  const setToast = (t: { kind: "error" | "info"; message: string }) =>
    pushToast(t);
  const dedupeRef = useRef(new Dedupe(60_000));
  const snapKeyRef = useRef("");
  const prevSnapRef = useRef<
    { id: string; status: string; startMs: number; endMs: number; roomName: string; customerName?: string | null }[] | null
  >(null);

  // live refresh — soft re-render, no full reload
  useEffect(() => {
    const t = setInterval(() => router.refresh(), pollMs);
    return () => clearInterval(t);
  }, [pollMs, router]);

  // notification permission state (requested once via the header button)
  useEffect(() => {
    if (typeof Notification !== "undefined") {
      setNotifPerm(Notification.permission);
    }
  }, []);

  // booking diff → deduped toast + OS notification.
  // day/branch switch resets the snapshot — otherwise every booking
  // would fire new/removed events on navigation.
  useEffect(() => {
    const snapKey = `${props.branchId}:${dayStartUtcMs}`;
    const snaps = bookingsDated.map((b) => ({
      id: b.id,
      status: b.status,
      startMs: b.start.getTime(),
      endMs: b.end.getTime(),
      roomName: rooms.find((r) => r.id === b.roomId)?.name ?? "",
      customerName: b.customerName,
    }));
    if (snapKeyRef.current !== snapKey) {
      snapKeyRef.current = snapKey;
      prevSnapRef.current = snaps;
      return;
    }
    const events = diffBookings(prevSnapRef.current, snaps);
    prevSnapRef.current = snaps;
    for (const e of events) {
      if (!dedupeRef.current.check(`${e.booking.id}:${e.type}`)) continue;
      const msg = eventMessage(e);
      pushToast({
        kind:
          e.type === "cancelled" || e.type === "removed" ? "error" : "info",
        message: msg,
      });
      osNotify(msg, e.booking.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookings]);

  // OS-notification click → focus window + open that booking's drawer
  useEffect(() => {
    const h = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      const b = bookingsDated.find((x) => x.id === id);
      setTip(null);
      if (b) setSelected(b);
      else
        pushToast({
          kind: "info",
          message: "해당 예약이 현재 화면에 없습니다 (다른 날짜/지점일 수 있음)",
        });
    };
    window.addEventListener(FOCUS_BOOKING_EVENT, h);
    return () => window.removeEventListener(FOCUS_BOOKING_EVENT, h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookings]);

  const dayOpenMs = dayStartUtcMs + openHour * 3600_000;
  const dayCloseMs = dayStartUtcMs + closeHour * 3600_000;
  // 긴급 차단은 "지금~오늘 마감"만 커버 — 오늘 보기에서만 노출
  const isToday =
    dayStartUtcMs <= Date.now() && Date.now() < dayStartUtcMs + 24 * 3600_000;

  /**
   * +1h 연장 미리보기 (issue #25) — 서버 extendBooking과 동일 규칙으로
   * 자격을 사전 판정한다. 확정 전 서버가 트랜잭션 안에서 재검증.
   */
  const extensionPreview = (b: GridBooking) => {
    if (b.status !== "confirmed" && b.status !== "in_use") return null;
    const endMs = b.end.getTime();
    if (endMs <= Date.now()) return null;
    const room = rooms.find((r) => r.id === b.roomId);
    if (!room) return null;
    const bufferMin = room.bufferMinutes ?? 0;
    const newEndMs = endMs + 3600_000;
    // 미리보기는 그리드가 fetch한 당일 행만 본다 — 델타가 자정을 넘기면
    // 이웃 집합이 불완전하므로 버튼을 숨긴다(서버 검증은 그대로).
    if (newEndMs > dayStartUtcMs + 86_400_000) return null;
    // 서버와 동일 cap — overnight 예약은 익일 openHour까지만
    if (
      newEndMs >
      extensionEndCapMs(
        b.start.getTime(),
        endMs,
        openHour,
        closeHour,
      )
    )
      return null;
    const others = bookingsDated
      .filter(
        (x) =>
          x.roomId === b.roomId && x.id !== b.id && x.status !== "cancelled",
      )
      .map((x) => ({
        start: x.start.getTime(),
        end: x.end.getTime(),
        status: x.status,
      }));
    if (bufferConflicts(endMs, newEndMs, bufferMin, others)) return null;
    return {
      newEndMs,
      fee: extensionFee({
        hourlyPrice: room.hourlyPrice,
        extraPersonFeeHourly: room.extraPersonFeeHourly,
        partySize: b.partySize,
        capacity: room.capacity,
      }),
      bufferMin,
    };
  };

  const bookingsDated = bookings.map((b) => ({
    ...b,
    start: new Date(b.start),
    end: new Date(b.end),
    updatedAt: b.updatedAt ? new Date(b.updatedAt) : null,
  }));

  const rows = buildDayGrid({
    rooms,
    bookings: bookingsDated,
    openHour,
    closeHour,
    dayStartUtcMs,
    stepMin: 30,
  });

  const bookingIntervals = bookingsDated.map((b) => ({
    id: b.id,
    roomId: b.roomId,
    status: b.status,
    startMs: b.start.getTime(),
    endMs: b.end.getTime(),
  }));

  // latest render data for the window-level pointer handlers
  const ctxRef = useRef({ rooms, bookingsDated, dayOpenMs, dayCloseMs });
  ctxRef.current = { rooms, bookingsDated, dayOpenMs, dayCloseMs };

  /** ghost-preview [startMs, endMs] clamped to business hours, or null */
  function previewFor(d: DragState, hovMs: number | null): [number, number] | null {
    if (hovMs === null) return null;
    const b = d.booking;
    if (d.mode === "move") {
      return clampMove(
        hovMs,
        b.end.getTime() - b.start.getTime(),
        dayOpenMs,
        dayCloseMs,
      );
    }
    return clampResize(b.start.getTime(), hovMs, dayCloseMs);
  }

  // pointer lifecycle: threshold → drag, pointerup → confirm, cancel → reset
  useEffect(() => {
    const THRESH = 6;
    const move = (e: PointerEvent) => {
      const p = pendingRef.current;
      if (p && !dragRef.current) {
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > THRESH) {
          setSelected(null);
          setCreateAt(null);
          setTip(null);
          setDrag({ booking: p.booking, mode: p.mode });
        }
      }
    };
    const finishDrag = () => {
      const d = dragRef.current;
      pendingRef.current = null;
      setDrag(null);
      const hov = hoverRef.current;
      setHoverMs(null);
      if (!d || hov === null) return;
      suppressClickRef.current = true;
      const { dayOpenMs: open, dayCloseMs: close } = ctxRef.current;
      const b = d.booking;
      const p =
        d.mode === "move"
          ? clampMove(hov, b.end.getTime() - b.start.getTime(), open, close)
          : clampResize(b.start.getTime(), hov, close);
      if (!p) return;
      if (p[0] === b.start.getTime() && p[1] === b.end.getTime()) return;
      // friendly pre-check; server still validates in a transaction
      if (
        overlapsAny(p[0], p[1], b, ctxRef.current.bookingsDated.map((x) => ({
          id: x.id,
          roomId: x.roomId,
          status: x.status,
          startMs: x.start.getTime(),
          endMs: x.end.getTime(),
        })))
      ) {
        setToast({
          kind: "error",
          message: "해당 시간에 다른 예약이 있어 변경할 수 없습니다",
        });
        osNotify("예약 변경 충돌: 해당 시간에 다른 예약이 있습니다", b.id);
        return;
      }
      const room = ctxRef.current.rooms.find((r) => r.id === b.roomId);
      setConfirmMove({
        booking: b,
        startMs: p[0],
        endMs: p[1],
        hourlyPrice: room?.hourlyPrice ?? 0,
        capacity: room?.capacity || undefined,
        extraFeePerHour: room?.extraPersonFeeHourly,
      });
    };
    const up = () => {
      if (dragRef.current) finishDrag();
      else {
        pendingRef.current = null; // plain click → let onClick fire
        setHoverMs(null);
      }
    };
    const cancel = () => {
      pendingRef.current = null;
      setDrag(null);
      setHoverMs(null);
      setTip(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
    };
  }, []);

  // esc closes any open overlay / cancels drag / dismisses the tooltip
  useEffect(() => {
    if (
      !selected &&
      !createAt &&
      !confirmMove &&
      !cancelTarget &&
      !extendTarget &&
      !drag &&
      !emgRoom &&
      !tip
    )
      return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !pending) {
        setSelected(null);
        setCreateAt(null);
        setConfirmMove(null);
        setCancelTarget(null);
        setExtendTarget(null);
        setEmgRoom(null);
        setDrag(null);
        setHoverMs(null);
        setTip(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    selected,
    createAt,
    confirmMove,
    cancelTarget,
    extendTarget,
    drag,
    emgRoom,
    tip,
    pending,
  ]);

  // a fixed-position tooltip can't follow a scrolled/resized viewport —
  // drop it on any scroll (capture phase catches the grid's own
  // overflow-x scroll, which doesn't bubble) or resize
  useEffect(() => {
    if (!tip) return;
    const clear = () => setTip(null);
    window.addEventListener("scroll", clear, true);
    window.addEventListener("resize", clear);
    return () => {
      window.removeEventListener("scroll", clear, true);
      window.removeEventListener("resize", clear);
    };
  }, [tip]);

  const pv = drag ? previewFor(drag, hoverMs) : null;
  const pvConflict =
    !!pv &&
    !!drag &&
    overlapsAny(pv[0], pv[1], drag.booking, bookingIntervals);

  /** anchor the tooltip to the hovered/focused cell — fixed positioning
   *  escapes the grid's overflow-x scroll container (a css tooltip inside
   *  the cell would clip at the top/bottom rows) */
  function anchorTip(e: React.SyntheticEvent<HTMLElement>, cell: GridCell, roomId: string) {
    if (dragRef.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
    setTip({
      roomId,
      startMs: cell.startMs,
      // half of max-w-[240px] + margin — anything less clips the edge
      x: Math.min(Math.max(r.left + r.width / 2, 128), Math.max(128, vw - 128)),
      top: r.top,
      bottom: r.bottom,
    });
  }

  function cellInPreview(row: { roomId: string }, cell: GridCell): boolean {
    return (
      !!pv &&
      row.roomId === drag!.booking.roomId &&
      cell.startMs < pv[1] &&
      cell.endMs > pv[0]
    );
  }

  const colStarts: number[] = [];
  for (let t = dayOpenMs; t < dayCloseMs; t += 1800_000) colStarts.push(t);

  // live lookup — a poll refresh rebuilds `rows`, so the tooltip always
  // renders the current cell (or hides when the cell is gone)
  const tipRow = tip ? rows.find((r) => r.roomId === tip.roomId) : undefined;
  const tipCell = tipRow?.cells.find((c) => c.startMs === tip!.startMs);
  const overlayOpen =
    !!selected ||
    !!createAt ||
    !!confirmMove ||
    !!cancelTarget ||
    !!extendTarget ||
    !!emgRoom;

  return (
    <div
      className={drag ? "select-none" : undefined}
      onPointerLeave={() => setTip(null)}
    >

      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h1 className="break-keep text-[22px] font-semibold text-ink">실시간 타임그리드</h1>
        <div className="flex flex-wrap items-center gap-2">
          {notifPerm === "default" && !permRequested && (
            <button
              type="button"
              onClick={() => {
                setPermRequested(true); // request once, never nag
                void Notification.requestPermission()
                  .then(setNotifPerm)
                  .catch(() => setNotifPerm("denied"));
              }}
              className="rounded-chip border border-accent bg-accent-soft px-3 py-2 text-[13px] font-medium text-accent"
            >
              알림 켜기
            </button>
          )}
          {notifPerm === "denied" && (
            <span className="break-keep text-[12px] text-muted">
              알림 차단됨 — 브라우저 설정에서 허용
            </span>
          )}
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
        {(["available", "confirmed", "in_use", "buffer", "blocked", "closed"] as const).map((s) => (
          <span key={s} className="flex items-center gap-1.5">
            <span
              className={`inline-block h-3 w-3 rounded-sm border ${STATUS_CLS[s]}`}
            />
            {STATUS_LABEL[s]}
          </span>
        ))}
        <span className="text-muted">드래그: 이동 · 끝 셀 드래그: 리사이즈</span>
      </div>

      <div className="overflow-x-auto rounded-card border border-border bg-surface">
        <table
          role="grid"
          aria-label="룸별 시간 가용 현황"
          onPointerLeave={() => {
            if (dragRef.current) setHoverMs(null);
          }}
          className="w-full min-w-[1080px] border-collapse"
        >
          <thead>
            <tr>
              <th className="sticky left-0 bg-surface p-2 text-left text-[12px] font-medium text-muted">
                룸
              </th>
              {colStarts.map((t) => (
                <th
                  key={t}
                  className="border-l border-border p-1 text-center text-[10px] font-normal text-muted"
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
                  <label className="mt-1 flex items-center gap-1 text-[11px] font-normal text-muted">
                    버퍼
                    <select
                      aria-label={`${row.roomName} 청소 버퍼`}
                      value={row.bufferMinutes}
                      disabled={pending}
                      onChange={(e) => {
                        const minutes = Number(e.target.value);
                        startTransition(async () => {
                          const res = await setRoomBufferAction({
                            roomId: row.roomId,
                            minutes,
                          });
                          if (res.ok) {
                            router.refresh();
                            const affectedMsg =
                              res.affected.length > 0
                                ? ` — 기존 인접 예약 ${res.affected.length}곳(${res.affected
                                    .slice(0, 3)
                                    .map(
                                      (a) =>
                                        `${fmtHM(a.start)}–${fmtHM(a.end)}`,
                                    )
                                    .join(", ")}${
                                    res.affected.length > 3 ? " 외" : ""
                                  })은 유지되지만 새 버퍼와 충돌합니다`
                                : "";
                            setToast({
                              kind:
                                res.affected.length > 0 ? "error" : "info",
                              message:
                                minutes > 0
                                  ? `청소 버퍼 ${minutes}분 적용${affectedMsg || " — 기존 예약은 유지되고 이후 예약부터 적용됩니다"}`
                                  : "청소 버퍼를 해제했습니다",
                            });
                          } else {
                            setToast({ kind: "error", message: res.message });
                          }
                        });
                      }}
                      className="rounded-chip border border-border bg-surface px-1 py-0.5 text-[11px] text-ink"
                    >
                      <option value={0}>없음</option>
                      <option value={15}>15분</option>
                      <option value={30}>30분</option>
                    </select>
                  </label>
                  {isToday && (
                    <button
                      type="button"
                      onClick={() =>
                        setEmgRoom({
                          roomId: row.roomId,
                          roomName: row.roomName,
                        })
                      }
                      className="mt-1 rounded-chip border border-slot-conflict-border bg-slot-conflict-bg px-2 py-1 text-[11px] font-medium text-slot-conflict-ink"
                    >
                      긴급 차단
                    </button>
                  )}
                </th>
                {row.cells.map((cell) => {
                  const ghost = cellInPreview(row, cell);
                  return (
                    <td
                      key={cell.startMs}
                      role="gridcell"
                      className="border-l border-border p-0.5"
                    >
                      <button
                        type="button"
                        aria-label={`${row.roomName} ${fmtHM(cell.startMs)} ${STATUS_LABEL[cell.status]}`}
                        onPointerDown={(e) => {
                          if (!cell.booking) return;
                          if (e.pointerType === "mouse" && e.button !== 0)
                            return;
                          // actual drag starts after the move threshold —
                          // a plain tap stays a click and opens the drawer
                          pendingRef.current = {
                            booking: cell.booking,
                            mode: dragModeForCell(
                              { startMs: cell.startMs, endMs: cell.endMs },
                              {
                                startMs: cell.booking.start.getTime(),
                                endMs: cell.booking.end.getTime(),
                              },
                            ),
                            x: e.clientX,
                            y: e.clientY,
                          };
                          setHoverMs(cell.startMs);
                        }}
                        aria-describedby={
                          tip?.roomId === row.roomId &&
                          tip?.startMs === cell.startMs
                            ? "grid-cell-tip"
                            : undefined
                        }
                        onPointerEnter={(e) => {
                          if (dragRef.current) {
                            if (dragRef.current.booking.roomId === row.roomId) {
                              setHoverMs(cell.startMs);
                            }
                            return;
                          }
                          anchorTip(e, cell, row.roomId);
                        }}
                        onPointerLeave={() => setTip(null)}
                        onFocus={(e) => anchorTip(e, cell, row.roomId)}
                        onBlur={() => setTip(null)}
                        onClick={() => {
                          setTip(null);
                          if (suppressClickRef.current) {
                            suppressClickRef.current = false;
                            return;
                          }
                          if (cell.booking) {
                            setCreateAt(null);
                            setSelected(cell.booking);
                          } else if (cell.status === "buffer") {
                            setToast({
                              kind: "info",
                              message: `${fmtHM(cell.startMs)}–${fmtHM(cell.endMs)}은 직전 예약의 청소 버퍼입니다`,
                            });
                          } else if (cell.status === "closed") {
                            setToast({
                              kind: "info",
                              message: `${fmtHM(cell.startMs)}–${fmtHM(cell.endMs)}은 해당 지점의 영업 외 시간입니다`,
                            });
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
                        className={`h-10 w-full rounded-sm border text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-1 ${STATUS_CLS[cell.status]} ${
                          ghost
                            ? pvConflict
                              ? "ring-2 ring-inset ring-slot-conflict-border bg-slot-conflict-bg"
                              : "ring-2 ring-inset ring-accent"
                            : ""
                        } ${cell.booking ? "cursor-grab active:cursor-grabbing" : ""}`}
                      >
                        {cell.booking
                          ? cell.status === "blocked"
                            ? "차단"
                            : `${cell.booking.partySize}명`
                          : cell.status === "buffer"
                            ? "청소"
                            : ""}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {tip && tipRow && tipCell && !drag && !overlayOpen && (
        <div
          role="tooltip"
          id="grid-cell-tip"
          className="pointer-events-none fixed z-50 w-max max-w-[240px] -translate-x-1/2 rounded-chip border border-border bg-surface px-3 py-2 text-left shadow-modal"
          style={
            tip.top > 110
              ? { left: tip.x, top: tip.top - 6, transform: "translate(-50%, -100%)" }
              : { left: tip.x, top: tip.bottom + 6 }
          }
        >
          <p className="text-[12px] font-medium text-ink">
            {tipRow.roomName} · {STATUS_LABEL[tipCell.status]}
          </p>
          {tipCell.booking ? (
            <>
              <p className="mt-0.5 text-[12px] tabular-nums text-ink">
                {fmtHM(tipCell.booking.start.getTime())}–
                {fmtHM(tipCell.booking.end.getTime())}
              </p>
              <p className="text-[11px] text-muted">
                {tipCell.booking.customerName &&
                  `${tipCell.booking.customerName} · `}
                {tipCell.booking.status === "blocked"
                  ? tipCell.booking.blockReason || "운영 차단"
                  : `${tipCell.booking.partySize}명 · ${tipCell.booking.totalPrice.toLocaleString("ko-KR")}원`}
              </p>
            </>
          ) : (
            <p className="mt-0.5 text-[12px] tabular-nums text-muted">
              {fmtHM(tipCell.startMs)}–{fmtHM(tipCell.endMs)}
              {tipCell.status === "buffer" && " · 직전 예약 청소 시간"}
            </p>
          )}
        </div>
      )}

      {selected && (
        <>
          <div
            aria-hidden
            onClick={() => setSelected(null)}
            className="fixed inset-0 z-30 bg-scrim/30"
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
              {selected.status === "blocked" && (
                <>
                  {selected.blockReason && (
                    <div className="flex justify-between">
                      <dt className="text-muted">차단 사유</dt>
                      <dd className="font-medium text-ink">
                        {selected.blockReason}
                      </dd>
                    </div>
                  )}
                  {(selected.updatedBy || selected.updatedAt) && (
                    <div className="flex justify-between">
                      <dt className="text-muted">기록</dt>
                      <dd className="text-[12px] text-muted">
                        {selected.updatedBy ?? "admin"}
                        {selected.updatedAt &&
                          ` · ${fmtMD(selected.updatedAt.getTime())} ${fmtHM(selected.updatedAt.getTime())}`}
                      </dd>
                    </div>
                  )}
                </>
              )}
              {selected.status === "confirmed" &&
                (() => {
                  const r = refundRate(
                    selected.start.getTime(),
                    Date.now(),
                  );
                  return (
                    <div className="flex justify-between">
                      <dt className="text-muted">환불 정책</dt>
                      <dd>
                        <span
                          className={`rounded-chip px-2 py-0.5 text-[12px] font-medium ${
                            r === 100
                              ? "bg-slot-available-bg text-slot-available-ink"
                              : r === 50
                                ? "bg-slot-inuse-bg text-slot-inuse-ink"
                                : "bg-slot-conflict-bg text-slot-conflict-ink"
                          }`}
                        >
                          {r === 0 ? "환불 불가" : `현재 ${r}% 환불 가능`}
                        </span>
                      </dd>
                    </div>
                  );
                })()}
            </dl>
            <p className="mt-4 text-[12px] text-muted">
              그리드에서 셀을 드래그하면 이동, 마지막 셀을 드래그하면 리사이즈됩니다
            </p>
            {(() => {
              const ext = extensionPreview(selected);
              if (!ext) return null;
              return (
                <button
                  type="button"
                  onClick={() => {
                    setExtendError(null);
                    setExtendTarget({ booking: selected, ...ext });
                  }}
                  className="mt-4 w-full rounded-control border border-accent bg-accent-soft py-2.5 text-[14px] font-medium text-accent"
                >
                  +1시간 연장 · {ext.fee.toLocaleString("ko-KR")}원
                </button>
              );
            })()}
            <button
              type="button"
              onClick={() => setCancelTarget(selected)}
              className="mt-4 w-full rounded-control border border-slot-conflict-border bg-slot-conflict-bg py-2.5 text-[14px] font-medium text-slot-conflict-ink"
            >
              {selected.status === "blocked" ? "차단 해제" : "예약 취소"}
            </button>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="mt-2 w-full rounded-control border border-border py-2.5 text-[14px] text-ink"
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
            className="fixed inset-0 z-30 bg-scrim/30"
          />
          <AdminCreateModal
            roomId={createAt.roomId}
            roomName={createAt.roomName}
            startMs={createAt.startMs}
            dayEndMs={dayCloseMs}
            capacity={createAt.capacity}
            onClose={() => setCreateAt(null)}
          />
        </>
      )}

      {emgRoom && (
        <>
          <div
            aria-hidden
            onClick={() => setEmgRoom(null)}
            className="fixed inset-0 z-30 bg-scrim/30"
          />
          <EmergencyBlockModal
            roomId={emgRoom.roomId}
            roomName={emgRoom.roomName}
            onClose={() => setEmgRoom(null)}
          />
        </>
      )}

      {confirmMove && (
        <>
          <div
            aria-hidden
            onClick={() => setConfirmMove(null)}
            className="fixed inset-0 z-30 bg-scrim/30"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="예약 변경 확인"
            className="fixed inset-x-4 top-28 z-40 mx-auto max-w-sm rounded-card border border-border bg-surface p-5 shadow-modal"
          >
            <h2 className="text-[17px] font-semibold text-ink">
              예약 시간 변경
            </h2>
            <dl className="mt-4 space-y-2 text-[14px]">
              <div className="flex justify-between">
                <dt className="text-muted">기존</dt>
                <dd className="font-medium text-ink">
                  {fmtHM(confirmMove.booking.start.getTime())}–
                  {fmtHM(confirmMove.booking.end.getTime())}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">변경</dt>
                <dd className="font-medium text-accent">
                  {fmtMD(confirmMove.startMs) !==
                  fmtMD(confirmMove.booking.start.getTime())
                    ? `${fmtMD(confirmMove.startMs)} `
                    : ""}
                  {fmtHM(confirmMove.startMs)}–{fmtHM(confirmMove.endMs)}
                </dd>
              </div>
              {confirmMove.booking.status !== "blocked" &&
                (matchesPackageInterval(
                  "day",
                  confirmMove.booking.start,
                  confirmMove.booking.end,
                ) ||
                  matchesPackageInterval(
                    "overnight",
                    confirmMove.booking.start,
                    confirmMove.booking.end,
                  )) && (
                  <p className="rounded-chip border border-slot-inuse-border bg-slot-inuse-bg px-3 py-2 text-[12px] text-slot-inuse-ink">
                    패키지 예약입니다 — 시간 변경 시 시간제 요금으로
                    재계산됩니다
                  </p>
                )}
              {confirmMove.booking.status !== "blocked" && (
                <div className="flex justify-between border-t border-border pt-2">
                  <dt className="text-muted">변경 금액</dt>
                  <dd className="text-[15px] font-semibold text-ink">
                    {(() => {
                      // same model moveBooking stores — hourly reprice
                      // incl. extra-person fee + deposit
                      const next = feeBreakdown({
                        hours:
                          (confirmMove.endMs - confirmMove.startMs) /
                          3600_000,
                        hourlyPrice: confirmMove.hourlyPrice,
                        partySize: confirmMove.booking.partySize,
                        capacity: confirmMove.capacity,
                        extraFeePerHour: confirmMove.extraFeePerHour,
                      }).total;
                      const delta = next - confirmMove.booking.totalPrice;
                      return `${next.toLocaleString("ko-KR")}원${
                        delta === 0
                          ? ""
                          : ` (${delta > 0 ? "+" : ""}${delta.toLocaleString("ko-KR")}원)`
                      }`;
                    })()}
                  </dd>
                </div>
              )}
            </dl>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmMove(null)}
                className="flex-1 rounded-control border border-border py-2.5 text-[14px] text-ink"
              >
                취소
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const res = await moveBookingAction({
                      bookingId: confirmMove.booking.id,
                      startAt: new Date(confirmMove.startMs).toISOString(),
                      endAt: new Date(confirmMove.endMs).toISOString(),
                    });
                    if (res.ok) {
                      setConfirmMove(null);
                      router.refresh();
                    } else {
                      setConfirmMove(null);
                      setToast({ kind: "error", message: res.message });
                    }
                  })
                }
                className="flex-1 rounded-control bg-accent py-2.5 text-[14px] font-medium text-surface disabled:opacity-40"
              >
                {pending ? "변경 중…" : "변경 확정"}
              </button>
            </div>
          </div>
        </>
      )}

      {extendTarget && (
        <>
          <div
            aria-hidden
            onClick={() => {
              if (!pending) setExtendTarget(null);
            }}
            className="fixed inset-0 z-50 bg-scrim/30"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="1시간 연장 확인"
            className="fixed inset-x-4 top-28 z-[60] mx-auto max-w-sm rounded-card border border-border bg-surface p-5 shadow-modal"
          >
            <h2 className="text-[17px] font-semibold text-ink">
              1시간 연장
            </h2>
            <dl className="mt-4 space-y-2 text-[14px]">
              <div className="flex justify-between">
                <dt className="text-muted">기존 종료</dt>
                <dd className="font-medium text-ink">
                  {fmtHM(extendTarget.booking.end.getTime())}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">새 종료</dt>
                <dd className="font-medium text-accent">
                  {fmtMD(extendTarget.newEndMs) !==
                  fmtMD(extendTarget.booking.end.getTime())
                    ? `${fmtMD(extendTarget.newEndMs)} `
                    : ""}
                  {fmtHM(extendTarget.newEndMs)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-border pt-2">
                <dt className="text-muted">추가 요금</dt>
                <dd className="text-[15px] font-semibold text-ink">
                  +{extendTarget.fee.toLocaleString("ko-KR")}원
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">연장 후 총액</dt>
                <dd className="font-medium text-ink">
                  {(
                    extendTarget.booking.totalPrice + extendTarget.fee
                  ).toLocaleString("ko-KR")}
                  원
                </dd>
              </div>
            </dl>
            {extendTarget.bufferMin > 0 && (
              <p className="mt-3 rounded-chip border border-slot-buffer-ink bg-slot-buffer-bg px-3 py-2 text-[12px] text-slot-buffer-ink">
                청소 버퍼 {extendTarget.bufferMin}분 포함 — 다음 슬롯까지
                여유가 확인됐습니다
              </p>
            )}
            {extendError && (
              <p
                role="alert"
                className="mt-3 rounded-chip border border-slot-conflict-border bg-slot-conflict-bg px-3 py-2 text-[13px] text-slot-conflict-ink"
              >
                {extendError}
              </p>
            )}
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => setExtendTarget(null)}
                className="flex-1 rounded-control border border-border py-2.5 text-[14px] text-ink disabled:opacity-40"
              >
                돌아가기
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const res = await extendBookingAction({
                      bookingId: extendTarget.booking.id,
                      expectedEndAt: extendTarget.booking.end.toISOString(),
                      expectedFee: extendTarget.fee,
                    });
                    if (res.ok) {
                      setExtendTarget(null);
                      setSelected(null);
                      setToast({
                        kind: "info",
                        message: `1시간 연장 완료 · 종료 ${fmtHM(Date.parse(res.newEnd))} · +${res.fee.toLocaleString("ko-KR")}원`,
                      });
                      router.refresh();
                    } else {
                      // 충돌 등 — 모달 안에 인라인으로 보여주고 최신 상태를 다시 읽는다
                      setExtendError(res.message);
                      router.refresh();
                    }
                  })
                }
                className="flex-1 rounded-control bg-accent py-2.5 text-[14px] font-medium text-surface disabled:opacity-40"
              >
                {pending ? "연장 중…" : "연장 확정"}
              </button>
            </div>
          </div>
        </>
      )}

      {cancelTarget &&
        (() => {
          const isBlock = cancelTarget.status === "blocked";
          const rate = isBlock
            ? (0 as const)
            : refundRate(cancelTarget.start.getTime(), Date.now());
          // deposit is refunded in full — tier applies to rental only
          const amount = isBlock
            ? 0
            : Math.round(
                (Math.max(0, cancelTarget.totalPrice - DEPOSIT_KRW) * rate) /
                  100,
              ) + Math.min(cancelTarget.totalPrice, DEPOSIT_KRW);
          return (
            <>
              <div
                aria-hidden
                onClick={() => {
                  if (!pending) setCancelTarget(null);
                }}
            className="fixed inset-0 z-50 bg-scrim/30"
              />
              <div
                role="dialog"
                aria-modal="true"
                aria-label={isBlock ? "차단 해제 확인" : "예약 취소 확인"}
                className="fixed inset-x-4 top-28 z-[60] mx-auto max-w-sm rounded-card border border-border bg-surface p-5 shadow-modal"
              >
                <h2 className="text-[17px] font-semibold text-ink">
                  {isBlock ? "차단 해제" : "예약 취소"}
                </h2>
                <p className="mt-3 text-[14px] text-ink">
                  {fmtMD(cancelTarget.start.getTime())}{" "}
                  {fmtHM(cancelTarget.start.getTime())}–
                  {fmtHM(cancelTarget.end.getTime())}{" "}
                  {isBlock
                    ? "차단을 해제합니다. 슬롯은 즉시 예약 가능 상태가 됩니다."
                    : "예약을 취소합니다. 슬롯은 즉시 해제됩니다."}
                </p>
                {!isBlock && (
                  <>
                    <div className="mt-4">
                      <RefundGauge rate={rate} />
                    </div>
                    <div className="mt-3 flex justify-between border-t border-border pt-3 text-[14px]">
                      <span className="text-muted">예상 환불액</span>
                      <span className="font-semibold text-ink">
                        {amount.toLocaleString("ko-KR")}원
                      </span>
                    </div>
                  </>
                )}
                <div className="mt-5 flex gap-2">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => setCancelTarget(null)}
                    className="flex-1 rounded-control border border-border py-2.5 text-[14px] text-ink disabled:opacity-40"
                  >
                    돌아가기
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await cancelBookingAction({
                          bookingId: cancelTarget.id,
                        });
                        setCancelTarget(null);
                        setSelected(null);
                        if (res.ok) {
                          setToast({
                            kind: "info",
                            message: isBlock
                              ? "차단이 해제되었습니다"
                              : `취소되었습니다 · 환불 ${res.refundAmount.toLocaleString("ko-KR")}원 (${res.refundRate}%)`,
                          });
                          router.refresh();
                        } else {
                          setToast({ kind: "error", message: res.message });
                          router.refresh();
                        }
                      })
                    }
                    className="flex-1 rounded-control bg-slot-conflict-ink py-2.5 text-[14px] font-medium text-surface disabled:opacity-40"
                  >
                    {pending
                      ? "처리 중…"
                      : isBlock
                        ? "해제 확정"
                        : "취소 확정"}
                  </button>
                </div>
              </div>
            </>
          );
        })()}
    </div>
  );
}

export type { GridBooking, BookingStatus };
