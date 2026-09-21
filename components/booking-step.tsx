"use client";

import { useEffect, useMemo, useState } from "react";
import {
  buildSlots,
  selectionFromChips,
  packageInterval,
  priceForSelection,
  PACKAGES,
  type Interval,
  type PackageKey,
} from "@/lib/slots";

type Mode = "hourly" | PackageKey;

const MODE_LABEL: Record<Mode, string> = {
  hourly: "시간제",
  day: "Day 패키지",
  overnight: "Overnight 패키지",
};

function fmtHM(d: Date): string {
  return new Intl.DateTimeFormat("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  }).format(d);
}

function fmtMD(d: Date): string {
  return new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    weekday: "short",
    timeZone: "Asia/Seoul",
  }).format(d);
}

export interface BookingStepProps {
  roomId: string;
  roomName: string;
  capacity: number;
  hourlyPrice: number;
  openHour: number;
  closeHour: number;
  /** UTC ms of KST-midnight for today and tomorrow */
  dayStartsUtcMs: [number, number];
  /** bookings overlapping the two days (already filtered to this room) */
  bookings: { start: string; end: string }[];
}

export function BookingStep({
  roomId,
  roomName,
  capacity,
  hourlyPrice,
  openHour,
  closeHour,
  dayStartsUtcMs,
  bookings,
}: BookingStepProps) {
  const [mode, setMode] = useState<Mode>("hourly");
  const [dayIdx, setDayIdx] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [party, setParty] = useState(1);

  const dayStart = dayStartsUtcMs[dayIdx];
  const bookedIntervals = useMemo<Interval[]>(
    () => bookings.map((b) => ({ start: new Date(b.start), end: new Date(b.end) })),
    [bookings],
  );

  const slots = useMemo(
    () =>
      buildSlots({
        openHour,
        closeHour,
        dayStartUtcMs: dayStart,
        bookings: bookedIntervals,
      }),
    [openHour, closeHour, dayStart, bookedIntervals],
  );

  const selection: Interval | null =
    mode === "hourly"
      ? selectionFromChips(picked.map((i) => slots[i]).filter(Boolean))
      : packageInterval(mode, dayStart);

  const price = selection ? priceForSelection(selection, hourlyPrice) : 0;

  // URL-safe selection state (no full reload)
  useEffect(() => {
    const p = new URLSearchParams();
    p.set("room", roomId);
    p.set("mode", mode);
    p.set("day", String(dayIdx));
    p.set("party", String(party));
    if (selection) {
      p.set("start", selection.start.toISOString());
      p.set("end", selection.end.toISOString());
    }
    window.history.replaceState(null, "", `?${p.toString()}`);
  }, [mode, dayIdx, party, selection, roomId]);

  function tapChip(i: number) {
    setPicked((prev) => {
      if (prev.includes(i)) return prev.filter((x) => x !== i);
      if (prev.length === 0) return [i];
      const min = Math.min(...prev);
      const max = Math.max(...prev);
      // extend from the edge, or restart
      if (i === min - 1 || i === max + 1) return [...prev, i];
      return [i];
    });
  }

  const pickedSet = new Set(picked);

  return (
    <div className="space-y-6 pb-28">
      <div>
        <h1 className="text-[22px] font-semibold text-ink">{roomName}</h1>
        <p className="mt-1 text-[13px] text-muted">
          최대 {capacity}명 · {hourlyPrice.toLocaleString("ko-KR")}원/시간
        </p>
      </div>

      {/* mode toggle: hourly / packages */}
      <div role="group" aria-label="예약 방식" className="flex gap-2">
        {(Object.keys(MODE_LABEL) as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => {
              setMode(m);
              setPicked([]);
            }}
            className={`min-h-[44px] flex-1 rounded-chip border px-3 py-2 text-[13px] font-medium transition-colors ${
              mode === m
                ? "border-accent bg-accent-soft text-accent"
                : "border-border bg-surface text-muted"
            }`}
          >
            {MODE_LABEL[m]}
          </button>
        ))}
      </div>

      {/* today / tomorrow */}
      <div role="group" aria-label="날짜 선택" className="flex gap-2">
        {dayStartsUtcMs.map((d, i) => (
          <button
            key={d}
            type="button"
            aria-pressed={dayIdx === i}
            onClick={() => {
              setDayIdx(i);
              setPicked([]);
            }}
            className={`min-h-[44px] flex-1 rounded-chip border px-3 py-2 text-[13px] font-medium transition-colors ${
              dayIdx === i
                ? "border-accent bg-accent-soft text-accent"
                : "border-border bg-surface text-muted"
            }`}
          >
            {i === 0 ? "오늘" : "내일"} · {fmtMD(new Date(d + 9 * 3600_000))}
          </button>
        ))}
      </div>

      {/* hourly slot chips */}
      {mode === "hourly" ? (
        <section aria-label="시간 선택">
          <p className="mb-2 text-[13px] font-medium text-ink">
            시간 선택 <span className="text-muted">(30분 단위, 연속 선택)</span>
          </p>
          <div className="flex gap-1.5 overflow-x-auto pb-1" role="group">
            {slots.map((s, i) => (
              <button
                key={s.start.getTime()}
                type="button"
                disabled={s.taken}
                aria-pressed={pickedSet.has(i)}
                onClick={() => tapChip(i)}
                className={`min-h-[44px] shrink-0 rounded-chip border px-3 text-[12px] font-medium transition-colors ${
                  s.taken
                    ? "cursor-not-allowed border-border bg-slot-blocked-bg text-slot-blocked-ink line-through"
                    : pickedSet.has(i)
                      ? "border-accent bg-accent-soft text-accent"
                      : "border-border bg-surface text-ink hover:border-accent"
                }`}
              >
                {fmtHM(s.start)}
              </button>
            ))}
          </div>
        </section>
      ) : (
        <section
          aria-label="패키지 시간"
          className="rounded-card border border-slot-package-border bg-slot-package-bg p-4"
        >
          <p className="text-[14px] font-medium text-slot-package-ink">
            {MODE_LABEL[mode]} ·{" "}
            {mode === "day" ? "10:00–17:00" : "19:00–익일 08:00"}
          </p>
          <p className="mt-1 text-[12px] text-muted">
            {PACKAGES[mode].daySpan === 0 ? "당일" : "익일"} 고정 시간 패키지
          </p>
        </section>
      )}

      {/* party size stepper */}
      <section
        aria-label="인원 선택"
        className="flex items-center justify-between rounded-card border border-border bg-surface p-4"
      >
        <span className="text-[14px] font-medium text-ink">인원</span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="인원 감소"
            disabled={party <= 1}
            onClick={() => setParty((p) => Math.max(1, p - 1))}
            className="h-11 w-11 rounded-chip border border-border text-[18px] text-ink disabled:opacity-40"
          >
            −
          </button>
          <span
            aria-live="polite"
            className="w-12 text-center text-[16px] font-semibold text-ink"
          >
            {party}명
          </span>
          <button
            type="button"
            aria-label="인원 증가"
            disabled={party >= capacity}
            onClick={() => setParty((p) => Math.min(capacity, p + 1))}
            className="h-11 w-11 rounded-chip border border-border text-[18px] text-ink disabled:opacity-40"
          >
            +
          </button>
        </div>
      </section>

      {/* sticky summary bar — above mobile tab bar */}
      <div
        aria-live="polite"
        className="fixed inset-x-0 bottom-[calc(48px+env(safe-area-inset-bottom))] z-10 px-4 sm:bottom-4"
      >
        <div className="mx-auto flex max-w-[640px] items-center justify-between gap-3 rounded-card border border-border bg-surface p-4 shadow-modal">
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium text-ink">
              {selection
                ? `${fmtHM(selection.start)}–${fmtHM(selection.end)} · ${party}명`
                : "시간을 선택하세요"}
            </p>
            <p className="text-[15px] font-semibold text-accent">
              {price.toLocaleString("ko-KR")}원
            </p>
          </div>
          <button
            type="button"
            disabled={!selection}
            className="h-12 shrink-0 rounded-control bg-accent px-6 text-[15px] font-medium text-surface transition-colors hover:bg-accent-hover disabled:opacity-40"
          >
            다음
          </button>
        </div>
      </div>
    </div>
  );
}
