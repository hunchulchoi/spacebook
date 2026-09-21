"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  buildSlots,
  selectionFromChips,
  packageInterval,
  isAvailable,
  nextChipPick,
  dragPick,
  expandToMin,
  PACKAGES,
  type Interval,
  type PackageKey,
} from "@/lib/slots";
import { feeBreakdown, PACKAGE_PRICE } from "@/lib/pricing";

type Mode = "hourly" | PackageKey;

const MODE_LABEL: Record<Mode, string> = {
  hourly: "시간제",
  day: "Day 패키지",
  overnight: "Overnight 패키지",
};

const PKG_LABEL: Record<PackageKey, string> = {
  day: "10:00–17:00",
  overnight: "19:00–익일 08:00",
};

const PKG_HOURS: Record<PackageKey, string> = {
  day: "7시간",
  overnight: "13시간",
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

function readInitFromUrl(): {
  mode: Mode;
  dayIdx: number;
  party: number | null;
} {
  const def = { mode: "hourly" as Mode, dayIdx: 0, party: null };
  if (typeof window === "undefined") return def;
  const p = new URLSearchParams(window.location.search);
  const mode = p.get("mode");
  const day = Number(p.get("day"));
  const partyRaw = p.get("party");
  const party = Number(partyRaw);
  return {
    mode:
      mode === "hourly" || mode === "day" || mode === "overnight"
        ? mode
        : def.mode,
    dayIdx: day === 1 ? 1 : 0,
    // absent param → null (component default applies)
    party:
      partyRaw === null
        ? null
        : Number.isFinite(party) && party >= 1
          ? Math.floor(party)
          : 1,
  };
}

// URL init must run post-mount — reading window.location during render
// makes the client tree differ from the SSR tree (hydration mismatch).
function useUrlInit(
  apply: (v: { mode: Mode; dayIdx: number; party: number | null }) => void,
) {
  useEffect(() => {
    apply(readInitFromUrl());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

export interface BookingStepProps {
  roomId: string;
  roomName: string;
  capacity: number;
  hourlyPrice: number;
  /** per-hour surcharge for guests beyond the base headcount */
  extraPersonFeeHourly?: number;
  openHour: number;
  closeHour: number;
  /** UTC ms of KST-midnight for today and tomorrow */
  dayStartsUtcMs: [number, number];
  /** bookings overlapping the two days (already filtered to this room) */
  bookings: { start: string; end: string; status: string }[];
  /** cleaning buffer after each booking — chips in the tail are taken */
  bufferMinutes?: number;
  /** injectable for tests; default Date.now() */
  nowMs?: number;
}

export function BookingStep({
  roomId,
  roomName,
  capacity,
  hourlyPrice,
  extraPersonFeeHourly,
  openHour,
  closeHour,
  dayStartsUtcMs,
  bookings,
  bufferMinutes = 0,
  nowMs,
}: BookingStepProps) {
  const [mode, setMode] = useState<Mode>("hourly");
  const [dayIdx, setDayIdx] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  /** inline guide after an auto-expansion or a failed one */
  const [note, setNote] = useState<string | null>(null);
  /** selection exists but can't reach the 2h minimum */
  const [tooShort, setTooShort] = useState(false);
  const dragRef = useRef<{
    anchor: number;
    hover: number;
    moved: boolean;
    /** selection before the gesture — restored on pointercancel */
    prev: number[];
  } | null>(null);
  /** suppress the synthetic click that follows a drag release on a chip */
  const suppressClick = useRef<{ idx: number; at: number } | null>(null);
  // spec default: 기준 4인 counter (clamped to capacity)
  const [party, setParty] = useState(() => Math.min(4, capacity));
  useUrlInit((v) => {
    setMode(v.mode);
    setDayIdx(v.dayIdx);
    if (v.party !== null) setParty(Math.min(v.party, capacity));
  });
  const now = nowMs ?? Date.now();

  const dayStart = dayStartsUtcMs[dayIdx];
  // live bookings hold the room for bufferMinutes after checkout, and
  // symmetrically require bufferMinutes of clearance BEFORE them —
  // a chip inside [start-buf, start) can never be part of a valid
  // selection (its end+buf would hit the next booking). Blocks occupy
  // only their own range.
  const bookedIntervals = useMemo<Interval[]>(
    () =>
      bookings.map((b) => {
        const pad = (b.status === "blocked" ? 0 : bufferMinutes) * 60_000;
        return {
          start: new Date(new Date(b.start).getTime() - pad),
          end: new Date(new Date(b.end).getTime() + pad),
        };
      }),
    [bookings, bufferMinutes],
  );

  const slots = useMemo(
    () =>
      buildSlots({
        openHour,
        closeHour,
        dayStartUtcMs: dayStart,
        bookings: bookedIntervals,
        nowMs: dayIdx === 0 ? now : undefined,
      }),
    [openHour, closeHour, dayStart, bookedIntervals, dayIdx, now],
  );

  const packageBlocked = useMemo(() => {
    const out = {} as Record<PackageKey, boolean>;
    for (const key of Object.keys(PACKAGES) as PackageKey[]) {
      const iv = packageInterval(key, dayStart);
      out[key] =
        iv.start.getTime() < now || !isAvailable(iv, bookedIntervals);
    }
    return out;
  }, [dayStart, bookedIntervals, now]);

  const selection: Interval | null = useMemo(() => {
    if (mode === "hourly") {
      return selectionFromChips(picked.map((i) => slots[i]).filter(Boolean));
    }
    if (packageBlocked[mode]) return null;
    return packageInterval(mode, dayStart);
  }, [mode, picked, slots, packageBlocked, dayStart]);

  const hours = selection
    ? (selection.end.getTime() - selection.start.getTime()) / 3600_000
    : 0;
  const fees = feeBreakdown({
    hours,
    hourlyPrice,
    partySize: party,
    mode,
    capacity,
    extraFeePerHour: extraPersonFeeHourly,
  });

  const selStartIso = selection?.start.toISOString() ?? "";
  const selEndIso = selection?.end.toISOString() ?? "";

  // URL-safe selection state (no full reload)
  useEffect(() => {
    const p = new URLSearchParams();
    p.set("room", roomId);
    p.set("mode", mode);
    p.set("day", String(dayIdx));
    p.set("party", String(party));
    if (selStartIso) {
      p.set("start", selStartIso);
      p.set("end", selEndIso);
    }
    window.history.replaceState(null, "", `?${p.toString()}`);
  }, [mode, dayIdx, party, selStartIso, selEndIso, roomId]);

  /**
   * Commit a raw chip pick: enforce the 2h minimum by expanding to the
   * next valid boundary, and always explain the change inline.
   */
  function commitPick(next: number[], slotList = slots) {
    if (next.length === 0) {
      setPicked([]);
      setTooShort(false);
      setNote(null);
      return;
    }
    const r = expandToMin(next, slotList);
    setPicked(r.picked);
    setTooShort(!r.ok);
    if (!r.ok) {
      setNote(
        "최소 2시간이 필요합니다 — 인접 시간이 예약되어 확장할 수 없습니다",
      );
    } else if (r.adjusted) {
      const start = slotList[r.picked[0]]?.start;
      const end = slotList[r.picked[r.picked.length - 1]]?.end;
      setNote(
        `최소 2시간 이용 — ${start ? fmtHM(start) : ""}–${end ? fmtHM(end) : ""}로 자동 조정했습니다`,
      );
    } else {
      setNote(null);
    }
  }

  function tapChip(i: number) {
    commitPick(nextChipPick(picked, i, slots));
  }

  /** drag: pointerdown anchors, pointermove extends, pointerup commits */
  function onChipPointerDown(e: React.PointerEvent) {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-chip-idx]");
    if (!el) return;
    const anchor = Number(el.dataset.chipIdx);
    dragRef.current = { anchor, hover: anchor, moved: false, prev: picked };
    setNote(null);
  }

  // pointermove/up can land outside the row — track on window. A
  // cancelled gesture (touch scroll takeover) restores the pre-drag
  // selection instead of committing an accidental range.
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const el = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest<HTMLElement>("[data-chip-idx]");
      if (!el) return;
      const idx = Number(el.dataset.chipIdx);
      if (!d.moved && idx === d.anchor) return;
      d.moved = true;
      d.hover = idx;
      setPicked(dragPick(d.anchor, idx, slots));
    };
    const up = () => {
      const d = dragRef.current;
      dragRef.current = null;
      if (d?.moved) {
        // the click that follows a release on a chip must not re-pick it
        suppressClick.current = { idx: d.hover, at: Date.now() };
        commitPick(dragPick(d.anchor, d.hover, slots));
      }
    };
    const cancel = () => {
      const d = dragRef.current;
      dragRef.current = null;
      if (d?.moved) {
        setPicked(d.prev);
        setTooShort(false);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots]);

  function onChipClick(i: number) {
    const s = suppressClick.current;
    if (s && s.idx === i && Date.now() - s.at < 500) {
      suppressClick.current = null;
      return;
    }
    suppressClick.current = null;
    tapChip(i);
  }

  /** keyboard range nav: arrows move focus between free chips */
  function onChipKeyDown(e: React.KeyboardEvent, i: number) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const dir = e.key === "ArrowRight" ? 1 : -1;
    let j = i + dir;
    while (j >= 0 && j < slots.length && slots[j].taken) j += dir;
    if (j >= 0 && j < slots.length) {
      document
        .querySelector<HTMLElement>(`[data-chip-idx="${j}"]`)
        ?.focus();
    }
  }

  const pickedSet = new Set(picked);
  const canNext = selection !== null && !tooShort;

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
        {(Object.keys(MODE_LABEL) as Mode[]).map((m) => {
          const blocked = m !== "hourly" && packageBlocked[m];
          return (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              disabled={blocked}
              onClick={() => {
                setMode(m);
                setPicked([]);
                setNote(null);
                setTooShort(false);
              }}
              className={`min-h-[44px] flex-1 rounded-chip border px-3 py-2 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 ${
                blocked
                  ? "cursor-not-allowed border-border bg-slot-blocked-bg text-slot-blocked-ink"
                  : mode === m
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-border bg-surface text-muted"
              }`}
            >
              {MODE_LABEL[m]}
            </button>
          );
        })}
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
              setNote(null);
              setTooShort(false);
            }}
            className={`min-h-[44px] flex-1 rounded-chip border px-3 py-2 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 ${
              dayIdx === i
                ? "border-accent bg-accent-soft text-accent"
                : "border-border bg-surface text-muted"
            }`}
          >
            {i === 0 ? "오늘" : "내일"} · {fmtMD(new Date(d))}
          </button>
        ))}
      </div>

      {/* hourly slot chips */}
      {mode === "hourly" ? (
        <section aria-label="시간 선택">
          <p className="mb-2 text-[13px] font-medium text-ink">
            시간 선택{" "}
            <span className="text-muted">
              (30분 단위 · 드래그/연속 선택 · 최소 2시간)
            </span>
          </p>
          {bufferMinutes > 0 && (
            <p className="mb-2 text-[12px] text-muted">
              각 예약 후 {bufferMinutes}분 청소 버퍼가 적용됩니다
            </p>
          )}
          <div
            className="flex gap-1.5 overflow-x-auto pb-1 select-none"
            role="group"
            onPointerDown={onChipPointerDown}
          >
            {slots.map((s, i) => (
              <button
                key={s.start.getTime()}
                type="button"
                data-chip-idx={i}
                disabled={s.taken}
                aria-pressed={pickedSet.has(i)}
                onClick={() => onChipClick(i)}
                onKeyDown={(e) => onChipKeyDown(e, i)}
                className={`min-h-[44px] shrink-0 rounded-chip border px-3 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 ${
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
          {note && (
            <p
              role="status"
              className={`mt-2 text-[12px] ${
                tooShort ? "text-slot-conflict-ink" : "text-muted"
              }`}
            >
              {note}
            </p>
          )}
        </section>
      ) : (
        <section
          aria-label="패키지 시간"
          className={`rounded-card border p-4 ${
            packageBlocked[mode]
              ? "border-slot-conflict-border bg-slot-conflict-bg"
              : "border-slot-package-border bg-slot-package-bg"
          }`}
        >
          <p
            className={`text-[14px] font-medium ${
              packageBlocked[mode]
                ? "text-slot-conflict-ink"
                : "text-slot-package-ink"
            }`}
          >
            {MODE_LABEL[mode]} · {PKG_LABEL[mode]} ·{" "}
            {PACKAGE_PRICE[mode as PackageKey].toLocaleString("ko-KR")}원
          </p>
          <p className="mt-1 text-[12px] text-muted">
            {packageBlocked[mode]
              ? "해당 시간대에 예약이 있어 선택할 수 없습니다"
              : `${PACKAGES[mode].daySpan === 0 ? "당일" : "익일"} 고정 시간 패키지 · ${PKG_HOURS[mode as PackageKey]}`}
          </p>
        </section>
      )}

      {/* party size stepper */}
      <section
        aria-label="인원 선택"
        className="rounded-card border border-border bg-surface p-4"
      >
        <div className="flex items-center justify-between">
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
        </div>
        <p className="mt-2 text-[12px] text-muted" aria-live="polite">
          {party >= capacity
            ? `최대 수용 인원입니다 (${capacity}명)`
            : `1~${capacity}명 · 인당 요금은 아래 요약에서 확인`}
        </p>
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
            {selection && (
              <>
                <p className="text-[15px] font-semibold text-accent">
                  {fees.total.toLocaleString("ko-KR")}원
                  <span className="ml-1.5 text-[12px] font-medium text-muted">
                    1인 {fees.perPerson.toLocaleString("ko-KR")}원
                  </span>
                </p>
                <p className="text-[11px] text-muted">
                  대여료 {fees.rentalFee.toLocaleString("ko-KR")}
                  {fees.extraPersonFee > 0 &&
                    ` + 인원 ${fees.extraPersonFee.toLocaleString("ko-KR")}`}{" "}
                  + 보증금 {fees.deposit.toLocaleString("ko-KR")}
                </p>
              </>
            )}
          </div>
          <Link
            href={
              selection
                ? `/book/${roomId}/checkout?start=${encodeURIComponent(
                    selection.start.toISOString(),
                  )}&end=${encodeURIComponent(
                    selection.end.toISOString(),
                  )}&party=${party}&mode=${mode}`
                : "#"
            }
            aria-disabled={!canNext}
            className={`flex h-12 shrink-0 items-center rounded-control px-6 text-[15px] font-medium transition-colors ${
              canNext
                ? "bg-accent text-surface hover:bg-accent-hover"
                : "pointer-events-none bg-accent opacity-40"
            }`}
          >
            다음
          </Link>
        </div>
      </div>
    </div>
  );
}
